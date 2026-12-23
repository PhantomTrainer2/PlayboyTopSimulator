// V5 (pacote Q2) — ÁGUA, BOMBEIROS E BARRO (servidor) — itens 78, 79 e 85.
//
// 79 torneiras e recipientes: abrir/fechar torneira (prop.tap.on), beber da torneira/poço/fonte, encher recipientes
//    (item.data.water/cap) em torneira, chuveiro/banheira, poço, fonte, pia batismal, onsen, hidrante, tanque do
//    caminhão de bombeiros e em qualquer água grande da cena (waterInfo, a mesma conta do cliente); beber do
//    recipiente (sede/estômago/bexiga pelo pacote N/Q1), jogar a água (apaga fogo pequeno da grama e de objetos,
//    molha tokens — o molhado esfria pela temperatura do pacote O —, rega mudas plantadas), esvaziar.
// 78 hidrantes e bombeiros: registro aberto (qualquer um perto) ou hidrante quebrado (destruição) = vazamento que se
//    espalha pela grade de inundação do pacote Q1 (api.bathroom.leakers) e apaga o fogo por onde a água passa; o
//    mestre fecha o registro geral/conserta/seca. Mangueira: token.nozzle = { src, from?, on, aim? } — pega no
//    carretel do caminhão (gasta o tanque prop.ftruck.water) ou na mangueira acoplada a um hidrante (prop.hydrant.hose,
//    água sem fim); jato 2×/s apaga as células do fogo da grama (api.wildfire.quench) e objetos em chamas (água
//    acumulada por objeto, maior = mais litros), molha quem está no caminho. Caminhão ligado a um hidrante enche o
//    tanque (prop.ftruck.link). Mangueira esticada demais escapa da mão.
// 85 barro: o cliente do dono (ou o anfitrião do mestre, para NPCs) avisa 'fw.mud' quando o token anda/corre/deita/cai
//    em terra ou grama molhada pela chuva; o servidor confere a chuva e grava token.mud = { f (pés/canelas), b (corpo) }
//    e a sujeira 🧼 (api.bathroom.addDirt). Chuveiro/banheira ligados, água funda e o jato da mangueira lavam; o barro
//    seco sai sozinho devagar (tempo do mestre).
// Mensagens: fw.tap {id, on?, tokenId?} · fw.sip {id?, tokenId} · fw.fill {tokenId, itemId, srcId?, at?} ·
//   fw.drink {tokenId, itemId} · fw.pour {tokenId, itemId, at?, mode: 'throw'|'water'|'empty'} ·
//   fw.hydrant {id, op: 'open'|'close'|'shut'|'unshut'|'repair'|'dry'|'detach', tokenId?} ·
//   fw.hose {tokenId, op: 'take'|'drop'|'attach'|'detach'|'jet'|'aim', srcId?, hydrantId?, on?, aim?, dir?: {yaw, pitch}, cannon?} ·
//   V8 (B2): dir = mira livre (yaw/pitch do app.aim) · cannon = operar o canhão do teto do caminhão · fw.wet (mestre) {op:'age'|'clear'} +
//   servidor → todos { t: 'fw.wet', sceneId, spots } (pontos molhados da cena: scene.fwWet) ·
//   fw.link {truckId, hydrantId|null, tokenId?} · fw.mud {tokenId, k: 'walk'|'run'|'lie'|'fall', s, dt} ·
//   mestre: fw.cfg {changes} · fw.truck {id, water} · fw.token {tokenIds, mud: {f,b}|null}
//   servidor → todos: fx 'fw.fx' { k: 'fill'|'sip'|'throw'|'couple'|'splash', … }
import {
  fwCfg, FW_DEFAULT, isVessel, vesselCap, waterIn, GULP, waterNutrition, isTap, isHydrant, isFireTruck, isStill, isShowerish,
  sourcePoint, sourceKind, hoseStart, truckWater, hydrantLeak, jetEnds, mudOf, propPoint, HYD, FT, cannonPoint, cleanDir, jetTrace, WET_MAX, wetFade,
  isPipe, isLoose, hydrantUsable, hydrantFixed,
} from '../../public/js/firewater/model.js';
import { structureBetween } from '../../public/js/shared/reach.js';
import { isWasher, insideWasher } from '../../public/js/bathroom/model.js';
import { waterInfo } from '../../public/js/engine/water.js';
import * as R from '../../public/js/destruction/rules.js';
import { allLiveRooms } from '../rooms.js';

const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
const GMSYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' }; // V9 (3.2d): criar/apagar o cano e o hidrante
const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;
const r3 = n => Math.round(n * 1000) / 1000;
const clampN = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const isPt = p => Array.isArray(p) && p.length === 3 && p.every(v => Number.isFinite(Number(v)) && Math.abs(Number(v)) < 1e6);
const REACH = 2.4, TRUCK_REACH = 3.2;

