// V5 — pacote U (pedidos 63–65): bestiário de D&D e regras de raça.
//  - Mídia de token 'monster' ({ type:'monster', id }). V9 (3.3): os humanoides (art.doll) são bonecos 2.5D de verdade
//    (DollController: 8 direções pelo `facing`, parado respirando, andar, atacar, morrer; voadores pairam). Os quadros
//    pintados são divididos entre as cópias; cada token tem o próprio canvas.
//    Feras e amorfos (sem art.doll): billboard pintado UMA vez por tipo (worker) e compartilhado por todas as cópias;
//    vira para o lado em que anda, respira, voadores pairam.
//  - app.bestiary: spawn(id, { position, count, formation, spacing, disposition, rollHp }), spawnGroups(lista, …),
//    encounter(opts), texture(id), ready(id), thumb(id, alturaPx), warm(id). Só o mestre cria; cada monstro ganha a
//    própria ficha D&D no servidor (server/mods/dnd.js + fichas automáticas do pacote G).
//  - Arrastar um monstro do criador (aba 👹 Monstros) para o mapa; menu do chão "👹 Monstro aqui…".
//  - Ajustes (mestre): regra dos bônus de atributo das raças (clássica / flexível / 2024).
import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { createEntity } from '../shared/entities.js';
import { registerMediaType, litBillboard } from '../engine/entities/tokenView.js';
import { MONSTERS, monsterById } from '../dnd/monsters.js';
import { monsterTokenFields, formation, spaceOf, randomEncounter, encounterXp } from '../dnd/build.js';
import { artAspect, artFrame, paintMonster } from '../dnd/monsterArt.js';
import { ASI_RULES } from '../dnd/races.js';
import { dollRecipe } from '../dnd/look.js';
import { DollController, DOLL_POSES } from '../characters/dollMedia.js';
import { logLimited } from '../core/util.js';

export const MIME = 'application/x-vtt-monster';
const ART_H = 512;

// ---------------------------------------------------------------- texturas compartilhadas (uma por tipo)
const ART = new Map(); // id → { canvas, tex, ready: Promise, done }
export const ART_STATS = { worker: 0, main: 0, ms: 0 };
let worker = null, workerOk = true, reqN = 0;
const pending = new Map();
function getWorker() {
  if (!workerOk) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../dnd/artWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const p = pending.get(e.data?.key); if (!p) return; pending.delete(e.data.key); if (e.data.err) p.reject(new Error(e.data.err)); else p.resolve(e.data.bmp); };
    worker.onerror = e => { logLimited('warn', 'bestiário worker', e?.message || e); workerOk = false; for (const p of pending.values()) p.reject(new Error('worker')); pending.clear(); worker = null; };
  } catch (err) { workerOk = false; worker = null; logLimited('warn', 'bestiário worker', err); }
  return worker;
}
function paintIn(id, W, H) {
  const w = getWorker();
  if (!w) return Promise.reject(new Error('sem worker'));
  const key = 'k' + (++reqN);
  return new Promise((resolve, reject) => { pending.set(key, { resolve, reject }); w.postMessage({ key, id, W, H }); setTimeout(() => { if (pending.has(key)) { pending.delete(key); reject(new Error('tempo esgotado')); } }, 20000); });
}
/** Entrada de arte (canvas + textura) do monstro; pinta em segundo plano na 1ª vez. */
export function artFor(id) {
  let a = ART.get(id);
  if (a) return a;
  const m = monsterById(id) || MONSTERS[0];
  const H = ART_H, W = Math.round(H * artAspect(m));
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  a = { id: m.id, canvas, tex, aspect: W / H, done: false, fr: artFrame(m) }; // V8 (4.1a): fr = escala/folga do quadro do boneco (null nos demais)
  a.ready = (async () => {
    const ctx = canvas.getContext('2d');
    try {
      const bmp = await paintIn(m.id, W, H);
      ctx.clearRect(0, 0, W, H); ctx.drawImage(bmp, 0, 0); bmp.close?.();
      ART_STATS.worker++;
    } catch {
      // sem worker: pinta na thread principal quando ela estiver livre
      await new Promise(res => (window.requestIdleCallback ? requestIdleCallback(res, { timeout: 1500 }) : setTimeout(res, 50)));
      const t0 = performance.now();
      try { paintMonster(ctx, m, W, H); } catch (err) { logLimited('warn', 'bestiário arte', err); }
      ART_STATS.main++; ART_STATS.ms += performance.now() - t0;
    }
    tex.needsUpdate = true;
    a.done = true;
    return a;
  })();
  ART.set(id, a);
  return a;
}

