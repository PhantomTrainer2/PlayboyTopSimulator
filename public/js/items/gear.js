// Equipamento visível (pacote I): lanterna (SpotLight por token, criada UMA vez e registrada no orçamento de
// luzes; a do MEU token projeta sombra; cone visível aditivo barato; falha conforme a durabilidade e enfraquece
// com a bateria) e óculos de visão noturna (efeito de tela só para o dono: app.screenFx 'nightvision' do pacote F,
// com reserva própria na gradação). Também o efeito de tela da embriaguez do MEU token (app.screenFx 'drunk').
import * as THREE from 'three';
import { chargeNow } from '../inventory/model.js';
import { playItemSound } from './sounds.js';
import { handAnchor } from '../engine/handAnchor.js';
import { flashlightHand, armedOf } from '../characters/aimPose.js';

// V7 (1): o facho sai da LANTERNA (objeto 3D na mão pintada / na borda da silhueta / no osso da mão; presa no cano da
// arma longa). Antes saía de um ponto fixo a 0,76 × altura do TOKEN — no boneco (quadro = 1,25 × o corpo) isso é a
// altura da CABEÇA. Cabeça/peito: medidos pelo CORPO. Mirando/olhando (mods/aim.js), aponta para onde o token mira.
// [altura (fração do corpo), à frente (m)] quando não há mão a seguir
const MOUNT = { hand_r: [0.5, 0.2], hand_l: [0.5, 0.2], head: [0.95, 0.1], chest: [0.74, 0.16], weapon: [0.6, 0.3] };
const TILT = { hand_r: 0.16, hand_l: 0.16, head: 0.22, chest: 0.12, weapon: 0.06 }; // inclinação para baixo (rad)

// lanterna 3D (geometria/materiais compartilhados; a lente tem material próprio por token: só a cor muda)
let _flashGeo = null, _bodyMat = null, _lensShared = null;
function flashParts() {
  if (_flashGeo) return _flashGeo;
  const body = new THREE.CylinderGeometry(0.016, 0.019, 0.15, 12); body.rotateX(Math.PI / 2); body.translate(0, 0, 0.015);
  const head = new THREE.CylinderGeometry(0.028, 0.02, 0.05, 14); head.rotateX(Math.PI / 2); head.translate(0, 0, 0.113);
  const lens = new THREE.CircleGeometry(0.024, 16); lens.translate(0, 0, 0.1385);
  // V7 (1): mesmo tipo de material padrão dos props (sem metalness/roughness/emissive próprios): reaproveita os programas
  // de shader que o motor já compila — a 1ª lanterna acesa não compila nada no meio do jogo
  _bodyMat = new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.7, metalness: 0 }); // = createMaterial('standard')
  _flashGeo = { body, head, lens };
  return _flashGeo;
}
function makeFlashObject() {
  const P = flashParts();
  const g = new THREE.Group();
  g.name = 'lanterna-3d';
  _lensShared ||= new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.7, metalness: 0 }); const lensMat = _lensShared; // um material para todas; acesa = cor por uniform
  const parts = [new THREE.Mesh(P.body, _bodyMat), new THREE.Mesh(P.head, _bodyMat), new THREE.Mesh(P.lens, lensMat)];
  for (const m of parts) { m.castShadow = false; m.receiveShadow = false; m.userData.noPick = true; g.add(m); }
  g.userData.noPick = true;
  g.userData.lensMat = lensMat;
  g.userData.sharedLens = true;
  g.visible = false;
  return g;
}
const BASE_CD = 90; // candela com alcance 14 m

const coneVS = /* glsl */`
varying float vAlong; varying vec3 vN; varying vec3 vV;
void main() {
  vAlong = 1.0 - uv.y;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const coneFS = /* glsl */`