export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, applyEntityChanges, scheduleSave, newId, messageGuards } = api;
  const cfgOf = room => fwCfg(room.state.settings);
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const isDead = (room, t) => (api.isDeadTok ? api.isDeadTok(room, t) : api.isDeadToken?.(room, t));
  const fx = (room, sid, data) => broadcast(room, { t: 'fx', sceneId: sid, fx: data, by: null });
  const set = (room, sid, e, ch) => applyEntityChanges(SYS, room, sid, e, ch);
  function emote(room, tok, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: null, type: 'emote', text: String(text).slice(0, 300), speaker: { name: tok?.name || 'Alguém', tokenId: tok?.id, actorId: tok?.actorId || null }, rollMode: 'public' };
    room.state.chat.push(out);
    if (room.state.chat.length > 500) room.state.chat.splice(0, room.state.chat.length - 500);
    broadcast(room, { t: 'chat.message', message: out });
  }
  /** Token que o cliente controla (dono ou mestre), vivo. */
  function actor(client, room, sc, id, { vehicleOk = false } = {}) {
    const tok = sc.entities[id];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
    if (isDead(room, tok)) throw new Error('☠️ Personagem morto não interage com nada.');
    if (!vehicleOk && (tok.vehicleId || tok.mountId)) throw new Error('Desça do veículo primeiro.');
    return tok;
  }
  /** Token do jogador mais perto de um ponto (quando o pedido não diz qual). */
  function nearestOwn(client, room, sc, pos, max) {
    let best = null, bd = max;
    for (const id in sc.entities) {
      const t = sc.entities[id];
      if (t?.kind !== 'token' || !(isGM(client) || ownsEntity(client, room, t)) || isDead(room, t)) continue;
      const d = flat(t.position, pos);
      if (d <= bd) { bd = d; best = t; }
    }
    return best;
  }
  const near = (client, tok, p, max, what = 'Chegue mais perto') => { if (!isGM(client) && flat(tok.position, p) > max) throw new Error(what + '.'); };
  const handPoint = tok => { const f = Number(tok.facing) || 0, h = Math.min(2.2, Math.max(0.8, Number(tok.collider?.height) || 1.7)); return [tok.position[0] + Math.cos(f) * 0.35, tok.position[1] + h * 0.58, tok.position[2] + Math.sin(f) * 0.35]; };
  const face = (room, sid, tok, p) => { const d = flat(tok.position, p); if (d > 0.05) set(room, sid, tok, { facing: r3(Math.atan2(p[2] - tok.position[2], p[0] - tok.position[0])) }); };

  const wetAt = new Map(); // tokenId → próximo instante de molhar pelo jato/hidrante
  const lists = new Map(); // "roomId|sid" → { jets, trucks, hydrants, muddy, washers, at } (refeito 1×/s ou quando muda)
  const dirty = (room, sid) => lists.delete(room.state.id + '|' + sid);
  const hosedAt = new Map(); // V8 (B2): "roomId|tokenId" → { t (último acerto do jato), sid, id, room } — quem está caído tremendo
  const wetFlush = new Map(); // V8 (B2): "roomId|sid" → { dirty, at } (envio dos pontos molhados no máx. ~1×/s)
  const aimAtMap = new Map(); // V8 (B2): tokenId → instante da última mira aceita (limita ~10×/s)
  const _J = { from: [0, 0, 0], to: [0, 0, 0], d: 0, T: 0.5, ground: 0, yaw: 0, pitch: 0, wall: false, nx: 0, nz: 0, wallId: null };

  // ---------------------------------------------------------------- recipientes no inventário
  function vesselOf(room, sid, tok, itemId) {
    if (!api.inventory) throw new Error('Inventário indisponível');
    const it = (api.inventory.get(room, sid, tok.id)?.items || []).find(x => x.id === itemId);
    if (!it) throw new Error('O recipiente não está com este personagem');
    if (!isVessel(it)) throw new Error('Isto não é um recipiente');
    return it;
  }
  function setWater(room, sid, tok, itemId, water) {
    const items = (api.inventory.get(room, sid, tok.id)?.items || []).map(x => (x.id === itemId ? { ...x, data: { ...(x.data || {}), cap: vesselCap(x), water: r2(Math.max(0, water)) } } : x));
    api.inventory.commit(room, sid, tok.id, items);
  }

  // ---------------------------------------------------------------- água grande (rio, lago, mar, piscina)
  function bigWater(sc, x, z, y) {
    for (const id in sc.entities) {
      const w = sc.entities[id];
      if (w?.kind !== 'water') continue;
      let info = null;
      try { info = waterInfo(w, x, z); } catch { info = null; }
      if (info && Math.abs(info.level - y) < 2.2) return { e: w, info };
    }
    return null;
  }

  // ---------------------------------------------------------------- água no fogo
  const fireWater = new Map(); // "roomId|entId" → { L, t }
  const isVeh = e => /^(veh|mount):/.test(e?.primitive || '');
  function fireRadius(e) {
    if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') return e.a && e.b ? Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) / 2 : 1;
    if (isVeh(e)) return 2.3;
    if (/^tree(-|$)/.test(e.primitive || '')) return 1.8 * Math.abs(e.scale?.[0] ?? 1);
    return R.propRadius(e);
  }
  /** L litros de água num objeto em chamas: apaga quando acumula o que o tamanho pede. → true se apagou */
  function waterOnFire(room, sid, e, L, cfg) {
    if (!e?.burn) return false;
    const rad = fireRadius(e);
    const need = (3 + 9 * rad * rad) * cfg.fireNeed;
    const key = room.state.id + '|' + e.id, now = Date.now();
    const m = fireWater.get(key);
    const acc = (m && now - m.t < 20000 ? m.L : 0) + L;
    if (acc < need) { fireWater.set(key, { L: acc, t: now }); return false; }
    fireWater.delete(key);
    if (api.wildfire?.quenchProp) api.wildfire.quenchProp(room, sid, e);
    else api.destruction?.extinguish(room, sid, e);
    return true;
  }
  /** Objetos em chamas da cena (índice da destruição). */
  function burningIn(room, sid) {
    const out = [];
    const idx = api.destruction?.burnIndex?.(room);
    const sc = room.state.scenes[sid];
    if (!idx || !sc) return out;
    for (const { sid: s, id } of idx.values()) { if (s !== sid) continue; const e = sc.entities[id]; if (e?.burn) out.push(e); }
    return out;
  }
  /** Água caindo numa área (balde, jato, vazamento): grama, objetos, tokens, mudas. → resumo */
  function soak(room, sid, sc, at, r, L, cfg, { by = null, wet = 0.6, plants = true } = {}) {
    const res = { cells: 0, fires: 0, tokens: 0, plants: 0 };
    const q = api.wildfire?.quench?.(room, sid, at[0], at[2], r);
    if (q) res.cells = q.cells;
    const stats = (room._fwStats ||= { cells: 0, fires: 0, wet: 0 });
    for (const e of burningIn(room, sid)) {
      const c = R.centerOf(e);
      if (Math.hypot(c[0] - at[0], c[2] - at[2]) > r + fireRadius(e) * 0.8 || Math.abs((c[1] || 0) - at[1]) > 4) continue;
      if (waterOnFire(room, sid, e, L, cfg)) res.fires++;
    }
    stats.cells += res.cells; stats.fires += res.fires; stats.wet += q?.wet || 0;
    const now = Date.now();
    for (const id in sc.entities) {
      const e = sc.entities[id];
      if (!e?.position) continue;
      if (e.kind === 'token') {
        if (e.id === by || Math.hypot(e.position[0] - at[0], e.position[2] - at[2]) > r + 0.35 || Math.abs(e.position[1] - at[1]) > 2.2) continue;
        fx(room, sid, { type: 'water.wet', id: e.id, amount: wet });
        washMud(room, sid, e, 0.3);
        res.tokens++;
      } else if (plants && e.kind === 'prop' && e.params?.planted?.minutes > 0 && Math.hypot(e.position[0] - at[0], e.position[2] - at[2]) <= r + 0.7) {
        const P = e.params.planted, total = P.minutes * 60000;
        if (now - (P.at || 0) >= total) continue;
        set(room, sid, e, { 'params.planted.at': Math.round((P.at || now) - total * Math.min(0.3, 0.12 * L)) });
        res.plants++;
      }
    }
    return res;
  }

  // ---------------------------------------------------------------- torneiras
  handlers['fw.tap'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.id];
    if (!isTap(e)) throw new Error('Torneira não encontrada');
    const sp = sourcePoint(e);
    const tok = msg.tokenId ? actor(client, room, sc, msg.tokenId) : nearestOwn(client, room, sc, sp, REACH);
    if (!tok && !isGM(client)) throw new Error('Chegue perto da pia.');
    if (tok) near(client, tok, sp, REACH, 'Chegue perto da pia');
    if (e.wreck) throw new Error('A pia está quebrada.');
    if (e.powered === false && !isGM(client)) throw new Error('Sem água.');
    const on = msg.on === undefined ? !e.tap?.on : !!msg.on;
    set(room, msg.sceneId, e, { 'tap.on': on || null });
    return { ok: true, on };
  };
  // beber direto (torneira, poço, fonte, chuveiro, hidrante): um gole
  const sipAt = new Map();
  handlers['fw.sip'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const now = Date.now();
    if (now - (sipAt.get(tok.id) || 0) < 3500) return { ok: false, wait: true };
    let p = null;
    if (msg.id) {
      const e = sc.entities[msg.id];
      const k = sourceKind(e);
      if (!k || k === 'truck') throw new Error('Não dá para beber daqui');
      if (isPipe(e) && !hydrantLeak(e)) throw new Error('O registro geral está fechado.'); // V9 (3.2d)
      p = sourcePoint(e);
      near(client, tok, p, REACH);
    } else {
      const w = bigWater(sc, tok.position[0], tok.position[2], tok.position[1]);
      if (!w) throw new Error('💧 Não há água por perto.');
      p = [tok.position[0], w.info.level, tok.position[2]];
    }
    const n = waterNutrition(GULP);
    if (api.needs?.consume) api.needs.consume(room, msg.sceneId, tok, n, { check: true }); // estômago cheio recusa (lança)
    sipAt.set(tok.id, now);
    try { api.items?.soberFrom?.(client, room, msg.sceneId, tok, 'water'); } catch { }
    face(room, msg.sceneId, tok, p);
    fx(room, msg.sceneId, { type: 'fw.fx', k: 'sip', id: tok.id, p: p.map(r3) });
    return { ok: true };
  };

  // ---------------------------------------------------------------- encher, beber, jogar, esvaziar
  handlers['fw.fill'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const it = vesselOf(room, msg.sceneId, tok, msg.itemId);
    const cfg = cfgOf(room);
    const cap = vesselCap(it), cur = waterIn(it);
    if (cap - cur < 0.005) throw new Error(`${it.name} já está cheio(a).`);
    let p, kind, avail = Infinity, src = null;
    if (msg.srcId) {
      src = sc.entities[msg.srcId];
      kind = sourceKind(src);
      if (!kind) throw new Error('Não sai água daí');
      if (isPipe(src) && !hydrantLeak(src)) throw new Error('O registro geral está fechado.'); // V9 (3.2d)
      p = sourcePoint(src);
      near(client, tok, p, kind === 'truck' ? TRUCK_REACH : REACH, 'Chegue perto da água');
      if (src.wreck && kind !== 'hydrant') throw new Error('Está quebrado.');
      if (kind === 'truck') avail = truckWater(src, cfg);
      if (avail < 0.05) throw new Error('🚒 O tanque do caminhão está vazio.');
    } else {
      const at = isPt(msg.at) ? msg.at.map(Number) : tok.position;
      if (flat(at, tok.position) > 3) throw new Error('Longe demais — chegue mais perto da água.');
      const w = bigWater(sc, at[0], at[2], tok.position[1]) || bigWater(sc, tok.position[0], tok.position[2], tok.position[1]);
      if (!w) throw new Error('💧 Não há água aqui.');
      kind = 'water';
      p = [at[0], w.info.level, at[2]];
    }
    const L = Math.min(cap - cur, avail);
    setWater(room, msg.sceneId, tok, it.id, cur + L);
    if (kind === 'truck') set(room, msg.sceneId, src, { 'ftruck.water': r1(avail - L) });
    face(room, msg.sceneId, tok, p);
    fx(room, msg.sceneId, { type: 'fw.fx', k: 'fill', id: tok.id, p: p.map(r3), L: r2(L), src: kind });
    return { ok: true, L: r2(L), water: r2(cur + L), cap };
  };
  function drinkFrom(client, room, sid, tok, it) {
    const cur = waterIn(it);
    if (cur < 0.005) throw new Error(`${it.name} está vazio(a) — encha numa torneira, poço ou rio.`);
    const L = Math.min(GULP, cur);
    if (api.needs?.consume) api.needs.consume(room, sid, tok, waterNutrition(L), { check: true });
    setWater(room, sid, tok, it.id, cur - L);
    try { api.items?.soberFrom?.(client, room, sid, tok, 'water'); } catch { }
    return { ok: true, L: r2(L), left: r2(cur - L), anim: 'drink' };
  }
  handlers['fw.drink'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    return drinkFrom(client, room, msg.sceneId, tok, vesselOf(room, msg.sceneId, tok, msg.itemId));
  };
  // "Usar" no inventário = beber um gole
  (api.itemHooks ||= {}).vessel = ctx => {
    if (!ctx.token) throw new Error('Escolha quem bebe');
    return drinkFrom(ctx.client, ctx.room, ctx.sceneId, ctx.token, ctx.item);
  };
  handlers['fw.pour'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const it = vesselOf(room, msg.sceneId, tok, msg.itemId);
    const cfg = cfgOf(room);
    const cur = waterIn(it);
    if (cur < 0.005) throw new Error(`${it.name} está vazio(a).`);
    const mode = ['throw', 'water', 'empty'].includes(msg.mode) ? msg.mode : 'throw';
    let at = isPt(msg.at) ? msg.at.map(Number) : null;
    if (mode === 'empty' || !at) { const f = Number(tok.facing) || 0; at = [tok.position[0] + Math.cos(f) * (mode === 'empty' ? 0.4 : 1.6), tok.position[1], tok.position[2] + Math.sin(f) * (mode === 'empty' ? 0.4 : 1.6)]; }
    const d = flat(tok.position, at);
    if (!isGM(client) && d > 6.5) throw new Error('Longe demais — chegue mais perto (até ~6 m).');
    if (Math.abs(at[1] - tok.position[1]) > 4) at[1] = tok.position[1];
    const L = mode === 'water' ? Math.min(cur, 1) : cur;
    const r = 0.3 + 0.35 * Math.sqrt(L);
    face(room, msg.sceneId, tok, at);
    setWater(room, msg.sceneId, tok, it.id, cur - L);
    const res = mode === 'empty' ? { cells: 0, fires: 0, tokens: 0, plants: 0 } : soak(room, msg.sceneId, sc, at, r, L, cfg, { by: tok.id, wet: Math.min(1, 0.2 + L / 5) });
    fx(room, msg.sceneId, { type: 'fw.fx', k: 'throw', id: tok.id, from: handPoint(tok).map(r3), to: at.map(r3), L: r2(L), mode });
    if (res.fires || res.cells) emote(room, tok, `💦 jogou ${r2(L).toLocaleString('pt-BR')} L de água no fogo${res.fires ? ' e apagou!' : ' (as chamas da grama baixaram).'}`);
    return { ok: true, L: r2(L), left: r2(cur - L), ...res };
  };

  // ---------------------------------------------------------------- hidrante
  handlers['fw.hydrant'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.id];
    const op = String(msg.op || '');
    // V9 (3.2d): "consertar" troca o cano por um hidrante novo (outro id): o "secar" que vem em seguida só limpa a poça
    if (!e && op === 'dry' && isGM(client)) { api.bathroom?.dry?.(room, msg.sceneId, msg.id); return { ok: true }; }
    if (!isHydrant(e)) throw new Error('Hidrante não encontrado');
    if (isLoose(e) && op !== 'dry' && op !== 'detach') throw new Error('Este hidrante está solto: não há água.');
    const p = sourcePoint(e);
    const gmOps = ['shut', 'unshut', 'repair', 'dry'];
    if (gmOps.includes(op) && !isGM(client)) throw new Error('Só o mestre mexe no registro geral / conserta o hidrante.');
    let tok = null;
    if (!isGM(client)) {
      tok = msg.tokenId ? actor(client, room, sc, msg.tokenId) : nearestOwn(client, room, sc, p, REACH);
      if (!tok) throw new Error('Chegue perto do hidrante.');
      near(client, tok, p, REACH, 'Chegue perto do hidrante');
    }
    const h = e.hydrant || {};
    if (op === 'open' || op === 'close') {
      if (isPipe(e)) throw new Error('💥 Sobrou só o cano quebrado — só o registro geral (mestre) segura a água.');
      if (e.wreck) throw new Error('💥 O hidrante está quebrado — só o registro geral (mestre) segura a água.');
      set(room, msg.sceneId, e, { 'hydrant.open': op === 'open' ? true : null });
      fx(room, msg.sceneId, { type: 'fw.fx', k: 'couple', p: p.map(r3) });
      if (tok && op === 'open') emote(room, tok, '🚒 abriu o registro do hidrante — a água jorra!');
    } else if (op === 'shut' || op === 'unshut') set(room, msg.sceneId, e, { 'hydrant.shut': op === 'shut' ? true : null });
    else if (op === 'repair' && isPipe(e)) reinstall(room, msg.sceneId, e);
    else if (op === 'repair') {
      if (e.wreck) { if (api.destruction?.repairEntity) api.destruction.repairEntity(room, msg.sceneId, e); else set(room, msg.sceneId, e, { wreck: null }); }
      set(room, msg.sceneId, e, { 'hydrant.shut': null, 'hydrant.open': null });
    } else if (op === 'dry') api.bathroom?.dry?.(room, msg.sceneId, e.id);
    else if (op === 'detach') {
      if (!h.hose) return { ok: true };
      detachHose(room, msg.sceneId, sc, e);
      fx(room, msg.sceneId, { type: 'fw.fx', k: 'couple', p: p.map(r3) });
    } else throw new Error('Operação inválida');
    dirty(room, msg.sceneId);
    return { ok: true };
  };
  function detachHose(room, sid, sc, hyd) {
    const from = hyd.hydrant?.hose?.from;
    set(room, sid, hyd, { 'hydrant.hose': null });
    const cfg = cfgOf(room);
    for (const id in sc.entities) {
      const t = sc.entities[id];
      if (t?.kind !== 'token' || t.nozzle?.src !== hyd.id) continue;
      const truck = from && sc.entities[from];
      // volta para o caminhão se ele ainda alcança; senão a mangueira cai
      if (truck && isFireTruck(truck) && flat(hoseStart(truck), t.position) <= cfg.hoseLen) set(room, sid, t, { nozzle: { ...t.nozzle, src: truck.id, from: null, on: false } });
      else set(room, sid, t, { nozzle: null });
    }
  }
  // ---------------------------------------------------------------- V9 (3.2d): o hidrante sai, o cano fica
  const loose = () => ({ is: true, loose: true });
  /** Cópia do que o cano precisa, tirada ANTES de o hidrante ser carregado/apagado. null = não é hidrante instalado. */
  function hydrantSnap(e) {
    if (!hydrantUsable(e)) return null;
    return {
      id: e.id, position: e.position.slice(), rotation: (e.rotation || [0, 0, 0]).slice(), scale: (e.scale || [1, 1, 1]).slice(),
      hydrant: { ...(e.hydrant || {}) },
    };
  }
  /** O hidrante saiu do lugar: solta mangueiras e caminhões, seca a poça dele e deixa o cano. → id do cano */
  function uninstall(room, sid, snap) {
    const sc = snap && room.state.scenes[sid];
    if (!sc) return null;
    const e = sc.entities[snap.id];
    if (e) { // carregado: continua na cena
      if (e.hydrant?.hose) detachHose(room, sid, sc, e);
      set(room, sid, e, { hydrant: loose() });
    }
    for (const id in sc.entities) {
      const o = sc.entities[id];
      if (o?.kind === 'token' && o.nozzle?.src === snap.id) set(room, sid, o, { nozzle: null });
      else if (o?.ftruck?.link === snap.id) set(room, sid, o, { 'ftruck.link': null });
    }
    // a grade de inundação fica em cache no lugar antigo: a poça do id antigo some (a do cano cresce no mesmo ponto)
    api.bathroom?.dry?.(room, sid, snap.id);
    const r = handlers['entity.create'](GMSYS, room, { sceneId: sid, entities: [{
      kind: 'prop', name: 'Cano quebrado', primitive: 'pack:hydrant-pipe', position: snap.position, rotation: snap.rotation, scale: snap.scale,
      collider: 'none', noPickup: true, interact: { type: 'none', destructible: false },
      hydrant: { is: true, pipe: true, shut: snap.hydrant?.shut || null },
    }] });
    dirty(room, sid);
    return r.ids[0];
  }
  /** Mestre consertou o cano: volta um hidrante inteiro no mesmo lugar. */
  function reinstall(room, sid, pipe) {
    const { position, rotation, scale } = pipe;
    api.bathroom?.dry?.(room, sid, pipe.id);
    handlers['entity.delete'](GMSYS, room, { sceneId: sid, ids: [pipe.id] });
    handlers['entity.create'](GMSYS, room, { sceneId: sid, entities: [{ kind: 'prop', name: 'Hidrante', primitive: 'pack:fire-hydrant', position, rotation, scale, collider: 'box' }] });
  }
  // carregar e pegar na mão (actions.js carrega antes; quem embrulha depois — trava de jogador, alcance — só chama se permitir)
  for (const [type, key] of [['actions.carry', 'targetId'], ['actions.pickUp', 'propId']]) {
    const orig = handlers[type];
    if (!orig) continue;
    handlers[type] = (client, room, msg) => {
      const e = room.state.scenes[msg.sceneId]?.entities?.[msg[key]];
      if (hydrantFixed(e)) throw new Error('💥 Está preso ao cano da rua — não dá para levar.');
      const snap = hydrantSnap(e);
      const r = orig(client, room, msg);
      if (snap) {
        uninstall(room, msg.sceneId, snap);
        const tok = type === 'actions.pickUp' && room.state.scenes[msg.sceneId]?.entities?.[msg.tokenId];
        if (tok?.held?.entity) set(room, msg.sceneId, tok, { 'held.entity.hydrant': loose() });
      }
      return r;
    };
  }

  // vazamento: a água se espalha pela grade do pacote Q1 (paredes e portas fechadas seguram)
  let hooked = false;
  function hookLeaks() {
    if (hooked || !api.bathroom?.leakers) return;
    hooked = true;
    api.bathroom.leakers.push((room, sid, e) => {
      if (!isHydrant(e)) return null;
      const k = hydrantLeak(e);
      if (!k) return null;
      const cfg = cfgOf(room);
      if (!cfg.leak) return null;
      return { rate: k === 'broken' ? cfg.leakRate : cfg.openRate, max: cfg.leakMax, at: propPoint(e, 0, 0, k === 'open' ? 1.1 : 0.35) };
    });
  }
  hookLeaks();

  // ---------------------------------------------------------------- mangueira
  const hosesFrom = (sc, srcId) => { let n = 0; for (const id in sc.entities) if (sc.entities[id]?.nozzle?.src === srcId && !sc.entities[id].nozzle.cannon) n++; return n; };
  handlers['fw.hose'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const raw = sc.entities[msg.tokenId];
    // V8 (B2): quem opera o canhão do teto pode estar no assento de operador (no veículo)
    const tok = actor(client, room, sc, msg.tokenId, { vehicleOk: !!(msg.cannon || raw?.nozzle?.cannon) });
    const cfg = cfgOf(room);
    const op = String(msg.op || '');
    const nz = tok.nozzle && typeof tok.nozzle === 'object' ? tok.nozzle : null;
    if (op === 'take') {
      if (nz) throw new Error('Já está segurando uma mangueira.');
      if (tok.held) throw new Error('Mãos ocupadas — guarde o que está segurando.');
      const src = sc.entities[msg.srcId];
      if (msg.cannon) {
        if (!isFireTruck(src)) throw new Error('Não há canhão aí');
        if (src.vehicle?.wreck || src.vehicle?.doom || src.wreck?.s === 'exploded' || src.wreck?.s === 'burnt') throw new Error('🚒 O caminhão está destruído.');
        if (tok.mountId || (tok.vehicleId && tok.vehicleId !== src.id)) throw new Error('Desça do veículo primeiro.');
        const cp = cannonPoint(src);
        const onSeat = tok.vehicleId === src.id && (tok.seat ?? 0) !== 0;
        const nearC = flat(tok.position, cp) <= FT.cannonReach && Math.abs(tok.position[1] - cp[1]) <= 3.4;
        if (!isGM(client) && !onSeat && !nearC) throw new Error('Suba no teto do caminhão (assento "Canhão do teto") para operar o canhão.');
        for (const id in sc.entities) { const o = sc.entities[id]; if (o?.kind === 'token' && o.id !== tok.id && o.nozzle?.cannon && o.nozzle.src === src.id) throw new Error('Alguém já opera o canhão do teto.'); }
        set(room, msg.sceneId, tok, { nozzle: { src: src.id, on: false, cannon: true, t: Date.now() } });
        dirty(room, msg.sceneId);
        fx(room, msg.sceneId, { type: 'fw.fx', k: 'couple', p: cp.map(r3) });
        emote(room, tok, '🚒 assumiu o canhão do teto do caminhão de bombeiros.');
        return { ok: true };
      }
      if (isFireTruck(src)) {
        if (src.vehicle?.wreck || src.wreck?.s === 'exploded' || src.wreck?.s === 'burnt') throw new Error('🚒 O caminhão está destruído.');
        const d = Math.min(flat(tok.position, hoseStart(src)), flat(tok.position, sourcePoint(src)));
        if (!isGM(client) && d > TRUCK_REACH) throw new Error('Chegue perto do carretel (traseira) ou da bomba do caminhão.');
        if (hosesFrom(sc, src.id) >= cfg.hoses) throw new Error(`🚒 As ${cfg.hoses} mangueiras do caminhão já estão em uso.`);
      } else if (isHydrant(src)) {
        if (!hydrantUsable(src)) throw new Error('💥 Este hidrante está sem pressão (quebrado ou solto).');
        if (!src.hydrant?.hose) throw new Error('🧯 Este hidrante não tem mangueira acoplada — traga uma do caminhão de bombeiros.');
        near(client, tok, sourcePoint(src), REACH, 'Chegue perto do hidrante');
        if (hosesFrom(sc, src.id) >= 1) throw new Error('Alguém já está com esta mangueira.');
      } else throw new Error('Não há mangueira aí');
      set(room, msg.sceneId, tok, { nozzle: { src: src.id, on: false, t: Date.now() } });
      dirty(room, msg.sceneId);
      fx(room, msg.sceneId, { type: 'fw.fx', k: 'couple', p: hoseStart(src).map(r3) });
      emote(room, tok, isFireTruck(src) ? '🧯 pegou a mangueira do caminhão de bombeiros.' : '🧯 pegou a mangueira do hidrante.');
      return { ok: true };
    }
    if (!nz) throw new Error('Não está segurando nenhuma mangueira.');
    const src = sc.entities[nz.src];
    if (op === 'drop') { set(room, msg.sceneId, tok, { nozzle: null }); return { ok: true }; }
    if (op === 'attach') {
      const hyd = sc.entities[msg.hydrantId];
      if (!isHydrant(hyd)) throw new Error('Hidrante não encontrado');
      if (!isFireTruck(src)) throw new Error('Esta mangueira já está num hidrante.');
      if (!hydrantUsable(hyd)) throw new Error('💥 Hidrante quebrado ou solto — não dá para acoplar.');
      if (hyd.hydrant?.hose) throw new Error('Este hidrante já tem uma mangueira acoplada.');
      near(client, tok, sourcePoint(hyd), REACH, 'Chegue perto do hidrante');
      set(room, msg.sceneId, hyd, { 'hydrant.hose': { from: src.id, t: Date.now() }, 'hydrant.open': null });
      set(room, msg.sceneId, tok, { nozzle: { ...nz, src: hyd.id, from: src.id } });
      fx(room, msg.sceneId, { type: 'fw.fx', k: 'couple', p: sourcePoint(hyd).map(r3) });
      emote(room, tok, '🔗 acoplou a mangueira ao hidrante (água sem fim).');
      return { ok: true };
    }
    if (op === 'detach') {
      if (!isHydrant(src)) throw new Error('A mangueira não está num hidrante.');
      near(client, tok, sourcePoint(src), REACH + 1, 'Chegue perto do hidrante');
      detachHose(room, msg.sceneId, sc, src);
      return { ok: true };
    }
    if (op === 'jet' || op === 'aim') {
      const ch = {};
      if (msg.dir !== undefined) {
        // V8 (B2): mira livre (yaw/pitch do app.aim) ~8×/s, validada e limitada. NÃO gira o token (o aim.js já grava o facing do dono).
        if (msg.dir === null) { if (nz.dir) ch['nozzle.dir'] = null; }
        else {
          const d = cleanDir(msg.dir);
          if (d) {
            const now0 = Date.now();
            if (op === 'aim' && now0 - (aimAtMap.get(tok.id) || 0) < 80) return { ok: true, skipped: true };
            aimAtMap.set(tok.id, now0);
            const o = nz.dir;
            if (!o || Math.abs(o.yaw - d.yaw) > 0.012 || Math.abs(o.pitch - d.pitch) > 0.012) ch['nozzle.dir'] = d;
            if (nz.aim) { ch['nozzle.aim'] = null; ch['nozzle.aimAt'] = null; }
          }
        }
      } else if (op === 'aim' || msg.aim !== undefined) {
        if (msg.aim === null) { ch['nozzle.aim'] = null; ch['nozzle.aimAt'] = null; }
        else if (isPt(msg.aim)) {
          const a = msg.aim.map(Number);
          ch['nozzle.aim'] = a.map(r2); ch['nozzle.aimAt'] = [r2(tok.position[0]), r2(tok.position[2])];
          if (nz.dir) ch['nozzle.dir'] = null; // ponto escolhido vence a mira livre
          face(room, msg.sceneId, tok, a);
        }
      }
      const on = op === 'jet' ? (msg.on === undefined ? !nz.on : !!msg.on) : (msg.on === undefined ? nz.on : !!msg.on);
      if (on) {
        if (!src) throw new Error('A mangueira não está ligada a nada.');
        if (isFireTruck(src) && truckWater(src, cfg) < 1) throw new Error('🚒 O tanque do caminhão está vazio — ligue o caminhão a um hidrante para encher.');
        if (isHydrant(src) && !hydrantUsable(src)) throw new Error('💥 O hidrante quebrou — sem pressão na mangueira.');
      }
      ch['nozzle.on'] = !!on;
      set(room, msg.sceneId, tok, ch);
      return { ok: true, on: !!on };
    }
    throw new Error('Operação inválida');
  };
  // caminhão ligado ao hidrante: enche o tanque
  handlers['fw.link'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const truck = sc.entities[msg.truckId];
    if (!isFireTruck(truck)) throw new Error('Caminhão de bombeiros não encontrado');
    const cfg = cfgOf(room);
    if (!msg.hydrantId) { set(room, msg.sceneId, truck, { 'ftruck.link': null }); return { ok: true }; }
    const hyd = sc.entities[msg.hydrantId];
    if (!isHydrant(hyd)) throw new Error('Hidrante não encontrado');
    if (!hydrantUsable(hyd)) throw new Error('💥 Hidrante quebrado ou solto.');
    if (flat(sourcePoint(truck), sourcePoint(hyd)) > cfg.linkLen) throw new Error(`O caminhão precisa estar a até ${cfg.linkLen} m do hidrante.`);
    if (!isGM(client)) {
      const tok = msg.tokenId ? actor(client, room, sc, msg.tokenId) : nearestOwn(client, room, sc, sourcePoint(hyd), REACH + 1);
      if (!tok || (flat(tok.position, sourcePoint(hyd)) > REACH + 1 && flat(tok.position, sourcePoint(truck)) > TRUCK_REACH)) throw new Error('Chegue perto do hidrante ou da bomba do caminhão.');
    }
    set(room, msg.sceneId, truck, { 'ftruck.link': hyd.id, 'ftruck.water': r1(truckWater(truck, cfg)) });
    dirty(room, msg.sceneId);
    fx(room, msg.sceneId, { type: 'fw.fx', k: 'couple', p: sourcePoint(hyd).map(r3) });
    return { ok: true };
  };

  // ---------------------------------------------------------------- barro
  const mudMem = new Map();   // tokenId → { f, b, wf, wb, at }
  const lastRain = new Map(); // "roomId|sceneId" → instante em que choveu por último
  const raining = sc => { const w = sc?.weather || {}; return (w.type === 'rain' && (w.intensity ?? 0.5) > 0.05) || (w.layers || []).some(l => l?.type === 'rain' && (l.intensity ?? 0.5) > 0.05); };
  function wetOk(room, sid, sc) {
    if (raining(sc) || sc?.weather?.wetGround?.enabled) return true;
    return Date.now() - (lastRain.get(room.state.id + '|' + sid) || 0) < 15 * 60000;
  }
  function mudOfMem(tok) {
    let m = mudMem.get(tok.id);
    const cur = mudOf(tok);
    if (!m || m.wf !== cur.f || m.wb !== cur.b) { m = { f: cur.f, b: cur.b, wf: cur.f, wb: cur.b, at: 0 }; mudMem.set(tok.id, m); }
    return m;
  }
  function mudFlush(room, sid, tok, m, force = false) {
    m.f = Math.max(0, Math.min(1, m.f)); m.b = Math.max(0, Math.min(1, m.b));
    const f = r2(m.f), b = r2(m.b);
    if (f === m.wf && b === m.wb) return;
    if (!force && Math.abs(f - m.wf) < 0.04 && Math.abs(b - m.wb) < 0.04 && !(f === 0 && m.wf > 0) && !(b === 0 && m.wb > 0)) return;
    m.wf = f; m.wb = b;
    set(room, sid, tok, { mud: f || b ? { f, b } : null });
  }
  function washMud(room, sid, tok, k) {
    if (!tok?.mud) return;
    const m = mudOfMem(tok);
    m.f -= k; m.b -= k;
    mudFlush(room, sid, tok, m, true);
  }
  const mudAt = new Map();
  handlers['fw.mud'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
    const cfg = cfgOf(room);
    if (!cfg.mud) return { ok: false };
    const s = clampN(msg.s, 0, 1.3, 0);
    if (!(s > 0)) return { ok: false };
    // barro de verdade (superfície 'mud') vale sem chuva; terra/grama precisam de chuva (agora ou há pouco)
    if (s < 1.25 && !wetOk(room, msg.sceneId, sc)) return { ok: false, dry: true };
    const now = Date.now();
    const k = ['walk', 'run', 'lie', 'fall'].includes(msg.k) ? msg.k : 'walk';
    if (k !== 'fall' && now - (mudAt.get(tok.id) || 0) < 600) return { ok: false };
    mudAt.set(tok.id, now);
    const dt = clampN(msg.dt, 0, 2.5, 1);
    const m = mudOfMem(tok);
    if (k === 'walk') { m.f += 0.035 * s * dt; }
    else if (k === 'run') { m.f += 0.11 * s * dt; m.b += 0.012 * s * dt; }
    else if (k === 'lie') { m.f += 0.12 * s * dt; m.b += 0.16 * s * dt; }
    else { m.f = Math.max(m.f, 0.95); m.b = Math.max(m.b, Math.min(1, 0.85 * s + 0.1)); }
    mudFlush(room, msg.sceneId, tok, m, k === 'fall');
    const dirt = ({ walk: 0.12, run: 0.35, lie: 1.5, fall: 22 })[k] * s * (k === 'fall' ? 1 : dt) * cfg.mudDirt;
    api.bathroom?.addDirt?.(room, msg.sceneId, tok, dirt);
    if (k === 'fall') { emote(room, tok, '🟫 escorregou e caiu no barro!'); fx(room, msg.sceneId, { type: 'fw.fx', k: 'mudfall', id: tok.id, p: tok.position.map(r3) }); }
    return { ok: true, mud: { f: r2(m.f), b: r2(m.b) } };
  };

  // ---------------------------------------------------------------- mestre
  handlers['fw.cfg'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre configura a água e os bombeiros');
    const cur = room.state.settings.firewater && typeof room.state.settings.firewater === 'object' ? room.state.settings.firewater : {};
    const ch = msg.changes && typeof msg.changes === 'object' ? msg.changes : {};
    const next = { ...cur };
    for (const k of Object.keys(FW_DEFAULT)) if (k in ch) next[k] = typeof FW_DEFAULT[k] === 'boolean' ? !!ch[k] : Number(ch[k]);
    room.state.settings.firewater = next;
    scheduleSave(room);
    broadcast(room, { t: 'room.updated', name: room.state.name, settings: room.state.settings });
    return { ok: true, cfg: fwCfg(room.state.settings) };
  };
  handlers['fw.truck'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.id];
    if (!isFireTruck(e)) throw new Error('Caminhão de bombeiros não encontrado');
    set(room, msg.sceneId, e, { 'ftruck.water': r1(clampN(msg.water, 0, cfgOf(room).tankCap, 0)) });
    return { ok: true };
  };
  // mestre: o que a água já apagou nesta mesa (desde que o servidor subiu) — conferência e testes
  handlers['fw.state'] = (client, room) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    return { ok: true, stats: { ...(room._fwStats || { cells: 0, fires: 0, wet: 0 }) } };
  };
  handlers['fw.token'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const ids = [...new Set((Array.isArray(msg.tokenIds) ? msg.tokenIds : [msg.tokenId]).filter(x => typeof x === 'string'))].slice(0, 80);
    for (const id of ids) {
      const t = sc.entities[id];
      if (t?.kind !== 'token') continue;
      if ('mud' in msg) {
        const v = msg.mud && typeof msg.mud === 'object' ? { f: r2(clampN(msg.mud.f, 0, 1, 0)), b: r2(clampN(msg.mud.b, 0, 1, 0)) } : null;
        mudMem.delete(id);
        set(room, msg.sceneId, t, { mud: v && (v.f || v.b) ? v : null });
      }
      if (msg.nozzle === null && t.nozzle) set(room, msg.sceneId, t, { nozzle: null });
    }
    return { ok: true };
  };

  // V8 (B2): mestre seca / envelhece o molhado deixado pelo jato (ms = quanto "passou"; também serve para testar o secar)
  handlers['fw.wet'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const op = String(msg.op || '');
    if (op === 'clear') sc.fwWet = [];
    else if (op === 'age') { const ms = clampN(msg.ms, 0, 7 * 86400000, 0); for (const s of sc.fwWet || []) s.t -= ms; }
    else throw new Error('Operação inválida');
    markWet(room, msg.sceneId);
    flushWet(room, msg.sceneId, sc, Date.now(), cfgOf(room), true);
    return { ok: true, n: (sc.fwWet || []).length, spots: sc.fwWet || [] };
  };

  // ---------------------------------------------------------------- guardas: só o servidor/mestre escreve isto
  const KEYS = new Set(['nozzle', 'mud', 'tap', 'hydrant', 'ftruck', 'hosed']);
  messageGuards.push((client, room, msg) => {
    if (!room || isGM(client)) return;
    if (msg.t === 'entity.update') {
      for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
        const c = u?.changes;
        if (c && typeof c === 'object' && Object.keys(c).some(k => KEYS.has(k.split('.')[0]))) throw new Error('🔒 Só o mestre muda mangueira, barro, torneira, hidrante e tanque.');
      }
    } else if (msg.t === 'entity.create') {
      for (const e of msg.entities || [msg.entity]) if (e && typeof e === 'object' && Object.keys(e).some(k => KEYS.has(k))) throw new Error('🔒 Só o mestre cria isto.');
    }
  });

  // ---------------------------------------------------------------- relógio (2×/s): jatos, tanques, vazamentos, barro
  function scan(room, sid, sc, now) {
    const key = room.state.id + '|' + sid;
    let L = lists.get(key);
    if (L && now - L.at < 1000) return L;
    L = { jets: [], trucks: [], hydrants: [], muddy: [], washers: [], hosed: [], waters: false, at: now };
    for (const id in sc.entities) {
      const e = sc.entities[id];
      if (!e) continue;
      if (e.kind === 'token') { if (e.nozzle) L.jets.push(e); if (e.mud) L.muddy.push(e); if (e.hosed) L.hosed.push(e); }
      else if (e.kind === 'prop') {
        if (e.ftruck?.link) L.trucks.push(e);
        else if (hydrantLeak(e)) L.hydrants.push(e);
        else if (e.bath?.on && isWasher(e)) L.washers.push(e);
      } else if (e.kind === 'water') L.waters = true;
    }
    lists.set(key, L);
    return L;
  }
  // ---------------------------------------------------------------- V8 (B2): pontos molhados (scene.fwWet), jato que derruba
  const r2c = n => Math.round(n * 100) / 100;
  const markWet = (room, sid) => { const k = room.state.id + '|' + sid; const m = wetFlush.get(k) || { dirty: false, at: 0 }; m.dirty = true; wetFlush.set(k, m); };
  /** Onde o jato caiu / bateu: junta com um ponto próximo (renova e cresce) ou cria (máx. WET_MAX; o mais velho sai). */
  function addWet(room, sid, sc, x, y, z, r, ground, now) {
    const arr = (sc.fwWet = Array.isArray(sc.fwWet) ? sc.fwWet : []);
    let best = null, bd = Infinity;
    for (const s of arr) {
      const d = Math.hypot(s.x - x, s.y - y, s.z - z);
      if (d < Math.max(0.7, Math.min(s.r, r) * 0.45) && d < bd) { best = s; bd = d; }
    }
    if (best) { best.t = now; best.r = r2c(Math.min(4, Math.max(best.r, r))); }
    else {
      if (arr.length >= WET_MAX) { let oi = 0; for (let i = 1; i < arr.length; i++) if (arr[i].t < arr[oi].t) oi = i; arr.splice(oi, 1); }
      arr.push({ x: r2c(x), y: r2c(y), z: r2c(z), r: r2c(r), t: now, g: ground ? 1 : 0 });
    }
    markWet(room, sid);
  }
  /** ~1×/s: tira os secos e envia a lista quando mudou (mensagem própria: scene.updated refaria ambiente/clima em todos). */
  function flushWet(room, sid, sc, now, cfg, force = false) {
    const arr = sc.fwWet;
    if (!Array.isArray(arr)) return;
    const key = room.state.id + '|' + sid;
    const m = wetFlush.get(key) || { dirty: false, at: 0 };
    for (let i = arr.length - 1; i >= 0; i--) if (wetFade(arr[i], now, cfg) <= 0) { arr.splice(i, 1); m.dirty = true; }
    if (m.dirty && (force || now - m.at >= 900)) {
      m.dirty = false; m.at = now;
      broadcast(room, { t: 'fw.wet', sceneId: sid, spots: arr });
      scheduleSave(room);
    }
    wetFlush.set(key, m);
  }
  const KNOCK_OK = new Set(['', 'stand', 'crouch']);
  /** Tokens na linha do jato (altura do arco ≈ corpo) caem deitados e ficam tremendo enquanto o jato os atinge; leve empurrão. */
  function knock(room, sid, sc, tok, J, now, list) {
    const sx = J.to[0] - J.from[0], sz = J.to[2] - J.from[2], l2 = sx * sx + sz * sz;
    if (l2 < 0.01) return;
    const k = 0.5 * 9.8 * J.T * J.T, dy = J.to[1] - J.from[1], L = Math.sqrt(l2);
    for (const id in sc.entities) {
      const t = sc.entities[id];
      if (t?.kind !== 'token' || t.id === tok.id || t.nozzle || !Array.isArray(t.position)) continue;
      if (t.vehicleId || t.mountId || t.furniture?.id || t.climbing || t.carry || t.ko || t.glory || t.pose === 'dead' || isDead(room, t)) continue;
      const s = Math.max(0, Math.min(1, ((t.position[0] - J.from[0]) * sx + (t.position[2] - J.from[2]) * sz) / l2));
      const dist = Math.hypot(t.position[0] - (J.from[0] + sx * s), t.position[2] - (J.from[2] + sz * s));
      if (dist > (Number(t.collider?.radius) || 0.35) + 0.3) continue;
      const yj = J.from[1] + dy * s + k * s * (1 - s), h = Number(t.collider?.height) || 1.7;
      if (yj < t.position[1] - 0.3 || yj > t.position[1] + h + 0.3) continue;
      const key = room.state.id + '|' + t.id;
      const hs = hosedAt.get(key);
      if (!hs) {
        if (t.hosed) hosedAt.set(key, { t: now, sid, id: t.id, room });
        else {
          if (!KNOCK_OK.has(t.pose || '')) continue; // já deitado/sentado por outro motivo: o jato não mexe
          hosedAt.set(key, { t: now, sid, id: t.id, room });
          set(room, sid, t, { pose: 'lie', hosed: { t: now, ex: t.expression || null }, expression: 'pain' });
          fx(room, sid, { type: 'fw.fx', k: 'knock', id: t.id, p: t.position.map(r3) });
        }
      } else hs.t = now;
      // empurrão leve na direção do jato (até ~0,3 m por ciclo), sem atravessar parede
      const nx = t.position[0] + sx / L * 0.3, nz = t.position[2] + sz / L * 0.3;
      if (!structureBetween(list, [t.position[0], t.position[1] + 0.5, t.position[2]], [nx, t.position[1] + 0.5, nz])) set(room, sid, t, { position: [r2c(nx), t.position[1], r2c(nz)] });
    }
  }
  /** O jato parou de atingir (~1,5 s): levanta sozinho (só quem ainda está deitado por causa do jato). */
  function releaseHosed(room, sid, t, hs) {
    hosedAt.delete(room.state.id + '|' + t.id);
    if (!t.hosed) return;
    const ch = { hosed: null };
    if (t.pose === 'lie') { ch.pose = null; ch.anim = { name: 'get_up', t: Date.now() }; }
    if (t.expression === 'pain') ch.expression = t.hosed.ex || null;
    set(room, sid, t, ch);
  }
  function tickJet(room, sid, sc, tok, cfg, dt, now, burning) {
    const nz = tok.nozzle;
    if (!nz || typeof nz !== 'object') return;
    const src = sc.entities[nz.src];
    const drop = why => { set(room, sid, tok, { nozzle: null }); if (why) emote(room, tok, why); };
    if (!src || !(isFireTruck(src) || isHydrant(src))) return drop('😬 a mangueira se soltou.');
    if (isDead(room, tok)) return drop(null);
    const cannon = !!nz.cannon;
    if (cannon) {
      // V8 (B2): canhão do teto — quem opera fica no assento do operador (no caminhão) ou ao lado do canhão; sem comprimento de mangueira
      if (!isFireTruck(src) || tok.mountId || (tok.vehicleId && tok.vehicleId !== src.id)) return drop(null);
      if (src.vehicle?.wreck || src.vehicle?.doom || src.wreck?.s === 'exploded' || src.wreck?.s === 'burnt') return drop('💥 o caminhão foi destruído — o canhão parou.');
      const cp = cannonPoint(src);
      if (tok.vehicleId !== src.id && (flat(cp, tok.position) > FT.cannonReach + 1.4 || Math.abs(tok.position[1] - cp[1]) > 3.8)) return drop('😬 saiu do canhão do teto.');
    } else {
      if (tok.vehicleId || tok.mountId) return drop(null);
      const hs = hoseStart(src);
      if (flat(hs, tok.position) > cfg.hoseLen + 0.5) return drop(`😬 a mangueira esticou demais (${cfg.hoseLen} m) e escapou da mão!`);
    }
    const ch = {};
    if (!nz.dir && Array.isArray(nz.aimAt) && Math.hypot(tok.position[0] - nz.aimAt[0], tok.position[2] - nz.aimAt[1]) > 2) { ch['nozzle.aim'] = null; ch['nozzle.aimAt'] = null; }
    if (nz.on) {
      let ok = true;
      if (isFireTruck(src)) {
        const w = truckWater(src, cfg);
        const next = Math.max(0, w - cfg.jetFlow * dt);
        if (w <= 0.5) { ok = false; emote(room, tok, '🚒 o tanque do caminhão secou — o jato parou.'); }
        else set(room, sid, src, { 'ftruck.water': r1(next) }); // 2×/s só enquanto o jato está aberto
      } else if (!hydrantUsable(src)) { ok = false; emote(room, tok, '💥 o hidrante quebrou — sem pressão.'); }
      if (!ok) ch['nozzle.on'] = false;
      else {
        const J = jetEnds(tok, cfg, _J, cannon ? src : null);
        const ents = sc.entities, list = Object.values(ents);
        jetTrace(J, ents, list); // V8 (B2): parede/porta/janela fechada no caminho — o jato para e molha a fachada
        const L = cfg.jetFlow * dt;
        // onde o jato cai e um pouco antes (a água espalha pelo caminho)
        soak(room, sid, sc, J.to, cfg.jetRadius, L * 0.7, cfg, { by: tok.id, wet: 1, plants: false });
        addWet(room, sid, sc, J.to[0], J.wall ? J.to[1] : J.ground, J.to[2], J.wall ? Math.max(1.2, cfg.jetRadius * 0.75) : Math.max(1, cfg.jetRadius), !J.wall, now);
        const mx = J.from[0] + (J.to[0] - J.from[0]) * 0.65, mz = J.from[2] + (J.to[2] - J.from[2]) * 0.65;
        const qm = api.wildfire?.quench?.(room, sid, mx, mz, 0.9);
        if (qm) (room._fwStats ||= { cells: 0, fires: 0, wet: 0 }).cells += qm.cells;
        // objetos em chamas no caminho do jato (meio até a ponta)
        for (const e of burning) {
          if (!e.burn) continue;
          const c = R.centerOf(e);
          const dl = R.segDist(c[0], c[2], [mx, mz], [J.to[0], J.to[2]]);
          if (dl <= fireRadius(e) * 0.8 + 0.6 && waterOnFire(room, sid, e, L * 0.3, cfg)) (room._fwStats ||= { cells: 0, fires: 0, wet: 0 }).fires++;
        }
        // quem está na linha do jato se molha
        for (const id in sc.entities) {
          const t = sc.entities[id];
          if (t?.kind !== 'token' || t.id === tok.id || wetAt.get(t.id) > now) continue;
          if (R.segDist(t.position[0], t.position[2], [mx, mz], [J.to[0], J.to[2]]) > 0.6) continue;
          wetAt.set(t.id, now + 1500);
          fx(room, sid, { type: 'water.wet', id: t.id, amount: 1 });
          washMud(room, sid, t, 0.25);
        }
        if (cfg.jetKnock) knock(room, sid, sc, tok, J, now, list);
      }
    }
    if (Object.keys(ch).length) set(room, sid, tok, ch);
  }
  function tickRoom(room, dt) {
    const cfg = cfgOf(room);
    const now = Date.now();
    const slow = !(room._fwSlow > now);
    if (slow) room._fwSlow = now + 1000;
    for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
      const L = scan(room, sid, sc, now);
      if (raining(sc)) lastRain.set(room.state.id + '|' + sid, now);
      // V8 (B2): quem ficou com `hosed` (ex.: servidor reiniciou) entra na lista de expiração; o jato renova o horário a cada acerto
      for (const t of L.hosed) { const k = room.state.id + '|' + t.id; if (!hosedAt.has(k)) hosedAt.set(k, { t: Number(t.hosed?.t) || 0, sid, id: t.id, room }); }
      for (const [k, hs] of hosedAt) {
        if (hs.room !== room || hs.sid !== sid) continue;
        const t = sc.entities[hs.id];
        if (!t || t.kind !== 'token' || !t.hosed) { hosedAt.delete(k); continue; }
        if (now - hs.t > 1500) { try { releaseHosed(room, sid, t, hs); } catch (err) { console.warn('[bombeiros] levantar', err.message); } }
      }
      if (slow && Array.isArray(sc.fwWet) && sc.fwWet.length) flushWet(room, sid, sc, now, cfg);
      else if (Array.isArray(sc.fwWet) && wetFlush.get(room.state.id + '|' + sid)?.dirty) flushWet(room, sid, sc, now, cfg);
      if (!L.jets.length && !L.trucks.length && !L.hydrants.length && !L.muddy.length) continue;
      const burning = L.jets.length ? burningIn(room, sid) : null;
      for (const tok of L.jets) { if (sc.entities[tok.id] === tok) try { tickJet(room, sid, sc, tok, cfg, dt, now, burning); } catch (err) { console.warn('[bombeiros] jato', err.message); } }
      if (!slow) continue;
      // caminhão ligado ao hidrante: enche o tanque
      for (const tr of L.trucks) {
        const hyd = sc.entities[tr.ftruck?.link];
        if (!hyd || !isHydrant(hyd) || flat(sourcePoint(tr), sourcePoint(hyd)) > cfg.linkLen + 2) { set(room, sid, tr, { 'ftruck.link': null }); continue; }
        if (!hydrantUsable(hyd)) continue;
        const w = truckWater(tr, cfg);
        if (w >= cfg.tankCap) continue;
        set(room, sid, tr, { 'ftruck.water': r1(Math.min(cfg.tankCap, w + cfg.refill)) }); // 1×/s enquanto enche
      }
      // hidrante vazando: apaga o fogo por onde a água passa e molha quem está no jorro
      for (const hyd of L.hydrants) {
        const fl = api.bathroom?.floodOf?.(room, sid, hyd.id);
        const r = Math.min(14, Math.max(1.2, Math.sqrt((Number(fl?.a) || 2) / Math.PI)));
        api.wildfire?.quench?.(room, sid, hyd.position[0], hyd.position[2], r);
        for (const id in sc.entities) {
          const t = sc.entities[id];
          if (t?.kind !== 'token' || wetAt.get(t.id) > now || flat(t.position, hyd.position) > 2.6) continue;
          wetAt.set(t.id, now + 3000);
          fx(room, sid, { type: 'water.wet', id: t.id, amount: 1 });
          washMud(room, sid, t, 0.2);
        }
      }
      // barro: lava (chuveiro, água funda) ou sai sozinho devagar
      for (const tok of L.muddy) {
        if (sc.entities[tok.id] !== tok || !tok.mud) continue;
        let wash = 0;
        for (const w of L.washers) if (insideWasher(w, tok.position)) { wash = 0.3; break; }
        if (!wash && L.waters) {
          // dentro d'água funda (submerso ou nadando na superfície), como o banho em rio/lago do pacote Q1
          const y = tok.position[1], bw = bigWater(sc, tok.position[0], tok.position[2], y);
          if (bw && (bw.info.level - y > 0.35 || ((Number(bw.info.bed) || 0) >= 0.6 && y <= bw.info.level + 0.1))) wash = 0.2;
        }
        const m = mudOfMem(tok);
        if (wash) { m.f -= wash; m.b -= wash; }
        else {
          if (cfg.mudFade > 0) m.f -= 1 / (cfg.mudFade * 60);
          if (cfg.bodyFade > 0) m.b -= 1 / (cfg.bodyFade * 60);
        }
        mudFlush(room, sid, tok, m, !!wash);
      }
    }
  }
  let last = Date.now();
  const timer = setInterval(() => {
    hookLeaks();
    const now = Date.now(), dt = Math.min(1, (now - last) / 1000);
    last = now;
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      try { tickRoom(room, dt); } catch (err) { console.warn('[bombeiros] relógio', err); }
    }
    for (const [k, v] of fireWater) if (now - v.t > 30000) fireWater.delete(k);
  }, 500);
  timer.unref?.();

  api.firewater = { cfg: cfgOf, soak, waterOnFire, bigWater, tick: tickRoom, mud: tok => mudOf(tok), HYD, FT, hydrantSnap, uninstall };
}
