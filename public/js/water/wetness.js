// Tokens molhados e com neve (qualquer tipo de token: imagem, spritesheet, boneco 2.5D, modelo 3D).
//  - Calculado localmente em todos os clientes a partir de posição + clima: chuva/neve ao ar livre
//    (raio para cima contra objetos/telhados — inclusive os ocultos pelo corte de andar, para dar o
//    mesmo resultado em todos), emissores de chuva/neve, água (rio, mar, poça do chão molhado).
//  - Seca SÓ quando para de pegar água (chuva parou, abrigado, saiu da água), no tempo que o mestre escolhe
//    (scene.water.dryTime, em segundos; ⚙️ Ajustes → Água). Derrete a neve com o tempo. O anfitrião do mestre grava `wet`/`snowy` arredondados (0,25) só
//    quando mudam de faixa — quem entra depois já vê o estado; ninguém mais escreve.
//  - Visual: patch no shader do material (escurece + brilho molhado; neve nas bordas de cima da
//    silhueta = cabeça e ombros, e pontinhos brancos; em modelos 3D, neve nas faces voltadas p/ cima),
//    gotas pingando (fx.js) e passos com som molhado (surfaceHooks).
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { WaterWorld, GROUND_Y } from './world.js';

const clamp01 = v => Math.max(0, Math.min(1, v));
const WS_KEY = '|ws2';