/** Miniatura (canvas) para listas do criador. */
export function thumbCanvas(id, hPx = 72) {
  const a = artFor(id);
  const c = document.createElement('canvas');
  const W = Math.round(hPx * Math.min(1.7, a.aspect)), H = hPx;
  c.width = W; c.height = H;
  const draw = () => { const g = c.getContext('2d'); g.clearRect(0, 0, W, H); const s = Math.min(W / a.canvas.width, H / a.canvas.height); const dw = a.canvas.width * s, dh = a.canvas.height * s; g.drawImage(a.canvas, (W - dw) / 2, H - dh, dw, dh); };
  if (a.done) draw(); else a.ready.then(draw).catch(() => { });
  return c;
}

// ---------------------------------------------------------------- pré-aquecimento (mesmo material dos tokens)
const warmed = new Set();
async function warm(app, id) {
  if (warmed.has(id) || !app.scenes?.warmObject) return;
  const a = artFor(id);
  await a.ready;
  warmed.add(id);
  try {
    const mat = new THREE.MeshStandardMaterial({ map: a.tex, color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, transparent: false, alphaTest: 0.5, depthWrite: true, emissive: 0xffffff, emissiveIntensity: 0 });
    mat.emissiveMap = a.tex;
    litBillboard(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: a.tex, alphaTest: 0.5 });
    mesh.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: a.tex, alphaTest: 0.5 });
    await app.scenes.warmObject(mesh);
    mesh.geometry.dispose(); mat.dispose(); mesh.customDepthMaterial.dispose(); mesh.customDistanceMaterial.dispose();
  } catch (err) { logLimited('warn', 'bestiário aquecer', err); }
}

// ---------------------------------------------------------------- mídia sem boneco (feras, dragões, amorfos)
/** Textura do tipo (compartilhada), sem shader novo (mesmo material dos tokens de imagem). */
function legacyMonster(view, media) {
  const a = artFor(media.id);
  const m = monsterById(media.id);
  const st0 = { flip: 1, want: 1, phase: (view.e.id || '').length * 0.7 + Math.random() * 6, px: null, pz: null, float: !!m?.float };
  return {
    texture: a.tex,
    aspect: a.aspect,
    isMonster: true,
    tick: (v, dt, t, camera) => {
      const mesh = v.mesh;
      if (!mesh) return;
      const p = v.displayPos;
      if (st0.px !== null) {
        const dx = p.x - st0.px, dz = p.z - st0.pz;
        if (dx * dx + dz * dz > 1e-5) {
          // lado da tela para onde anda: componente na direita da câmera
          const e = camera.matrixWorld.elements;
          const right = dx * e[0] + dz * e[2];
          if (Math.abs(right) > 0.002) st0.want = right > 0 ? 1 : -1;
        }
      }
      st0.px = p.x; st0.pz = p.z;
      st0.flip += (st0.want - st0.flip) * Math.min(1, dt * 10);
      const f = Math.abs(st0.flip) < 0.08 ? Math.sign(st0.flip || 1) * 0.08 : st0.flip;
      const breath = 1 + Math.sin(t * 2.1 + st0.phase) * 0.012;
      // V8 (4.1a): monstro doll pintado no quadro da receita: o plano cresce por u/1,25 (mesma escala do corpo no mundo) e desce a folga dos pés
      const fr = a.fr, sc = fr ? fr.s : 1;
      mesh.scale.set(f * sc, breath * sc, sc);
      if (fr) mesh.position.y = -fr.g * (v.e.size?.[1] || 1.25);
      if (st0.float) mesh.position.y = 0.35 + Math.sin(t * 1.7 + st0.phase) * 0.06 - (fr ? fr.g * (v.e.size?.[1] || 1.25) : 0);
      // placa do nome do tamanho de um token comum (o núcleo escala pela largura do billboard: dragões ficavam enormes)
      if (v.plate) { const w = Math.min(1.3, Math.max(0.8, v.e.size?.[0] ?? 1)); if (v.plate.scale.x !== 2 * w) v.plate.scale.set(2 * w, 0.75 * w, 1); }
    },
    dispose() { /* textura compartilhada: fica no cache */ },
  };
}