uniform vec3 uColor; uniform float uI;
varying float vAlong; varying vec3 vN; varying vec3 vV;
void main() {
  // tudo limitado: pow() de negativo dá NaN e o bloom espalha o NaN pela tela inteira (tela preta)
  float along = clamp(vAlong, 0.0, 1.0);
  float lenN = max(length(vN), 1e-4), lenV = max(length(vV), 1e-4);
  float edge = clamp(abs(dot(vN / lenN, vV / lenV)), 0.0, 1.0);
  float a = uI * pow(max(1.0 - along, 0.0), 1.6) * smoothstep(0.0, 0.08, along) * pow(edge, 1.4) * 0.13;
  gl_FragColor = vec4(max(uColor * clamp(a, 0.0, 4.0), vec3(0.0)), 1.0);
}`;

export function installGear(app) {
  const st = app.store;
  const root = new THREE.Group(); // luzes: grupo sempre visível (nunca escondido por AO/visão)
  root.name = 'vtt-item-lights';
  const fxRoot = new THREE.Group(); // cones: fora do AO e do pré-passe de profundidade
  fxRoot.name = 'vtt-item-cones';
  fxRoot.userData.noAO = true;
  fxRoot.userData.noDepth = true;
  const objRoot = new THREE.Group(); // V7 (1): lanternas 3D nas mãos
  objRoot.name = 'vtt-item-flashlights';
  app.engine.scene.add(root, fxRoot, objRoot);
  // pré-aquece a lanterna 3D (mesmos materiais de todas): a 1ª lanterna equipada não compila nada no meio do jogo
  // V7 (1): uma lanterna "de aquecimento" fica sempre visível e minúscula na cena: o motor compila os programas dela
  // no carregamento (o 1º quadro), não na 1ª vez que alguém acende uma lanterna no meio do jogo
  const warmDummy = makeFlashObject();
  warmDummy.visible = true; warmDummy.scale.setScalar(1e-4); warmDummy.position.set(0, -500, 0);
  warmDummy.userData.warm = true; warmDummy.traverse(m => { m.frustumCulled = false; });
  objRoot.add(warmDummy);
  const coneGeo = new THREE.ConeGeometry(1, 1, 20, 1, true);
  coneGeo.translate(0, -0.5, 0);
  coneGeo.rotateX(-Math.PI / 2); // ponta na origem, base em +Z
  // V7 (S2): o cone do facho também nasce pré-compilado (mesmos parâmetros do material de cada lanterna: o programa
  // é compartilhado pela chave de cache; cada lanterna continua com o seu material e os seus uniforms)
  const coneMat = () => { const m = new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uI: { value: 0 } }, vertexShader: coneVS, fragmentShader: coneFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false }); m.forceSinglePass = true; return m; };
  const warmCone = new THREE.Mesh(coneGeo, coneMat());
  warmCone.visible = true; warmCone.scale.setScalar(1e-4); warmCone.position.set(0, -500, 0); warmCone.frustumCulled = false;
  warmCone.renderOrder = 5; warmCone.userData.warm = true;
  fxRoot.add(warmCone);
  const rigs = new Map(); // tokenId → rig
  const gearIds = new Set();
  const _o = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3();

  const isMine = e => !!e && st.ownsEntityStrict?.(e);
  function rigFor(id) {
    let r = rigs.get(id);
    if (r) return r;
    const e = st.entity(id);
    const light = new THREE.SpotLight(0xffffff, 0, 14, 0.45, 0.5, 1.4);
    light.name = 'lanterna:' + id;
    light.userData.reveals = true;            // clareia a névoa de guerra (visionLights)
    light.userData.baseIntensity = 0;
    light.userData.wantsShadow = isMine(e);   // só a do meu token projeta sombra (orçamento do núcleo)
    light.shadow.mapSize.set(512, 512);
    light.shadow.bias = -0.0008;
    light.shadow.normalBias = 0.03;
    light.shadow.camera.near = 0.15;
    light.shadow.camera.far = 30;
    const target = new THREE.Object3D();
    light.target = target;
    root.add(light, target);
    const mat = coneMat();
    const cone = new THREE.Mesh(coneGeo, mat);
    cone.frustumCulled = false;
    cone.visible = false;
    cone.renderOrder = 5;
    fxRoot.add(cone);
    const obj = makeFlashObject();
    objRoot.add(obj);
    // V7 (1): a lanterna 3D nasce invisível; pré-compila (visível só durante o aquecimento) antes de acender
    obj.visible = false;
    r = { id, light, target, cone, mat, obj, anchor: { pos: new THREE.Vector3(), grip: new THREE.Vector3(), bone: new THREE.Vector3(), rig: false }, wk: null, armed: null, lensK: '', color: '', range: 0, angle: 0, flickEnd: 0, flickNext: 0, flickLevel: 1, out: 0, lastOn: null };
    rigs.set(id, r);
    app.scenes.ctx?.registerLight?.(light);
    return r;
  }
  function dropRig(id) {
    const r = rigs.get(id);
    if (!r) return;
    app.scenes.ctx?.unregisterLight?.(r.light);
    root.remove(r.light, r.target);
    r.light.dispose?.();
    fxRoot.remove(r.cone);
    r.mat.dispose();
    objRoot.remove(r.obj);
    rigs.delete(id);
  }

  // quem tem equipamento (evita varrer a cena a cada quadro)
  const scan = () => {
    gearIds.clear();
    for (const e of Object.values(st.scene?.entities || {})) if (e.kind === 'token' && (e.gear?.flashlight || e.gear?.nvg || e.drunk)) gearIds.add(e.id);
    for (const id of [...rigs.keys()]) { if (!st.entity(id)) dropRig(id); else gearIds.add(id); } // a luz fica criada (só apaga)
  };
  st.on('load', scan);
  st.on('view.scene', scan);
  app.scenes.on?.('loaded', () => { for (const id of [...rigs.keys()]) dropRig(id); scan(); }); // o núcleo limpa o conjunto de luzes
  st.on('entity.created', (sid, e) => { if (e?.kind === 'token' && (e.gear || e.drunk)) gearIds.add(e.id); });
  st.on('entity.deleted', (sid, ids) => { for (const id of ids || []) { gearIds.delete(id); dropRig(id); } });
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || e?.kind !== 'token' || !ch) return;
    if (!Object.keys(ch).some(k => k.startsWith('gear') || k === 'drunk')) return;
    if (e.gear?.flashlight || e.gear?.nvg || e.drunk) gearIds.add(e.id);
  });

  // ---------------------------------------------------------------- por quadro
  let nvgOn = false, nvgNoise = -1, drunkS = 0, lastNow = 0;
  app.frameHooks.push((dt, t) => {
    const now = app.socket.serverNow();
    lastNow = now;
    let myNvg = null, myDrunk = 0;
    for (const id of gearIds) {
      const e = st.entity(id);
      if (!e) { gearIds.delete(id); continue; }
      const mine = isMine(e) || app.cameras?.followTarget?.e?.id === id;
      if (mine && e.gear?.nvg?.on) myNvg = e.gear.nvg;
      if (mine && e.drunk > myDrunk) myDrunk = e.drunk;
      const g = e.gear?.flashlight;
      if (!g) {
        // desequipou: a luz continua registrada (crie uma vez, apague pela intensidade — sem recompilar shaders)
        const r0 = rigs.get(id);
        if (r0 && (r0.light.intensity || r0.cone.visible || r0.obj.visible)) { r0.light.intensity = 0; r0.light.userData.baseIntensity = 0; r0.cone.visible = false; r0.obj.visible = false; }
        if (!r0 && !e.gear?.nvg && !e.drunk) gearIds.delete(id);
        continue;
      }
      const v = app.scenes.view(id);
      const r = rigFor(id);
      if (!v) { r.light.intensity = 0; r.cone.visible = false; r.obj.visible = false; continue; }
      const range = g.range || 14;
      placeFlash(v, e, g, r); // V7 (1): _o = de onde sai a luz, _d = para onde aponta
      _t.copy(_o).addScaledVector(_d, range);
      r.light.position.copy(_o);
      r.target.position.copy(_t);
      r.target.updateMatrixWorld();
      if (g.color !== r.color) { r.color = g.color; r.light.color.set(g.color || '#fff2d6'); r.mat.uniforms.uColor.value.set(g.color || '#fff2d6'); }
      const ang = Math.min(1.2, Math.max(0.15, g.angle || 0.45));
      if (range !== r.range || ang !== r.angle) { r.range = range; r.angle = ang; r.light.distance = range * 1.15; r.light.angle = ang; r.light.shadow.camera.far = range * 1.2; }
      // ligar/desligar: som para quem está perto (o servidor manda item.click; aqui só o estado)
      const on = !!g.on;
      // bateria: enfraquece no último quarto; falhas conforme durabilidade (1 = quase quebrando, 10 = nova)
      const c = on ? chargeNow(g, now) : 0;
      let k = on && c > 0 ? (c > 0.25 ? 1 : 0.3 + 0.7 * (c / 0.25)) : 0;
      if (k > 0) {
        const wear = (10 - Math.max(1, Math.min(10, g.durability ?? 10))) / 9; // 0 nova → 1 péssima
        const rate = wear * wear * 2.2 + (c < 0.1 ? 1.5 : 0); // falhas por segundo
        if (t >= r.flickEnd) {
          r.flickLevel = 1;
          if (!r.flickNext) r.flickNext = t + 0.5;
          if (t >= r.flickNext) {
            if (Math.random() < rate * 0.25) {
              const long = Math.random() < wear * 0.35;
              r.flickEnd = t + (long ? 0.25 + Math.random() * 0.9 : 0.04 + Math.random() * 0.12);
              r.flickLevel = long ? Math.random() * 0.05 : 0.05 + Math.random() * 0.35;
            }
            r.flickNext = t + 0.25;
          }
        }
        k *= r.flickLevel * (1 - wear * 0.12 * (0.5 + 0.5 * Math.sin(t * 37 + id.length)));
      }
      const I = BASE_CD * (range / 14) * (range / 14) * k;
      r.light.intensity = I;
      r.light.userData.baseIntensity = on && c > 0 ? BASE_CD : 0;
      const coneLen = range * 0.55;
      r.cone.position.copy(_o);
      r.cone.lookAt(_t);
      const rad = Math.tan(ang) * coneLen * 0.85;
      r.cone.scale.set(rad, rad, coneLen);
      r.mat.uniforms.uI.value = k;
      // V5 (1): com os fachos volumétricos ligados (Ajustes → Gráficos) o cone antigo some — o passe desenha o facho
      r.cone.visible = k > 0.01 && v.root.visible !== false && !app.engine.postfx?.beamsActive;
      // lente: acesa com a cor da luz (HDR → brilho), apagada cinza
      const lk = k > 0.05 ? (g.color || '#fff2d6') + (k > 0.6 ? 'h' : 'l') : 'off';
      if (lk !== r.lensK) { r.lensK = lk; const lm = r.obj.userData.lensMat; if (k > 0.05) lm.color.set(g.color || '#fff2d6').multiplyScalar(k > 0.6 ? 3.2 : 1.6); else lm.color.setHex(0x9aa4ae); }
    }
    applyNvg(myNvg, now);
    applyDrunk(myDrunk);
  });

  // ---------------------------------------------------------------- V7 (1): de onde sai e para onde aponta
  const _cam = new THREE.Vector3(), _w = new THREE.Vector3(), _ax = new THREE.Vector3(0, 0, 1), _qq = new THREE.Quaternion();
  function placeFlash(v, e, g, r) {
    // empunhadura atual (a lanterna muda de mão com arma na direita; arma longa: presa no cano)
    const eq = e.equipped;
    const wk = eq?.weaponId && eq.drawn !== false ? eq.weaponId : '';
    if (wk !== r.wk) { r.wk = wk; let def = null; try { def = wk ? app.arms?.resolve?.(wk) : null; } catch { def = null; } r.armed = armedOf(def); }
    const fh = flashlightHand(g.mount || 'hand_r', r.armed);
    const sz = Math.max(0.5, e.size?.[1] ?? 1.7), bodyH = v.custom ? sz / 1.25 : sz;
    const f = e.facing || 0, cf = Math.cos(f), sf = Math.sin(f);
    const p = v.displayPos;
    const m = MOUNT[g.mount] || MOUNT.hand_r;
    const tilt = TILT[g.mount] ?? 0.14;
    let showObj = false, aimDir = false;
    if (fh === 'R' || fh === 'L') {
      v.anim.updateWorldMatrix(true, false);
      app.engine.camera.getWorldPosition(_cam);
      // lado da TELA em que essa mão aparece (imagem comum: borda da silhueta daquele lado)
      const tcx = _cam.x - p.x, tcz = _cam.z - p.z;
      const rx = tcz, rz = -tcx; // direita da tela
      const hx = fh === 'R' ? -sf : sf, hz = fh === 'R' ? cf : -cf; // direita/esquerda do personagem
      const side = hx * rx + hz * rz >= 0 ? 1 : -1;
      const A = handAnchor(v, side, r.anchor, fh);
      if (A) _o.copy(A.pos).applyMatrix4(v.anim.matrixWorld);
      else { const s2 = fh === 'R' ? 1 : -1; _o.set(p.x + cf * 0.18 - sf * 0.2 * s2 * bodyH / 1.7, p.y + bodyH * m[0], p.z + sf * 0.18 + cf * 0.2 * s2 * bodyH / 1.7); }
      showObj = true;
    } else if (fh === 'W') {
      const it = app.arms?.attachments?.get?.(e.id);
      if (it?.holder?.parent) {
        app.arms.attachments.muzzleWorld(e.id, _o);
        _d.set(0, 0, 1).transformDirection(it.holder.matrixWorld);
        _o.addScaledVector(_d, -0.12); _o.y -= 0.035; // embaixo do cano
        aimDir = true; showObj = true;
      } else _o.set(p.x + cf * m[1], p.y + bodyH * m[0], p.z + sf * m[1]);
    } else _o.set(p.x + cf * m[1], p.y + bodyH * m[0], p.z + sf * m[1]); // cabeça / peito (medidos pelo corpo)
    // direção: mirando/olhando (lanterna na mão ou na cabeça acompanha; no peito e no cano, só mirando)
    const ad = app.aim?.dirOf?.(e.id, _o, _w, fh === 'C' || fh === 'W');
    if (ad) _d.copy(ad);
    else if (!aimDir) _d.set(cf * Math.cos(tilt), -Math.sin(tilt), sf * Math.cos(tilt));
    // objeto 3D: a palma segura o corpo da lanterna; a luz sai da lente
    const o = r.obj;
    o.visible = showObj && v.root.visible !== false;
    if (o.visible) {
      const sc = Math.max(0.6, Math.min(2.5, bodyH / 1.75)) * (fh === 'W' ? 0.85 : 1);
      o.position.copy(_o);
      o.quaternion.copy(_qq.setFromUnitVectors(_ax, _d));
      o.scale.setScalar(sc);
      o.updateMatrixWorld(true);
      _o.addScaledVector(_d, 0.15 * sc);
    }
  }

  // ---------------------------------------------------------------- visão noturna (só para o dono)
  let gradeWrap = null;
  function fallbackGrade(on) {
    const pf = app.engine.postfx;
    if (!pf?.setGrade) return;
    if (on && !gradeWrap) {
      const orig = pf.setGrade.bind(pf);
      gradeWrap = { orig };
      pf.setGrade = g => { gradeWrap.last = g; return orig({ ...(g || {}), filter: 'nightvision', exposure: (g?.exposure ?? 1) * 3.5 }); };
      pf.setGrade(pf._grade || {});
    } else if (!on && gradeWrap) {
      const { orig, last } = gradeWrap;
      gradeWrap = null;
      pf.setGrade = orig;
      orig(last ?? st.scene?.grade ?? {});
    }
  }
  function applyNvg(g, now) {
    const on = !!g;
    const noise = on ? Math.round((0.18 + (1 - chargeNow(g, now)) * 0.45) * 20) / 20 : 0;
    if (on === nvgOn && noise === nvgNoise) return;
    if (on !== nvgOn) playItemSound(app, on ? 'whine' : 'click', { volume: 0.5 }, on ? undefined : false);
    nvgOn = on; nvgNoise = noise;
    if (app.screenFx?.set) {
      if (on) app.screenFx.set('nightvision', { strength: 1, noise });
      else app.screenFx.clear?.('nightvision');
      fallbackGrade(false);
    } else fallbackGrade(on);
  }

  // ---------------------------------------------------------------- embriaguez (só para o dono)
  let cssBlur = 0;
  function applyDrunk(d) {
    const s = Math.round(Math.max(0, Math.min(1, d)) * 20) / 20;
    if (s === drunkS) return;
    drunkS = s;
    if (app.screenFx?.set) {
      if (s > 0.05) app.screenFx.set('drunk', { strength: s });
      else app.screenFx.clear?.('drunk');
      return;
    }
    // reserva: desfoque leve no canvas a partir de "alegrinho"
    const blur = s > 0.25 ? Math.round((s - 0.25) * 2.4 * 10) / 10 : 0;
    if (blur !== cssBlur) { cssBlur = blur; app.engine.canvas.style.filter = blur ? `blur(${blur}px) saturate(${1 + s * 0.4})` : ''; }
  }

  // ---------------------------------------------------------------- som de ligar/desligar (do servidor)
  app.registerFx('item.click', fxd => {
    const e = st.entity(fxd.id);
    const pos = e ? [e.position[0], e.position[1] + 1.2, e.position[2]] : undefined;
    playItemSound(app, 'click', { position: pos, volume: 0.7 }, !!fxd.on);
    if (fxd.dead && e && isMine(e)) app.toast(fxd.slot === 'nvg' ? '🥽 Bateria dos óculos acabou.' : '🔦 A bateria da lanterna acabou.', 'info');
  });

  return { rigs, gearIds, now: () => lastNow, dropRig };
}
