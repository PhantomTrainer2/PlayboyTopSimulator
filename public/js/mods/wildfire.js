// Pacote M (V5, item 47) — fogo que se espalha pela grama e pela vegetação (cliente).
// O servidor decide tudo (server/mods/wildfire.js); aqui só desenhamos o que vem na camada 'wildfire' da cena:
//  - máscara do incêndio (BURN_U.uBurnMap, engine/burn.js): R = carvão, G = fogo/brasa agora, B = cinza — o terreno
//    escurece e acende brasas, a grama vira toco preto. Só os texels que mudam são recalculados (5×/s) e só as
//    linhas alteradas sobem para a GPU; nada de material novo (os shaders já leem a máscara, desligada por uniform);
//  - chamas, fagulhas e fumaça das células queimando nas MESMAS malhas/shader do fogo dos objetos
//    (destruction/fire.js), com teto de partículas (as mais perto da câmera primeiro);
//  - focos agregados (blocos de 8 m) entram nas 2 luzes fixas e nos sons do fogo dos objetos (sem luz nova).
// Anfitrião (mestre): calcula o combustível da cena a partir do terreno (grama, máscara cortar/repor, grama alta,
// sem grama sob pisos e na água) quando o servidor pede ('wildfire.needFuel') ou o terreno muda.
// Mestre: botão direito no chão → "🔥 Atear fogo na grama aqui…" / "🌱 Limpar o queimado"; app.wildfire.
import * as THREE from 'three';
import { registerEntityKind } from '../shared/entities.js';
import { registerViewClass } from '../engine/sceneManager.js';
import { BURN_U } from '../engine/burn.js';
import { makeFireMesh } from '../destruction/fire.js';

const TILE = 16, FLAME_CAP = 2600, SMOKE_CAP = 360, CLUSTER = 8, EMBER_S = 18;
const BLANK_MAP = BURN_U.uBurnMap.value;
let _app = null;
let _active = null;   // camada da cena aberta (uma por cena)

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

