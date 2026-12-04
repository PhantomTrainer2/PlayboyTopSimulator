// Objetos que boiam: props marcados com `float: true` (ou itens conhecidos do pacote: barris, caixas
// de madeira/plástico, troncos, fardos de feno, caixões, barcos simples) que estão DENTRO da água
// (base abaixo do nível) sobem até a superfície, balançam e derivam devagar com as ondas.
// Só o visual (root do prop) se move — a entidade continua onde o mestre a pôs (igual em todos).
// Veículos do pacote C (`veh:*`) não entram aqui: usam app.water.buoyancy().
import * as THREE from 'three';
import { waterTime } from '../engine/water.js';
import { buoyClass } from './buoyModel.js';

/** O objeto boia? (float: false desliga; float: true força) — V8 (C3): a classificação é a do servidor (buoyModel.js: madeira/plástico/ar boiam, metal/pedra/itens afundam). */
export function isFloatable(e) {
  return buoyClass(e) === 'float';
}

/** Objetos que AFUNDAM até o leito (pequenos, soltos no chão dentro de água funda): não estruturas. */
const NO_SINK_RE = /bridge|ponte|pier|p[ií]er|dock|cais|deck|floor|piso|wall|parede|stair|escada|tree|[aá]rvore|building|casa|house|roof|telhado|fence|cerca|pillar|pilar|column|coluna/i;
function isSinkable(e) {
  if (!e || e.kind !== 'prop' || e.float === true) return false;
  const prim = String(e.primitive || '');
  if (prim.startsWith('water:') || prim.startsWith('veh:') || prim.startsWith('mount:')) return false;
  return !NO_SINK_RE.test(`${prim} ${e.name || ''}`);
}

