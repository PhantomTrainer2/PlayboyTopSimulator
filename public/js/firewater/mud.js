// V5 (pacote Q2, item 85) — BARRO (cliente).
//  - Visual no token (qualquer mídia: boneco pintado, PNG, imagem, spritesheet, modelo 3D): remendo no shader do
//    material aplicado UMA vez quando a mídia fica pronta (como o molhado de water/wetness.js e o tom de pele de
//    temperature/tint.js); depois só muda o uniform uMud (x = pés/canelas, y = corpo inteiro, z = repetição do quadro).
//    Pés e canelas: faixa de baixo do quadro com borda irregular e respingos subindo; corpo: manchas de barro que
//    crescem até cobrir quase tudo. Modelos 3D usam a altura no mundo.
//  - Detecção (4×/s): o cliente do dono (e o anfitrião do mestre para os NPCs) vê se o token está em terra/grama com o
//    chão molhado pela chuva (ou numa mancha de barro, ou num piso 'mud') e avisa o servidor ('fw.mud': andar, correr,
//    deitado, caiu) — o servidor confere a chuva, grava token.mud e a sujeira 🧼. Correndo no barro pode escorregar
//    (tombo do pacote B: app.actions.trip) e o corpo inteiro suja.
//  - Respingos: qualquer token correndo no barro perto da câmera solta gotas marrons (emissor do banheiro, barato).
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { fwCfg, MUD_SURF, mudOf } from './model.js';
import { COL } from './render.js';

const KEY = '|md1';
const HEAD = /* glsl */`
uniform vec3 uMud;
float mdHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float mdNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mdHash(i), mdHash(i + vec2(1.0, 0.0)), u.x), mix(mdHash(i + vec2(0.0, 1.0)), mdHash(i + vec2(1.0, 1.0)), u.x), u.y); }
`;
const HEAD_MODEL = HEAD + /* glsl */`
uniform vec2 uMudBase;
varying vec3 vMdW;
`;
// k = 0..1 (quanto cobre); cor de barro com variação, fosco
const MIX = /* glsl */`
  float mdK = clamp(max(max(mdFeet, mdSpl), mdBody), 0.0, 1.0) * 0.86;
  vec3 mdC = mix(vec3(0.20, 0.13, 0.07), vec3(0.34, 0.24, 0.13), mdNoise(mdP * 3.1));
  diffuseColor.rgb = mix(diffuseColor.rgb, mdC * (0.78 + 0.3 * dot(diffuseColor.rgb, vec3(0.333))), mdK);
  roughnessFactor = mix(roughnessFactor, 0.82, mdK);
  totalEmissiveRadiance *= (1.0 - 0.7 * mdK);
`;
const APPLY_BB = /* glsl */`
#ifdef USE_MAP
if (uMud.x + uMud.y > 0.003) {
  vec2 mdUv = vMapUv / max(uMud.z, 1e-4);
  float mdY = fract(mdUv.y);                       // altura dentro do quadro (0 = pés)
  vec2 mdP = mdUv * vec2(10.0, 24.0);
  float mdN = mdNoise(mdP) * 0.65 + mdNoise(mdUv * 53.0) * 0.35;
  float mdLine = 0.03 + 0.21 * uMud.x;             // até as canelas
  float mdFeet = (1.0 - smoothstep(mdLine - 0.035, mdLine + 0.02, mdY + (mdN - 0.5) * 0.09)) * smoothstep(0.0, 0.12, uMud.x);
  float mdSpl = step(1.0 - 0.2 * uMud.x, mdNoise(mdUv * 90.0)) * (1.0 - smoothstep(mdLine, mdLine + 0.24, mdY)) * step(0.05, uMud.x);
  float mdBody = smoothstep(0.8 - uMud.y * 0.52, 0.97 - uMud.y * 0.42, mdN) * smoothstep(0.0, 0.08, uMud.y);  // manchas (no máximo ~2/3 do corpo)
${MIX}
}
#endif
`;
const APPLY_MODEL = /* glsl */`
if (uMud.x + uMud.y > 0.003) {
  float mdY = (vMdW.y - uMudBase.x) / max(uMudBase.y, 0.3);
  vec2 mdP = vec2(vMdW.x + vMdW.z, vMdW.y) * vec2(9.0, 14.0);
  float mdN = mdNoise(mdP) * 0.65 + mdNoise(mdP * 4.3) * 0.35;
  float mdLine = 0.02 + 0.26 * uMud.x;
  float mdFeet = (1.0 - smoothstep(mdLine - 0.04, mdLine + 0.02, mdY + (mdN - 0.5) * 0.1)) * smoothstep(0.0, 0.12, uMud.x);
  float mdSpl = 0.0;
  float mdBody = smoothstep(0.8 - uMud.y * 0.52, 0.97 - uMud.y * 0.42, mdN) * smoothstep(0.0, 0.08, uMud.y);
${MIX}
}
`;

