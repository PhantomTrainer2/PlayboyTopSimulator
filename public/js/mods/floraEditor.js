// V9 (4.2): editor de flora do mestre — zonas de cor da grama (terrain.grass.zones.<id>) e flores (grass.flowerMix).
// Aqui ficam a lógica pura (testada em Node), o envio (prévia local a cada 100 ms, envio com 250 ms, uma mensagem por
// ação = um passo de desfazer) e a ferramenta 'flora-zona' (desenhar e dividir no mapa). Interface: ui/panels/floraPanel.js.
// A prévia NUNCA altera o objeto do store: o histórico (Ctrl+Z) lê os valores antigos dele.
import * as THREE from 'three';
import { normZone, normMix, splitZone, zoneSDF, MAX_ZONES, FLORA_PRESETS } from '../shared/floraSpec.js';
import { FLORA_CATALOG } from '../build/floraArchetypes.js';
import { applyChanges, deepClone } from '../core/util.js';
import { renderFloraPanel, renderToolOptions } from '../ui/panels/floraPanel.js';

export const TOOL_ID = 'flora-zona';
export const SHAPE_NAMES = { all: 'Mapa inteiro', circle: 'Círculo', rect: 'Retângulo', poly: 'Contorno', stroke: 'Pincel' };
const MAX_POLY = 64, MAX_STROKE = 200;
const key = id => 'grass.zones.' + id;

// ---------------------------------------------------------------- lógica pura (zones = grass.zones cru)
/** Zonas válidas, de cima para baixo (mesma ordem do engine/floraZones.js). */
export function zoneEntries(zones) {
  return Object.entries(zones || {}).map(([id, raw]) => ({ id, z: normZone(raw) })).filter(q => q.z)
    .sort((a, b) => a.z.o - b.z.o || (a.id < b.id ? -1 : 1)).reverse();
}

export function newZoneId(zones, rnd = Math.random) {
  const C = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id;
  do { id = 'z'; for (let i = 0; i < 6; i++) id += C[Math.floor(rnd() * C.length) % C.length]; } while (zones?.[id]);
  return id;
}

const topOrder = list => (list.length ? list[0].z.o + 1 : 1);

/** Acrescenta a zona por cima → { id, changes } ou null (limite de 24 ou forma inválida). */
export function addZone(zones, zone) {
  const list = zoneEntries(zones);
  if (list.length >= MAX_ZONES) return null;
  const z = normZone({ ...zone, o: topOrder(list) });
  if (!z) return null;
  const id = newZoneId(zones);
  return { id, changes: { [key(id)]: z } };
}

export function duplicateZone(zones, id) {
  const q = zoneEntries(zones).find(x => x.id === id);
  if (!q) return null;
  return addZone(zones, { ...q.z, n: (q.z.n + ' (cópia)').slice(0, 40), p: q.z.p.map(([x, z]) => [x + 3, z + 3]) });
}

/** dir +1 = sobe (fica por cima), −1 = desce. Renumera e devolve só as zonas que mudaram. */
export function moveZone(zones, id, dir) {
  const up = zoneEntries(zones).reverse();   // de baixo para cima
  const i = up.findIndex(q => q.id === id), j = i + (dir > 0 ? 1 : -1);
  if (i < 0 || j < 0 || j >= up.length) return null;
  [up[i], up[j]] = [up[j], up[i]];
  const changes = {};
  up.forEach((q, k) => { if (q.z.o !== k + 1) changes[key(q.id)] = { ...q.z, o: k + 1 }; });
  return changes;
}

export function patchZone(zones, id, patch) {
  const z = normZone(zones?.[id]);
  const next = z && normZone({ ...z, ...patch });
  return next ? { [key(id)]: next } : null;
}

export const removeZone = id => ({ [key(id)]: null });

/** Divide pela reta A→B: a 1ª metade fica com o id, a 2ª ganha outro, logo acima. Uma mensagem só com as duas. */
export function splitChanges(zones, id, A, B) {
  const list = zoneEntries(zones);
  const i = list.findIndex(x => x.id === id);
  if (i < 0) return { error: 'nozone' };
  const [a, b] = splitZone(list[i].z, A, B);
  if (!b) return { error: 'nodivide' };
  if (list.length >= MAX_ZONES) return { error: 'limit' };
  const above = list[i - 1]?.z.o;
  const id2 = newZoneId(zones);
  return { id2, changes: { [key(id)]: normZone(a), [key(id2)]: normZone({ ...b, o: above === undefined ? a.o + 1 : (a.o + above) / 2 }) } };
}

