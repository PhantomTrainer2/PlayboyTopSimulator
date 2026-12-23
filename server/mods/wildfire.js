// Pacote M (V5, item 47) — fogo que se espalha pela grama, arbustos e árvores (servidor, autoritativo).
//
// Grade do incêndio por cena (entidade 'wildfire', criada sozinha): células de ~1 m sobre o terreno. Cada célula
// guarda 4 bytes [t (u16: segundos desde wildfire.epoch + 1; 0 = nunca queimou), duração (s), carvão máx. (0..255)],
// em blocos de 16×16 células (base64) em wildfire.tiles['i_j'] — só os blocos que mudam vão pela rede.
// O combustível (onde há grama, quanto) vem do anfitrião de automação (o mestre): ele lê o terreno (camada de
// grama, máscara cortar/repor, grama alta, sem grama sob pisos/água) e manda 'wildfire.fuel'. Sem terreno não há
// fogo de grama, mas árvores e arbustos continuam passando o fogo de copa em copa.
//
// Relógio de 1 s: célula queimando acende vizinhas (vento empurra para a frente e segura para trás; secura da
// estação acelera; umidade do mestre, chuva, chão molhado e neve seguram; chuva apaga), acende objetos inflamáveis
// em cima (arbustos, árvores, móveis…), fere quem está no fogo. Objeto/árvore queimando acende a grama embaixo e,
// árvore, as copas vizinhas (fagulhas a favor do vento). Limites: MAX_BURNING células acesas, MAX_NEW por segundo.
// Mestre: 'wildfire.ignite' (atear fogo na grama aqui), 'wildfire.clear' (limpar o queimado e reparar a vegetação),
// 'wildfire.state'; liga/desliga e velocidade pela configuração do fogo (destr.cfg: fire.spread, fire.speed,
// fire.humidity). "Apagar todos os incêndios" (destr.extinguish all) também apaga a grama (o carvão fica).
import { allLiveRooms } from '../rooms.js';
import { registerEntityKind } from '../../public/js/shared/entities.js';
import * as R from '../../public/js/destruction/rules.js';

const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' } };
const TILE = 16;
const MAX_N = 512;          // células por lado
const MAX_BURNING = 2500;   // células acesas ao mesmo tempo (limite do incêndio)
const MAX_NEW = 350;        // células novas por segundo
const BUCKET = 4;           // m — grade de busca dos objetos inflamáveis
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SEASON_FIRE = [[0, 0.75], [1, 1.1], [2, 1.35], [2.6, 1.4], [3, 0.6], [3.6, 0.6], [4, 0.75]];

/** Secura da estação (0 primavera · 1 verão · 2 outono · 3 inverno): o fogo anda mais no fim do verão/outono. */
function seasonFire(s) {
  s = ((s % 4) + 4) % 4;
  for (let k = 1; k < SEASON_FIRE.length; k++) {
    const [a, va] = SEASON_FIRE[k - 1], [b, vb] = SEASON_FIRE[k];
    if (s <= b) return va + (vb - va) * (s - a) / (b - a);
  }
  return 0.75;
}
const isVeg = e => e?.kind === 'prop' && (/^tree(-|$)/.test(e.primitive || '') || e.primitive === 'pack:bush');
const isTree = e => e?.kind === 'prop' && /^tree(-|$)/.test(e.primitive || '');

