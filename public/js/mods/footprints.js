// V7 (Z, 2) — pegadas no chão. Um token que anda sobre neve, lama, areia, terra molhada ou uma poça de sangue deixa
// pegadas: decals leves (uma InstancedMesh de POOL instâncias, recicladas em anel), tintadas pela cor de cada chão.
// Sem shader novo: MeshBasicMaterial com mapa de alfa e cor por instância (1 programa), aquecido no carregamento.
// Gatilho: o evento 'token.step' do núcleo (o mesmo passo de 0,8 m do som). Chão: actions/footsteps.js (classify).
// Sangue: entradas da camada de decals (destruction/decals.js) dentro de 0,3 m. Some em `life` segundos (padrão 60 s),
// e as últimas 10 s encolhem. Liga/desliga e duração em Ajustes → 👣 Pegadas (vtt:footprints no localStorage).
// API (app.footprints): clear() · setEnabled(bool) · setLife(s) · state() · stamp(view, pos, kind) (para QA).
import * as THREE from 'three';
import { classify } from '../actions/footsteps.js';
import { DECAL } from '../destruction/rules.js';

export const POOL = 120;            // pegadas por cena (fixo; a mais velha é reciclada)
const FADE = 10;                    // s: últimos segundos encolhendo
const KEY = 'vtt:footprints';
const SIZE = [0.13, 0.27];          // m (largura, comprimento) de uma pegada
const TINT = {                       // cor multiplicada pela textura (branca)
  snow: [0.56, 0.66, 0.78, 0.5],
  mud: [0.23, 0.16, 0.10, 0.85],
  sand: [0.62, 0.50, 0.30, 0.6],
  wet: [0.30, 0.22, 0.15, 0.7],
  blood: [0.55, 0.03, 0.03, 0.85],
};
const NO_PRINT_POSES = new Set(['swim', 'sit', 'sit_floor', 'lie', 'sleep', 'dead', 'hidden', 'drive', 'ride']);

function loadCfg() {
  const d = { on: true, life: 60 };
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { ...d, ...s, life: clampLife(s.life ?? d.life) }; } catch { return d; }
}
const clampLife = v => Math.max(20, Math.min(120, Math.round(+v || 60)));
function saveCfg(c) { try { localStorage.setItem(KEY, JSON.stringify({ on: c.on, life: c.life })); } catch { /* sem armazenamento */ } }