function patch(mat, s, billboard) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.mdU) return false;
  mat.userData.mdU = s;
  const prev = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null;
  const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const prevSrc = prev ? prev.toString() : '';
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    const u = this.userData.mdU;
    sh.uniforms.uMud = u.U;
    if (billboard) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + HEAD)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + APPLY_BB);
    } else {
      sh.uniforms.uMudBase = u.base;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMdW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMdW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + HEAD_MODEL)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + APPLY_MODEL);
    }
  };
  mat.customProgramCacheKey = function () { return (ownKey ? ownKey.call(this) : prevSrc) + KEY + (billboard ? 'b' : 'm'); };
  mat.needsUpdate = true;
  return true;
}

export function installMud(app, R) {
  const st = app.store;
  const cfg = () => fwCfg(st.state?.settings);
  const stateOf = v => v._md || (v._md = { U: { value: new THREE.Vector3(0, 0, 1) }, base: { value: new THREE.Vector2(0, 1.7) }, f: 0, b: 0, model: null, s: 0, run: 0, last: null, rep: 0, splashT: 0, sx: 0, sz: 0 });
  function ensure(v) {
    const s = stateOf(v);
    if (v.mesh?.material) patch(v.mesh.material, s, true);
    if (v.model && s.model !== v.model) {
      s.model = v.model;
      v.model.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) patch(m, s, false); });
    }
  }
  // mídia/modelo prontos → remendo antes do primeiro quadro (nunca troca a variante de um material já na tela)
  app.scenes.on('token.media', v => { try { ensure(v); } catch { } });
  app.scenes.on('model.loaded', v => { try { if (v?.e?.kind === 'token') ensure(v); } catch { } });

  const _sp = new THREE.Vector3();
  const stats = { splashes: 0, reports: 0 };
  registerTokenAddon({
    create(v) { stateOf(v); },
    tick(v, dt) {
      const s = v._md;
      if (!s) return;
      const m = mudOf(v.e);
      if (s.f !== m.f || s.b !== m.b) {
        const k = Math.min(1, dt * 2.5);
        s.f += (m.f - s.f) * k; s.b += (m.b - s.b) * k;
        if (Math.abs(s.f - m.f) < 0.003) s.f = m.f;
        if (Math.abs(s.b - m.b) < 0.003) s.b = m.b;
      }
      if (s.f + s.b > 0.001 || s.U.value.x + s.U.value.y > 0) {
        s.U.value.set(s.f, s.b, v.mesh?.material?.map?.repeat?.y || 1);
        if (v.model) s.base.value.set(v.displayPos.y, Math.min(2.6, Math.max(0.6, Number(v.e.collider?.height) || 1.7)));
      }
      // respingos de barro correndo (todos veem; barato: poucas gotas por passada)
      if (s.run > 0 && s.s > 0 && v.root.visible && cfg().splash) {
        s.splashT -= dt;
        if (s.splashT <= 0) {
          s.splashT = 0.16 + Math.random() * 0.1;
          const p = v.displayPos;
          app.engine.camera?.getWorldPosition?.(_sp);
          if (_sp.distanceToSquared(p) < 35 * 35) {
            const f = Number(v.e.facing) || 0, cx = Math.cos(f), cz = Math.sin(f);
            const n = Math.round(4 + 6 * Math.min(1.3, s.s));
            stats.splashes += n;
            for (let i = 0; i < n; i++) {
              const side = (Math.random() - 0.5) * 0.35, back = -Math.random() * 0.6;
              R.emit(p.x + cx * 0.1 - cz * side, p.y + 0.06, p.z + cz * 0.1 + cx * side, cx * back + (Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 1.6, cz * back + (Math.random() - 0.5) * 0.8, p.y + 0.01, Math.random() < 0.5 ? COL.mud : COL.mudWet, 0.9 + Math.random() * 0.8, 0.8);
            }
          }
        }
      }
    },
  });

  // ---------------------------------------------------------------- barro sob o token (0 = nada … 1,3 = lamaçal)
  /** cheap: só camada do terreno/chão padrão (NPCs); full: raio do núcleo (pisos, objetos com superfície 'mud'). */
  function mudUnder(v, full) {
    const e = v.e, p = v.displayPos;
    const c = cfg();
    if (!c.mud) return 0;
    const level = R.mudLevel();
    let surf = null, gy = 0;
    if (full) { surf = app.scenes.surfaceTypeAt?.(p.x, p.y, p.z) || null; gy = p.y; }
    else { const g = R.groundKind(p.x, p.z); surf = g.s; gy = g.y; if (p.y - gy > 0.35) return 0; }
    if (surf === 'mud') return 1.3;                    // barro de verdade (pântano, piso de lama) com ou sem chuva
    if (!level) return 0;
    const k = MUD_SURF[surf] || 0;
    if (!k) return 0;
    const patchK = R.inPatch(p.x, p.z);
    void gy; void e;
    return Math.min(1.25, k * (0.45 + 0.55 * level) + patchK * 0.6);
  }
  const playerOnline = e => {
    const users = st.state?.users || {};
    const ids = [...(e.ownerIds || []), ...(st.actor(e.actorId)?.ownerIds || [])];
    return ids.some(u => users[u]?.online && users[u]?.role === 'player');
  };
  const LYING = new Set(['lie', 'sleep', 'dead', 'sit_floor']);
  const isLying = e => LYING.has(e.pose) || (Number(e.drunk) || 0) >= 0.95 || !!e.ko || !!e.deathStyle;
  const sent = new Map(); // tokenId → instante do último aviso
  let acc = 0, listT = 9, slipRoll = 0;
  let views = [];
  app.frameHooks.push(dt => {
    if (!st.state || st.isSpectator) return;
    if ((listT += dt) > 1.5) { listT = 0; views = app.scenes.tokens?.() || []; }
    if ((acc += dt) < 0.25) return;
    const step = acc; acc = 0;
    const c = cfg();
    const now = performance.now();
    slipRoll += step;
    const rollNow = slipRoll >= 1; if (rollNow) slipRoll = 0;
    for (const v of views) {
      const e = v.e;
      const s = v._md;
      if (!e || !s || e.vehicleId || e.mountId || !v.root?.visible && !st.isGM) continue;
      const p = v.displayPos;
      // velocidade (para correr/respingar)
      if (!s.last) s.last = [p.x, p.z];
      const sp = Math.hypot(p.x - s.last[0], p.z - s.last[1]) / step;
      s.last[0] = p.x; s.last[1] = p.z;
      const mine = st.ownsEntityStrict?.(e) && !st.isGM;
      const host = st.isGM && st.isAutomationHost && !playerOnline(e);
      const full = mine || (st.isGM && st.ownsEntityStrict?.(e));
      s.s = c.mud ? mudUnder(v, full) : 0;
      const running = (e.gait === 'run' || sp > 3.3) && sp > 1.2;
      s.run = running ? 1 : 0;
      if (!(mine || host) || !s.s || app.scenes.isDead?.(e) && !isLying(e)) continue;
      const lying = isLying(e) || (app.actions?.isTripping?.(e.id) ?? false);
      const moving = sp > 0.3;
      if (!moving && !lying) continue;
      // escorregar correndo no barro (o tombo do pacote B; todos veem) → corpo inteiro sujo
      if (running && rollNow && s.s >= 0.6 && !lying && Math.random() < (c.mudSlip / 100) * Math.min(1.3, s.s)) {
        app.actions?.trip?.(e.id);
        sent.set(e.id, now);
        app.socket.request('fw.mud', { sceneId: st.viewSceneId, tokenId: e.id, k: 'fall', s: +s.s.toFixed(2), dt: 1 }).catch(() => { });
        continue;
      }
      const last = sent.get(e.id) || 0;
      if (now - last < 900) continue;
      const dtr = Math.min(2.5, (now - last) / 1000);
      sent.set(e.id, now);
      stats.reports++;
      app.socket.request('fw.mud', { sceneId: st.viewSceneId, tokenId: e.id, k: lying ? 'lie' : running ? 'run' : 'walk', s: +s.s.toFixed(2), dt: +dtr.toFixed(2) }).catch(() => { });
    }
  });
  return { mudUnder, ensure, stateOf, stats };
}