export function register(api) {
  registerEntityKind('wildfire', () => ({ name: 'Fogo na vegetação', grid: null, epoch: 0, tiles: {} }), 'Fogo na vegetação');
  const D = () => api.destruction || null;
  const sceneOf = (room, sid) => room.state.scenes[sid] || null;

  // ------------------------------------------------------------ estado em memória (por mesa e cena)
  function wfEntity(room, sid, S = null) {
    const sc = sceneOf(room, sid);
    if (!sc) return null;
    if (S?.entId && sc.entities[S.entId]?.kind === 'wildfire') return sc.entities[S.entId];
    for (const e of Object.values(sc.entities)) if (e.kind === 'wildfire') { if (S) S.entId = e.id; return e; }
    return null;
  }
  function stateOf(room, sid) {
    const all = (room._wf ||= new Map());
    let S = all.get(sid);
    if (S && S.entId && !sceneOf(room, sid)?.entities[S.entId]) S = null;   // o mestre apagou a camada
    if (S) return S;
    S = { entId: null, grid: null, fuel: null, cells: null, burning: new Map(), epoch: 0, dirty: new Set(), needAt: 0, pending: [], props: null, propsAt: 0, hurtAt: 0 };
    all.set(sid, S);
    const ent = wfEntity(room, sid, S);
    if (ent?.grid?.n) load(S, ent);
    return S;
  }
  function load(S, ent) {
    const g = ent.grid, n = g.n;
    S.grid = { minX: g.minX, minZ: g.minZ, cs: g.cs, n };
    S.epoch = ent.epoch || Date.now();
    S.cells = new Uint8Array(n * n * 4);
    S.burning.clear();
    const now = Date.now();
    for (const [key, b64] of Object.entries(ent.tiles || {})) {
      const [ti, tj] = key.split('_').map(Number);
      if (!Number.isFinite(ti) || !Number.isFinite(tj) || typeof b64 !== 'string') continue;
      const buf = Buffer.from(b64, 'base64');
      for (let lj = 0; lj < TILE; lj++) for (let li = 0; li < TILE; li++) {
        const i = ti * TILE + li, j = tj * TILE + lj;
        if (i >= n || j >= n) continue;
        const s = (lj * TILE + li) * 4, d = (j * n + i) * 4;
        if (s + 3 >= buf.length) continue;
        S.cells[d] = buf[s]; S.cells[d + 1] = buf[s + 1]; S.cells[d + 2] = buf[s + 2]; S.cells[d + 3] = buf[s + 3];
        const t = buf[s] | (buf[s + 1] << 8);
        if (t) { const end = S.epoch + (t - 1) * 1000 + buf[s + 2] * 1000; if (end > now) S.burning.set(j * n + i, end); }
      }
    }
  }
  function encodeTile(S, ti, tj) {
    const n = S.grid.n, out = Buffer.alloc(TILE * TILE * 4);
    for (let lj = 0; lj < TILE; lj++) for (let li = 0; li < TILE; li++) {
      const i = ti * TILE + li, j = tj * TILE + lj;
      if (i >= n || j >= n) continue;
      const s = (j * n + i) * 4, d = (lj * TILE + li) * 4;
      out[d] = S.cells[s]; out[d + 1] = S.cells[s + 1]; out[d + 2] = S.cells[s + 2]; out[d + 3] = S.cells[s + 3];
    }
    return out.toString('base64');
  }
  /** Mudança grande e frequente: sem o clone completo do applyEntityChanges (a camada pode ter centenas de blocos). */
  function applyLayer(room, sid, e, changes) {
    if (!changes || !Object.keys(changes).length) return;
    api.applyChanges(e, changes);
    api.scheduleSave(room);
    api.sendEntityUpdate(room, sid, e, e, changes, { by: SYS.user.id });
  }
  function flush(room, sid, S) {
    if (!S.dirty.size) return;
    const e = wfEntity(room, sid, S);
    if (!e) { S.dirty.clear(); return; }
    const ch = {};
    for (const key of S.dirty) { const [ti, tj] = key.split('_').map(Number); ch['tiles.' + key] = encodeTile(S, ti, tj); }
    S.dirty.clear();
    applyLayer(room, sid, e, ch);
  }

  /** Grade nova (ou igual): cria a camada se faltar; grade diferente zera as células. */
  function ensureGrid(room, sid, S, grid) {
    const same = S.grid && S.grid.n === grid.n && S.grid.cs === grid.cs && S.grid.minX === grid.minX && S.grid.minZ === grid.minZ;
    let e = wfEntity(room, sid, S);
    if (same && e) return e;
    const now = Date.now();
    S.grid = grid; S.epoch = now; S.cells = new Uint8Array(grid.n * grid.n * 4); S.burning.clear(); S.dirty.clear();
    if (!e) {
      api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: [{ kind: 'wildfire', name: 'Fogo na vegetação', position: [0, 0, 0], locked: true, grid, epoch: now, tiles: {} }] });
      e = wfEntity(room, sid, S);
    } else applyLayer(room, sid, e, { grid, epoch: now, tiles: {} });
    return e;
  }

  // ------------------------------------------------------------ ambiente: vento, chuva, neve, estação, umidade
  function envOf(sc, cfg) {
    const w = sc.weather || {};
    const wind = Array.isArray(w.wind) ? w.wind : [0.5, 0.2];
    const wx = Number(wind[0]) || 0, wz = Number(wind[1]) || 0, ws = Math.hypot(wx, wz);
    const I = clamp(Number(w.intensity ?? 0.5), 0, 1);
    const rain = w.type === 'rain' ? Math.max(0.05, I) : 0;
    const snow = w.type === 'snow' || w.snowCover?.enabled ? 1 : 0;
    const wet = !rain && (w.wetGround === true || w.wetGround === 1 || w.wetGround?.enabled) ? 1 : 0;
    const season = typeof sc.nature?.season === 'number' ? sc.nature.season : 1.2;
    const hum = clamp(Number(cfg.humidity ?? 0.3), 0, 1);
    const speed = clamp(Number(cfg.speed ?? 1), 0.1, 5);
    const mul = Math.max(0, seasonFire(season) * (1.3 - hum) * (1 - 0.88 * rain) * (snow ? 0.12 : 1) * (wet ? 0.5 : 1));
    return { wx: ws > 1e-4 ? wx / ws : 0, wz: ws > 1e-4 ? wz / ws : 0, ws, rain, snow, mul, speed, durMul: rain ? 0.7 : 1 };
  }

  // ------------------------------------------------------------ células
  const cellT = (S, idx) => S.cells[idx * 4] | (S.cells[idx * 4 + 1] << 8);
  function rebase(room, sid, S, now) {
    // ~18 h de relógio: o que já queimou vira "queimado faz tempo" (t = 1, 1 s) e a origem anda
    const shift = Math.max(0, Math.floor((now - S.epoch) / 1000) - 60);
    const n = S.grid.n;
    for (let idx = 0; idx < n * n; idx++) {
      const t = cellT(S, idx);
      if (!t) continue;
      const nt = S.burning.has(idx) ? Math.max(1, t - shift) : 1;
      S.cells[idx * 4] = nt & 255; S.cells[idx * 4 + 1] = nt >> 8;
      if (!S.burning.has(idx)) S.cells[idx * 4 + 2] = 1;
    }
    S.epoch += shift * 1000;
    const e = wfEntity(room, sid, S);
    const tiles = {};
    const nt = Math.ceil(n / TILE);
    for (let tj = 0; tj < nt; tj++) for (let ti = 0; ti < nt; ti++) {
      let any = false;
      for (let lj = 0; lj < TILE && !any; lj++) for (let li = 0; li < TILE; li++) { const i = ti * TILE + li, j = tj * TILE + lj; if (i < n && j < n && cellT(S, j * n + i)) { any = true; break; } }
      if (any) tiles[ti + '_' + tj] = encodeTile(S, ti, tj);
    }
    S.dirty.clear();
    if (e) applyLayer(room, sid, e, { epoch: S.epoch, tiles });
  }
  function igniteCell(room, sid, S, idx, now, env, force = false) {
    if (cellT(S, idx)) return false;
    const f = S.fuel ? S.fuel[idx] : 0;
    if (!f && !force) return false;
    const ff = (f || 90) / 255;
    let t = Math.floor((now - S.epoch) / 1000) + 1;
    if (t > 65000) { rebase(room, sid, S, now); t = Math.floor((now - S.epoch) / 1000) + 1; }
    const dur = clamp(Math.round((4 + 6 * ff) * (0.8 + Math.random() * 0.4) * env.durMul), 3, 60);
    const c = idx * 4;
    S.cells[c] = t & 255; S.cells[c + 1] = t >> 8; S.cells[c + 2] = dur; S.cells[c + 3] = Math.round(150 + 105 * ff);
    S.burning.set(idx, S.epoch + (t - 1) * 1000 + dur * 1000);
    const n = S.grid.n;
    S.dirty.add(Math.floor((idx % n) / TILE) + '_' + Math.floor(Math.floor(idx / n) / TILE));
    return true;
  }
  /** Chuva/mestre apagando: para de queimar agora; o carvão fica proporcional ao que já queimou. */
  function quenchCell(S, idx, now) {
    const c = idx * 4, t = cellT(S, idx);
    if (!t) return;
    const t0 = S.epoch + (t - 1) * 1000, dur = S.cells[c + 2] || 1;
    const el = Math.max(0, (now - t0) / 1000);
    if (el < dur) {
      S.cells[c + 2] = clamp(Math.ceil(el), 1, 255);
      S.cells[c + 3] = Math.round(S.cells[c + 3] * clamp(el / dur + 0.15, 0.2, 1));
    }
    S.burning.delete(idx);
    const n = S.grid.n;
    S.dirty.add(Math.floor((idx % n) / TILE) + '_' + Math.floor(Math.floor(idx / n) / TILE));
  }
  const cellOf = (S, x, z) => {
    const g = S.grid; if (!g) return -1;
    const i = Math.floor((x - g.minX) / g.cs), j = Math.floor((z - g.minZ) / g.cs);
    return i < 0 || j < 0 || i >= g.n || j >= g.n ? -1 : j * g.n + i;
  };
  /** Acende as células com combustível num raio (m). p = chance de cada uma. */
  function igniteArea(room, sid, S, x, z, r, now, env, p = 1, force = false) {
    if (!S.cells) return 0;
    const g = S.grid, k = Math.ceil(r / g.cs);
    const ci = Math.floor((x - g.minX) / g.cs), cj = Math.floor((z - g.minZ) / g.cs);
    let n = 0;
    for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= g.n || j >= g.n) continue;
      const cx = g.minX + (i + 0.5) * g.cs, cz = g.minZ + (j + 0.5) * g.cs;
      if (Math.hypot(cx - x, cz - z) > r + g.cs * 0.5) continue;
      if (p < 1 && Math.random() >= p) continue;
      if (S.burning.size >= MAX_BURNING) return n;
      if (igniteCell(room, sid, S, j * g.n + i, now, env, force)) n++;
    }
    return n;
  }

  // ------------------------------------------------------------ objetos inflamáveis (busca por vizinhança)
  function crownR(e) {
    const p = e.params || {}, s = Math.max(Math.abs(e.scale?.[0] ?? 1), Math.abs(e.scale?.[2] ?? 1));
    if (e.primitive === 'pack:bush') return 0.7 * s;
    const sp = p.species || (/pine/.test(e.primitive) ? 'pine' : 'oak');
    const H = Number(p.height) || (sp === 'pine' ? 9 : 6);
    return (sp === 'pine' ? H * 0.3 : sp === 'palm' ? H * 0.38 : sp === 'dead' ? H * 0.25 : H * 0.36) * s;
  }
  function propIndex(sc, S, now, force = false) {
    if (S.props && !force && now - S.propsAt < 3000) return S.props;
    const map = new Map();
    for (const e of Object.values(sc.entities)) {
      if (e.kind !== 'prop' || e.roof || (e.position?.[1] ?? 0) > 3 || e.primitive === 'floor') continue;
      const p = R.propProfile(e);
      if (!p.flam && !p.explosive) continue;
      const veg = isVeg(e);
      const r = veg ? crownR(e) : R.propRadius(e);
      const it = { e, x: e.position[0], z: e.position[2], r, flam: p.flam || 0.5, veg, tree: isTree(e) };
      const k = bkey(Math.floor(it.x / BUCKET), Math.floor(it.z / BUCKET));
      let b = map.get(k); if (!b) map.set(k, b = []); b.push(it);
    }
    S.props = map; S.propsAt = now;
    return map;
  }
  const bkey = (a, b) => (a + 4096) * 8192 + (b + 4096);   // chave numérica (sem string por consulta)
  function near(map, x, z, r, fn) {
    const k0 = Math.floor((x - r) / BUCKET), k1 = Math.floor((x + r) / BUCKET), m0 = Math.floor((z - r) / BUCKET), m1 = Math.floor((z + r) / BUCKET);
    for (let a = k0; a <= k1; a++) for (let b = m0; b <= m1; b++) { const L = map.get(bkey(a, b)); if (L) for (const it of L) fn(it); }
  }
  const canBurn = e => !e.burn && !['ash', 'exploded', 'burnt', 'broken'].includes(e.wreck?.s) && !e.hidden;
  function quenchProp(room, sid, e, now) {
    const prog = clamp((now - e.burn.t0) / Math.max(1, e.burn.dur), 0, 1);
    const charred = Math.round(Math.min(1.6, Math.max(Number(e.charred) || 0, prog * 1.6)) * 100) / 100;
    D()?.extinguish(room, sid, e);
    if (isVeg(e) && charred > 0.02) api.applyEntityChanges(SYS, room, sid, e, { charred });
  }

  // ------------------------------------------------------------ combustível (anfitrião)
  function hasTerrain(sc) { for (const e of Object.values(sc.entities)) if (e.kind === 'terrain') return true; return false; }
  function requestFuel(room, sid, S, now) {
    if (now - S.needAt < 4000) return;
    S.needAt = now;
    const host = [...room.clients].find(c => c.user && c.cid === room.hostCid);
    if (host) api.send(host, { t: 'wildfire.needFuel', sceneId: sid });
  }

  // ------------------------------------------------------------ relógio
  function tickScene(room, sid, now, burningProps) {
    const sc = sceneOf(room, sid);
    if (!sc) { room._wf?.delete(sid); return; }
    const S = stateOf(room, sid);
    const cfg = D()?.cfgOf(room, sid)?.fire || { spread: true, speed: 1 };
    const env = envOf(sc, cfg);
    if (!S.fuel && (burningProps.length || S.burning.size) && hasTerrain(sc)) requestFuel(room, sid, S, now);
    const spread = cfg.spread !== false;
    const tp0 = performance.now();
    const map = propIndex(sc, S, now);
    const tp1 = performance.now();
    let fresh = 0;
    const newCells = [];
    // 1) células acesas: apagam com a chuva, acendem vizinhas, acendem o que está em cima
    if (S.cells && S.burning.size) {
      const g = S.grid, n = g.n;
      for (const [idx, end] of [...S.burning]) {
        if (now >= end) { S.burning.delete(idx); continue; }
        if (env.rain > 0 && Math.random() < env.rain * 0.22) { quenchCell(S, idx, now); continue; }
        if (!spread) continue;
        const i = idx % n, j = (idx - i) / n;
        if (fresh < MAX_NEW && S.burning.size < MAX_BURNING) {
          for (const [di, dj] of NB) {
            const ni = i + di, nj = j + dj;
            if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
            const nidx = nj * n + ni;
            if (cellT(S, nidx)) continue;
            const f = S.fuel ? S.fuel[nidx] : 0;
            if (!f) continue;
            const diag = di && dj;
            const dot = (di * env.wx + dj * env.wz) / (diag ? 1.4142 : 1);
            const wf = clamp(1 + 1.5 * dot * env.ws, 0.12, 4);
            const p = 0.17 * env.speed * (f / 255) * wf * env.mul * (diag ? 0.7 : 1);   // frente de fogo (~0,3–1 m/s com vento)
            if (Math.random() < p && igniteCell(room, sid, S, nidx, now, env)) { fresh++; newCells.push(nidx); }
          }
          // fagulhas: com vento forte o fogo pula alguns metros para a frente
          if (env.ws > 0.8 && Math.random() < 0.03 * env.ws * env.mul * env.speed) {
            const k = 2 + Math.random() * 2 * env.ws;
            const ti = Math.round(i + env.wx * k), tj = Math.round(j + env.wz * k);
            if (ti >= 0 && tj >= 0 && ti < n && tj < n && igniteCell(room, sid, S, tj * n + ti, now, env)) { fresh++; newCells.push(tj * n + ti); }
          }
        }
        // o que está em cima da célula pega fogo
        const cx = g.minX + (i + 0.5) * g.cs, cz = g.minZ + (j + 0.5) * g.cs;
        near(map, cx, cz, g.cs + 1, it => {
          if (!canBurn(it.e)) return;
          const reach = g.cs * 0.75 + (it.veg ? Math.min(it.r, 1.2) * 0.6 : it.r * 0.6);
          if (Math.hypot(it.x - cx, it.z - cz) > reach) return;
          if (Math.random() < 0.25 * it.flam * env.mul * env.speed) D()?.ignite(room, sid, it.e);
        });
      }
    }
    const tp2 = performance.now();
    // 2) objetos queimando: acendem a grama embaixo; árvores/arbustos passam o fogo de copa em copa
    for (const e of burningProps) {
      if (!e.burn || e.kind !== 'prop') continue;
      const veg = isVeg(e);
      const age = now - e.burn.t0, prog = clamp(age / Math.max(1, e.burn.dur), 0, 1);
      // chuva apaga a vegetação (o que queimou fica preto)
      if (veg && env.rain > 0 && Math.random() < env.rain * 0.08) { quenchProp(room, sid, e, now); continue; }
      if (!spread) continue;
      const x = e.position[0], z = e.position[2], low = (e.position[1] ?? 0) < 3;
      const r = veg ? crownR(e) : R.propRadius(e);
      if (S.cells && low && age > 1500 && !D()?.isVehicle?.(e)) { // V9 (3.2b): veículo queimando não acende a grama
        fresh += igniteArea(room, sid, S, x, z, (veg ? Math.min(r, 1.2) : r) * 0.6 + 0.6, now, env, 0.35 * env.mul * env.speed);
        if (isTree(e) && prog > 0.25) fresh += igniteArea(room, sid, S, x + env.wx * env.ws, z + env.wz * env.ws, r, now, env, 0.06 * env.mul * env.speed);
      }
      if (veg && prog > 0.15) {
        const ox = x + env.wx * env.ws * 1.2, oz = z + env.wz * env.ws * 1.2;
        near(map, ox, oz, r + 6, it => {
          if (it.e === e || !it.veg || !canBurn(it.e)) return;
          const gap = Math.hypot(it.x - ox, it.z - oz) - r - it.r;
          if (gap > 1.2) return;
          const p = 0.16 * env.speed * it.flam * env.mul * clamp(1 - gap / 1.2, 0.15, 1) * (isTree(e) ? 1 : 0.6);
          if (Math.random() < p) D()?.ignite(room, sid, it.e);
        });
      }
    }
    const tp3 = performance.now();
    // 3) quem está no meio do fogo se queima (a cada 2 s)
    if (S.cells && S.burning.size && now - S.hurtAt > 2000 && D()?.cfgOf(room, sid)?.fire?.hurt !== false) {
      S.hurtAt = now;
      const list = [];
      for (const t of Object.values(sc.entities)) {
        if (t.kind !== 'token' || t.hidden) continue;
        const tp = api.livePos?.(room, sid, t) || t.position; // V9 (3.2c): onde ele está agora
        if ((tp?.[1] ?? 0) > 3) continue;
        const idx = cellOf(S, tp[0], tp[2]);
        if (idx >= 0 && S.burning.has(idx)) list.push({ id: t.id, amount: 1 + Math.floor(Math.random() * 3), type: 'fogo' });
      }
      if (list.length) D()?.hurt(room, sid, list);
    }
    const tp4 = performance.now();
    flush(room, sid, S);
    const r2 = v => Math.round(v * 100) / 100;
    S.prof = { index: r2(tp1 - tp0), cells: r2(tp2 - tp1), props: r2(tp3 - tp2), hurt: r2(tp4 - tp3), flush: r2(performance.now() - tp4), burningProps: burningProps.length };
    return fresh;
  }

  function tickRoom(room) {
    const now = Date.now();
    const bySid = new Map();
    const idx = D()?.burnIndex?.(room);
    if (idx) for (const { sid, id } of idx.values()) {
      const e = sceneOf(room, sid)?.entities[id];
      if (!e?.burn) continue;
      let L = bySid.get(sid); if (!L) bySid.set(sid, L = []); L.push(e);
    }
    for (const [sid, S] of room._wf || []) if (S.burning.size && !bySid.has(sid)) bySid.set(sid, []);
    for (const [sid, L] of bySid) {
      const t0 = performance.now();
      try { tickScene(room, sid, now, L); } catch (err) { console.warn('[fogo na vegetação]', err); }
      const S = room._wf?.get(sid);
      if (S) S.tickMs = Math.round((performance.now() - t0) * 100) / 100;   // medida (wildfire.state)
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (![...room.clients].some(c => c.user)) continue;
      try { tickRoom(room); } catch (err) { console.warn('[fogo na vegetação] relógio', err); }
    }
  }, 1000);
  timer.unref?.();

  // ------------------------------------------------------------ handlers
  const H = api.handlers;
  const num = v => (Number.isFinite(+v) ? +v : NaN);

  // anfitrião (mestre) manda o combustível da cena: grade + 1 byte por célula
  H['wildfire.fuel'] = (client, room, msg) => {
    api.requireGM(client);
    const sid = msg.sceneId;
    if (!sceneOf(room, sid)) throw new Error('Cena não encontrada');
    const g = msg.grid || {};
    const grid = { minX: num(g.minX), minZ: num(g.minZ), cs: num(g.cs), n: Math.round(num(g.n)) };
    if (![grid.minX, grid.minZ, grid.cs, grid.n].every(Number.isFinite) || grid.n < 2 || grid.n > MAX_N || grid.cs < 0.5 || grid.cs > 16) throw new Error('Grade inválida');
    const buf = Buffer.from(String(msg.fuel || ''), 'base64');
    if (buf.length !== grid.n * grid.n) throw new Error('Combustível inválido');
    const S = stateOf(room, sid);
    ensureGrid(room, sid, S, grid);
    S.fuel = new Uint8Array(buf);
    S.fuelAt = Date.now();
    // fogo pedido antes do combustível chegar
    const now = Date.now();
    const sc = sceneOf(room, sid);
    const env = envOf(sc, D()?.cfgOf(room, sid)?.fire || {});
    for (const p of S.pending.splice(0)) if (now - p.at < 20000) igniteArea(room, sid, S, p.x, p.z, p.r, now, env, 1, p.force);
    flush(room, sid, S);
    return { ok: true, cells: grid.n * grid.n };
  };

  // mestre: atear fogo na grama/vegetação num ponto (raio em m)
  H['wildfire.ignite'] = (client, room, msg) => {
    api.requireGM(client);
    const sid = msg.sceneId, sc = sceneOf(room, sid);
    if (!sc) throw new Error('Cena não encontrada');
    const x = num(msg.x), z = num(msg.z), r = clamp(num(msg.r) || 1.5, 0.3, 12);
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error('Posição inválida');
    const S = stateOf(room, sid), now = Date.now();
    const env = envOf(sc, D()?.cfgOf(room, sid)?.fire || {});
    let cells = 0, props = 0;
    if (S.fuel) cells = igniteArea(room, sid, S, x, z, r, now, env, 1, !!msg.force);
    else if (hasTerrain(sc)) { S.pending.push({ x, z, r, at: now, force: !!msg.force }); S.needAt = 0; requestFuel(room, sid, S, now); }
    near(propIndex(sc, S, now, true), x, z, r + 2, it => {
      if (!canBurn(it.e) || Math.hypot(it.x - x, it.z - z) > r + Math.min(it.r, 1.5) * 0.5) return;
      if (D()?.ignite(room, sid, it.e)) props++;
    });
    flush(room, sid, S);
    return { cells, props, waiting: !S.fuel && hasTerrain(sc) };
  };

  // mestre: limpar o queimado (grama volta, árvores/arbustos carbonizados voltam ao normal)
  H['wildfire.clear'] = (client, room, msg) => {
    api.requireGM(client);
    const sid = msg.sceneId, sc = sceneOf(room, sid);
    if (!sc) throw new Error('Cena não encontrada');
    const S = stateOf(room, sid);
    let cells = 0;
    if (S.cells) { for (let i = 0; i < S.cells.length; i += 4) if (S.cells[i] || S.cells[i + 1]) cells++; S.cells.fill(0); }
    S.burning.clear(); S.dirty.clear(); S.epoch = Date.now();
    const e = wfEntity(room, sid, S);
    if (e) applyLayer(room, sid, e, { tiles: {}, epoch: S.epoch });
    let veg = 0;
    if (msg.vegetation !== false) for (const v of Object.values(sc.entities)) {
      if (!isVeg(v)) continue;
      if (v.burn) D()?.extinguish(room, sid, v);
      if (v.wreck || v.charred) { D()?.repairEntity(room, sid, v); if (v.charred) api.applyEntityChanges(SYS, room, sid, v, { charred: null }); veg++; }
    }
    S.props = null;
    return { cells, veg };
  };

  H['wildfire.state'] = (client, room, msg) => {
    api.requireGM(client);
    const S = stateOf(room, msg.sceneId);
    // região opcional (x, z, r): conta só as células dentro dela
    const rx = num(msg.x), rz = num(msg.z), rr = num(msg.r);
    const inside = idx => {
      if (!Number.isFinite(rr) || !S.grid) return true;
      const n = S.grid.n, i = idx % n, j = (idx - i) / n;
      return Math.hypot(S.grid.minX + (i + 0.5) * S.grid.cs - rx, S.grid.minZ + (j + 0.5) * S.grid.cs - rz) <= rr;
    };
    let burnt = 0, burning = 0;
    if (S.cells) for (let i = 0; i < S.cells.length; i += 4) if ((S.cells[i] || S.cells[i + 1]) && inside(i / 4)) burnt++;
    for (const idx of S.burning.keys()) if (inside(idx)) burning++;
    let fuelCells = 0;
    if (S.fuel) for (const f of S.fuel) if (f) fuelCells++;
    return { grid: S.grid, fuel: !!S.fuel, fuelCells, burning, burnt, epoch: S.epoch, tickMs: S.tickMs ?? null, prof: S.prof || null };
  };

  // "Apagar todos os incêndios"/"Apagar fogo" do mestre: a vegetação guarda o quanto queimou; tudo → grama também
  const origExt = H['destr.extinguish'];
  if (origExt) H['destr.extinguish'] = (client, room, msg) => {
    api.requireGM(client);
    const sc = sceneOf(room, msg.sceneId);
    const now = Date.now();
    const list = msg.all ? Object.values(sc?.entities || {}).filter(e => e.burn) : [].concat(msg.ids || msg.id).map(id => sc?.entities[id]).filter(Boolean);
    const char = new Map();
    for (const e of list) if (isVeg(e) && e.burn) char.set(e, Math.round(Math.min(1.6, Math.max(Number(e.charred) || 0, clamp((now - e.burn.t0) / Math.max(1, e.burn.dur), 0, 1) * 1.6)) * 100) / 100);
    const res = origExt(client, room, msg);
    for (const [e, c] of char) if (c > 0.02 && sc?.entities[e.id]) api.applyEntityChanges(SYS, room, msg.sceneId, e, { charred: c });
    if (msg.all) {
      const S = room._wf?.get(msg.sceneId);
      if (S?.cells) { for (const idx of [...S.burning.keys()]) quenchCell(S, idx, now); flush(room, msg.sceneId, S); }
    }
    return res;
  };
  // "Reparar": a vegetação reparada perde o carvão; "reparar tudo" limpa também a grama queimada
  const origRepair = H['destr.repair'];
  if (origRepair) H['destr.repair'] = (client, room, msg) => {
    const res = origRepair(client, room, msg);
    const sc = sceneOf(room, msg.sceneId);
    const ids = msg.all ? Object.keys(sc?.entities || {}) : msg.groupId ? Object.values(sc?.entities || {}).filter(e => e.groupId === msg.groupId).map(e => e.id) : [].concat(msg.ids || msg.id);
    for (const id of ids) { const e = sc?.entities[id]; if (e && isVeg(e) && e.charred) api.applyEntityChanges(SYS, room, msg.sceneId, e, { charred: null }); }
    if (msg.all) try { H['wildfire.clear'](client, room, { sceneId: msg.sceneId, vegetation: false }); } catch { /* sem camada */ }
    return res;
  };

  // V5 (pacote Q2): água (mangueira, balde, hidrante) apaga as células acesas num raio; as que ainda não queimaram
  // ficam molhadas (sem combustível até o anfitrião mandar o combustível de novo) — aceiro de água
  api.wildfire = {
    /** → { cells: apagadas, wet: molhadas } */
    quench(room, sid, x, z, r, { wet = true } = {}) {
      const S = room._wf?.get(sid);
      if (!S?.cells || !S.grid) return { cells: 0, wet: 0 };
      const now = Date.now(), g = S.grid;
      let cells = 0, w = 0;
      for (const idx of [...S.burning.keys()]) {
        const i = idx % g.n, j = (idx - i) / g.n;
        if (Math.hypot(g.minX + (i + 0.5) * g.cs - x, g.minZ + (j + 0.5) * g.cs - z) > r + g.cs * 0.5) continue;
        quenchCell(S, idx, now); cells++;
      }
      if (wet && S.fuel) {
        const k = Math.ceil(r / g.cs), ci = Math.floor((x - g.minX) / g.cs), cj = Math.floor((z - g.minZ) / g.cs);
        for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) {
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= g.n || j >= g.n) continue;
          if (Math.hypot(g.minX + (i + 0.5) * g.cs - x, g.minZ + (j + 0.5) * g.cs - z) > r) continue;
          const idx = j * g.n + i;
          if (S.fuel[idx]) { S.fuel[idx] = 0; w++; }
        }
      }
      if (cells) flush(room, sid, S);
      return { cells, wet: w };
    },
    /** Células acesas num raio (sem mudar nada). */
    burningNear(room, sid, x, z, r) {
      const S = room._wf?.get(sid);
      if (!S?.grid || !S.burning.size) return 0;
      const g = S.grid;
      let n = 0;
      for (const idx of S.burning.keys()) { const i = idx % g.n, j = (idx - i) / g.n; if (Math.hypot(g.minX + (i + 0.5) * g.cs - x, g.minZ + (j + 0.5) * g.cs - z) <= r) n++; }
      return n;
    },
    /** Objeto/árvore queimando apagado pela água (guarda o carvão da vegetação). */
    quenchProp: (room, sid, e) => { if (e?.burn) quenchProp(room, sid, e, Date.now()); },
  };
}