// ---------------------------------------------------------------- criar na cena (mestre)
async function spawn(app, id, { position = null, count = 1, formation: kind = 'grade', spacing = null, disposition = 'hostile', rollHp = false, name = null, select = true } = {}) {
  const st = app.store;
  if (!st.isGM) throw new Error('Só o mestre cria monstros');
  const m = monsterById(id);
  if (!m) throw new Error('Monstro desconhecido');
  const n = Math.max(1, Math.min(300, Math.floor(count) || 1));
  const pos = position || app.cameras?.target?.toArray?.() || [0, 0, 0];
  const sp = spacing || Math.max(1.2, spaceOf(m.size));
  const offs = formation(n, kind, sp);
  await warm(app, id);
  const cam = app.engine?.camera?.getWorldPosition(new THREE.Vector3()); // V9 (3.3): o monstro nasce de frente para quem o criou
  const ents = offs.map(([dx, dz], i) => {
    const x = pos[0] + dx, z = pos[2] + dz;
    let y = pos[1];
    try { const sy = app.scenes.surfaceHeightAt?.(x, z, (pos[1] || 0) + 6); if (Number.isFinite(sy)) y = sy; } catch { }
    const f = monsterTokenFields(m, { position: [x, y, z], disposition, name: name || (n > 1 ? `${m.name} ${i + 1}` : m.name) });
    f.monster = { ...f.monster, rollHp: !!rollHp };
    if (cam) f.facing = Math.atan2(cam.z - z, cam.x - x);
    return createEntity('token', f);
  });
  // lotes: nenhum pedido gigante (cada monstro ganha a ficha no servidor)
  const ids = [];
  const BATCH = 10;
  for (let i = 0; i < ents.length; i += BATCH) {
    const r = await st.createEntities(ents.slice(i, i + BATCH));
    if (r?.ids) ids.push(...r.ids);
    if (i + BATCH < ents.length) await new Promise(res => requestAnimationFrame(() => setTimeout(res, 16)));
  }
  if (select && ids.length) app.interaction?.select?.(ids);
  return ids;
}
async function spawnGroups(app, list, opts = {}) {
  const pos = opts.position || app.cameras?.target?.toArray?.() || [0, 0, 0];
  const out = [];
  let x = 0;
  const widths = list.map(g => { const m = monsterById(g.id); return Math.ceil(Math.sqrt(g.count)) * Math.max(1.2, spaceOf(m?.size)); });
  const total = widths.reduce((a, b) => a + b, 0) + (list.length - 1) * 1.5;
  x = -total / 2;
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    const cx = x + widths[i] / 2;
    out.push(...await spawn(app, g.id, { ...opts, position: [pos[0] + cx, pos[1], pos[2]], count: g.count, select: false }));
    x += widths[i] + 1.5;
  }
  if (out.length) app.interaction?.select?.(out);
  return out;
}