/** Afina o traço por distância e, se ainda passar do limite, corta pela metade (o normZone só truncaria). */
export function thinPath(pts, minD, max = MAX_STROKE) {
  const out = [];
  for (const p of pts) { const u = out[out.length - 1]; if (!u || Math.hypot(p[0] - u[0], p[1] - u[1]) >= minD) out.push(p); }
  const last = pts[pts.length - 1];
  if (last && out.length && out[out.length - 1] !== last && Math.hypot(last[0] - out[out.length - 1][0], last[1] - out[out.length - 1][1]) > 0.05) out.push(last);
  let res = out;
  while (res.length > max) { const end = res[res.length - 1]; res = res.filter((_, i) => i % 2 === 0); if (res[res.length - 1] !== end) res.push(end); }
  return res;
}

/** Corta um polígono fechado pelo retângulo [x0, z0, x1, z1] (dividir "mapa inteiro" gera cantos muito longe). */
function clipRect(poly, [x0, z0, x1, z1]) {
  for (const [axis, lim, sign] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[axis] - lim) * sign, db = (b[axis] - lim) * sign;
      if (da >= 0) out.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    poly = out;
  }
  return poly;
}

const arc = (c, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; });

/** Contorno fechado da forma (mundo), cortado no terreno e subdividido para seguir o relevo. z já normalizada. */
export function outlineLoop(z, bounds = null, step = 1) {
  if (!z) return [];
  let c;
  if (z.s === 'all') { if (!bounds) return []; const [x0, z0, x1, z1] = bounds; c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; }
  else if (z.s === 'circle' || (z.s === 'stroke' && z.p.length === 1)) c = arc(z.p[0], z.r, 0, Math.PI * 2, 48).slice(0, -1);
  else if (z.s === 'rect') {
    const [cx, cz] = z.p[0], a = z.a * Math.PI / 180, co = Math.cos(a), s = Math.sin(a), hw = z.w / 2, hd = z.d / 2;
    c = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [cx + co * x + s * y, cz - s * x + co * y]);
  } else if (z.s === 'poly') c = z.p;
  else {
    const P = z.p, n = P.length;
    const dir = i => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    const side = (i, s) => { const a = dir(i) + s * Math.PI / 2; return [P[i][0] + Math.cos(a) * z.r, P[i][1] + Math.sin(a) * z.r]; };
    const a1 = dir(n - 1), a0 = dir(0);
    c = [...P.map((_, i) => side(i, 1)), ...arc(P[n - 1], z.r, a1 + Math.PI / 2, a1 - Math.PI / 2, 8),
      ...P.map((_, i) => side(i, -1)).reverse(), ...arc(P[0], z.r, a0 - Math.PI / 2, a0 - Math.PI * 1.5, 8)];
  }
  if (bounds) c = clipRect(c, bounds);
  if (c.length < 2) return [];
  let per = 0;
  for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const s = Math.max(step, per / 1200), out = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / s));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  out.push(out[0]);
  return out;
}

/** Flores/m² que a qualidade atual desenha: mesma conta do anel (floraRing._mixPlan), ou null sem espécie/limite. */
export function effectiveDensity(mix, catalog, limit) {
  if (!mix || mix.mode === 'none') return 0;
  if (!catalog || !limit) return null;
  const list = mix.sp.map(id => catalog.find(s => s.id === id)).filter(s => s && !s.water);   // lótus só na água
  if (!list.length) return null;
  const share = new Map();
  for (const s of list) share.set(s.arch, (share.get(s.arch) || 0) + 1 / list.length);
  let dens = mix.dens;
  for (const [arch, part] of share) {
    const natural = arch === 'cover' || arch === 'fern' || arch === 'weed';   // camada que a vegetação natural também usa
    dens = Math.min(dens, limit(arch) * (natural ? 0.5 : 1) / part);
  }
  return dens;
}

