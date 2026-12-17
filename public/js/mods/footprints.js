// V7 (Z, 2) — pegadas no chão. Um token que anda sobre neve, lama, areia, terra molhada ou uma poça de sangue deixa
// pegadas: decals leves (uma InstancedMesh de POOL instâncias, recicladas em anel), tintadas pela cor de cada chão.
// V9 (1.4e): material que RECEBE a luz da cena (MeshStandardMaterial fosco, sem emissive) com mapa de alfa, cor e opacidade por
// instância (atributo aAlpha) — 1 programa só, aquecido no carregamento (addWarmer 'pegadas'). Antes era MeshBasicMaterial: ignorava a
// luz e "brilhava" no escuro. Cada pegada some com fade suave de opacidade; a de sangue dura ~25 s e só deixa ~12 passos depois da poça.
// Gatilho: o evento 'token.step' do núcleo (o mesmo passo de 0,8 m do som). Chão: actions/footsteps.js (classify).
// Sangue: entradas da camada de decals (destruction/decals.js) dentro de 0,3 m; sair da poça leva sangue nos pés por até 12 passos
// (cada um mais fraco). Some em `life` segundos (padrão 60 s; sangue: 25 s), com fade de opacidade nos últimos segundos.
// V9 (1.4d): nada no ar — pulo, queda, flip, montado, voando, escalando — e o Y vem da superfície sob o pé (+ neve) + 0,015;
// em rampa a pegada inclina pela normal do chão (engine/footContact.js). Liga/desliga e duração em Ajustes → 👣 Pegadas (vtt:footprints no localStorage).
// API (app.footprints): clear() · setEnabled(bool) · setLife(s) · state() · stamp(view, pos, kind) (para QA).
import * as THREE from 'three';
import { classify } from '../actions/footsteps.js';
import { DECAL } from '../destruction/rules.js';
import { TRAIL_LIFE_MS } from '../destruction/decals.js';
import { footContact, isAirborne } from '../engine/footContact.js';
import { snowLift } from '../engine/groundCover.js';

export const POOL = 120;            // pegadas por cena (fixo; a mais velha é reciclada)
const FADE = 10;                    // s: últimos segundos com a opacidade caindo
export const BLOOD_LIFE = 25;       // V9 (1.4e): s — pegada de sangue some mais cedo que as outras
export const BLOOD_STEPS = 12;      // V9 (1.4e): passos com sangue nos pés depois de sair da poça (cada um mais fraco)
const BLOOD_FADE = 8;               // s: fade suave do sangue
const KEY = 'vtt:footprints';
const SIZE = [0.13, 0.27];          // m (largura, comprimento) de uma pegada
const TINT = {                       // cor (linear) multiplicada pela textura (branca); [r, g, b, opacidade base]
  snow: [0.56, 0.66, 0.78, 0.5],
  mud: [0.23, 0.16, 0.10, 0.85],
  sand: [0.62, 0.50, 0.30, 0.6],
  wet: [0.30, 0.22, 0.15, 0.7],
  blood: [0.17, 0.008, 0.008, 0.9],  // V9 (1.4e): vermelho-escuro (antes 0.55/0.03/0.03 sem luz = brilhava)
};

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

/** Material e malha de uma vez: um programa só (Standard fosco + mapa + cor e opacidade por instância + transparente). */
function makeMesh() {
  const geo = new THREE.PlaneGeometry(SIZE[0], SIZE[1]); // plano em XY (dedos em +y); a instância o deita e gira
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(POOL), 1); // V9 (1.4e): opacidade por pegada
  alpha.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', alpha);
  // V9 (1.4e): recebe a luz da cena; fosco/levemente úmido, sem emissive. Só o sangue é um pouco mais liso (roughness por instância seria outro programa)
  const mat = new THREE.MeshStandardMaterial({ map: footTexture(), color: 0xffffff, roughness: 0.62, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlpha; varying float vFpA;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFpA = aAlpha;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFpA;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vFpA;');
  };
  mat.customProgramCacheKey = () => 'vtt-footprints-2';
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
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _q = new THREE.Quaternion(), _qy = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color(), _n = new THREE.Vector3();
const _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0);

/**
 * Sangue sob o ponto: entradas da camada de decals (posição x, z) dentro de 0,3 m. V9: ignora mancha de parede (flag 1), de outro
 * andar (|Δy| > 1,2 m) e o rastro de quem anda ferido (flag 2) que já sumiu pelo fade (TRAIL_LIFE_MS, destruction/decals.js).
 */