class WildfireView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.name = 'fogo-vegetacao';
    this.root.userData.entityId = e.id;
    this.root.userData.noPick = true;
    this.uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uLight: { value: 1 } };
    this.flames = makeFireMesh(FLAME_CAP, true, this.uniforms);
    this.smoke = makeFireMesh(SMOKE_CAP, false, this.uniforms);
    this.root.add(this.flames, this.smoke);
    this.grid = null; this.epoch = 0; this.cells = null; this.tex = null; this.heights = null;
    this.activeSet = new Set();   // células cujo texel ainda muda (queimando ou brasa esfriando)
    this.burning = [];            // [idx] queimando agora
    this.clusters = [];           // focos agregados (luzes/sons)
    this._t = 1; this._fxKey = '';
    this.update(e, null);
    _active = this;
  }
  get pickables() { return []; }

  update(e, changes) {
    this.e = e;
    const g = e.grid;
    if (!g?.n) { this._disable(); return; }
    const same = this.grid && g.n === this.grid.n && g.cs === this.grid.cs && g.minX === this.grid.minX && g.minZ === this.grid.minZ && (e.epoch || 0) === this.epoch;
    const keys = changes ? Object.keys(changes) : null;
    const partial = same && keys && keys.length && keys.every(k => k.startsWith('tiles.'));
    if (!partial) {
      this.grid = { minX: g.minX, minZ: g.minZ, cs: g.cs, n: g.n };
      this.epoch = e.epoch || 0;
      this._alloc();
      for (const [key, b64] of Object.entries(e.tiles || {})) this._decodeTile(key, b64);
    } else for (const k of keys) this._decodeTile(k.slice(6), e.tiles?.[k.slice(6)]);
    this._t = 1;   // recalcula já
  }

  _alloc() {
    const n = this.grid.n;
    this.cells = new Uint8Array(n * n * 4);
    this.heights = new Float32Array(n * n).fill(NaN);
    this.activeSet.clear();
    if (!this.tex || this.tex.image.width !== n) {
      this.tex?.dispose();
      this.data = new Uint8Array(n * n * 4);
      const t = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.unpackAlignment = 1;
      t.onUpdate = () => { t.userData.ready = true; };
      t.needsUpdate = true;
      this.tex = t;
      this.rowMin = new Int32Array(n).fill(n); this.rowMax = new Int32Array(n).fill(-1);
    } else { this.data.fill(0); this.tex.clearUpdateRanges(); this.tex.needsUpdate = true; }
    const { minX, minZ, cs } = this.grid;
    BURN_U.uBurnMap.value = this.tex;
    BURN_U.uBurnArea.value.set(minX, minZ, 1 / (n * cs), 1);
  }

  _decodeTile(key, b64) {
    if (!this.cells) return;
    const [ti, tj] = String(key).split('_').map(Number);
    if (!Number.isFinite(ti) || !Number.isFinite(tj)) return;
    const n = this.grid.n;
    let bin = '';
    try { bin = b64 ? atob(b64) : ''; } catch { bin = ''; }
    for (let lj = 0; lj < TILE; lj++) for (let li = 0; li < TILE; li++) {
      const i = ti * TILE + li, j = tj * TILE + lj;
      if (i >= n || j >= n) continue;
      const s = (lj * TILE + li) * 4, d = (j * n + i) * 4;
      const v0 = bin.charCodeAt(s) || 0, v1 = bin.charCodeAt(s + 1) || 0, v2 = bin.charCodeAt(s + 2) || 0, v3 = bin.charCodeAt(s + 3) || 0;
      if (this.cells[d] === v0 && this.cells[d + 1] === v1 && this.cells[d + 2] === v2 && this.cells[d + 3] === v3 && (v0 || v1)) continue;
      this.cells[d] = v0; this.cells[d + 1] = v1; this.cells[d + 2] = v2; this.cells[d + 3] = v3;
      this.activeSet.add(j * n + i);
    }
  }

  _disable() {
    this.grid = null; this.cells = null; this.burning = []; this.clusters = []; this.activeSet.clear();
    this.flames.geometry.instanceCount = 0; this.smoke.geometry.instanceCount = 0;
    if (_active === this) { BURN_U.uBurnArea.value.w = 0; BURN_U.uBurnMap.value = BLANK_MAP; }
  }

  _groundY(idx, x, z) {
    let y = this.heights[idx];
    if (Number.isNaN(y)) { y = _app?.scenes.viewsOf('terrain')[0]?.surfaceHeightAt(x, z) ?? 0; this.heights[idx] = y; }
    return y;
  }

  /** Recalcula os texels que mudam (carvão subindo, brasa esfriando) e a lista das células queimando. */
  _refresh(now) {
    const n = this.grid.n, C = this.cells, Dt = this.data, ep = this.epoch;
    const emberS = _app?.store?.scene?.weather?.type === 'rain' ? EMBER_S / 5 : EMBER_S;   // a chuva apaga as brasas logo
    const rmin = this.rowMin, rmax = this.rowMax;
    const burning = [];
    let changed = false;
    for (const idx of this.activeSet) {
      const c = idx * 4, t = C[c] | (C[c + 1] << 8);
      let r = 0, g = 0, b = 0, done = true;
      if (t) {
        const dur = C[c + 2] || 1, max = C[c + 3] / 255;
        const el = (now - ep) / 1000 - (t - 1);
        const prog = el / dur;
        if (el >= 0) {
          r = max * smooth(0, 1, Math.min(1, prog * 1.1));
          // brasa forte na frente do fogo, depois esfriando (o shader deixa só pontos acesos)
          if (prog < 1) { g = smooth(0, 0.1, prog) * (1 - 0.6 * smooth(0.3, 1, prog)); burning.push(idx); done = false; }
          else if (el - dur < emberS) { g = 0.3 * (1 - (el - dur) / emberS); done = false; }
          b = r > 0.6 ? max : 0;
        } else done = false;
      }
      const R = Math.round(r * 255), G = Math.round(g * 255), B = Math.round(b * 255);
      if (Dt[c] !== R || Dt[c + 1] !== G || Dt[c + 2] !== B) {
        Dt[c] = R; Dt[c + 1] = G; Dt[c + 2] = B; Dt[c + 3] = 255;
        const i = idx % n, j = (idx - i) / n;
        if (i < rmin[j]) rmin[j] = i;
        if (i > rmax[j]) rmax[j] = i;
        changed = true;
      }
      if (done) this.activeSet.delete(idx);
    }
    if (changed) {
      const tex = this.tex;
      if (tex.userData.ready) {
        for (let j = 0; j < n; j++) if (rmax[j] >= 0) { tex.addUpdateRange((j * n + rmin[j]) * 4, (rmax[j] - rmin[j] + 1) * 4); rmin[j] = n; rmax[j] = -1; }
      } else { tex.clearUpdateRanges(); rmin.fill(n); rmax.fill(-1); }
      tex.needsUpdate = true;
    }
    this.burning = burning;
  }

  /** Chamas/fumaça das células queimando (as mais perto primeiro) e focos agregados para luz e som. */
  _buildFx(now, cam) {
    const { minX, minZ, cs, n } = this.grid;
    const list = this.burning;
    const fA = this.flames.geometry.attributes, sA = this.smoke.geometry.attributes;
    const cx = cam?.x ?? 0, cz = cam?.z ?? 0;
    // do mais perto da câmera para o mais longe: chave numérica (distância² em 1/16 de célula, índice) num
    // Float64Array reaproveitado — ordenação nativa, sem comparador nem objetos
    if (list.length > 1) {
      if (!this._keys || this._keys.length < list.length) this._keys = new Float64Array(Math.ceil(list.length * 1.5));
      const K = this._keys, fx = (cx - minX) / cs - 0.5, fz = (cz - minZ) / cs - 0.5;
      for (let q = 0; q < list.length; q++) { const idx = list[q], i = idx % n, j = (idx - i) / n; K[q] = Math.floor(((i - fx) ** 2 + (j - fz) ** 2) * 16) * 1048576 + idx; }
      const sub = K.subarray(0, list.length).sort();
      for (let q = 0; q < list.length; q++) list[q] = sub[q] % 1048576;
    }
    let nf = 0, ns = 0;
    const mul = Math.max(0.3, _app?.engine?.settings?.particles ?? 1);
    const per = list.length * 4 <= FLAME_CAP * mul ? 3 : list.length * 2 <= FLAME_CAP * mul ? 1 : 0;
    const cl = new Map();
    for (let q = 0; q < list.length; q++) {
      const idx = list[q], c = idx * 4, t = this.cells[c] | (this.cells[c + 1] << 8);
      const i = idx % n, j = (idx - i) / n;
      const x = minX + (i + 0.5) * cs, z = minZ + (j + 0.5) * cs, y = this._groundY(idx, x, z);
      const dur = this.cells[c + 2] || 1, max = this.cells[c + 3] / 255;
      const t0ms = this.epoch + (t - 1) * 1000, prog = Math.max(0, Math.min(1, (now - t0ms) / 1000 / dur));
      const t0 = (t0ms % 1e7) / 1000, life = 1 - 0.65 * smooth(0.55, 1, prog);
      const k = q < 700 ? per : (per ? 1 : 0);
      if ((i + j) % 3 === 0 && prog < 0.5 && nf < FLAME_CAP - 1) {   // brilho baixo (1 a cada 3, só no começo)
        fA.aBase.setXYZ(nf, x, y + 0.05, z); fA.aP.setXYZW(nf, cs * 0.9, hash(i, j), 1, 2); fA.aT.setXY(nf, t0, 0); nf++;
      }
      for (let f = 0; f < k && nf < FLAME_CAP; f++) {
        const s = hash(i * 3 + f, j * 7 - f);
        const h = (0.45 + 0.85 * max) * life * (0.75 + 0.5 * s);
        fA.aBase.setXYZ(nf, x + (hash(i + f, j) - 0.5) * cs * 0.8, y - 0.03, z + (hash(i, j + f) - 0.5) * cs * 0.8);
        fA.aP.setXYZW(nf, cs * (0.32 + 0.22 * s) * life, s, 0.5 + 0.45 * hash(j, i + f), 0);
        fA.aT.setXY(nf, t0, h); nf++;
      }
      const key = Math.floor(x / CLUSTER) + '_' + Math.floor(z / CLUSTER);
      let K = cl.get(key);
      if (!K) cl.set(key, K = { key, n: 0, x: 0, y: 0, z: 0 });
      K.n++; K.x += x; K.y += y; K.z += z;
    }
    const clusters = [];
    for (const K of cl.values()) {
      const x = K.x / K.n, y = K.y / K.n, z = K.z / K.n, size = Math.sqrt(K.n);
      const hk = hash(x * 0.1, z * 0.1);
      // fumaça (escura e grande) e fagulhas subindo por foco
      const puffs = Math.min(6, 1 + Math.floor(K.n / 5));
      for (let p = 0; p < puffs && ns < SMOKE_CAP; p++) {
        const s = hash(hk * 31 + p, p * 1.7);
        sA.aBase.setXYZ(ns, x + (s - 0.5) * size, y + 0.8, z + (hash(p, hk) - 0.5) * size);
        sA.aP.setXYZW(ns, 1.1 + size * 0.38, s, 4 + 3 * hash(hk, p * 3.1), 3); sA.aT.setXY(ns, 0, 5 + size * 1.4); ns++;
      }
      const emb = Math.min(8, 1 + Math.floor(K.n / 3));
      for (let p = 0; p < emb && nf < FLAME_CAP; p++) {
        const s = hash(hk * 17 + p, p * 2.3);
        fA.aBase.setXYZ(nf, x + (s - 0.5) * size, y + 0.3, z + (hash(p * 1.3, hk) - 0.5) * size);
        fA.aP.setXYZW(nf, 0.035, s, 1.6 + 1.4 * hash(hk, p), 1); fA.aT.setXY(nf, 0, 1.2 + size * 0.15); nf++;
      }
      clusters.push({ id: 'wf:' + K.key, pos: [x, y + 0.3, z], size: Math.min(7, size * 0.9), range: K.n > 12 ? 28 : 0 });
    }
    for (const a of [fA.aBase, fA.aP, fA.aT, sA.aBase, sA.aP, sA.aT]) a.needsUpdate = true;
    this.flames.geometry.instanceCount = nf;
    this.smoke.geometry.instanceCount = ns;
    this.clusters = clusters;
  }

  tick(dt, t, cam) {
    if (!this.grid || !_app) return;
    const now = _app.socket?.serverNow?.() ?? Date.now();
    this.uniforms.uTime.value = (now % 1e7) / 1000;
    if ((this._t += dt) < 0.2) return;
    this._t = 0;
    const fc = _app.cameras?.target;
    const w = _app.wind?.at?.(fc?.x || 0, fc?.z || 0);
    if (w) this.uniforms.uWind.value.set(w.dir[0] * w.strength * 0.3, w.dir[1] * w.strength * 0.3);
    this.uniforms.uLight.value = 0.3 + 0.7 * (_app.environment?.daylight ?? 1);
    if (this.activeSet.size) this._refresh(now);
    else this.burning = [];
    // chamas/fumaça: refeitas 2,5×/s (o shader anima entre uma e outra)
    if ((this._fxN = (this._fxN || 0) + 1) % 2 === 0 || !this.burning.length) {
      if (this.burning.length || this.flames.geometry.instanceCount || this.smoke.geometry.instanceCount) this._buildFx(now, fc || cam?.position);
    }
    const fs = _app.destruction?._fire;
    if (fs && !fs.extra) fs.extra = () => (_active?.grid ? _active.clusters : null);
  }

  dispose() {
    this._disable();
    this.flames.geometry.dispose(); this.flames.material.dispose();
    this.smoke.geometry.dispose(); this.smoke.material.dispose();
    if (_active === this) { _active = null; this.tex?.dispose(); }
    this.root.removeFromParent();
  }
}