// ---------------------------------------------------------------- controlador
export class FloraEditor {
  constructor(app) {
    this.app = app;
    this.sel = null;          // zona escolhida
    this.mode = 'circle';     // desenho da ferramenta: circle|rect|poly|stroke|split|field
    this.brush = 4;
    this.style = { c1: FLORA_PRESETS[1].c1, c2: FLORA_PRESETS[1].c2, m: 0.35, sc: 9, f: 3, k: 1 };
    this.pending = null;      // edição contínua ainda não enviada: { id, sceneId, changes }
    this.inflight = [];       // enviadas sem resposta
    this.visible = false;
    this.active = false;      // ferramenta ligada
    this.draft = null;
    this.onChange = null;
    this.lines = {};
  }

  view() { return this.app.scenes.viewsOf('terrain')[0] || null; }

  /** grass como o mestre vê agora: o do store + o que ainda está a caminho (sempre uma cópia). */
  grass() {
    const v = this.view(), g = v?.e.grass || {};
    // copia só o que muda: o terreno compara flowerPatches por identidade (cópia nova = refazer as manchas a cada prévia)
    const box = { grass: { ...g, zones: { ...(g.zones || {}) } } };
    if (v) for (const b of [...this.inflight, this.pending]) if (b && b.id === v.e.id && b.sceneId === this.app.store.viewSceneId) applyChanges(box, deepClone(b.changes));
    return box.grass;
  }
  zones() { return this.grass().zones || {}; }
  entries() { return zoneEntries(this.zones()); }
  current() { return this.sel ? normZone(this.zones()[this.sel]) : null; }
  mapMix() { return normMix(this.grass().flowerMix); }
  drawing() { return this.active ? this.mode : null; }

  changed() {
    if (!this.onChange || this._changeT) return;
    this._changeT = setTimeout(() => { this._changeT = null; try { this.onChange?.(); } catch (e) { console.warn('[flora] aba', e); } }, 0);
  }

  // ---------------- envio
  _send(b) {
    this.inflight.push(b);
    const drop = () => { const i = this.inflight.indexOf(b); if (i >= 0) this.inflight.splice(i, 1); };
    return this.app.store.updateEntity(b.id, b.changes, b.sceneId).then(() => { drop(); this.changed(); }, err => {
      drop();
      this.app.toast('Flora: ' + err.message, 'error');
      this.preview(true); this.changed();
    });
  }
  /** Ação pontual: um updateEntity (um passo de desfazer). */
  commit(changes) {
    this.flush();
    const v = this.view();
    if (!v || !changes || !Object.keys(changes).length) return;
    this._send({ id: v.e.id, sceneId: this.app.store.viewSceneId, changes });
    this.preview(true); this.changed();
  }
  /** Ajuste contínuo (controle deslizante, cor): prévia a cada 100 ms, envio quando parar por 250 ms. */
  edit(changes) {
    const v = this.view();
    if (!v || !changes) return;
    const sceneId = this.app.store.viewSceneId;
    if (this.pending && (this.pending.id !== v.e.id || this.pending.sceneId !== sceneId)) this.flush();
    this.pending ||= { id: v.e.id, sceneId, changes: {} };
    Object.assign(this.pending.changes, changes);
    this.preview();
    clearTimeout(this._sendT);
    this._sendT = setTimeout(() => this.flush(), 250);
  }
  flush() {
    clearTimeout(this._sendT);
    const b = this.pending;
    this.pending = null;
    if (b) this._send(b);
  }
  preview(now = false) {
    if (!now && this._prevT) return;
    clearTimeout(this._prevT); this._prevT = null;
    const run = () => { this._prevT = null; this.view()?._applyGrassSettings?.(this.grass()); this.drawOutline(); };
    if (now) run(); else this._prevT = setTimeout(run, 100);
  }

  // ---------------- ações
  warnLimit() { this.app.toast(`Limite de ${MAX_ZONES} zonas: remova uma antes de criar outra.`, 'error', 4000); }

  select(id) { this.flush(); this.sel = id; this.drawOutline(); this.changed(); }