// ---- trechos de shader (injetados depois de emissivemap_fragment; MeshStandard/Physical)
const WS_COMMON_HEAD = /* glsl */`
uniform float uWsWet;
uniform float uWsSnow;
uniform float uWsStep;
float wsHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;
const WS_BILLBOARD = /* glsl */`
float wsSnowMask = 0.0;
float wsTopTint = 0.0;
#ifdef USE_MAP
if (uWsSnow > 0.01) {
  float wsRep = max(uWsStep / 0.012, 1e-4);
  float wsY = fract(vMapUv.y / wsRep);               // altura dentro do quadro (spritesheet ok)
  float wsS = uWsStep * mix(0.8, 2.4, uWsSnow);
  float a1 = texture2D(map, vMapUv + vec2(0.0, wsS)).a;
  float a2 = texture2D(map, vMapUv + vec2(0.0, wsS * 2.2)).a;
  float a3 = texture2D(map, vMapUv + vec2(wsS * 0.6, wsS * 1.6)).a;
  float a4 = texture2D(map, vMapUv + vec2(-wsS * 0.6, wsS * 1.6)).a;
  // borda de cima da silhueta (cabeça e ombros); diagonais valem metade (bordas verticais não acumulam)
  float wsTop = max(1.0 - min(a1, a2), 0.5 * (1.0 - min(a3, a4)));
  vec2 wsCell = floor(vMapUv / max(uWsStep, 1e-4) * 1.2);
  float wsGrain = wsHash(wsCell);
  float wsCap = smoothstep(0.55, 0.9, wsTop) * smoothstep(0.1, 0.5, wsGrain * 0.6 + uWsSnow * 0.7) * smoothstep(0.25, 0.6, wsY);
  float wsUpper = smoothstep(0.45, 0.95, wsY);
  float wsSpeck = step(1.0 - uWsSnow * 0.035 * (0.05 + wsUpper * 1.5), wsHash(wsCell + 7.0));
  wsSnowMask = clamp(max(wsCap, wsSpeck), 0.0, 1.0) * smoothstep(0.0, 0.2, uWsSnow);
  wsTopTint = wsUpper * uWsSnow * 0.3;
}
#endif
`;
const WS_MODEL = /* glsl */`
float wsSnowMask = 0.0;
float wsTopTint = 0.0;
if (uWsSnow > 0.01) {
  vec3 wsN = inverseTransformDirection(normal, viewMatrix);
  wsSnowMask = smoothstep(0.85 - uWsSnow * 0.55, 1.0 - uWsSnow * 0.4, wsN.y);
}
`;
const WS_APPLY = /* glsl */`
float wsW = smoothstep(0.0, 0.6, uWsWet);   // já parece molhado com pouca água
// roupa molhada: escurece LEVEMENTE (tecido encharcado), quase nada na pele (tom de pele estimado pela cor)
vec3 wsC = diffuseColor.rgb;
float wsSkin = smoothstep(0.02, 0.08, wsC.r - wsC.g) * smoothstep(0.04, 0.12, wsC.g - wsC.b) * (1.0 - smoothstep(0.55, 0.8, (wsC.r - wsC.b) / max(wsC.r, 1e-3)));
float wsK = wsW * (1.0 - 0.7 * wsSkin);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.74, 0.78), wsK);
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.5), wsK * 0.6);
totalEmissiveRadiance *= mix(1.0, 0.76, wsK);
float wsWhite = clamp(wsSnowMask * 0.95 + wsTopTint + uWsSnow * 0.06, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.95, 1.0), wsWhite);
roughnessFactor = mix(roughnessFactor, 0.9, wsSnowMask);
totalEmissiveRadiance += vec3(0.16, 0.17, 0.19) * wsSnowMask;
`;

/**
 * Injeta molhado/neve num material de token (encadeia com patches de outros pacotes).
 * Aplicado UMA vez, assim que o token tem mídia (antes do 1º quadro): molhar/secar só muda uniforms. Antes o
 * remendo entrava quando o token ficava molhado → programa novo compilado na hora em que o token aparecia na
 * tela (travadas de 1–3 s ao olhar para a água/poças, piores para o mestre, que vê todos os tokens e fantasmas).
 * Material compartilhado entre tokens: fica com os uniforms do primeiro (sem trocar a cada quadro).
 */
function patchMaterial(mat, U, billboard) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.wsU) return false;
  mat.userData.wsU = U;
  const prev = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null;
  const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const prevSrc = prev ? prev.toString() : '';
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    const u = this.userData.wsU;
    sh.uniforms.uWsWet = u.wet; sh.uniforms.uWsSnow = u.snow; sh.uniforms.uWsStep = u.step;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WS_COMMON_HEAD)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (billboard ? WS_BILLBOARD : WS_MODEL) + WS_APPLY);
  };
  mat.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + WS_KEY + (billboard ? 'b' : 'm'); };
  mat.needsUpdate = true;
  return true;
}

/** Ruído do chão molhado (espelho de groundCover.js) para saber se há poça sob o token. */
const fr = x => x - Math.floor(x);
function gHash(px, py) { let x = fr(px * 0.1031), y = fr(py * 0.1031), z = x; const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33); x += d; y += d; z += d; return fr((x + y) * z); }
function gNoise(px, py) { const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy; const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy); const a = gHash(ix, iy), b = gHash(ix + 1, iy), c = gHash(ix, iy + 1), d = gHash(ix + 1, iy + 1); return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy; }
function gFbm(px, py) { let v = 0, a = 0.5; for (let i = 0; i < 4; i++) { v += a * gNoise(px, py); px = px * 2.03 + 1.7; py = py * 2.03 + 9.2; a *= 0.5; } return v / 0.9375; }
function puddleAt(gc, x, z) {
  if (!gc || !(gc.wetAmount > 0.15)) return 0;
  if (typeof gc.puddleAt === 'function') return gc.puddleAt(x, z);
  const w = gc.wetAmount, n = gFbm(x * 0.23 + 31, z * 0.23 + 7), t = 1 - w * 0.42;
  const s = (a, b, v) => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
  return s(t, t + 0.06, n) * s(0.15, 0.4, w);
}

export function installWetness(app, world, fx, swim) {
  const st = app.store;
  const rc = new THREE.Raycaster();
  const UP = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3(), camRight = new THREE.Vector3();
  let views = [], roofObjs = [], emitters = [], listT = 9, simAcc = 0, syncAcc = 0;
  const opts = app.water.options;

  /** Segundos para secar de encharcado a seco (o mestre escolhe por cena; padrão 90 s). */
  const dryTime = () => Math.max(5, Number(st.scene?.water?.dryTime) || 90);
  const stateOf = v => v._wet || (v._wet = { wet: clamp01(v.e.wet || 0), snow: clamp01(v.e.snowy || 0), U: { wet: { value: 0 }, snow: { value: 0 }, step: { value: 0.012 } }, syncAt: -99, drip: 0 });

  function weatherNow() {
    const w = st.scene?.weather || {};
    let rain = 0, snow = 0;
    if (w.type === 'rain') rain = w.intensity ?? 0.5;
    if (w.type === 'snow') snow = w.intensity ?? 0.5;
    for (const l of w.layers || []) {
      if (l.type === 'rain') rain = Math.max(rain, l.intensity ?? 0.5);
      if (l.type === 'snow') snow = Math.max(snow, l.intensity ?? 0.5);
    }
    return { rain, snow };
  }

  // V9: numa cidade com chuva, todos os tokens refaziam o raio no MESMO quadro, contra todos os objetos do mapa (500-700 ms
  // de travada a cada 4 s no cyberpunk). Agora: só objetos cujo raio horizontal alcança o token, e até SHELTER_MS por rodada.
  const SHELTER_MS = 2, reach = new WeakMap(), near = [], box = new THREE.Box3(), at = new THREE.Vector3();
  let measureQ = [], shelterMs = 0;
  /** Mede (até 1 ms por quadro) a distância do eixo do objeto até a borda dele; vale para qualquer posição e giro no plano. */
  function measureSome() {
    const t0 = performance.now();
    while (measureQ.length && performance.now() - t0 < 1) {
      const o = measureQ.pop();
      box.setFromObject(o); at.setFromMatrixPosition(o.matrixWorld);
      const r = box.isEmpty() ? 0 : Math.hypot(Math.max(Math.abs(box.min.x - at.x), Math.abs(box.max.x - at.x)), Math.max(Math.abs(box.min.z - at.z), Math.abs(box.max.z - at.z)));
      reach.set(o, { r: r + 0.1, n: o.children.length });
    }
  }
  /** A resposta guardada ainda vale? (4 s, sem sair do lugar) */
  function roofFresh(v, s) {
    const p = v.displayPos;
    return s.roofT !== undefined && app.engine.elapsed - s.roofT < 4 && Math.abs(p.x - s.roofX) + Math.abs(p.z - s.roofZ) < 0.5 && Math.abs(p.y - s.roofY) < 0.5;
  }
  /** Uma rodada: tokens de jogador sempre; os demais em rodízio até acabar o orçamento (ninguém fica sem vez). */
  let turn = 0;
  function checkRoofs() {
    shelterMs = 0;
    for (const v of views) if (v.e.ownerIds?.length && !v.e.concealed && !roofFresh(v, stateOf(v))) checkRoof(v, stateOf(v));
    for (let i = 0; i < views.length && shelterMs < SHELTER_MS; i++) {
      const v = views[turn = (turn + 1) % views.length];
      if (!v.e.concealed && !roofFresh(v, stateOf(v))) checkRoof(v, stateOf(v));
    }
  }
  /** Há teto/objeto acima? (raio para cima; objetos ocultos por corte de andar também contam) → s.roof */
  function checkRoof(v, s) {
    const p = v.displayPos, now = app.engine.elapsed, t0 = performance.now();
    s.roofT = now; s.roofX = p.x; s.roofZ = p.z; s.roofY = p.y;
    rc.set(tmp.set(p.x, p.y + WaterWorld.heightOf(v.e) + 0.08, p.z), UP);
    rc.far = 30;
    near.length = 0;
    for (const o of roofObjs) { const m = o.matrixWorld.elements, q = reach.get(o); if (!q || Math.hypot(m[12] - p.x, m[14] - p.z) <= q.r) near.push(o); }
    s.roof = near.length ? rc.intersectObjects(near, true).length > 0 : false;
    shelterMs += performance.now() - t0;
  }

  function refreshLists() {
    views = app.scenes.tokens();
    roofObjs = [];
    emitters = [];
    measureQ.length = 0;
    for (const v of app.scenes.views.values()) {
      const k = v.e?.kind;
      if ((k === 'prop' || k === 'model') && v.content) { roofObjs.push(v.content); if (reach.get(v.content)?.n !== v.content.children.length) measureQ.push(v.content); }
      else if (k === 'emitter' && (v.e.effect === 'rain' || v.e.effect === 'snow') && !v.e.off && (v.e.intensity ?? 0.7) > 0) emitters.push(v.e);
    }
  }

  /** Simulação (4 Hz). */
  function simulate(dt) {
    const W = weatherNow();
    if (W.rain > 0.02 || W.snow > 0.02) checkRoofs();
    const gc = app.groundCover;
    const day = app.environment?.daylight ?? 1;
    for (const v of views) {
      const e = v.e, s = stateOf(v);
      s.view = v;
      if (e.concealed) continue;
      const p = v.displayPos, h = WaterWorld.heightOf(e);
      let rain = W.rain, snow = W.snow;
      // emissores locais de chuva/neve (valem mesmo sob teto)
      let lRain = 0, lSnow = 0;
      for (const em of emitters) {
        const [sx, sy, sz] = em.size || [1, 2, 1];
        if (Math.abs(p.x - em.position[0]) <= sx / 2 && Math.abs(p.z - em.position[2]) <= sz / 2 && p.y > em.position[1] - 1 && p.y < em.position[1] + sy) {
          if (em.effect === 'rain') lRain = Math.max(lRain, em.intensity ?? 0.7); else lSnow = Math.max(lSnow, em.intensity ?? 0.7);
        }
      }
      const outdoors = (rain > 0.02 || snow > 0.02) ? s.roof === false : true; // ainda não conferido: não molha
      if (!outdoors) { rain = 0; snow = 0; }
      rain = Math.max(rain, lRain); snow = Math.max(snow, lSnow);
      let gain = false;
      // água: fração submersa
      const q = v._wst?.q || world.query(p.x, p.z, p.y);
      if (q && p.y < q.info.level - 0.02 && !v.hovering) {
        const f = clamp01((q.info.level - p.y) / h);
        s.wet = Math.max(s.wet, Math.min(1, 0.25 + f * 1.4));
        if (s.snow > 0) s.snow = Math.max(0, s.snow - dt * 0.8);
        gain = true;
        s.fresh = 4; // pinga bastante ao sair da água
      }
      // poças do chão molhado (só os pés)
      if (!gain && app.engine.elapsed - v.lastMoveTime < 1 && (app.water?.puddleAt ? app.water.puddleAt(p.x, p.z) : (outdoors && p.y < GROUND_Y + 0.3 ? puddleAt(gc, p.x, p.z) : 0)) > 0.5) {
        if (s.wet < 0.3) { s.wet = Math.min(0.3, s.wet + dt * 0.15); gain = true; }
      }
      if (rain > 0.02) { s.wet = Math.min(1, s.wet + rain * dt / 35); gain = true; s.snow = Math.max(0, s.snow - rain * dt / 15); }
      if (snow > 0.02) s.snow = Math.min(1, s.snow + snow * dt / 45);
      else if (s.snow > 0) {
        const melt = dt / (outdoors ? 100 : 40);
        s.snow = Math.max(0, s.snow - melt);
        s.wet = Math.min(1, s.wet + melt * 0.4); // neve derretendo molha um pouco
      }
      // seca aos poucos SÓ quando parou de pegar água (chuva parou / abrigado / fora d'água), no tempo do mestre
      if (!gain && s.wet > 0) s.wet = Math.max(0, s.wet - dt / dryTime());
      if (s.fresh > 0) s.fresh -= dt;
    }
  }

  /** Anfitrião do mestre grava faixas (0, .25, .5, .75, 1) quando mudam — só quando necessário. */
  function sync() {
    if (!st.isAutomationHost) return;
    const now = app.engine.elapsed;
    for (const v of views) {
      const s = v._wet;
      if (!s || now - s.syncAt < 4) continue;
      const qw = Math.round(s.wet * 4) / 4, qs = Math.round(s.snow * 4) / 4;
      const ch = {};
      if (qw !== (v.e.wet || 0)) ch.wet = qw;
      if (qs !== (v.e.snowy || 0)) ch.snowy = qs;
      if (!Object.keys(ch).length) continue;
      s.syncAt = now;
      app.socket.request('entity.update', { sceneId: st.viewSceneId, id: v.e.id, changes: ch }).catch(() => { });
    }
  }

  app.frameHooks.push((dt, t) => {
    if ((listT += dt) > 2) { listT = 0; refreshLists(); }
    if (measureQ.length) measureSome();
    if ((simAcc += dt) >= 0.25) { simulate(simAcc); simAcc = 0; }
    if ((syncAcc += dt) >= 2.5) { syncAcc = 0; sync(); }
    // visual (por quadro): uniforms suaves, patch preguiçoso, gotas
    const cam = app.engine.camera;
    camRight.setFromMatrixColumn(cam.matrixWorld, 0);
    fx.light = 0.3 + 0.7 * (app.environment?.daylight ?? 1);
    for (const v of views) {
      const s = v._wet;
      if (!s) continue;
      const U = s.U;
      const k = Math.min(1, dt * 1.5);
      U.wet.value += (s.wet - U.wet.value) * k;
      U.snow.value += (s.snow - U.snow.value) * k;
      if (v.mesh?.material && !v.mesh.material.userData.wsU) ensurePatched(v); // mídia trocada sem aviso
      if (U.wet.value > 0.01 || U.snow.value > 0.01) {
        const rep = v.mesh?.material?.map?.repeat?.y || 1;
        U.step.value = 0.012 * rep;
      }
      // gotas
      if (opts.drips !== false && s.wet > 0.25 && v.root.visible && !v._wst?.inWater && !v.hovering) {
        const p = v.displayPos;
        if (cam.position.distanceToSquared(p) > 40 * 40) continue;
        s.drip += dt * ((s.wet - 0.2) * 7 + (s.fresh > 0 ? 10 : 0));
        const h = WaterWorld.heightOf(v.e), w = Math.max(0.3, v.e.size?.[0] ?? 1);
        const floorY = v._wst?.q && p.y < v._wst.q.info.level ? v._wst.q.info.level : p.y + 0.01;
        while (s.drip >= 1) {
          s.drip -= 1;
          const side = (Math.random() - 0.5) * w * 0.55, y = p.y + h * (0.25 + Math.random() * 0.6);
          const d = v.model ? (Math.random() - 0.5) * 0.3 : 0;
          fx.drop(p.x + camRight.x * side + d, y, p.z + camRight.z * side + d, 0, -0.4, 0, floorY, 0.9 + Math.random() * 0.5, 2);
        }
      }
    }
  });

  /** Remenda os materiais do token (billboard e/ou modelo 3D) — chamado quando a mídia fica pronta. */
  function ensurePatched(v) {
    const s = stateOf(v);
    let changed = false;
    if (v.mesh?.material) changed = patchMaterial(v.mesh.material, s.U, true) || changed;
    if (v.model && s.pModel !== v.model) {
      s.pModel = v.model;
      v.model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) changed = patchMaterial(m, s.U, false) || changed; });
    }
    return changed;
  }
  // mídia/modelo prontos → remendo ANTES do primeiro quadro (a compilação geral do núcleo já pega a variante final)
  app.scenes.on('token.media', v => { try { ensurePatched(v); } catch { } });
  app.scenes.on('model.loaded', v => { try { if (v?.e?.kind === 'token') ensurePatched(v); } catch { } });

  // estado sincronizado (anfitrião) corrige quem ficou muito diferente; criação já lê wet/snowy
  registerTokenAddon({
    create(v) { stateOf(v); },
    update(v, e, changes) {
      if (!changes) return;
      const s = stateOf(v);
      if ('wet' in changes && Math.abs(s.wet - (e.wet || 0)) > 0.3) s.wet = clamp01(e.wet || 0);
      if ('snowy' in changes && Math.abs(s.snow - (e.snowy || 0)) > 0.3) s.snow = clamp01(e.snowy || 0);
    },
  });

  // molhar/secar sob demanda (todos os clientes)
  app.registerFx('water.wet', f => {
    const v = app.scenes.view(f.id);
    if (!v) return;
    const s = stateOf(v);
    const a = clamp01(Number(f.amount ?? 1));
    if (f.set) s.wet = a; else s.wet = Math.max(s.wet, a);
    if (f.snow !== undefined) s.snow = clamp01(Number(f.snow));
    if (a > 0.5 && !f.set) s.fresh = 3;
  });

  // passos: 'water' SÓ dentro de água de verdade (rio, lago, mar, piscina) — o pacote B cuida das camadas de
  // poça, piso molhado e personagem encharcado (app.water.puddleAt / wetness)
  app.scenes.surfaceHooks.push((x, y, z, cur) => {
    if (cur === 'water' || cur === 'snow') return null;
    const q = world.query(x, z, y);
    if (q && y < q.info.level + 0.05 && y > q.info.level - Math.max(q.info.bed, 0.3) - 1.5) return 'water';
    return null;
  });

  return {
    makeWet(tokenId, amount = 1, o = {}) { app.playFx({ type: 'water.wet', id: tokenId, amount, set: !!o.set, snow: o.snow }); },
    wetness(ref) {
      const v = typeof ref === 'string' ? app.scenes.view(ref) : ref;
      const s = v?._wet;
      return s ? { wet: s.wet, snowy: s.snow, sheltered: !!s.roof } : { wet: 0, snowy: 0, sheltered: false };
    },
  };
}