export function installFloaters(app, world, fx = null) {
  let list = [];       // { v, q, seed }
  let sinkers = [];    // props pequenos que descem até o fundo (visual)
  let acc = 9;
  const box = new THREE.Box3();
  const restore = v => { const e = v.e; v.root.position.set(...e.position); v.root.rotation.set(...(e.rotation || [0, 0, 0])); };

  function refresh() {
    const keep = new Set();
    const next = [];
    if (!world.waters.length) {
      for (const v of list) if (app.scenes.view(v.e.id) === v) { restore(v); v._floating = false; }
      for (const v of sinkers) if (app.scenes.view(v.e.id) === v) { restore(v); v._sunk = false; }
      list = []; sinkers = [];
      return;
    }
    for (const v of app.scenes.views.values()) {
      const e = v.e;
      if (!v.content || !isFloatable(e)) continue;
      const q = world.query(e.position[0], e.position[2], e.position[1]);
      if (!q || e.position[1] > q.info.level + 0.15) continue; // V8 (C3): o servidor grava a base no nível calmo (boiando); antes só a base afundada
      if (!v._float) {
        // altura do objeto (uma vez, antes de mexer no root)
        v.root.updateMatrixWorld(true);
        box.setFromObject(v.content);
        const h = box.isEmpty() ? 0.8 : Math.max(0.1, box.max.y - box.min.y);
        v._float = { h, minY: box.isEmpty() ? 0 : box.min.y - v.root.position.y, seed: (e.id.charCodeAt(e.id.length - 1) % 97) / 97 * 6.283 };
      }
      v._float.q = q;
      keep.add(v);
      next.push(v);
    }
    for (const v of list) if (!keep.has(v) && app.scenes.view(v.e.id) === v) { restore(v); v._floating = false; }
    list = next;
    // afundam: base no chão padrão dentro de água com leito, objeto pequeno (até 2,5 m) que não boia
    const sk = [];
    for (const v of app.scenes.views.values()) {
      const e = v.e;
      if (e?.kind !== 'prop' || !v.content || Math.abs(e.position[1]) > 0.12 || keep.has(v) || isFloatable(e) || !isSinkable(e)) continue;
      const q = world.query(e.position[0], e.position[2], e.position[1]);
      if (!q || !(q.info.bed > 0.3)) continue;
      if (!v._sink) {
        v.root.updateMatrixWorld(true);
        box.setFromObject(v.content);
        const sz = box.isEmpty() ? [1, 1, 1] : [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
        v._sink = { big: Math.max(...sz) > 2.5, seed: (e.id.charCodeAt(e.id.length - 1) % 97) / 97 * 6.283 };
      }
      if (v._sink.big) continue;
      const floorY = Math.min(q.info.level - q.info.bed, -0.02);
      v._sink.y = floorY;
      sk.push(v);
    }
    for (const v of sinkers) if (!sk.includes(v) && app.scenes.view(v.e.id) === v) { restore(v); v._sunk = false; }
    sinkers = sk;
  }

  // V8 (C3): entrada na água (respingo e anéis proporcionais ao tamanho e à velocidade de queda) e DESCIDA animada até o leito:
  // o servidor grava a posição final (server/mods/buoy.js); aqui só o visual (raiz do prop), igual em todos os clientes.
  const st = app.store;
  const falls = new Map(); // view → { y, to, v, seed }
  const wet = (x, y, z) => { const q = world.query(x, z, y); return q && q.info.bed > 0.25 && y <= q.info.level + 0.2 ? q : null; };
  const sizeOf = v => { try { v.root.updateMatrixWorld(true); box.setFromObject(v.content || v.root); return box.isEmpty() ? 0.8 : Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z); } catch { return 0.8; } };
  let splashN = 0, splashT = 0;
  function enter(v, e, q, fromY) {
    const cam = app.engine.camera.position;
    if (cam.distanceToSquared(v.root.position) > 70 * 70) return;
    const now = performance.now();
    if (now - splashT > 1000) { splashT = now; splashN = 0; }
    if (++splashN > 4) return;
    const drop = Math.max(0, fromY - q.info.level), speed = Math.sqrt(2 * 9.8 * drop);
    const k = Math.max(0.3, Math.min(1.8, (0.3 + sizeOf(v) * 0.55) * (1 + Math.min(1, speed / 6))));
    const y = q.info.level + world.wave(q.e, e.position[0], e.position[2]).y;
    fx?.splash(e.position[0], y, e.position[2], k, q.e);
    app.audio?.playOneShot?.('step-water', { position: [e.position[0], y, e.position[2]], volume: Math.min(1, 0.4 + k * 0.4) });
  }
  // posição anterior dos props (o store só traz "before" nos tokens): guardada na vista quando entra e a cada mudança
  app.scenes.on('entity.added', e => { if (e?.kind === 'prop' && Array.isArray(e.position)) { const v = app.scenes.view(e.id); if (v) v._bpos = e.position.slice(); } });
  st.on('entity.created', (sid, e) => {
    if (sid !== st.viewSceneId || e?.kind !== 'prop' || !Array.isArray(e.position)) return;
    const v = app.scenes.view(e.id);
    if (v) v._bpos = e.position.slice();
    if (!v || buoyClass(e) === 'none') return;
    const q = wet(e.position[0], e.position[1], e.position[2]);
    if (q) enter(v, e, q, e.position[1]);
  });
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || e?.kind !== 'prop' || !ch || !('position' in ch)) return;
    const v = app.scenes.view(e.id);
    if (!v) return;
    const before = { position: v._bpos || e.position };
    v._bpos = e.position.slice();
    const cls = buoyClass(e);
    if (cls === 'none') return;
    const q = wet(e.position[0], e.position[1], e.position[2]);
    if (!q) return;
    const dxz = Math.hypot(e.position[0] - before.position[0], e.position[2] - before.position[2]);
    if (dxz > 0.05 && !wet(before.position[0], before.position[1], before.position[2])) enter(v, e, q, before.position[1]);
    const dy = e.position[1] - before.position[1];
    if (cls === 'sink' && dy < -0.3 && dxz < 0.05) falls.set(v, { y: Math.min(before.position[1], q.info.level - 0.02), to: e.position[1], v: 0.5, seed: (e.id.charCodeAt(e.id.length - 1) % 97) / 97 * 6.283 });
  });

  app.frameHooks.push((dt) => {
    if ((acc += dt) > 1) { acc = 0; refresh(); }
    const it0 = app.interaction;
    for (const [v, f] of falls) {
      if (app.scenes.view(v.e.id) !== v || Math.abs(v.e.position[1] - f.to) > 0.05) { falls.delete(v); restore(v); continue; }
      f.v = Math.min(2.4, f.v + 1.6 * dt); f.y = Math.max(f.to, f.y - f.v * dt);
      v.root.position.y = f.y;
      const left = Math.min(1, (f.y - f.to) / 1.5);
      v.root.rotation.z = (v.e.rotation?.[2] || 0) + Math.sin(f.y * 3 + f.seed) * 0.2 * left;
      v.root.rotation.x = (v.e.rotation?.[0] || 0) + Math.cos(f.y * 2.3 + f.seed) * 0.12 * left;
      if (f.y <= f.to) { falls.delete(v); restore(v); }
    }
    for (const v of sinkers) {
      const e = v.e;
      if (it0.gizmoTarget === e.id || (it0.drag?.ids && it0.drag.ids.includes(e.id))) continue;
      v.root.position.set(e.position[0], v._sink.y, e.position[2]);
      const r = e.rotation || [0, 0, 0];
      v.root.rotation.set(r[0] + Math.sin(v._sink.seed) * 0.12, r[1], r[2] + Math.cos(v._sink.seed) * 0.12);
      v._sunk = true;
    }
    if (!list.length) return;
    const t = waterTime();
    const cam = app.engine.camera.position;
    const it = app.interaction;
    for (const v of list) {
      const e = v.e, f = v._float, q = f.q;
      if (!q || it.gizmoTarget === e.id || (it.drag?.ids && it.drag.ids.includes(e.id))) continue;
      const dx = e.position[0] - cam.x, dz = e.position[2] - cam.z;
      if (dx * dx + dz * dz > 120 * 120) continue;
      const amp = Math.min(0.35, 0.08 + q.info.edge * 0.04); // perto da margem quase não deriva
      const x = e.position[0] + Math.sin(t * 0.11 + f.seed) * amp;
      const z = e.position[2] + Math.cos(t * 0.09 + f.seed * 1.3) * amp;
      const w = world.wave(q.e, x, z, t);
      const draft = f.h * 0.45;
      v.root.position.set(x, q.info.level + w.y - draft - f.minY + Math.sin(t * 1.3 + f.seed) * 0.02, z);
      const r = e.rotation || [0, 0, 0];
      v.root.rotation.set(r[0] + w.nz * 0.7, r[1] + Math.sin(t * 0.07 + f.seed) * 0.3, r[2] - w.nx * 0.7);
      v._floating = true;
    }
  });

  return { isFloatable, floating: () => list.map(v => v.e.id), sunk: () => sinkers.map(v => v.e.id) };
}