function bloodAt(app, x, z, y) {
  const views = app.scenes.viewsOf?.('decals') || [];
  const t = app.socket?.serverNow?.() ?? Date.now();
  for (const v of views) {
    for (const d of v.entries || []) {
      const k = d[5];
      if (k !== DECAL.POOL && k !== DECAL.SPLAT && k !== DECAL.DROPS && k !== DECAL.SMEAR) continue;
      if (Math.hypot(d[0] - x, d[2] - z) >= 0.3) continue;
      if ((d[8] & 1) || Math.abs(d[1] - y) > 1.2) continue;
      if ((d[8] & 2) && t - d[6] > TRAIL_LIFE_MS) continue;
      return true;
    }
  }
  return false;
}

/**
 * Tipo da pegada para o ponto, ou null (chão seco, água, interior sem sangue). V9 (1.4e): `S` é o estado do token — pisar na poça
 * carrega sangue por BLOOD_STEPS passos (cada um mais fraco); água lava. Devolve também a força (0..1) em `S.k`.
 */
function kindAt(app, view, pos, S) {
  const c = classify(app, view, pos);
  if (c.wading) { S.blood = 0; return null; }
  if (bloodAt(app, pos[0], pos[2], pos[1] || 0)) { S.blood = BLOOD_STEPS; S.k = 1; return 'blood'; }
  if (S.blood > 0) { S.k = 0.25 + 0.65 * (S.blood / BLOOD_STEPS); S.blood--; return 'blood'; }
  S.k = 1;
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
  const items = Array.from({ length: POOL }, () => ({ t0: -1, x: 0, y: 0, by: 0, z: 0, yaw: 0, kind: '', k: 1, life: 60, nx: 0, ny: 1, nz: 0 }));
  const views = new WeakMap();   // view → { x, z, foot, hx, hz, blood, k }
  const alphaAttr = mesh.geometry.getAttribute('aAlpha');
  let snowSeen = false;          // havia neve na última varredura (as pegadas sobem/descem com ela)
  let snowT = 0;
  let head = 0, dirty = false, lastTick = 0;
  const now = () => performance.now() / 1000;

  /** V9 (1.4e): `alpha` = opacidade 0..1 (força × fade); a escala não encolhe mais. Inclina pela normal do chão (V9 1.4d). */
  const put = (i, it, alpha) => {
    if (!it || it.t0 < 0 || alpha <= 0.004) { mesh.setMatrixAt(i, ZERO); alphaAttr.setX(i, 0); return; }
    _p.set(it.x, it.y, it.z);
    _q.setFromAxisAngle(_ay, it.yaw); _qx.setFromAxisAngle(_ax, -Math.PI / 2); _q.multiply(_qx);
    if (it.ny < 0.9995) { _qt.setFromUnitVectors(_ay, _n.set(it.nx, it.ny, it.nz)); _q.premultiply(_qt); }
    _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(i, _m);
    alphaAttr.setX(i, alpha);
  };
  const hideAll = () => { for (let i = 0; i < POOL; i++) { items[i].t0 = -1; mesh.setMatrixAt(i, ZERO); alphaAttr.setX(i, 0); } mesh.instanceMatrix.needsUpdate = true; alphaAttr.needsUpdate = true; head = 0; };
  /** Opacidade atual de uma pegada: força × base do tipo × fade suave nos últimos segundos de vida. */
  const alphaOf = (it, age) => {
    const fade = it.kind === 'blood' ? BLOOD_FADE : FADE;
    const left = it.life - age;
    const t = left >= fade ? 1 : Math.max(0, left / fade);
    return it.k * TINT[it.kind][3] * t * t * (3 - 2 * t);
  };

  /**
   * Põe uma pegada. pos = [x, y, z] do chão; (hx, hz) = direção do passo (normalizada); side = ±1 (pé).
   * V9: `strength` 0..1 (sangue que vai secando nos passos); `normal` = [nx, ny, nz] do chão (inclina em rampa);
   * `surfaceY` = superfície sob a pegada SEM neve (a neve é somada a cada varredura: a pegada acompanha a neve que sobe/derrete).
   */
  function stamp(view, pos, kind, { hx = 0, hz = 0, side = 1, strength = 1, normal = null, surfaceY = null } = {}) {
    if (!kind) return false;
    const l = Math.hypot(hx, hz) || 1, ux = hx / l, uz = hz / l;
    const lx = -uz, lz = ux; // lateral: o pé esquerdo/direito sai para os lados da linha de passo
    const off = 0.1 * side;
    const it = items[head];
    it.t0 = now(); it.kind = kind; it.k = Math.max(0.05, Math.min(1, strength));
    it.life = kind === 'blood' ? Math.min(BLOOD_LIFE, cfg.life) : cfg.life;
    it.x = pos[0] + lx * off; it.z = pos[2] + lz * off;
    it.by = surfaceY ?? (pos[1] || 0);                    // superfície (sem neve)
    it.y = (pos[1] || 0) + 0.015;                          // pos[1] = superfície + neve (quem chama já somou)
    it.nx = normal ? normal[0] : 0; it.ny = normal ? normal[1] : 1; it.nz = normal ? normal[2] : 0;
    it.yaw = Math.atan2(-ux, -uz); // dedos (+y do plano) para a direção do passo
    mesh.setColorAt(head, _c.setRGB(...TINT[kind].slice(0, 3)));
    mesh.instanceColor.needsUpdate = true;
    put(head, it, alphaOf(it, 0));
    alphaAttr.needsUpdate = true;
    head = (head + 1) % POOL;
    dirty = true;
    return true;
  }

  function onStep(view, pos) {
    if (!cfg.on || !view || view.e?.kind !== 'token' || !pos) return;
    const e = view.e;
    // V9 (1.4d): pulo, queda, flip, montado, voando, escalando, nadando, sentado... não deixam pegada (e não consomem o sangue carregado)
    if (isAirborne(app, view)) return;
    const cam = app.engine.camera.position;
    if ((pos[0] - cam.x) ** 2 + (pos[2] - cam.z) ** 2 > 45 * 45) return; // longe da câmera ninguém vê
    let S = views.get(view);
    if (!S) { S = { x: pos[0], z: pos[2], foot: false, hx: 0, hz: 0, blood: 0, k: 1 }; views.set(view, S); }
    // contato do pé: superfície sob o pé (+ neve) + 0,015 e normal do chão; pé mais de 25 cm acima da superfície = no ar, sem pegada
    const ct = footContact(app, view, pos[0], pos[1] || 0, pos[2]);
    if (!ct) return;
    const surfY = ct.by; // superfície sem neve
    const normal = ct.ny < 0.9995 ? [ct.nx, ct.ny, ct.nz] : null;
    const kind = kindAt(app, view, pos, S);
    // direção do passo: do passo anterior para este (ou a frente do token na primeira pegada)
    let hx = pos[0] - S.x, hz = pos[2] - S.z;
    if (Math.hypot(hx, hz) < 0.2 || Math.hypot(hx, hz) > 2.5) { const f = e.facing || 0; hx = -Math.sin(f); hz = Math.cos(f); }
    S.foot = !S.foot;
    S.x = pos[0]; S.z = pos[2];
    stamp(view, [pos[0], ct.y - 0.015, pos[2]], kind, { hx, hz, side: S.foot ? 1 : -1, strength: S.k, normal, surfaceY: surfY });
  }

  function tick() {
    const t = now();
    if (t - lastTick < 0.1 && !dirty) return;
    const dtk = t - lastTick;
    lastTick = t;
    let changed = dirty; dirty = false;
    // V9 (1.4c/1.4d): com neve (ou logo depois dela sumir) a pegada acompanha a altura da neve (acumula, derrete, rastro que reenche)
    const gc = app.groundCover, snowNow = !!gc && gc.snowAmount > 0.01;
    let resnow = false;
    if (snowNow || snowSeen) { snowT += dtk; if (snowT > 0.5) { snowT = 0; resnow = true; snowSeen = snowNow; } }
    for (let i = 0; i < POOL; i++) {
      const it = items[i];
      if (it.t0 < 0) continue;
      const age = t - it.t0;
      if (age >= it.life) { it.t0 = -1; mesh.setMatrixAt(i, ZERO); alphaAttr.setX(i, 0); changed = true; continue; }
      if (resnow) it.y = it.by + snowLift(it.x, it.z, it.by, 0) + 0.015;
      if (resnow || age > it.life - (it.kind === 'blood' ? BLOOD_FADE : FADE)) { put(i, it, alphaOf(it, age)); changed = true; }
    }
    if (changed) { mesh.instanceMatrix.needsUpdate = true; alphaAttr.needsUpdate = true; }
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
      return { on: cfg.on, life: cfg.life, bloodLife: BLOOD_LIFE, pool: POOL, live: items.filter(it => it.t0 >= 0).length, kinds, mesh: mesh.uuid };
    },
    stamp,
    /** V9 (QA): pegadas vivas com y, y da superfície, opacidade atual, força e tipo. */
    dump: () => items.map((it, i) => ({ it, i })).filter(o => o.it.t0 >= 0 && TINT[o.it.kind]).map(({ it, i }) => ({ i, kind: it.kind, x: +it.x.toFixed(3), y: +it.y.toFixed(4), by: +it.by.toFixed(4), z: +it.z.toFixed(3), k: +it.k.toFixed(2), a: +alphaOf(it, now() - it.t0).toFixed(3), age: +(now() - it.t0).toFixed(2), life: it.life, ny: +it.ny.toFixed(3) })).filter(o => o.age >= 0),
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
