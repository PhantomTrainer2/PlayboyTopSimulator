// V7 (X3) — manutenção de veículos: minigames do jogador validados NO SERVIDOR, perícia alternativa, mecânicos NPC
// pagos e configuração do mestre (minigames ligados/desligados, dificuldade, velocidade do serviço).
//   veh.maint.cfg    { cfg?: { minigames?, difficulty?, timeScale? } }   mestre ajusta; qualquer um lê
//   veh.maint.start  { sceneId, vehicleId, partId, action, tokenId, mode?: 'game'|'roll' }
//                    → { mode:'game', nonce, dur, game } (o minigame roda no cliente) ou, em 'roll', o resultado já
//   veh.maint.done   { nonce, score }   score 0..1 vindo do minigame; o servidor só aceita depois de um tempo mínimo
//   veh.maint.hire   { sceneId, vehicleId, tokenId, mechanicId, service }   cobra da ficha e agenda o serviço
// Regras do jogador: perto do veículo (≤ 2,5 m), capô aberto, sem parede no caminho (api.reach), item de reposição
// ou óleo no inventário do token (gasto só no fim, com sucesso). O estado da peça é calculado AQUI.
// O mestre não passa por aqui para aplicar: usa veh.part.action (mods/vehicles.js), como antes.
import { defaultParts, MAINT, maintApplies, maintOutcome, maintState, MECH_SERVICE, PART_KINDS } from '../../public/js/shared/vehicleParts.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2;
const MIN_MS = 2500;   // um minigame não termina antes disso (proteção contra "done" instantâneo)
const SLACK_MS = 6000; // tolerância além da duração antes do pedido expirar
const RATE_MS = 1500;  // intervalo mínimo entre dois pedidos de início do mesmo cliente
const TOUCH_R = 2.5;   // m: jogador ↔ veículo
const SPOT_R = 3;      // m: jogador ↔ mecânico (contratação)
const CAR_R = 6;       // m: veículo ↔ mecânico