// ------------------------------------------------------------------ combustível (anfitrião)
/** Combustível da cena vista: 1 byte por célula (~1 m; até 512 por lado) a partir do terreno. */
async function computeFuel(app) {
  const tv = app.scenes.viewsOf('terrain')[0];
  if (!tv?.splat) return null;
  const cs = Math.max(1, Math.ceil(tv.size / 384 * 4) / 4);
  const n = Math.min(512, Math.max(2, Math.ceil(tv.size / cs)));
  const minX = tv.minX, minZ = tv.minZ;
  const fuel = new Uint8Array(n * n);
  const gc = tv.grassCfg || {};
  const grassOn = gc.enabled !== false && (gc.density ?? 22) > 0 ? 1 : 0.5;
  const ng = tv._ng || [];
  const water = app.scenes.viewsOf('water').length ? app.water?.world : null;
  const R = tv.res, st = tv.step, q = cs / 4;
  let t0 = performance.now();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = minX + (i + 0.5) * cs, z = minZ + (j + 0.5) * cs;
      const gw = (tv._layerWeightAt(x - q, z - q, 0) + tv._layerWeightAt(x + q, z - q, 0) + tv._layerWeightAt(x - q, z + q, 0) + tv._layerWeightAt(x + q, z + q, 0)) / 4;
      if (gw < 0.15) continue;
      const si = Math.max(0, Math.min(R - 1, Math.round((x - minX) / st))) + Math.max(0, Math.min(R - 1, Math.round((z - minZ) / st))) * R;
      const gm = (tv.gmask?.[si] ?? 255) / 255, tall = (tv.gtall?.[si] ?? 128) / 128;
      if (gm < 0.1) continue;
      let blocked = false;
      for (const r of ng) {
        if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
        const dx = x - r.cx, dz = z - r.cz, u = dx * r.c - dz * r.s, v = dx * r.s + dz * r.c;
        if (Math.abs(u) <= r.hw && Math.abs(v) <= r.hd) { blocked = true; break; }
      }
      if (blocked) continue;
      if (water) { try { if (water.query(x, z)) continue; } catch { /* sem água aqui */ } }
      fuel[j * n + i] = Math.max(1, Math.min(255, Math.round(gw * gm * grassOn * (0.6 + 0.4 * Math.min(2, tall)) * 255)));
    }
    // fatiado: não trava o quadro do mestre num terreno grande
    if (performance.now() - t0 > 8) { await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); }
  }
  return { grid: { minX, minZ, cs, n }, fuel };
}
function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export function install(app) {
  _app = app;
  const st = app.store;
  registerEntityKind('wildfire', () => ({ name: 'Fogo na vegetação', grid: null, epoch: 0, tiles: {} }), 'Fogo na vegetação');
  registerViewClass('wildfire', WildfireView);
  const req = (t, p = {}) => app.socket.request(t, { sceneId: st.viewSceneId, ...p });
  const errToast = e => app.toast?.(e?.message || String(e), 'error');

  let sending = null;
  async function sendFuel(sceneId = st.viewSceneId) {
    if (!st.isGM || sceneId !== st.viewSceneId) return null;
    if (sending) return sending;
    sending = (async () => {
      const r = await computeFuel(app);
      if (!r) return null;
      return app.socket.request('wildfire.fuel', { sceneId, grid: r.grid, fuel: b64(r.fuel) });
    })().finally(() => { sending = null; });
    return sending;
  }
  // o servidor pede o combustível ao anfitrião (mestre) quando começa um fogo numa cena com terreno
  app.socket.on('wildfire.needFuel', m => { if (st.isAutomationHost || st.isGM) sendFuel(m.sceneId).catch(err => console.warn('[fogo na vegetação]', err)); });
  // terreno mudou (pincel, cortar/repor grama) com uma camada de fogo na cena: manda de novo (agrupado)
  let fuelT = null;
  app.scenes.on('entity.changed', e => {
    if (e?.kind !== 'terrain' || !st.isAutomationHost || !_active?.grid) return;
    clearTimeout(fuelT);
    fuelT = setTimeout(() => sendFuel().catch(() => { }), 2500);
  });

  // ---------------------------------------------------------------- mestre: menu do chão
  app.contextMenuProviders.push(({ entity, point }) => {
    if (entity || !point || !st.isGM || !app.scenes.viewsOf('terrain').length) return null;
    const p = point.toArray ? point.toArray() : [point.x, point.y, point.z];
    const fire = r => req('wildfire.ignite', { x: p[0], z: p[2], r }).then(res => {
      if (res?.waiting) app.toast?.('🔥 Preparando o mapa do fogo…', 'info', 1800);
      else app.toast?.(res.cells || res.props ? `🔥 Fogo na vegetação (${res.cells} m² de grama${res.props ? `, ${res.props} objeto(s)` : ''}).` : 'Aqui não tem grama nem nada que queime.', 'info', 2400);
    }).catch(errToast);
    return [
      { header: '🔥 Fogo na vegetação' },
      { icon: '🔥', label: 'Atear fogo na grama aqui', action: () => fire(1) },
      { icon: '🔥', label: 'Atear fogo aqui (área de 4 m)', action: () => fire(4) },
      { icon: '🧯', label: 'Apagar todo o fogo da cena', action: () => app.destruction?.extinguish?.('all') },
      { icon: '🌱', label: 'Limpar o queimado (grama e vegetação)', action: () => req('wildfire.clear', {}).then(r => app.toast?.(`🌱 ${r.cells} m² de grama e ${r.veg} planta(s) restaurados.`, 'ok')).catch(errToast) },
    ];
  });

  app.wildfire = {
    ignite: (x, z, r = 1.5, force = false) => req('wildfire.ignite', { x, z, r, force }),
    clear: (vegetation = true) => req('wildfire.clear', { vegetation }),
    /** Estado no servidor; region = { x, z, r } conta só ali. */
    state: (region = {}) => req('wildfire.state', region),
    sendFuel,
    computeFuel: () => computeFuel(app),
    /** Testes: células queimando/ativas, partículas, focos. */
    debug: () => ({ grid: _active?.grid || null, burning: _active?.burning.length || 0, active: _active?.activeSet.size || 0, flames: _active?.flames.geometry.instanceCount || 0, smoke: _active?.smoke.geometry.instanceCount || 0, clusters: _active?.clusters.length || 0, mapOn: BURN_U.uBurnArea.value.w }),
    /** Carvão (0..1) na célula de (x, z), como desenhado. */
    charAt(x, z) {
      const v = _active; if (!v?.grid) return 0;
      const { minX, minZ, cs, n } = v.grid, i = Math.floor((x - minX) / cs), j = Math.floor((z - minZ) / cs);
      return i < 0 || j < 0 || i >= n || j >= n ? 0 : v.data[(j * n + i) * 4] / 255;
    },
  };
}