  async create(shape, geom = {}) {
    if (!this.view() && !(await this.app.terrain?.tool?._ensureTerrain?.())) return null;
    if (!this.view()) return null;
    const n = this.entries().length;
    if (n >= MAX_ZONES) { this.warnLimit(); return null; }
    const r = addZone(this.zones(), { ...this.style, ...geom, s: shape, n: `${SHAPE_NAMES[shape]} ${n + 1}`, fl: null });
    if (!r) return null;
    this.sel = r.id;
    this.commit(r.changes);
    return r.id;
  }
  createAll() { this.release(); return this.create('all'); }
  duplicate(id) {
    if (this.entries().length >= MAX_ZONES) return this.warnLimit();
    const r = duplicateZone(this.zones(), id);
    if (r) { this.sel = r.id; this.commit(r.changes); }
  }
  move(id, dir) { this.commit(moveZone(this.zones(), id, dir)); }
  toggle(id) { const z = normZone(this.zones()[id]); if (z) this.commit(patchZone(this.zones(), id, { off: !z.off })); }
  remove(id) { if (this.sel === id) this.sel = null; this.commit(removeZone(id)); this.drawOutline(); }
  split(id, A, B) {
    const r = splitChanges(this.zones(), id, A, B);
    if (r.error) {
      if (r.error === 'limit') this.warnLimit();
      else this.app.toast('A linha não divide essa zona: atravesse-a de um lado ao outro.', 'info', 3500);
      return false;
    }
    this.sel = id;
    this.commit(r.changes);
    return true;
  }

  /** Cor/borda/nome da zona escolhida; sem escolha, muda o padrão da próxima zona. */
  setLook(patch, live = false) {
    if (!this.sel) { Object.assign(this.style, patch); return; }
    const ch = patchZone(this.zones(), this.sel, patch);
    if (ch) { if (live) this.edit(ch); else this.commit(ch); }
  }
  /** Mistura ao trocar de modo: mantém o que já foi escolhido e preenche o mínimo para aparecer algo. */
  mixForMode(mix, mode) {
    if (mode === 'auto') return null;
    const m = normMix({ ...(mix || {}), mode });
    if (mode !== 'none' && !m.sp.length) m.sp = ['poppy'];
    if (mode === 'mono' && !m.cols.length) m.cols = ['#d9241a'];
    return m;
  }
  setFlowers(mix, live = false) {
    if (!this.sel) return;
    const ch = patchZone(this.zones(), this.sel, { fl: normMix(mix) });
    if (ch) { if (live) this.edit(ch); else this.commit(ch); }
  }
  async setMapFlowers(mix, live = false) {
    if (!this.view() && !(mix && await this.app.terrain?.tool?._ensureTerrain?.())) return;
    const m = normMix(mix);
    const ch = { 'grass.flowerMix': m && m.mode !== 'auto' ? m : null };
    if (live) this.edit(ch); else this.commit(ch);
  }
  density(mix) {
    const ring = this.view()?.flora;
    return effectiveDensity(normMix(mix), FLORA_CATALOG,
      typeof ring?.densLimit === 'function' ? a => ring.densLimit(a) : null);
  }