export function register(api) {
  const { handlers, isGM, ownsEntity, sendEntityUpdate, scheduleSave, newId, clone, postSystem, sendActorChange } = api;
  const isVehicle = e => e?.kind === 'prop' && (e.interact?.type === 'vehicle' || (/^(veh|mount):/.test(e.primitive || '') && !/^veh:(gas-station|fuel-pump|jerrycan|ramp)$/.test(e.primitive || '')));
  const partsFor = e => (Array.isArray(e.vehicle?.parts) ? e.vehicle.parts : (() => { const d = defaultParts(e.primitive, e.params || {}); return d ? JSON.parse(JSON.stringify(d)) : null; })());
  const S = room => (room.__maint ||= { pending: new Map(), lastAt: new Map(), timers: new Map() });
  const cfgOf = room => {
    const c = room.state.settings?.vehMaint || {};
    return {
      minigames: c.minigames !== false,
      difficulty: clamp(Number(c.difficulty) || 1, 0.5, 2),
      timeScale: clamp(Number(c.timeScale) || 1, 0.01, 1),
    };
  };
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const tokenOf = (client, room, sc, id) => {
    const t = sc.entities[id];
    if (!t || t.kind !== 'token') throw new Error('Escolha o seu token');
    if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Você não controla este token');
    return t;
  };
  const near2 = (a, b, r) => Array.isArray(a) && Array.isArray(b) && dist2(a, b) <= r * r;
  const invItems = (room, sid, tok) => { try { return api.inventory?.get?.(room, sid, tok.id)?.items || []; } catch { return []; } };
  /** Item que a ação exige: óleo (data.partKind 'oil') ou peça de reposição do mesmo tipo de peça. */
  // V8 (E): item 'oil' / 'coolant' = insumo com data.partKind igual ao nome; 'spare' = peça do mesmo tipo da peça.
  const insumoOf = action => (MAINT[action].item === 'spare' || !MAINT[action].item ? null : MAINT[action].item);
  const needPred = (action, part) => { const ins = insumoOf(action); return ins ? it => it.data?.partKind === ins : it => it.data?.partKind === part.kind; };
  const needMsg = (action, part) => { const ins = insumoOf(action); return ins ? `Falta ${ins === 'oil' ? 'óleo' : 'o insumo de arrefecimento'} no inventário do token` : `Falta a peça de reposição (${PART_KINDS[part.kind]?.label || part.kind}) no inventário do token`; };

  /** Jogador: perto, capô aberto e sem parede. O mestre passa livre. */
  function checkReach(client, room, sc, sid, tok, v) {
    if (isGM(client)) return;
    if (!near2(tok.position, v.position, TOUCH_R)) throw new Error('Chegue perto do veículo (até 2,5 m)');
    if (!v.vehicle?.hood || v.vehicle.hood <= 0.02) throw new Error('Abra o capô primeiro');
    const wall = api.reach?.blocked?.(room, sid, tok, v);
    if (wall) throw new Error(api.reach.message?.(wall) || 'Tem uma parede no caminho');
  }

  /** Perícia da ficha (alternativa ao minigame): metade do primeiro valor numérico com nome de mecânica/ofício. */
  function skillBonus(room, tok) {
    const a = tok?.actorId ? room.state.actors?.[tok.actorId] : null;
    const hit = (o, depth) => {
      if (!o || typeof o !== 'object' || depth > 2) return null;
      for (const [k, v] of Object.entries(o)) {
        if (typeof v === 'number' && /mec[aâ]nic|consert|tecnolog|of[ií]cio/i.test(k)) return v;
        if (v && typeof v === 'object') { const r = hit(v, depth + 1); if (r !== null) return r; }
      }
      return null;
    };
    const v = hit(a?.data || {}, 0);
    return v === null ? 0 : clamp(Math.round(v / 2), -3, 10);
  }

  /** Consome o insumo (se a ação pede). Lança erro se faltar. */
  function consumeItem(room, sid, tok, action, part) {
    if (!MAINT[action].item) return null;
    const pred = needPred(action, part);
    const it = invItems(room, sid, tok).find(pred);
    if (!it) throw new Error(needMsg(action, part));
    api.inventory.remove(room, sid, tok.id, x => x.id === it.id, 1);
    return it;
  }

  /** Aplica o resultado numa peça (estado calculado no servidor) e grava. Devolve o texto do chat. */
  function applyResult(room, sid, v, action, partId, q, byUser) {
    const parts = partsFor(v);
    const p = parts.find(x => x.id === partId);
    if (!p) throw new Error('Peça não encontrada');
    p.state = maintState(action, p, q);
    if ((action === 'oil' || action === 'coolant') && typeof p.level === 'number') p.level = 100;
    p.since = Date.now();
    v.vehicle ||= {};
    v.vehicle.parts = parts;
    scheduleSave(room);
    sendEntityUpdate(room, sid, v, v, { 'vehicle.parts': parts }, { by: byUser });
    return `${MAINT[action].label} em ${PART_KINDS[p.kind]?.label || p.kind} (${Math.round(p.state)}%)`;
  }

  // ---------------------------------------------------------------- configuração
  handlers['veh.maint.cfg'] = (client, room, msg) => {
    if (msg?.cfg) {
      if (!isGM(client)) throw new Error('Só o mestre ajusta a manutenção');
      const c = msg.cfg, next = { ...(room.state.settings?.vehMaint || {}) };
      if (typeof c.minigames === 'boolean') next.minigames = c.minigames;
      if (typeof c.difficulty === 'number' && Number.isFinite(c.difficulty)) next.difficulty = clamp(c.difficulty, 0.5, 2);
      if (typeof c.timeScale === 'number' && Number.isFinite(c.timeScale)) next.timeScale = clamp(c.timeScale, 0.01, 1);
      room.state.settings ||= {};
      room.state.settings.vehMaint = next;
      scheduleSave(room);
    }
    return cfgOf(room);
  };

  // ---------------------------------------------------------------- início: minigame (pedido guardado) ou perícia
  handlers['veh.maint.start'] = (client, room, msg) => {
    const sid = msg.sceneId || room.state.activeSceneId;
    const sc = sceneOf(room, sid);
    const v = sc.entities[msg.vehicleId];
    if (!isVehicle(v) || !partsFor(v)) throw new Error('Este veículo não tem motor');
    const action = msg.action;
    if (!MAINT[action]) throw new Error('Manutenção desconhecida');
    const part = partsFor(v).find(p => p.id === msg.partId);
    if (!part) throw new Error('Peça não encontrada');
    if (!maintApplies(action, part)) throw new Error(`${MAINT[action].label} não se aplica a esta peça`);
    if (isGM(client)) return { mode: 'direct' }; // o mestre aplica por veh.part.action
    const tok = tokenOf(client, room, sc, msg.tokenId);
    checkReach(client, room, sc, sid, tok, v);
    const st = S(room);
    const last = st.lastAt.get(client.cid) || 0;
    if (Date.now() - last < RATE_MS) throw new Error('Calma: espere um instante entre os serviços');
    if (MAINT[action].item && !invItems(room, sid, tok).some(needPred(action, part))) throw new Error(needMsg(action, part));
    st.lastAt.set(client.cid, Date.now()); // a taxa só conta pedidos válidos (o erro de item não "gasta" o intervalo)
    const cfg = cfgOf(room);
    const name = tok.name || 'Alguém';
    if (msg.mode === 'roll' || !cfg.minigames) {
      // perícia da ficha: d20 + bônus contra CD que sobe com a dificuldade do mestre
      const dc = 8 + 2 * cfg.difficulty, d20 = 1 + Math.floor(Math.random() * 20);
      const total = d20 + skillBonus(room, tok);
      // passa se o total alcança a CD; a qualidade cresce com a folga acima dela (CD = pior serviço que ainda vale)
      const ok = total >= dc;
      const out = { ok, q: ok ? clamp((total - dc + 1) / (21 - dc), 0.05, 1) : 0 };
      if (!out.ok) {
        postSystem(room, `🔧 ${name} tentou: ${MAINT[action].label} em ${PART_KINDS[part.kind]?.label || part.kind} — a perícia falhou (${total} contra CD ${dc}).`, client.user.id);
        return { mode: 'roll', ok: false, d20, total, dc };
      }
      const spare = consumeItem(room, sid, tok, action, part);
      const text = applyResult(room, sid, v, action, part.id, out.q, client.user.id);
      postSystem(room, `🔧 ${name} fez ${text} (perícia: ${total} contra CD ${dc}${spare ? '; usou peça de reposição' : ''}).`, client.user.id);
      return { mode: 'roll', ok: true, d20, total, dc, q: Math.round(out.q * 100) };
    }
    // minigame: o servidor guarda o pedido; o resultado só vale se chegar depois de MIN_MS e antes do prazo
    const dur = MAINT[action].dur;
    const nonce = newId('mt');
    for (const [k, p] of st.pending) if (p.cid === client.cid) st.pending.delete(k);
    st.pending.set(nonce, { cid: client.cid, userId: client.user.id, sid, vid: v.id, partId: part.id, action, tokId: tok.id, t0: Date.now(), dur: dur * 1000 });
    return { mode: 'game', nonce, dur, game: MAINT[action].game, label: MAINT[action].label, part: PART_KINDS[part.kind]?.label || part.kind, difficulty: cfg.difficulty };
  };

  // ---------------------------------------------------------------- fim do minigame (score validado aqui)
  handlers['veh.maint.done'] = (client, room, msg) => {
    const st = S(room);
    const p = st.pending.get(msg.nonce);
    if (!p) throw new Error('Serviço não encontrado ou já terminado');
    if (p.cid !== client.cid) throw new Error('Esse serviço é de outra janela');
    const el = Date.now() - p.t0;
    if (el < MIN_MS) throw new Error('Termine o serviço com calma'); // o pedido continua valendo
    st.pending.delete(msg.nonce);
    if (el > p.dur + SLACK_MS) throw new Error('O tempo do serviço acabou');
    const sc = sceneOf(room, p.sid);
    const v = sc.entities[p.vid];
    const tok = sc.entities[p.tokId];
    if (!isVehicle(v) || !tok || tok.kind !== 'token') throw new Error('O veículo ou o token saiu da cena');
    checkReach(client, room, sc, p.sid, tok, v);
    const part = partsFor(v).find(x => x.id === p.partId);
    if (!part) throw new Error('Peça não encontrada');
    const score = Number(msg.score);
    if (!Number.isFinite(score)) throw new Error('Resultado inválido');
    const out = maintOutcome(clamp(score, 0, 1), cfgOf(room).difficulty);
    const name = tok.name || 'Alguém';
    const pname = PART_KINDS[part.kind]?.label || part.kind;
    if (!out.ok) {
      postSystem(room, `🔧 ${name} não conseguiu: ${MAINT[p.action].label} em ${pname}.`, client.user.id);
      return { ok: false, q: 0 };
    }
    const spare = consumeItem(room, p.sid, tok, p.action, part);
    const text = applyResult(room, p.sid, v, p.action, p.partId, out.q, client.user.id);
    postSystem(room, `🔧 ${name} fez ${text}${spare ? ' com peça de reposição' : ''}.`, client.user.id);
    return { ok: true, q: Math.round(out.q * 100), state: Math.round(partsFor(v).find(x => x.id === p.partId).state) };
  };

  // ---------------------------------------------------------------- mecânico NPC (conserto pago, com duração)
  const mechanicOf = (sc, id) => { const m = sc.entities[id]; return m && m.kind !== 'prop' && m.npc?.role === 'mechanic' ? m : null; };
  /** Conclui o serviço quando o prazo passou (chamado pelo timer e na próxima consulta, se o servidor reiniciou). */
  function finishDue(room, sid, v) {
    const job = v?.vehicle?.service;
    if (!job || Date.now() < job.until) return false;
    const sc = room.state.scenes[sid];
    const parts = partsFor(v);
    const targets = parts.filter(p => (job.kind === 'repair' ? true
      : job.kind === 'oil' ? ['oil', 'oilfilter'].includes(p.kind)
      : job.kind === 'battery' ? p.kind === 'battery'
      : job.kind === 'tire' ? p.kind === 'tire'
      : job.kind === 'brakes' ? p.kind === 'brakes'
      : ['airfilter', 'oilfilter'].includes(p.kind)));
    for (const p of targets) {
      p.state = Math.max(p.state ?? 0, job.kind === 'repair' ? 85 : 92);
      if (typeof p.level === 'number' && (p.kind === 'oil' || p.kind === 'coolant')) p.level = 100;
      p.since = Date.now();
    }
    v.vehicle.parts = parts;
    delete v.vehicle.service;
    if (sc) { scheduleSave(room); sendEntityUpdate(room, sid, v, v, { 'vehicle.parts': parts, 'vehicle.service': null }, {}); }
    postSystem(room, `🧑‍🔧 Oficina: ${MECH_SERVICE[job.kind]?.label || job.kind} em ${v.name || 'o veículo'} concluído.`);
    return true;
  };
  api.vehicleMaint = { finishDue };

  handlers['veh.maint.hire'] = (client, room, msg) => {
    const sid = msg.sceneId || room.state.activeSceneId;
    const sc = sceneOf(room, sid);
    const v = sc.entities[msg.vehicleId];
    if (!isVehicle(v) || !partsFor(v)) throw new Error('Veículo não encontrado');
    const svc = MECH_SERVICE[msg.service];
    if (!svc) throw new Error('Serviço desconhecido');
    const mech = mechanicOf(sc, msg.mechanicId);
    if (!mech) throw new Error('Esse NPC não é mecânico');
    const tok = tokenOf(client, room, sc, msg.tokenId);
    if (!isGM(client)) {
      if (!near2(tok.position, mech.position, SPOT_R)) throw new Error('Chegue perto do mecânico (até 3 m)');
      if (!near2(v.position, mech.position, CAR_R)) throw new Error('O veículo tem que estar perto do mecânico (até 6 m)');
      const wall = api.reach?.blocked?.(room, sid, tok, mech);
      if (wall) throw new Error(api.reach.message?.(wall) || 'Tem uma parede no caminho');
    }
    finishDue(room, sid, v);
    if (v.vehicle?.service) throw new Error('Este veículo já está na oficina');
    // cobra da ficha do token (campo de dinheiro do sistema); sem ficha com dinheiro, o serviço não começa
    if (!isGM(client)) {
      const actor = tok.actorId ? room.state.actors?.[tok.actorId] : null;
      const w = actor ? api.shops?.walletOf?.(room, actor, {}) : null;
      if (!w) throw new Error('Sem ficha com dinheiro: peça ao mestre para cobrar');
      const before = clone(actor);
      if (!w.pay(svc.price)) throw new Error(`Dinheiro insuficiente (${svc.price} ${w.unit}; você tem ${Math.round(w.total() * 100) / 100} ${w.unit}).`);
      scheduleSave(room);
      const changes = {};
      for (const p of w.paths) changes['data.' + p] = p.split('.').reduce((o, k) => o?.[k], actor.data);
      if (w.paths.length) sendActorChange(room, before, actor, changes);
    }
    const until = Date.now() + svc.secs * 1000 * cfgOf(room).timeScale;
    v.vehicle ||= {};
    v.vehicle.service = { kind: msg.service, until, mech: mech.id, price: isGM(client) ? 0 : svc.price };
    scheduleSave(room);
    sendEntityUpdate(room, sid, v, v, { 'vehicle.service': v.vehicle.service }, { by: client.user.id });
    const st = S(room);
    clearTimeout(st.timers.get(v.id));
    st.timers.set(v.id, setTimeout(() => { try { finishDue(room, sid, v); } catch { } }, Math.max(0, until - Date.now()) + 50));
    postSystem(room, `🧑‍🔧 ${mech.name || 'O mecânico'} pegou ${v.name || 'o veículo'} para: ${svc.label.toLowerCase()}${isGM(client) ? '' : ` (${svc.price} cobrado)`}.`, client.user.id);
    return { ok: true, until, price: isGM(client) ? 0 : svc.price };
  };
}