export function install(app) {
  const st = app.store;
  app.bestiary = {
    list: () => MONSTERS,
    get: id => monsterById(id),
    texture: id => artFor(id).tex,
    ready: id => artFor(id).ready,
    thumb: (id, hPx) => thumbCanvas(id, hPx),
    warm: id => warm(app, id),
    spawn: (id, o) => spawn(app, id, o),
    spawnGroups: (list, o) => spawnGroups(app, list, o),
    encounter: o => randomEncounter(o),
    encounterXp: l => encounterXp(l),
    stats: ART_STATS,
    MIME,
    /** Próximo clique no chão escolhe o lugar (Esc cancela). */
    pickPoint() {
      return new Promise(resolve => {
        const c = app.engine?.canvas;
        if (!c) return resolve(null);
        const done = p => { c.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); c.style.cursor = ''; resolve(p); };
        const onDown = ev => { if (ev.button !== 0) return; ev.preventDefault(); ev.stopPropagation(); done(app._dropPoint?.(ev) || null); };
        const onKey = ev => { if (ev.key === 'Escape') done(null); };
        c.addEventListener('pointerdown', onDown, true);
        window.addEventListener('keydown', onKey, true);
        c.style.cursor = 'crosshair';
        app.toast?.('📍 Clique no mapa para posicionar (Esc cancela).', 'info');
      });
    },
  };

  // ---- mídia 'monster'
  registerMediaType('monster', {
    build(view, media) {
      const m = monsterById(media.id) || MONSTERS[0];
      // V9 (3.3): humanoides são bonecos (8 direções, parado, andar, atacar); os demais seguem com a textura única do tipo
      if (!m.art?.doll) return legacyMonster(view, media);
      const ctl = new DollController(app, view, { recipe: dollRecipe(m.art.doll, m.name) });
      ctl.hover = m.float ? 0.35 : 0;
      ctl.shared = true; // hordas: cópias no mesmo quadro usam a mesma textura
      return {
        texture: ctl.tex,
        isMonster: true,
        isDoll: true,
        controller: ctl,
        poses: DOLL_POSES,
        handlesPose: p => ctl.handlesPose(p),
        tick: (v, dt, t, camera) => ctl.tick(v, dt, t, camera),
        dispose: () => ctl.dispose(),
      };
    },
  });

  // ---- soltar um monstro (ou exército) arrastado do criador
  const c = app.engine?.canvas;
  c?.addEventListener('drop', ev => {
    const raw = ev.dataTransfer?.getData(MIME);
    if (!raw || !st.isGM) return;
    let d = null;
    try { d = JSON.parse(raw); } catch { return; }
    const pos = app._dropPoint?.(ev);
    if (!pos || !d?.id) return;
    spawn(app, d.id, { ...d, position: pos }).then(ids => app.toast(`👹 ${ids.length} × ${monsterById(d.id)?.name}`, 'ok')).catch(err => app.toast(err.message, 'error'));
  });

  // ---- menu do chão (mestre)
  app.contextMenuProviders.push(({ entity, point }) => {
    if (entity || !point || !st.isGM) return [];
    return [{ icon: '👹', label: 'Monstro aqui (bestiário D&D)…', action: () => app.openCharacterCreator?.({ position: point.toArray(), tab: 'monstros' }) }];
  });

  // ---- ajustes do mestre: regra dos bônus de atributo das raças
  app.settingsSections.push({
    title: '🐉 D&D — raças, equipamento e bestiário', gm: true,
    render(el) {
      const cur = st.state.settings?.dnd?.asi || 'classico';
      const sel = h('select', { onchange: ev => app.socket.request('room.settings', { changes: { 'dnd.asi': ev.target.value } }).catch(err => app.toast(err.message, 'error')) },
        ASI_RULES.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
      el.append(
        h('label.check-row', 'Bônus de atributo das raças: ', sel),
        h('div.hint', 'O criador de personagens (aba 🧝 Raça) aplica a raça na ficha D&D com esta regra. Monstros do bestiário (aba 👹 Monstros do criador, ou menu do chão) ganham ficha própria cada um.'),
      );
    },
  });
}