  // ---------------- contorno no mapa
  _line(name, pts, hex) {
    let l = this.lines[name];
    if (!pts || pts.length < 2) { l?.removeFromParent(); return; }
    if (!l) {
      // mesmo tipo e parâmetros do anel do pincel de terreno: nenhum programa de shader diferente
      l = this.lines[name] = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: hex, depthTest: false, transparent: true, toneMapped: false }));
      l.renderOrder = 60; l.frustumCulled = false;
      l.userData.helper = true; l.userData.noAO = true; l.userData.noPick = true;
    }
    const v = this.view();
    const pos = new Float32Array(pts.length * 3);
    pts.forEach(([x, z], i) => { pos[i * 3] = x; pos[i * 3 + 1] = (v?.surfaceHeightAt(x, z) ?? 0) + 0.1; pos[i * 3 + 2] = z; });
    l.geometry.dispose();
    l.geometry = new THREE.BufferGeometry();
    l.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.app.engine.scene.add(l);
  }
  _bounds() { const v = this.view(); return v ? [v.minX, v.minZ, v.minX + v.size, v.minZ + v.size] : null; }
  /** Contorno da zona escolhida (só com a aba aberta ou a ferramenta ligada). */
  drawOutline() {
    const z = this.visible || this.active ? this.current() : null;
    this._line('sel', z ? outlineLoop(z, this._bounds()) : null, 0xffffff);
  }
  _drawDraft() {
    const d = this.draft;
    let pts = null;
    if (d) {
      if (this.mode === 'split') pts = [d.a, d.b];
      else if (this.mode === 'poly') { const all = d.hover ? [...d.pts, d.hover] : d.pts; pts = all.length === 1 ? [all[0], [all[0][0] + 0.2, all[0][1]]] : all; }
      else { const g = this._geom(d); if (g) pts = outlineLoop(normZone({ s: this.mode, ...g }), this._bounds()); }
    }
    this._line('draft', pts, 0xffd23a);
  }

  // ---------------- ferramenta
  /** Liga a ferramenta num modo de desenho (split: sobre a zona dada). */
  startDraw(mode, id = null) {
    this.flush();
    this.mode = mode;
    this.draft = null;
    if (id) this.sel = id;
    this.app.interaction.setTool(TOOL_ID);
    this.app._renderToolOptions?.();
    this._drawDraft(); this.drawOutline(); this.changed();
  }
  release() { if (this.app.interaction.tool === TOOL_ID) this.app.interaction.setTool('select'); }

  _activate() {
    this.active = true;
    if (typeof window !== 'undefined') {
      this._onKey ||= ev => {
        if (ev.key !== 'Enter' || this.mode !== 'poly' || !this.draft) return;
        const a = document.activeElement;
        if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
        ev.preventDefault(); ev.stopImmediatePropagation();
        this.closePoly();
      };
      window.removeEventListener('keydown', this._onKey, true);
      window.addEventListener('keydown', this._onKey, true);
    }
    this.changed();
  }
  _deactivate() {
    this.active = false;
    this.draft = null;
    if (this._onKey) window.removeEventListener('keydown', this._onKey, true);
    this._line('draft', null);
    this.drawOutline();
    this.changed();
  }

  _hit(ndc) {
    const p = this.app.terrain?.tool?._hit?.(ndc) || this.app.scenes.groundPoint(ndc)?.point || null;
    return p ? [Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100] : null;
  }
  _geom(d) {
    if (this.mode === 'circle') { const r = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]); return { p: [d.a], r: r < 0.5 ? 6 : r }; }
    if (this.mode === 'rect') {
      const w = Math.abs(d.b[0] - d.a[0]), h = Math.abs(d.b[1] - d.a[1]);
      if (w < 0.5 && h < 0.5) return { p: [d.a], w: 20, d: 12, a: 0 };
      return { p: [[(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]], w: Math.max(0.5, w), d: Math.max(0.5, h), a: 0 };
    }
    if (this.mode === 'stroke') return { p: thinPath(d.pts, Math.max(0.5, this.brush * 0.35)), r: this.brush };
    return null;
  }

  pointerDown(ev, ndc) {
    if (ev.button !== 0) return;
    const p = this._hit(ndc);
    if (!p) return;
    if (this.mode === 'poly') {
      const d = this.draft ||= { pts: [] };
      const cam = this.app.engine.camera.position;
      const near = Math.max(0.6, Math.min(4, Math.hypot(cam.x - p[0], cam.y, cam.z - p[1]) * 0.02));
      if (d.pts.length >= 3 && Math.hypot(p[0] - d.pts[0][0], p[1] - d.pts[0][1]) <= near) { this.closePoly(); return; }
      d.pts.push(p);
      if (d.pts.length >= MAX_POLY) { this.app.toast(`Contorno fechado no limite de ${MAX_POLY} pontos.`, 'info', 3000); this.closePoly(); return; }
    } else if (this.mode === 'stroke') this.draft = { pts: [p] };
    else this.draft = { a: p, b: p };
    this._drawDraft();
  }
  pointerMove(ev, ndc) {
    const d = this.draft;
    if (!d) return;
    // botão solto fora do canvas: termina o desenho
    if (this.mode !== 'poly' && ev.buttons !== undefined && !(ev.buttons & 1)) { this.pointerUp(); return; }
    const p = this._hit(ndc);
    if (!p) return;
    if (this.mode === 'poly') d.hover = p;
    else if (this.mode === 'stroke') { const u = d.pts[d.pts.length - 1]; if (Math.hypot(p[0] - u[0], p[1] - u[1]) >= 0.3) d.pts.push(p); }
    else d.b = p;
    this._drawDraft();
  }
  pointerUp(ev) {
    if (ev && ev.button > 0) return;
    const d = this.draft;
    if (!d || this.mode === 'poly') return;
    this.draft = null;
    this._line('draft', null);
    if (this.mode === 'field') { this.release(); this._field(d.a); return; }
    if (this.mode === 'split') {
      if (Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) < 0.5) return;
      const mid = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
      const id = this.sel || this.entries().find(q => !q.z.off && zoneSDF(q.z, mid[0], mid[1]) < 0)?.id;
      if (!id) { this.app.toast('Escolha na lista a zona a dividir.', 'info', 3000); return; }
      if (this.split(id, d.a, d.b)) this.release();
      return;
    }
    const geom = this._geom(d), shape = this.mode;
    this.release();
    this.create(shape, geom);
  }
  closePoly() {
    const d = this.draft;
    if (!d || d.pts.length < 3) { this.app.toast('O contorno precisa de pelo menos 3 pontos.', 'info', 2500); return; }
    this.draft = null;
    this.release();
    this.create('poly', { p: d.pts });
  }
  /** Campo de flores solto: o diálogo é do mods/flowerfield.js, alcançado pelo item do menu de contexto do chão. */
  _field([x, z]) {
    const point = new THREE.Vector3(x, this.view()?.surfaceHeightAt(x, z) ?? 0, z);
    for (const fn of this.app.contextMenuProviders || []) {
      let items = null;
      try { items = fn({ entity: null, point }); } catch (e) { console.warn('[flora] menu', e); }
      const it = items?.find?.(i => i?.label === 'Campo de flores aqui…');
      if (it) { it.action(); return true; }
    }
    this.app.toast('Campo de flores indisponível nesta mesa.', 'info', 2500);
    return false;
  }

  toolDef() {
    return {
      id: TOOL_ID, icon: '🌾', label: 'Zonas de flora', gm: true, cursor: 'crosshair',
      onActivate: () => this._activate(), onDeactivate: () => this._deactivate(),
      onPointerDown: (ev, ndc) => this.pointerDown(ev, ndc), onPointerMove: (ev, ndc) => this.pointerMove(ev, ndc), onPointerUp: ev => this.pointerUp(ev),
      renderOptions: el => renderToolOptions(this, el),
    };
  }

  // ---------------- aba
  setVisible(on) {
    if (on === this.visible) return;
    this.visible = on;
    if (!on) { this.flush(); this.release(); this.drawOutline(); }
    else { this.drawOutline(); this.changed(); }
  }
  /** Cena trocada ou terreno mudado (desfazer, outro mestre): a aba e o contorno acompanham. */
  _watch() {
    if (this._watching) return;
    this._watching = true;
    const st = this.app.store, sc = this.app.scenes;
    st.on?.('view.scene', () => { this.flush(); this.sel = null; this.release(); this.drawOutline(); setTimeout(() => { this.drawOutline(); this.changed(); }, 200); });
    const terr = () => { if (this.pending) this.preview(); else this.drawOutline(); this.changed(); };
    sc.on?.('entity.added', e => { if (e?.kind === 'terrain') terr(); });
    sc.on?.('entity.changed', e => { if (e?.kind === 'terrain') terr(); });
    sc.on?.('entity.removed', (id, kind) => { if (kind === 'terrain') terr(); });
  }
  /** Monta a aba. Ela não avisa quando fecha: observa a classe do painel e a barra lateral recolhida. */
  mount(el) {
    this._watch();
    this.onChange = renderFloraPanel(this, el);
    if (typeof MutationObserver !== 'function') { this.setVisible(true); return; }
    const check = () => this.setVisible(el.classList.contains('active') && !document.body.classList.contains('side-collapsed'));
    const mo = new MutationObserver(check);
    mo.observe(el, { attributes: true, attributeFilter: ['class'] });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    check();
  }
}

export function install(app) {
  const ed = app.floraEditor = new FloraEditor(app);
  app.interaction.registerTool(ed.toolDef());
  app.extraPanels.push({ id: 'flora', icon: '🌾', label: 'Flora', gm: true, render: el => ed.mount(el) });
}
