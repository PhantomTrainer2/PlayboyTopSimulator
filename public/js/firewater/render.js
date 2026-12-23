// V5 (pacote Q2) — visual da água, dos bombeiros e do barro (cliente). Tudo criado UMA vez e aquecido na instalação:
//   - partículas: usa o emissor do banheiro (pacote Q1, 1 THREE.Points com cor por partícula, anel de 1800) para os fios
//     das torneiras, jorro do hidrante, jato da mangueira (arco balístico até onde cai + respingos), água jogada,
//     enchendo, respingos de barro — nada de luzes, sem alocação por quadro, só perto da câmera;
//   - mangueiras: até 10 tubos (geometria dinâmica de 30 segmentos × 6 lados, posições reescritas só quando as pontas
//     mexem) da fonte (carretel do caminhão / saída do hidrante) até a mão de quem segura, deitadas no chão no meio;
//     ligação caminhão ↔ hidrante e mangueira largada no hidrante também;
//   - barro no chão: 1 InstancedMesh de manchas (disco + textura de barro molhado) espalhadas por ruído determinístico
//     (iguais em todos os clientes) sobre terra/grama perto da câmera quando o chão está molhado; opacidade por uniform.
import * as THREE from 'three';
import { logLimited } from '../core/util.js';
import { isTap, isHydrant, isFireTruck, isPipe, isLoose, hydrantLeak, TAP_SPOUT, hoseStart, sourcePoint, propPoint, jetEnds, jetTrace, fwCfg, HYD, MUD_SURF, mudHash, wetFade, wetRadius, WET_MAX } from './model.js';
import { buildPipe } from './pipe.js'; // V9 (3.2d): registra 'pack:hydrant-pipe'
import { SURF_U } from '../engine/groundCover.js';
import { noPointShadow } from '../engine/optimize.js';

const MAX_HOSE = 10, SEG = 30, RAD = 6, MAX_MUD = 260;
export const COL = {
  water: new THREE.Color('#c4def2'), foam: new THREE.Color('#eef6ff'), mud: new THREE.Color('#5a3d22'), mudWet: new THREE.Color('#6e4c2b'),
};

function mudTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 11;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blob = (x, y, r, wob, n = 40) => {
    g.beginPath();
    const ph = R() * 6;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = r * (1 + wob * (0.5 * Math.sin(a * 3 + ph) + 0.3 * Math.sin(a * 5 + ph * 2) + 0.2 * Math.sin(a * 9 + ph)));
      k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  };
  g.filter = 'blur(6px)';
  g.fillStyle = 'rgba(84,58,34,0.95)';
  blob(128, 128, 88, 0.22);
  for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = 60 + R() * 40; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 10 + R() * 20, 0.3, 18); }
  g.filter = 'blur(2px)';
  // água parada mais escura no miolo e marcas (pegadas/torrões)
  g.fillStyle = 'rgba(46,32,20,0.55)'; blob(120, 136, 46, 0.35);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,92,60' : '40,28,16'},${0.25 + R() * 0.3})`; const a = R() * 6.28, d = R() * 80; g.beginPath(); g.arc(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + R() * 5, 0, 6.28); g.fill(); }
  g.filter = 'none';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function installFwRender(app) {
  const st = app.store, scene = app.engine.scene;
  const cfg = () => fwCfg(st.state?.settings);
  const emit = (...a) => app.bathroom?.render?.emit?.(...a);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const camPos = new THREE.Vector3();
  const near = (x, y, z, d = 30) => (camPos.x - x) ** 2 + (camPos.y - y) ** 2 + (camPos.z - z) ** 2 < d * d;

  // ---------------------------------------------------------------- mangueiras (tubos dinâmicos)
  const hoseMat = new THREE.MeshStandardMaterial({ color: '#b02a1f', roughness: 0.72, metalness: 0.02 });
  const hoses = [];
  const ringN = RAD + 1;
  for (let i = 0; i < MAX_HOSE; i++) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array((SEG + 1) * ringN * 3), nor = new Float32Array((SEG + 1) * ringN * 3);
    const idx = [];
    for (let s = 0; s < SEG; s++) for (let r = 0; r < RAD; r++) { const a = s * ringN + r, b = a + ringN; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.Mesh(g, hoseMat);
    m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.raycast = () => { };
    Object.assign(m.userData, { noPick: true, noCover: true });
    scene.add(m);
    hoses.push({ m, key: '', sig: '' });
  }
  // jato: tubo translúcido que engrossa e balança (mesma parábola das gotas), até 4 perto da câmera
  const jetMat = new THREE.MeshStandardMaterial({ color: '#d6ebff', emissive: '#1d3346', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false });
  jetMat.userData.noWeather = true;
  const jets = [];
  for (let i = 0; i < 4; i++) {
    const src = hoses[0].m.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.attributes.position.array.length), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(src.attributes.normal.array.length), 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(src.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const m = new THREE.Mesh(g, jetMat);
    m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.raycast = () => { }; m.renderOrder = 5;
    Object.assign(m.userData, { noPick: true, noCover: true, noAO: true });
    scene.add(m);
    jets.push({ m });
  }
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const pts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3());
  /** Curva: sai da fonte, deita no chão, sobe até a mão (com uma barriga para o lado proporcional à folga). */
  function hoseCurve(a, ga, b, gb, slack) {
    const dx = b.x - a.x, dz = b.z - a.z, D = Math.max(0.01, Math.hypot(dx, dz));
    const px = -dz / D, pz = dx / D;
    const sag = Math.min(2.2, slack * 0.12 + D * 0.05);
    const t0 = Math.min(0.35, 0.7 / D), t1 = Math.min(0.35, 0.9 / D);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const w = Math.sin(Math.PI * t) * sag * (0.8 + 0.2 * Math.sin(t * 9.4));
      const gy = ga + (gb - ga) * t + 0.045;
      let y = gy;
      if (t < t0) { const k = t / t0; y = a.y + (gy - a.y) * (k * k * (3 - 2 * k)); }
      else if (t > 1 - t1) { const k = (t - (1 - t1)) / t1; y = gy + (b.y - gy) * (k * k * (3 - 2 * k)); }
      pts[i].set(a.x + dx * t + px * w, y, a.z + dz * t + pz * w);
    }
  }
  function writeTube(H, r = 0.035, rf = null) {
    const pos = H.m.geometry.attributes.position.array, nor = H.m.geometry.attributes.normal.array;
    for (let i = 0; i <= SEG; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(SEG, i + 1)];
      _t.subVectors(p1, p0).normalize();
      _n.crossVectors(_t, UP); if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0); _n.normalize();
      _bn.crossVectors(_n, _t).normalize();
      const rr = rf ? rf(i / SEG) : r;
      for (let k = 0; k <= RAD; k++) {
        const ang = (k / RAD) * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
        const o = (i * ringN + k) * 3;
        const nx = _n.x * c + _bn.x * s, ny = _n.y * c + _bn.y * s, nz = _n.z * c + _bn.z * s;
        pos[o] = pts[i].x + nx * rr; pos[o + 1] = pts[i].y + ny * rr; pos[o + 2] = pts[i].z + nz * rr;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      }
    }
    H.m.geometry.attributes.position.needsUpdate = true;
    H.m.geometry.attributes.normal.needsUpdate = true;
  }
  const handOf = (v, e, out) => {
    const f = Number(e.facing) || 0, h = Math.min(2.2, Math.max(0.8, Number(e.collider?.height) || 1.7));
    return out.set(v.displayPos.x + Math.cos(f) * 0.32, v.displayPos.y + h * 0.58, v.displayPos.z + Math.sin(f) * 0.32);
  };
  /** Lista de mangueiras a desenhar: [{ key, a:[x,y,z], ga, b:THREE.Vector3|[x,y,z], gb, len }] */
  const want = [];
  function syncHoses() {
    want.length = 0;
    const ents = st.scene?.entities || {};
    const c = cfg();
    for (const e of tokens) {
      const nz = e.nozzle, src = nz && ents[nz.src];
      if (!src || nz.cannon) continue; // V8 (B2): o canhão do teto é encanado no caminhão (sem tubo até a mão)
      const v = app.scenes.view(e.id);
      if (!v?.root?.visible) continue;
      want.push({ key: 'n' + e.id, src, a: hoseStart(src), ga: src.position[1], tok: e, view: v, len: c.hoseLen });
    }
    for (const e of trucks) {
      const hyd = e.ftruck?.link && ents[e.ftruck.link];
      if (hyd) want.push({ key: 'l' + e.id, a: sourcePoint(e), ga: e.position[1], b: sourcePoint(hyd), gb: hyd.position[1], len: c.linkLen });
    }
    for (const e of hydrants) {
      if (!e.hydrant?.hose || tokens.some(t => t.nozzle?.src === e.id)) continue;
      // mangueira acoplada largada: 3 m deitada à frente da saída
      want.push({ key: 'h' + e.id, a: sourcePoint(e), ga: e.position[1], b: propPoint(e, 0.6, 0.06, 3.0), gb: e.position[1], len: 4 });
    }
    let i = 0;
    for (const w of want) {
      if (i >= MAX_HOSE) break;
      const H = hoses[i++];
      _a.set(w.a[0], w.a[1], w.a[2]);
      if (w.view) handOf(w.view, w.tok, _b); else _b.set(w.b[0], w.b[1], w.b[2]);
      const gb = w.view ? w.view.displayPos.y : w.gb;
      const sig = `${w.key}|${_a.x.toFixed(2)},${_a.z.toFixed(2)}|${_b.x.toFixed(2)},${_b.y.toFixed(2)},${_b.z.toFixed(2)}`;
      if (H.sig !== sig) {
        H.sig = sig;
        hoseCurve(_a, w.ga, _b, gb, Math.max(0, w.len - _a.distanceTo(_b)));
        writeTube(H, w.key[0] === 'l' ? 0.05 : 0.035);
      }
      H.m.visible = true;
    }
    for (; i < MAX_HOSE; i++) if (hoses[i].m.visible) { hoses[i].m.visible = false; hoses[i].sig = ''; }
  }

  // ---------------------------------------------------------------- lista de objetos da cena (refeita só quando muda)
  let tokens = [], trucks = [], hydrants = [], taps = [], hosedToks = [];
  const scan = () => {
    tokens = []; trucks = []; hydrants = []; taps = []; hosedToks = [];
    for (const e of Object.values(st.scene?.entities || {})) {
      if (e.kind === 'token') { if (e.nozzle) tokens.push(e); if (e.hosed) hosedToks.push(e); }
      else if (e.kind === 'prop') { if (isTap(e)) taps.push(e); else if (isHydrant(e)) hydrants.push(e); else if (isFireTruck(e)) trucks.push(e); }
    }
  };
  const FIELDS = /^(nozzle|tap|hydrant|ftruck|wreck|position|rotation|scale)/;
  st.on('load', scan); st.on('view.scene', scan);
  st.on('entity.created', (sid, e) => { if (sid === st.viewSceneId && e && (e.kind === 'token' ? e.nozzle : (isTap(e) || isHydrant(e) || isFireTruck(e)))) scan(); });
  st.on('entity.deleted', sid => { if (sid === st.viewSceneId) scan(); });
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || !e || !ch) return;
    const keys = Object.keys(ch);
    // V8 (B2): a mira livre (nozzle.dir, ~8×/s) não refaz a lista; derrubado pelo jato (hosed) sim
    if (e.kind === 'token') { if (keys.some(k => (k.startsWith('nozzle') && k !== 'nozzle.dir') || k === 'hosed') || (e.nozzle && !tokens.includes(e)) || (e.hosed && !hosedToks.includes(e))) scan(); return; }
    if (e.kind === 'prop' && (isTap(e) || isHydrant(e) || isFireTruck(e)) && keys.some(k => FIELDS.test(k))) scan();
  });

  // ---------------------------------------------------------------- V9 (3.2d): hidrante quebrado mostra o cano rasgado
  // O cano é filho da RAIZ da vista (o conteúdo é o corpo arrancado, que fica escondido). Vale com ou sem o destruction/fire.js
  // esconder o corpo (app.firewater.ownsLook).
  const stubs = new Map(); // id do hidrante → { v, pipe, ready, hid, instOff }
  function dropStub(id, S) {
    stubs.delete(id);
    S.pipe.removeFromParent();
    if (S.hid) S.hid.visible = true;
    delete S.v.pickables; // volta o do protótipo (só o conteúdo)
    S.v._instOff = S.instOff;
  }
  function syncStubs() {
    for (const [id, S] of stubs) {
      const e = st.scene?.entities?.[id];
      if (!e?.wreck || isLoose(e) || app.scenes.view(id) !== S.v) dropStub(id, S);
    }
    for (const e of hydrants) {
      if (!e.wreck || isLoose(e) || isPipe(e)) continue;
      let S = stubs.get(e.id);
      if (!S) {
        const v = app.scenes.view(e.id); // o aquecimento da cena pode atrasar a vista: tenta de novo no próximo quadro
        if (!v?.root || !v.content) continue;
        const pipe = buildPipe();
        pipe.userData.part = true; pipe.visible = false;
        v.root.add(pipe);
        v.root.updateMatrixWorld(true);
        stubs.set(e.id, S = { v, pipe, ready: false, hid: null, instOff: !!v._instOff });
        v._instOff = true; // fora do agrupamento por instâncias (o corpo escondido continuaria desenhado pelo grupo)
        // o corpo escondido não é clicável: sem o cano na lista o mestre não abre o menu do hidrante quebrado (como em mods/leaks.js)
        Object.defineProperty(v, 'pickables', { configurable: true, get: () => [v.content, pipe].filter(Boolean) });
        const show = () => { if (stubs.get(e.id) === S) { pipe.visible = true; S.ready = true; } };
        Promise.resolve(app.scenes.warmObject?.(pipe)).then(show, show);
      }
      if (S.ready && S.v.content?.visible) { S.v.content.visible = false; S.hid = S.v.content; }
    }
  }
  /** De onde a água sai: a raiz da vista (acompanha o arrasto do mestre); sem vista, a posição gravada. */
  const _he = { position: [0, 0, 0], rotation: [0, 0, 0], scale: null };
  function hydrantBase(e) {
    const r = app.scenes.view(e.id)?.root;
    if (!r) return e;
    _he.position[0] = r.position.x; _he.position[1] = r.position.y; _he.position[2] = r.position.z;
    _he.rotation[1] = r.rotation.y; _he.scale = e.scale;
    return _he;
  }

  // ---------------------------------------------------------------- jatos e partículas contínuas
  const _j = { from: [0, 0, 0], to: [0, 0, 0], d: 0 };
  const _je = { position: [0, 0, 0], facing: 0, collider: null, nozzle: null };
  const streams = []; // curtos: enchendo, jogando { from, to, until, rate, col, T }
  const later = [];   // respingos atrasados { at, p, n, col }
  let emitT = 0;
  function arc(from, to, n, T, col, spread = 0.06, size = 1.2) {
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], g = 9.8;
    for (let i = 0; i < n; i++) {
      const tt = T * rnd(0.88, 1.12);
      const vx = dx / tt, vz = dz / tt, vy = (dy + 0.5 * g * tt * tt) / tt;
      emit(from[0] + rnd(-0.02, 0.02), from[1] + rnd(-0.02, 0.02), from[2] + rnd(-0.02, 0.02), vx * rnd(0.96, 1.04) + rnd(-spread, spread), vy * rnd(0.97, 1.03), vz * rnd(0.96, 1.04) + rnd(-spread, spread), to[1] + 0.01, col, size, tt + 0.25);
    }
  }
  function splash(p, n, col, up = 2.4, out = 1.2, size = 1.1) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = rnd(0.2, out); emit(p[0], p[1] + 0.03, p[2], Math.cos(a) * sp, rnd(0.6, up), Math.sin(a) * sp, p[1] - 0.02, col, size, 1); }
  }
  // ---- V8 (B2): estado por jato (direção suavizada, candidatos a parede perto, peças do canhão)
  const localDir = new Map(); // tokenId → { yaw, pitch } (ui.js: prévia imediata de quem mira)
  const jstate = new Map();
  const _se = { position: [0, 0, 0], rotation: [0, 0, 0], scale: null };
  const wrapA = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
  function jetStateOf(id) {
    let s = jstate.get(id);
    if (!s) jstate.set(id, s = { dir: null, nz: { aim: null, dir: null, cannon: false }, cand: [], candAt: -1e9, cx: 1e9, cz: 1e9, yawG: null, gun: null, gunOwner: null, splT: 0 });
    return s;
  }
  function smoothDir(e, nz, JS, step) {
    const loc = localDir.get(e.id);
    const tgt = nz.aim ? null : (loc || nz.dir);
    if (!tgt || !Number.isFinite(tgt.yaw)) JS.dir = null;
    else if (!JS.dir) JS.dir = { yaw: tgt.yaw, pitch: tgt.pitch };
    else { const k = loc ? 1 : Math.min(1, step * 12); JS.dir.yaw = wrapA(JS.dir.yaw + wrapA(tgt.yaw - JS.dir.yaw) * k); JS.dir.pitch += (tgt.pitch - JS.dir.pitch) * k; }
    JS.nz.aim = nz.aim || null; JS.nz.dir = JS.dir; JS.nz.cannon = !!nz.cannon;
  }
  /** Gira o canhão do teto: cabeça (yaw, relativo ao caminhão) e cano (pitch). */
  function aimBarrel(JS, sv, yaw, pitch) {
    if (JS.gunOwner !== sv) { JS.gunOwner = sv; JS.yawG = sv.root.getObjectByName('ftCannon'); JS.gun = sv.root.getObjectByName('ftCannonGun'); }
    if (!JS.yawG || !JS.gun) return;
    const ly = Math.PI / 2 - yaw - sv.root.rotation.y, lp = -pitch;
    if (Math.abs(wrapA(JS.yawG.rotation.y - ly)) > 0.002 || Math.abs(JS.gun.rotation.x - lp) > 0.002) { JS.yawG.rotation.y = ly; JS.gun.rotation.x = lp; JS.yawG.updateMatrixWorld(true); }
  }
  let structs = [], structAt = -1e9;
  /** Paredes/portas/janelas perto do jato (5×/s ou quando a origem anda), para o jetTrace de cada quadro olhar poucos candidatos. */
  function candsFor(JS, J, ents, c, now) {
    if (now - JS.candAt < 250 && Math.hypot(J.from[0] - JS.cx, J.from[2] - JS.cz) < 2.5) return;
    if (now - structAt > 1000) { structs = Object.values(ents).filter(o => (o.kind === 'wall' || o.kind === 'door' || o.kind === 'window') && o.a && o.b); structAt = now; }
    JS.candAt = now; JS.cx = J.from[0]; JS.cz = J.from[2];
    const r = c.jetRange + 3, x0 = J.from[0] - r, x1 = J.from[0] + r, z0 = J.from[2] - r, z1 = J.from[2] + r;
    JS.cand.length = 0;
    for (const o of structs) {
      if (Math.max(o.a[0], o.b[0]) < x0 || Math.min(o.a[0], o.b[0]) > x1 || Math.max(o.a[1], o.b[1]) < z0 || Math.min(o.a[1], o.b[1]) > z1) continue;
      JS.cand.push(o);
    }
  }
  function frame(dt) {
    emitT += dt;
    if (emitT < 1 / 60) return;
    const step = emitT; emitT = 0;
    app.engine.camera?.getWorldPosition?.(camPos);
    const c = cfg();
    // torneiras abertas: fio d'água do bico até a cuba
    for (const e of taps) {
      if (!e.tap?.on) continue;
      const s = TAP_SPOUT[String(e.primitive || '').replace(/^pack:/, '')];
      if (!s) continue;
      const p = propPoint(e, s[0], s[1], s[2]);
      if (!near(p[0], p[1], p[2], 22)) continue;
      const floor = e.position[1] + s[3] * (Array.isArray(e.scale) ? e.scale[1] || 1 : 1);
      const n = Math.round(step * 80);
      for (let i = 0; i < n; i++) emit(p[0] + rnd(-0.008, 0.008), p[1] - 0.01, p[2] + rnd(-0.008, 0.008), rnd(-0.03, 0.03), rnd(-0.7, -0.4), rnd(-0.03, 0.03), floor, COL.water, 0.55, 0.8);
      if (Math.random() < step * 6) splash([p[0], floor, p[2]], 2, COL.foam, 0.6, 0.25, 0.6);
    }
    // hidrantes: quebrado = coluna para cima; registro aberto = jorro para o lado da saída
    for (const e of hydrants) {
      const k = hydrantLeak(e);
      if (!k) continue;
      const b = hydrantBase(e), floor = b.position[1] + 0.02;
      if (!near(b.position[0], b.position[1], b.position[2], 45)) continue;
      if (k === 'broken') {
        const p = propPoint(b, ...HYD.stub); // V9 (3.2d): a coluna sai da boca do cano
        const n = Math.round(step * 240);
        for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, sp = rnd(0.1, 1.0); emit(p[0] + rnd(-0.05, 0.05), p[1], p[2] + rnd(-0.05, 0.05), Math.cos(a) * sp, rnd(6, 8.5), Math.sin(a) * sp, floor, COL.water, rnd(1.1, 1.9), 2.4); }
      } else {
        const p = propPoint(b, ...HYD.outlet), q = propPoint(b, 0, HYD.outlet[1] + 1.2, HYD.outlet[2] + 5);
        const vx = (q[0] - p[0]) * 1.2, vy = 1.4, vz = (q[2] - p[2]) * 1.2;
        const n = Math.round(step * 200);
        for (let i = 0; i < n; i++) emit(p[0], p[1], p[2], vx * rnd(0.85, 1.1) + rnd(-0.3, 0.3), vy * rnd(0.6, 1.4), vz * rnd(0.85, 1.1) + rnd(-0.3, 0.3), floor, COL.water, rnd(1, 1.7), 1.6);
      }
    }
    // jatos das mangueiras: tubo d'água + gotas soltas + respingos onde cai
    // V8 (B2): a direção vem da mira livre (nozzle.dir; quem mira vê a prévia local sem esperar o servidor) e o arco é o balístico de jetEnds
    let nj = 0;
    const tNow = performance.now() / 1000;
    const ents = st.scene?.entities;
    for (const e of tokens) {
      const nz = e.nozzle;
      const v = app.scenes.view(e.id);
      if (!v?.root?.visible) continue;
      const JS = jetStateOf(e.id);
      smoothDir(e, nz, JS, step);
      let src = null;
      if (nz.cannon) {
        const sv = ents?.[nz.src] && app.scenes.view(nz.src);
        const se = ents?.[nz.src];
        if (!se || !sv?.root) continue;
        _se.position[0] = sv.root.position.x; _se.position[1] = sv.root.position.y; _se.position[2] = sv.root.position.z;
        _se.rotation[1] = sv.root.rotation.y; _se.scale = se.scale;
        src = _se;
        aimBarrel(JS, sv, JS.dir ? JS.dir.yaw : Math.PI / 2 - sv.root.rotation.y, JS.dir ? JS.dir.pitch : 0.45);
      }
      if (!nz.on) continue;
      _je.position[0] = v.displayPos.x; _je.position[1] = v.displayPos.y; _je.position[2] = v.displayPos.z;
      _je.facing = e.facing; _je.collider = e.collider; _je.nozzle = JS.nz;
      const J = jetEnds(_je, c, _j, src);
      if (!near(J.from[0], J.from[1], J.from[2], 70)) continue;
      if (ents) { candsFor(JS, J, ents, c, performance.now()); jetTrace(J, ents, JS.cand); } // parede/porta/janela fechada para o jato
      const T = J.T;
      if (nj < jets.length) {
        const apex = 9.8 * T * T / 8, w = Math.sin(tNow * 23) * 0.03;
        for (let i = 0; i <= SEG; i++) {
          const t = i / SEG;
          pts[i].set(J.from[0] + (J.to[0] - J.from[0]) * t + w * t, J.from[1] + (J.to[1] - J.from[1]) * t + apex * 4 * t * (1 - t), J.from[2] + (J.to[2] - J.from[2]) * t - w * t);
        }
        const H = jets[nj++];
        writeTube(H, 0, t => 0.022 + 0.1 * t * Math.sqrt(t) + 0.012 * Math.sin(tNow * 31 + t * 17) * t);
        H.m.visible = true;
      }
      arc(J.from, J.to, Math.round(step * 300), T, COL.water, 0.32, 2.0);
      if (Math.random() < step * 16) splash(J.to, 7, COL.foam, 2.8, 1.8, 2.0);
      // respingo da poça/chão (app.water.splash: gotas + ondas), ~3×/s só onde o jato cai no chão e perto da câmera
      if (!J.wall && (JS.splT = (JS.splT || 0) + step) > 0.33 && near(J.to[0], J.to[1], J.to[2], 40)) { JS.splT = 0; try { app.water?.splash?.([J.to[0], J.ground + 0.01, J.to[2]], { strength: 0.8, silent: true }); } catch { } }
    }
    for (let i = nj; i < jets.length; i++) if (jets[i].m.visible) jets[i].m.visible = false;
    // curtos (enchendo / jogando)
    const now = performance.now();
    for (let i = streams.length - 1; i >= 0; i--) {
      const s = streams[i];
      if (now > s.until) { streams.splice(i, 1); continue; }
      arc(s.from, s.to, Math.round(step * s.rate), s.T, s.col, 0.04, s.size || 0.9);
    }
    for (let i = later.length - 1; i >= 0; i--) { const l = later[i]; if (now < l.at) continue; later.splice(i, 1); splash(l.p, l.n, l.col, l.up || 2.2, l.out || 1.3, l.size || 1.2); }
  }

  // ---------------------------------------------------------------- barro no chão (manchas)
  const mudTex = mudTexture();
  const mudMat = new THREE.MeshStandardMaterial({ map: mudTex, transparent: true, depthWrite: false, roughness: 0.32, metalness: 0.05, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mudMat.userData.noWeather = true;
  const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const patches = new THREE.InstancedMesh(disc, mudMat, MAX_MUD);
  patches.count = 0; patches.frustumCulled = false; patches.raycast = () => { }; patches.renderOrder = 1; patches.receiveShadow = true;
  Object.assign(patches.userData, { noPick: true, noCover: true });
  patches.visible = false;
  scene.add(patches);
  const patchList = []; // [{ x, z, r }] para saber se o token está dentro
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  let center = null, lastLevel = -1, lastScene = null;
  const CELL = 3, HALF = 33;
  /** Superfície do chão "do mapa" (sem raio): camada do terreno ou chão padrão. */
  function groundKind(x, z) {
    const tv = app.scenes.viewsOf?.('terrain')?.[0];
    if (tv?.surfaceTypeAt) { const s = tv.surfaceTypeAt(x, z); if (s) return { s, y: tv.surfaceHeightAt?.(x, z) ?? 0 }; }
    const g = st.scene?.environment?.groundSurface;
    return { s: g || null, y: 0 };
  }
  /** Quanto o chão virou barro (0..1): chuva há algum tempo (chão molhado). */
  function mudLevel() {
    const c = cfg();
    if (!c.mud) return 0;
    const w = app.groundCover?.wetAmount || 0;
    return w <= c.mudWet ? 0 : Math.min(1, (w - c.mudWet) / Math.max(0.05, 0.9 - c.mudWet));
  }
  function rebuildPatches(cx, cz, level) {
    patchList.length = 0;
    let n = 0;
    const i0 = Math.floor((cx - HALF) / CELL), i1 = Math.floor((cx + HALF) / CELL), j0 = Math.floor((cz - HALF) / CELL), j1 = Math.floor((cz + HALF) / CELL);
    const waters = app.scenes.viewsOf?.('water') || [];
    for (let i = i0; i <= i1 && n < MAX_MUD; i++) for (let j = j0; j <= j1 && n < MAX_MUD; j++) {
      const h = mudHash(i, j);
      if (h > 0.3) continue;
      const x = (i + mudHash(i + 71, j)) * CELL, z = (j + mudHash(i, j + 53)) * CELL;
      const g = groundKind(x, z);
      const k = MUD_SURF[g.s] || 0;
      if (k < 0.5 || (g.s === 'grass' && h > 0.18)) continue;
      if (waters.some(v => v.containsPoint?.(x, g.y + 0.1, z))) continue;
      const r = (0.7 + mudHash(i + 13, j + 29) * 1.5) * (g.s === 'grass' ? 0.75 : 1);
      _q.setFromAxisAngle(UP, mudHash(i + 3, j + 7) * 6.28);
      _m.compose(_v.set(x, g.y + 0.025, z), _q, _s.set(r, 1, r * (0.7 + 0.3 * mudHash(i + 5, j + 1))));
      patches.setMatrixAt(n++, _m);
      patchList.push({ x, z, r: r * 0.85, y: g.y });
    }
    patches.count = n;
    patches.instanceMatrix.needsUpdate = true;
    void level;
  }
  let patchT = 0;
  function updatePatches(dt) {
    if ((patchT += dt) < 0.5) return;
    patchT = 0;
    const level = mudLevel();
    if (level <= 0) { if (patches.visible) { patches.visible = false; patchList.length = 0; center = null; } lastLevel = 0; return; }
    app.engine.camera?.getWorldPosition?.(camPos);
    const sid = st.viewSceneId;
    if (!center || sid !== lastScene || Math.hypot(camPos.x - center[0], camPos.z - center[1]) > 9 || lastLevel <= 0) {
      center = [camPos.x, camPos.z]; lastScene = sid;
      rebuildPatches(camPos.x, camPos.z, level);
    }
    lastLevel = level;
    mudMat.opacity = 0.25 + 0.65 * level;
    patches.visible = patches.count > 0;
  }
  /** Está numa mancha de barro? (0 = não; 1 = no meio) */
  function inPatch(x, z) {
    for (const p of patchList) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r) return 1 - d / p.r * 0.5; }
    return 0;
  }
  const refreshPatches = () => { center = null; };
  app.scenes?.on?.('loaded', refreshPatches);

  // ---------------------------------------------------------------- V8 (B2): molhado local (pontos do jato) + poças brilhantes + tremor de quem o jato derrubou
  // scene.fwWet = até 16 { x, y, z, r, t (ms do servidor), g } — mensagem 'fw.wet' do servidor. Os valores vão para o uniform array
  // SURF_U.uVttWetSpots (já no shader desde o carregamento: nunca recompila); o chão ganha uma poça brilhante (malha do pool abaixo).
  app.socket?.on?.('fw.wet', m => { const sc = st.state?.scenes?.[m.sceneId]; if (sc) sc.fwWet = Array.isArray(m.spots) ? m.spots : []; wetT = 1; });
  let pool = null, wetT = 0;
  const gyCache = new Map();
  const groundY = s => {
    const k = s.x + '|' + s.z;
    let y = gyCache.get(k);
    if (y === undefined) { try { y = app.scenes.surfaceHeightAt?.(s.x, s.z, s.y + 1.2); } catch { y = undefined; } if (!Number.isFinite(y) || Math.abs(y - s.y) > 1.5) y = s.y; gyCache.set(k, y); if (gyCache.size > 200) gyCache.delete(gyCache.keys().next().value); }
    return y;
  };
  /** 16 poças (Mesh + material da poça do mestre, compilado e aquecido junto com a água) criadas UMA vez, invisíveis. */
  async function makePool() {
    const pud = app.water?.puddles, mat = pud?.manualMat?.(), geo = pud?.mesh?.geometry;
    if (!mat || !geo) return false;
    const list = [];
    for (let i = 0; i < WET_MAX; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.frustumCulled = false; m.renderOrder = 2; m.receiveShadow = true; m.raycast = () => { };
      m.position.set(0, -9999, 0);
      Object.assign(m.userData, { noPick: true, noCover: true, isPuddle: true, isWater: true, noMerge: true, key: '' });
      try { noPointShadow(m); } catch { }
      scene.add(m);
      list.push(m);
    }
    list[0].visible = true;
    try { await app.scenes.warmObject?.(list[0]); } catch { }
    list[0].visible = false;
    pool = list;
    return true;
  }
  let poolTry = 0;
  const tryPool = () => { if (pool || poolTry++ > 20) return; makePool().then(ok => { if (!ok) setTimeout(tryPool, 1500); }).catch(() => setTimeout(tryPool, 1500)); };
  setTimeout(tryPool, 4200);
  function wetFrame(dt) {
    // tremor: só a posição visual da raiz (displayPos não muda → nada de passos nem de "andar")
    for (const t of hosedToks) {
      const v = app.scenes.view(t.id);
      if (!v?.root || v.dragging) continue;
      v.root.position.x += (Math.random() - 0.5) * 0.06; v.root.position.z += (Math.random() - 0.5) * 0.06; v.root.position.y += Math.random() * 0.02;
    }
    if ((wetT += dt) < 0.12) return;
    wetT = 0;
    const arr = st.scene?.fwWet, U = SURF_U.uVttWetSpots.value, c = cfg();
    const now = app.socket?.serverNow?.() ?? Date.now();
    let n = 0, p = 0;
    if (Array.isArray(arr)) for (const s of arr) {
      if (n >= WET_MAX) break;
      const f = wetFade(s, now, c), r = wetRadius(s, f);
      if (r < 0.08) continue;
      U[n].set(s.x, s.y, s.z, r); n++;
      if (s.g && pool && p < pool.length) {
        const m = pool[p++], pr = r * 0.5, gy = groundY(s);
        const key = s.x + '|' + s.z + '|' + pr.toFixed(2);
        if (m.userData.key !== key) {
          m.userData.key = key;
          m.position.set(s.x, gy + 0.012, s.z); m.scale.set(pr * 1.1, 1, pr * 1.1);
          m.updateMatrixWorld(true);
        }
        m.visible = pr > 0.18;
      }
    }
    for (let i = p; pool && i < pool.length; i++) if (pool[i].visible) pool[i].visible = false;
    SURF_U.uVttWetSpotN.value = n;
  }

  // ---------------------------------------------------------------- por quadro
  app.frameHooks.push(dt => {
    if (!st.state) return;
    try { syncStubs(); syncHoses(); frame(dt); updatePatches(dt); wetFrame(dt); } catch (err) { logLimited('warn', '[bombeiros] quadro', err); }
  });

  // pré-compilação (§4): mangueira e manchas nascem invisíveis — aquecidas antes de aparecer
  setTimeout(async () => {
    const H = hoses[0];
    _a.set(0, -9998, 0); _b.set(1, -9998, 1);
    hoseCurve(_a, -9998, _b, -9998, 0); writeTube(H);
    H.m.visible = true; patches.count = 1; patches.setMatrixAt(0, _m.makeTranslation(0, -9999, 0)); patches.visible = true;
    writeTube(jets[0], 0.03); jets[0].m.visible = true;
    for (const o of [H.m, jets[0].m, patches]) { try { await app.scenes.warmObject?.(o); } catch { } }
    H.m.visible = false; H.sig = ''; jets[0].m.visible = false; patches.count = 0; patches.visible = false; center = null;
    // V9 (3.2d): cano quebrado (hidrante levado/arrancado no meio do jogo) já nasce com o programa pronto
    const wp = buildPipe();
    wp.position.set(0, -9999, 0); scene.add(wp); wp.updateMatrixWorld(true);
    try { await app.scenes.warmObject?.(wp); } catch { }
    scene.remove(wp);
  }, 3200);
  scan();

  return {
    get tokens() { return tokens; }, get taps() { return taps; }, get hydrants() { return hydrants; }, get trucks() { return trucks; },
    hoses, patches, mudLevel, inPatch, groundKind, splash, arc, emit, localDir,
    get hosed() { return hosedToks; },
    /** Efeito curto: fio do ponto a até b por ms (enchendo / água jogada). */
    stream(from, to, ms, { rate = 160, T = 0.35, col = COL.water, size } = {}) { streams.push({ from, to, until: performance.now() + ms, rate, T, col, size }); },
    later(ms, p, n, col = COL.foam, o = {}) { later.push({ at: performance.now() + ms, p, n, col, ...o }); },
    rescan: scan,
  };
}