/** Textura de uma pegada (dedos para +y, calcanhar para −y). Branca com alfa: a cor vem da instância. */
function footTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.ellipse(32, 66, 20, 34, 0, 0, Math.PI * 2); g.fill();      // planta
  g.beginPath(); g.ellipse(32, 104, 14, 13, 0, 0, Math.PI * 2); g.fill();     // calcanhar
  for (const [x, y, r] of [[18, 24, 4.5], [27, 17, 5], [37, 17, 4.8], [46, 22, 4], [52, 31, 3.4]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Material e malha de uma vez: um programa só (MeshBasic + mapa + cor de instância + transparente). */
function makeMesh() {
  const geo = new THREE.PlaneGeometry(SIZE[0], SIZE[1]); // plano em XY (dedos em +y); a instância o deita e gira
  const mat = new THREE.MeshBasicMaterial({ map: footTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const m = new THREE.InstancedMesh(geo, mat, POOL);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.frustumCulled = false;
  m.renderOrder = 2;
  m.raycast = () => { };
  m.userData.noAO = true;
  m.name = 'pegadas';
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < POOL; i++) m.setColorAt(i, white);
  m.instanceColor.needsUpdate = true;
  return m;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();
const _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0);

/** Sangue sob o ponto: entradas da camada de decals (posição x, z) dentro de 0,3 m. */
function bloodAt(app, x, z) {
  const views = app.scenes.viewsOf?.('decals') || [];
  for (const v of views) {
    for (const d of v.entries || []) {
      const t = d[5];
      if (t !== DECAL.POOL && t !== DECAL.SPLAT && t !== DECAL.DROPS && t !== DECAL.SMEAR) continue;
      if (Math.hypot(d[0] - x, d[2] - z) < 0.3) return true;
    }
  }
  return false;
}

/** Tipo da pegada para o ponto, ou null (chão seco, água, interior sem sangue). */
function kindAt(app, view, pos) {
  if (bloodAt(app, pos[0], pos[2])) return 'blood';
  const c = classify(app, view, pos);
  if (c.wading) return null;
  if (c.surface === 'snow') return 'snow';
  if (c.surface === 'mud' || c.puddle > 0.15) return 'mud';
  if (c.surface === 'sand') return 'sand';
  if ((c.surface === 'dirt' || c.surface === 'grass' || c.surface === 'gravel') && c.ground > 0.35) return 'wet';
  return null;
}

export function install(app) {
  const cfg = loadCfg();
  const mesh = makeMesh();
  app.engine.scene.add(mesh);
  const items = Array.from({ length: POOL }, () => ({ t0: -1, x: 0, z: 0, yaw: 0, kind: '' }));
  const views = new WeakMap();   // view → { x, z, foot, hx, hz }
  let head = 0, dirty = false, lastTick = 0;
  const now = () => performance.now() / 1000;

  const put = (i, it, scale) => {
    if (!it || it.t0 < 0 || scale <= 0) { mesh.setMatrixAt(i, ZERO); return; }
    _p.set(it.x, it.y, it.z);
    _q.setFromAxisAngle(_ay, it.yaw); _qx.setFromAxisAngle(_ax, -Math.PI / 2); _q.multiply(_qx);
    _s.set(scale, scale, 1);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
  };
  const hideAll = () => { for (let i = 0; i < POOL; i++) { items[i].t0 = -1; mesh.setMatrixAt(i, ZERO); } mesh.instanceMatrix.needsUpdate = true; head = 0; };

  /** Põe uma pegada. pos = [x, y, z] do chão; (hx, hz) = direção do passo (normalizada); side = ±1 (pé). */
  function stamp(view, pos, kind, { hx = 0, hz = 0, side = 1 } = {}) {
    if (!kind) return false;
    const l = Math.hypot(hx, hz) || 1, ux = hx / l, uz = hz / l;
    const lx = -uz, lz = ux; // lateral: o pé esquerdo/direito sai para os lados da linha de passo
    const off = 0.1 * side;
    const it = items[head];
    it.t0 = now(); it.kind = kind;
    it.x = pos[0] + lx * off; it.y = (pos[1] || 0) + 0.025; it.z = pos[2] + lz * off;
    it.yaw = Math.atan2(-ux, -uz); // dedos (+y do plano) para a direção do passo
    mesh.setColorAt(head, _c.setRGB(...TINT[kind].slice(0, 3)));
    mesh.instanceColor.needsUpdate = true;
    put(head, it, 1);
    head = (head + 1) % POOL;
    dirty = true;
    return true;
  }

  function onStep(view, pos) {
    if (!cfg.on || !view || view.e?.kind !== 'token' || !pos) return;
    const e = view.e;
    if (view.hovering || view.fall || e.vehicleId || e.mountId || e.climbing || NO_PRINT_POSES.has(e.pose || '')) return;
    const cam = app.engine.camera.position;
    if ((pos[0] - cam.x) ** 2 + (pos[2] - cam.z) ** 2 > 45 * 45) return; // longe da câmera ninguém vê
    const kind = kindAt(app, view, pos);
    let S = views.get(view);
    if (!S) { S = { x: pos[0], z: pos[2], foot: false, hx: 0, hz: 0 }; views.set(view, S); }
    // direção do passo: do passo anterior para este (ou a frente do token na primeira pegada)
    let hx = pos[0] - S.x, hz = pos[2] - S.z;
    if (Math.hypot(hx, hz) < 0.2 || Math.hypot(hx, hz) > 2.5) { const f = e.facing || 0; hx = -Math.sin(f); hz = Math.cos(f); }
    S.foot = !S.foot;
    S.x = pos[0]; S.z = pos[2];
    stamp(view, pos, kind, { hx, hz, side: S.foot ? 1 : -1 });
  }

  function tick() {
    const t = now();
    if (t - lastTick < 0.1 && !dirty) return;
    lastTick = t;
    let changed = dirty; dirty = false;
    for (let i = 0; i < POOL; i++) {
      const it = items[i];
      if (it.t0 < 0) continue;
      const age = t - it.t0;
      if (age >= cfg.life) { it.t0 = -1; mesh.setMatrixAt(i, ZERO); changed = true; continue; }
      if (age > cfg.life - FADE) { put(i, it, Math.max(0.01, (cfg.life - age) / FADE)); changed = true; }
    }
    if (changed) mesh.instanceMatrix.needsUpdate = true;
  }

  // o núcleo dispara 'token.step' a cada passo (0,8 m); cada pegada usa o próprio ponto do passo
  app.scenes.on('token.step', ({ view, position }) => onStep(view, position));
  // V8 (P5): com addWarmer o aquecimento da malha roda a cada carga E a cada troca de qualidade (programas por contagem de luzes);
  // sem ele, só no 'loaded' como antes. hideAll() continua em toda carga.
  app.scenes.on('loaded', () => { hideAll(); if (!app.scenes.addWarmer) warm(); });
  app.engine.onUpdate(() => tick(), 13);

  const warm = () => { try { app.scenes.warmObject?.(mesh); } catch { /* aquece depois */ } };
  setTimeout(warm, 1800);
  app.scenes.addWarmer?.('pegadas', () => app.scenes.warmObject(mesh));

  app.footprints = {
    clear: hideAll,
    setEnabled(v) { cfg.on = !!v; saveCfg(cfg); if (!cfg.on) hideAll(); },
    setLife(s) { cfg.life = clampLife(s); saveCfg(cfg); },
    state: () => {
      const kinds = {};
      for (const it of items) if (it.t0 >= 0) kinds[it.kind] = (kinds[it.kind] || 0) + 1;
      return { on: cfg.on, life: cfg.life, pool: POOL, live: items.filter(it => it.t0 >= 0).length, kinds, mesh: mesh.uuid };
    },
    stamp,
  };

  app.settingsSections?.push({
    title: '👣 Pegadas',
    render(el) {
      const mk = (tag, css, txt) => { const x = document.createElement(tag); if (css) x.style.cssText = css; if (txt) x.textContent = txt; return x; };
      const row = mk('label', 'display:flex;gap:8px;align-items:center;margin:4px 0');
      const cb = mk('input'); cb.type = 'checkbox'; cb.checked = cfg.on;
      cb.onchange = () => app.footprints.setEnabled(cb.checked);
      row.append(cb, mk('span', '', 'Pegadas na neve, lama, areia, terra molhada e poças de sangue'));
      const row2 = mk('label', 'display:flex;gap:8px;align-items:center;margin:4px 0');
      const life = mk('input'); life.type = 'range'; life.min = 20; life.max = 120; life.step = 5; life.value = cfg.life; life.style.flex = '1';
      const val = mk('span', 'flex:0 0 56px', `${cfg.life} s`);
      life.oninput = () => { app.footprints.setLife(+life.value); val.textContent = `${cfg.life} s`; };
      row2.append(mk('span', 'flex:0 0 140px', 'Somem depois de'), life, val);
      el.append(row, row2, mk('div', 'font-size:12px;opacity:.7;margin-top:6px', `Até ${POOL} pegadas por cena; as mais antigas são recicladas.`));
    },
  });
}
