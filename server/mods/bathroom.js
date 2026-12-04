// V5 (pacote Q1) — BANHEIRO, necessidades fisiológicas, nojo e higiene (servidor) — itens 70–77 e 86.
//
// Barras (registerNeed do pacote N, definidas em public/js/bathroom/model.js): 💦 bladder, 💩 bowel, 🤢 disgust, 🧼 dirt.
// Simulação aqui, 1×/s em tempo REAL (o relógio de jogo também anda pelas taxas/`tick` do N):
//   - o que se bebe/come vira "pendente" e escoa para a bexiga/intestino (quanto mais pendente, mais rápido sobe);
//   - ≥ 90%: chance de acidente por minuto → notificação SÓ para o dono (segurar = +1%/min real; 100% = faz na roupa;
//     ou fazer aqui); sem resposta, segura;
//   - ações (token.bath.act): urinar/evacuar/os dois no chão (poça/pilha proporcional ao %), no vaso (sem limite, menos
//     entupido), acidente na roupa, vômito, desentupir — a barra esvazia durante a animação;
//   - fedor (raio proporcional) → nojo (mais rápido perto; máscara anula; tapar o nariz reduz; Constituição/Vigor
//     resistem) → no máximo vomita (poça) e TODOS os atributos −1 por N minutos (efeito com `changes` na ficha);
//   - sujeira/suor: correr, combate e calor sujam; chuveiro/banheira ligados ou banho em água grande limpam;
//   - vaso: descarga, itens jogados (tamanho → entope), entupido + descarga = água se espalha pela grade de cômodos
//     (temperature/space.js: paredes e portas fechadas seguram), desentupidor, vaso destruído = jato até fechar o registro.
// Estado: token.bath = { act, hold, nose, mask, soiled, sex } · prop.bath = { bowl, items, clog, leak, shut, on } ·
//   cena: entidade 'filth' (list de poças/pilhas/vômito + floods por vaso). Jogador NUNCA escreve isso direto.
//
// Mensagens (jogador = dono do token; tudo checado aqui):
//   bath.relieve { sceneId, tokenId, kind: 'pee'|'poo'|'both', toiletId?, at? } · bath.answer { tokenId, choice: 'hold'|'here' }
//   bath.nose { tokenId, on } · bath.mask { tokenId, itemId|null } · bath.stop { tokenId }
//   bath.flush / bath.plunge / bath.retrieve { id, tokenId? } · bath.toss { id, tokenId, itemId } · bath.shower { id, on, tokenId? }
//   bath.wash { tokenId, waterId } (banho em rio/lago/mar: o cliente do dono avisa; o servidor confere a água)
//   mestre: bath.cfg { changes } · bath.toilet { id, clog?, shut?, clear?, repair?, dry?, removeItem? } ·
//           bath.token { tokenIds, sex?, nose?, mask?, soiled?, hold?, act?, wash?, debuff?, pend? } · bath.clean { all?|at,r }
//   servidor → dono: { t: 'bath.urge', tokenId, k, until } / { t: 'bath.urgeEnd', tokenId } · fx 'bath.fx' (sons/partículas)
import { needDef, needOn, needsCfg, tracked, registerNeed, levelOf } from '../../public/js/needs/registry.js';
import {
  bathCfg, BATH_DEFAULT, BATH_NEEDS, isToilet, isWasher, insideWasher, bowlPoint, toiletFront, sexOf, itemSize, maskPower, dollMask,
  isPlunger, stinkSources, stinkAt, conMod, resistFactor, attrPaths, packCells, KIND_SIZES, isSink, pipeOf,
} from '../../public/js/bathroom/model.js';
import { scanStructure, airSegments, AirGrid, levelOfY } from '../../public/js/temperature/space.js';
import { registerEntityKind } from '../../public/js/shared/entities.js';
import { allLiveRooms, BUILTIN_SYSTEMS } from '../rooms.js';

const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
const GMSYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' }; // cria a camada de sujeira da cena
const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;
const r3 = n => Math.round(n * 1000) / 1000;
const clampN = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const FILTH_MAX = 150;
const NEAR_TOILET = 1.6, NEAR_PROP = 2.2, REACH = 2.4;
const ACT_LABEL = { pee: 'urinar', poo: 'evacuar', both: 'ir ao banheiro' };

export function register(api) {
  const { handlers, broadcast, send, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, newId, messageGuards } = api;
  registerEntityKind('filth', () => ({ name: 'Sujeira do banheiro', list: [], n: 0, floods: {} }), 'Sujeira do banheiro');

  // ---------------------------------------------------------------- utilidades
  const cfgOf = room => bathCfg(room.state.settings);
  const ncfgOf = room => needsCfg(room.state.settings);
  const isDead = (room, t) => (api.isDeadTok ? api.isDeadTok(room, t) : api.isDeadToken?.(room, t));
  const playerOwners = (room, t) => [...new Set([...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])])].filter(u => room.state.users[u]?.role === 'player');
  const sysOf = (room, a) => room.state.systems?.[a?.systemId] || BUILTIN_SYSTEMS[a?.systemId] || room.state.systems?.[room.state.settings?.defaultSystem] || BUILTIN_SYSTEMS[room.state.settings?.defaultSystem] || null;
  const fx = (room, sceneId, data) => broadcast(room, { t: 'fx', sceneId, fx: data, by: null });
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  function emote(room, tok, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: null, type: 'emote', text: String(text).slice(0, 300), speaker: { name: tok?.name || 'Alguém', tokenId: tok?.id, actorId: tok?.actorId || null }, rollMode: 'public' };
    room.state.chat.push(out);
    if (room.state.chat.length > 500) room.state.chat.splice(0, room.state.chat.length - 500);
    broadcast(room, { t: 'chat.message', message: out });
  }
  /** Mensagem só para os donos jogadores (online) do token. → quantos receberam */
  function toOwners(room, tok, msg) {
    const owners = new Set(playerOwners(room, tok));
    let n = 0;
    for (const c of room.clients || []) {
      if (!c.user || c.isStream || !owners.has(c.user.id)) continue;
      send(c, msg); n++;
    }
    return n;
  }
  /** O token entra no sistema? (mesa e barras ligadas; jogador, "NPCs também" do N ou do banheiro; mestre por token) */
  function qTracked(room, tok, ncfg = ncfgOf(room), bcfg = cfgOf(room)) {
    if (!bcfg.on || !ncfg.on || tok?.kind !== 'token' || tok.needsOff === true) return false;
    if (tracked(ncfg, tok, playerOwners(room, tok).length > 0)) return true;
    return !!bcfg.npcs;
  }
  const tokOf = (sc, id) => { const t = sc.entities[id]; if (!t || t.kind !== 'token') throw new Error('Token não encontrado'); return t; };
  /** Dono (ou mestre) controlando um token vivo. */
  function actor(client, room, sc, id) {
    const tok = tokOf(sc, id);
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
    if (isDead(room, tok)) throw new Error('☠️ Personagem morto não interage com nada.');
    return tok;
  }
  const propOf = (sc, id, test, what) => { const e = sc.entities[id]; if (!e || !test(e)) throw new Error(`${what} não encontrado`); return e; };
  /** Token do jogador mais perto de um objeto (quando o pedido não diz qual). */
  function nearestOwn(client, room, sc, pos, max = NEAR_PROP) {
    let best = null, bd = max;
    for (const id in sc.entities) {
      const t = sc.entities[id];
      if (t?.kind !== 'token' || !(isGM(client) || ownsEntity(client, room, t)) || isDead(room, t)) continue;
      const d = dist2(t.position, pos);
      if (d <= bd) { bd = d; best = t; }
    }
    return best;
  }
  const bathOf = e => (e.bath && typeof e.bath === 'object' ? e.bath : {});

  // ---------------------------------------------------------------- valores exatos das barras (gravados ≥ 0,5 ou troca de nível)
  const acc = new Map();   // tokenId → { v: {}, w: {} }
  const pend = new Map();  // tokenId → { b, w } (bebido/comido ainda a caminho)
  function accOf(tok) {
    let A = acc.get(tok.id);
    if (!A) { A = { v: {}, w: {} }; acc.set(tok.id, A); }
    for (const id of BATH_NEEDS) {
      const s = tok.needs?.[id];
      const stored = Number.isFinite(s) ? s : (needDef(id)?.start ?? 0);
      if (!(id in A.v) || A.w[id] !== stored) { A.v[id] = stored; A.w[id] = stored; }
    }
    A.t = Date.now();
    return A;
  }
  /** Grava o que mudou o bastante (api.needs.set dá os avisos de limiar). force = grava tudo que mudou. */
  function flush(room, sceneId, tok, A, force = false) {
    const values = {};
    for (const id of BATH_NEEDS) {
      const d = needDef(id);
      if (!d) continue;
      const v = Math.min(d.max, Math.max(d.min, A.v[id]));
      A.v[id] = v;
      const w = A.w[id];
      if (r1(v) === w) continue;
      if (force || Math.abs(v - w) >= 0.5 || levelOf(d, v) !== levelOf(d, w) || ((v === d.min || v === d.max) && v !== w)) values[id] = r1(v);
    }
    if (!Object.keys(values).length) return;
    if (api.needs?.set) api.needs.set(room, sceneId, tok, { values });
    else applyEntityChanges(SYS, room, sceneId, tok, tok.needs ? Object.fromEntries(Object.entries(values).map(([k, v]) => ['needs.' + k, v])) : { needs: values });
    for (const [k, v] of Object.entries(values)) A.w[k] = v;
  }
  const valOf = (tok, id) => accOf(tok).v[id]; // reconfere o gravado (o mestre pode ter mudado)

  // ---------------------------------------------------------------- camada de sujeira da cena
  function layerOf(room, sid, create = true) {
    const sc = room.state.scenes[sid];
    if (!sc) return null;
    for (const id in sc.entities) if (sc.entities[id]?.kind === 'filth') return sc.entities[id];
    if (!create) return null;
    handlers['entity.create'](GMSYS, room, { sceneId: sid, entities: [{ kind: 'filth', name: 'Sujeira do banheiro', position: [0, 0, 0], list: [], n: 0, floods: {} }] });
    for (const id in sc.entities) if (sc.entities[id]?.kind === 'filth') return sc.entities[id];
    return null;
  }
  function addFilth(room, sid, k, pos, s) {
    const L = layerOf(room, sid);
    if (!L) return;
    const list = (Array.isArray(L.list) ? L.list : []).slice();
    list.push({ i: newId('f'), k, x: r2(pos[0]), y: r3(pos[1]), z: r2(pos[2]), s: r2(clampN(s, 0.02, 1, 0.3)), t: Date.now(), r: r2(Math.random() * 6.28) });
    // cheio: some primeiro o mais velho (poças antes das pilhas)
    while (list.length > FILTH_MAX) { const i = list.findIndex(f => f.k !== 'poo'); list.splice(i >= 0 ? i : 0, 1); }
    applyEntityChanges(SYS, room, sid, L, { list, n: (L.n || 0) + 1 });
  }

  // ---------------------------------------------------------------- ações (urinar, evacuar, vômito, desentupir)
  function startAct(room, sid, sc, tok, k, { toilet = null, at = null, acc: accident = false, quiet = false } = {}) {
    const cfg = cfgOf(room);
    const now = Date.now();
    const b = bathOf(tok);
    const pee = k === 'pee' || k === 'both' ? valOf(tok, 'bladder') : 0;
    const poo = k === 'poo' || k === 'both' ? valOf(tok, 'bowel') : 0;
    let d;
    if (k === 'vomit') d = 3600;
    else if (k === 'plunge') d = 2600;
    else if (accident) d = 2600;
    else d = Math.max(pee > 0 ? 3000 + pee * 70 : 0, poo > 0 ? 4000 + poo * 60 : 0);
    const fdir = [Math.cos(Number(tok.facing) || 0), Math.sin(Number(tok.facing) || 0)];
    const sexA = sexOf(tok, room.state.actors[tok.actorId]);
    // agachado (feminino / nº 2): faz em cima do lugar escolhido (o token foi até lá); em pé, o jato alcança o alvo
    let target = at && !(sexA === 'f' || k === 'poo' || k === 'both') ? at : null;
    if (at && !target && Math.hypot(at[0] - tok.position[0], at[2] - tok.position[2]) > 0.9) target = at;
    if (!target && k !== 'plunge') {
      const sex = sexOf(tok, room.state.actors[tok.actorId]);
      const ahead = k === 'vomit' ? 0.55 : k === 'pee' && sex === 'm' && !accident ? 0.5 : -0.12;
      target = [tok.position[0] + fdir[0] * ahead, tok.position[1], tok.position[2] + fdir[1] * ahead];
    }
    const act = { k, t0: now, d: Math.round(d), p0: [r2(tok.position[0]), r2(tok.position[2])], v: { pee: r1(pee), poo: r1(poo) }, sex: sexOf(tok, room.state.actors[tok.actorId]) };
    if (toilet) act.toilet = toilet.id;
    if (target) act.at = [r2(target[0]), r3(target[1]), r2(target[2])];
    if (accident) act.acc = true;
    const ch = { 'bath.act': act };
    if (b.nose && k === 'vomit') ch['bath.nose'] = null;
    if (tok.social) ch.social = null;
    applyEntityChanges(SYS, room, sid, tok, ch);
    if (!quiet) {
      if (k === 'vomit') emote(room, tok, '🤮 vomitou!');
      else if (accident) emote(room, tok, k === 'poo' ? '😳 não aguentou e fez nas calças!' : '😳 não aguentou e fez xixi na roupa!');
      else if (k === 'plunge') emote(room, tok, '🪠 está desentupindo o vaso.');
      else emote(room, tok, `${toilet ? '🚽' : k === 'poo' ? '💩' : '💦'} foi ${k === 'both' ? 'ao banheiro' : ACT_LABEL[k]}${toilet ? ' no vaso' : ' ali mesmo'}.`);
    }
    if (k === 'vomit') fx(room, sid, { type: 'needs.bubble', id: tok.id, emoji: '🤮' });
    else if (accident) fx(room, sid, { type: 'needs.bubble', id: tok.id, emoji: '😳' });
    void cfg;
    return act;
  }

  /** Termina (ou interrompe, f < 1) a ação: barras, poças/pilhas, vaso, vômito. */
  function finishAct(room, sid, sc, tok, act, f) {
    const cfg = cfgOf(room);
    f = Math.max(0, Math.min(1, f));
    const A = accOf(tok);
    const ch = {};
    // a ação sai primeiro: um erro no meio nunca deixa o token preso na animação
    applyEntityChanges(SYS, room, sid, tok, { 'bath.act': null });
    const toilet = act.toilet ? sc.entities[act.toilet] : null;
    // onde estava quando começou (se saiu andando no meio, a sujeira fica lá, não onde chegou)
    const base = Array.isArray(act.p0) ? [act.p0[0], tok.position[1], act.p0[1]] : tok.position;
    const at = Array.isArray(act.at) ? act.at : base;
    if (act.k === 'pee' || act.k === 'poo' || act.k === 'both') {
      const pee = (act.v?.pee || 0) * f, poo = (act.v?.poo || 0) * f;
      if (pee > 0) A.v.bladder = Math.max(0, (act.v.pee || 0) - pee);
      if (poo > 0) A.v.bowel = Math.max(0, (act.v.poo || 0) - poo);
      const sp = Math.min(1, pee / 100), so = Math.min(1, poo / 100);
      if (act.acc) {
        if (sp > 0.005) addFilth(room, sid, 'pee', base, Math.max(0.05, sp));
        ch['bath.soiled'] = { k: so > 0.005 ? 'poo' : 'pee', t: Date.now() };
        A.v.dirt = Math.min(100, valOf(tok, 'dirt') + 10 + 20 * so);
        fx(room, sid, { type: 'water.wet', id: tok.id, amount: 0.5 });
      } else if (toilet && isToilet(toilet) && !toilet.wreck) {
        const b = bathOf(toilet);
        const tch = {};
        if ((Number(b.clog) || 0) >= 1 && sp > 0.005) {
          // vaso entupido: transborda (poça na frente do vaso)
          addFilth(room, sid, 'pee', toiletFront(toilet, 0.25), Math.max(0.08, sp * 0.8));
          fx(room, sid, { type: 'bath.fx', k: 'clog', p: bowlPoint(toilet), id: toilet.id });
        } else if (sp > 0.005) tch['bath.bowl.pee'] = r2(Math.min(1, (Number(b.bowl?.pee) || 0) + sp));
        if (so > 0.005) tch['bath.bowl.poo'] = r2(Math.min(1.5, (Number(b.bowl?.poo) || 0) + so));
        if (Object.keys(tch).length) applyEntityChanges(SYS, room, sid, toilet, tch);
        if (so > 0.005) fx(room, sid, { type: 'bath.fx', k: 'plop', p: bowlPoint(toilet), id: toilet.id });
      } else {
        if (sp > 0.005) addFilth(room, sid, 'pee', at, Math.max(0.03, sp));
        if (so > 0.005) {
          const back = [base[0] - Math.cos(Number(tok.facing) || 0) * 0.1, base[1], base[2] - Math.sin(Number(tok.facing) || 0) * 0.1];
          addFilth(room, sid, 'poo', back, Math.max(0.03, so));
          fx(room, sid, { type: 'bath.fx', k: 'plop', p: back });
        }
      }
      // aliviou: para de segurar
      if (bathOf(tok).hold) ch['bath.hold'] = null;
    } else if (act.k === 'vomit') {
      if (f > 0.35) {
        addFilth(room, sid, 'vomit', at, 0.3 + Math.random() * 0.35);
        fx(room, sid, { type: 'bath.fx', k: 'splat', p: at });
        A.v.disgust = Math.min(valOf(tok, 'disgust'), 40);
        if (cfg.vomitPen > 0) applyDebuff(room, sid, tok, cfg);
      }
    }
    if (Object.keys(ch).length) applyEntityChanges(SYS, room, sid, tok, ch);
    flush(room, sid, tok, A, true);
  }

  // ---------------------------------------------------------------- penalidade do vômito (atributos −N temporariamente)
  const debuffs = new Map(); // "roomId|actorId|tokenId" → expira (ms)
  function applyDebuff(room, sid, tok, cfg) {
    const a = tok.actorId ? room.state.actors[tok.actorId] : null;
    const now = Date.now();
    const until = now + Math.round(cfg.vomitMin * 60000);
    const pen = cfg.vomitPen;
    const entry = { id: newId('fx'), conditionId: 'q1-vomitou', label: `Vomitou (atributos −${pen})`, icon: '🤮', color: '#8fbf3f', rounds: null, source: 'bath', expiresAt: until };
    if (a) {
      const changes = {};
      for (const p of attrPaths(a)) changes[p] = -pen;
      if (Object.keys(changes).length) entry.changes = changes;
      const before = clone(a);
      a.effects = [...(Array.isArray(a.effects) ? a.effects : []).filter(f => f?.conditionId !== 'q1-vomitou'), entry];
      scheduleSave(room);
      sendActorChange(room, before, a, { effects: a.effects });
    } else {
      const list = [...(Array.isArray(tok.effects) ? tok.effects : []).filter(f => f?.conditionId !== 'q1-vomitou'), entry];
      applyEntityChanges(SYS, room, sid, tok, { effects: list });
    }
    debuffs.set(`${room.state.id}|${a?.id || ''}|${tok.id}`, until);
  }
  function clearDebuff(room, sid, tok) {
    const a = tok.actorId ? room.state.actors[tok.actorId] : null;
    if (a && (a.effects || []).some(f => f?.source === 'bath')) {
      const before = clone(a);
      a.effects = a.effects.filter(f => f?.source !== 'bath');
      scheduleSave(room);
      sendActorChange(room, before, a, { effects: a.effects });
    }
    if ((tok.effects || []).some(f => f?.source === 'bath')) applyEntityChanges(SYS, room, sid, tok, { effects: tok.effects.filter(f => f?.source !== 'bath') });
  }
  function expireDebuffs(room) {
    const now = Date.now();
    for (const [key, until] of debuffs) {
      const [rid, aid, tid] = key.split('|');
      if (rid !== room.state.id || now < until) continue;
      debuffs.delete(key);
      for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
        const tok = sc.entities?.[tid];
        if (tok) { clearDebuff(room, sid, tok); emote(room, tok, '🙂 se recuperou do enjoo (atributos voltaram ao normal).'); break; }
      }
      void aid;
    }
  }

  // ---------------------------------------------------------------- inundação (grade de cômodos que respeita paredes/portas)
  const floodMem = new Map(); // "roomId|toiletId" → { a, peak, grid, sig, at, last }
  function floodKey(room, id) { return room.state.id + '|' + id; }
  function floodGrow(room, sid, toilet, add, dirty = null, max = null) {
    const key = floodKey(room, toilet.id);
    const cfg = cfgOf(room);
    const L = layerOf(room, sid);
    const cur = L?.floods?.[toilet.id];
    let m = floodMem.get(key);
    if (!m) { m = { a: Number(cur?.a) || 0, peak: Number(cur?.a) || 0, d: Number(cur?.d) || 0, sig: '', grid: null, last: 0 }; floodMem.set(key, m); }
    m.a = Math.min(max ?? cfg.floodMax, m.a + add);
    m.peak = Math.max(m.peak, m.a);
    if (dirty != null) m.d = Math.max(m.d, dirty);
    m.sid = sid;
  }
  /** Recalcula as células inundadas (campo de distância que contorna paredes; porta fechada segura a água). */
  function floodCompute(room, sid, sc, toilet, m) {
    const L = layerOf(room, sid);
    if (!L) return;
    if (m.a < 0.05) {
      if (L.floods?.[toilet.id]) applyEntityChanges(SYS, room, sid, L, { [`floods.${toilet.id}`]: null });
      floodMem.delete(floodKey(room, toilet.id));
      return;
    }
    const S = scanStructure(sc.entities || {});
    const lvl = levelOfY(toilet.position[1]);
    const R = Math.min(30, Math.sqrt(m.a) * 2 + 4);
    const cx = toilet.position[0], cz = toilet.position[2];
    const gkey = `${S.sig}|${lvl}|${Math.ceil(R / 4)}`;
    if (!m.grid || m.gkey !== gkey) {
      const area = { x0: cx - R - 1, z0: cz - R - 1, x1: cx + R + 1, z1: cz + R + 1 };
      m.grid = new AirGrid(airSegments(S, lvl), area);
      m.gkey = gkey;
    }
    const G = m.grid;
    // V8 (2.4d): vaso quebrado/pia: a água nasce na PONTA do cano que sobrou (não mais na frente do vaso)
    const p = isToilet(toilet) && !toilet.wreck ? toiletFront(toilet, 0.2) : (leakOf(room, sid, toilet)?.at || (isToilet(toilet) || isSink(toilet) ? pipeOf(toilet).tip : toilet.position));
    const F = G.field(p[0], p[2], R);
    const cells = [];
    // chave = distância (mm) × 1e5 + índice da célula (ordena pela distância sem alocar objetos)
    for (let j = 0; j < F.h; j++) for (let i = 0; i < F.w; i++) { const d = F.d[j * F.w + i]; if (d < Infinity) cells.push(Math.round(d * 1000) * 1e5 + j * F.w + i); }
    cells.sort((a, b) => a - b);
    const c = G.c;
    const N = Math.min(cells.length, Math.max(1, Math.ceil(m.a / (c * c))));
    let i0 = Infinity, j0 = Infinity, i1 = -1, j1 = -1;
    const pick = new Int32Array(N);
    for (let n = 0; n < N; n++) {
      const k = cells[n] % 1e5;
      pick[n] = k;
      const i = k % F.w, j = (k - i) / F.w;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
    }
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    const bits = new Uint8Array(Math.max(1, w * h));
    for (let n = 0; n < N; n++) { const k = pick[n]; const i = k % F.w, j = (k - i) / F.w; bits[(j - j0) * w + (i - i0)] = 1; }
    const covered = N * c * c;
    const out = {
      x0: r3(G.x0 + (F.i0 + i0) * c), z0: r3(G.z0 + (F.j0 + j0) * c), c: r3(c), w, h, y: r3(toilet.position[1] + 0.012),
      b: packCells(bits), a: r1(m.a), d: r2(m.d), full: cells.length <= N ? 1 : 0, depth: r3(Math.min(0.12, 0.02 + (m.a / Math.max(0.25, covered)) * 0.02)),
    };
    const cur = L.floods?.[toilet.id];
    if (cur && cur.b === out.b && cur.d === out.d && Math.abs((cur.a || 0) - out.a) < 0.5 && cur.full === out.full) return;
    applyEntityChanges(SYS, room, sid, L, L.floods && typeof L.floods === 'object' ? { [`floods.${toilet.id}`]: out } : { floods: { [toilet.id]: out } });
  }
  // V5 (pacote Q2): outras fontes de vazamento (hidrante aberto/quebrado) usam a mesma grade:
  // api.bathroom.leakers.push((room, sid, e, now) => ({ rate: m²/s, max: m², at: [x, y, z] }) | null)
  const leakers = [];
  function leakOf(room, sid, e, now = Date.now()) {
    for (const fn of leakers) { try { const r = fn(room, sid, e, now); if (r) return r; } catch { } }
    return null;
  }
  // V8 (2.4d): pia quebrada vaza pelo cano que sobrou (mesmo mecanismo do hidrante), até fechar o registro ou consertar
  leakers.push((room, sid, e) => {
    if (!isSink(e) || !e.wreck || e.bath?.shut) return null;
    const c = cfgOf(room);
    if (!c.geyser) return null;
    return { rate: c.floodRate * 0.7, max: c.floodMax, at: pipeOf(e).tip };
  });
  function tickFloods(room, sid, sc, cfg, now) {
    const L = layerOf(room, sid, false);
    // vasos com água saindo (entupido + descarga) ou quebrados (jato)
    for (const id in sc.entities) {
      const e = sc.entities[id];
      if (leakers.length && e?.kind === 'prop' && !isToilet(e)) { const lk = leakOf(room, sid, e, now); if (lk?.rate > 0) floodGrow(room, sid, e, lk.rate, 0, lk.max); continue; }
      if (e?.kind !== 'prop' || !(e.bath || e.wreck) || !isToilet(e)) continue;
      const b = bathOf(e);
      const leaking = Number(b.leak) > now;
      const geyser = !!e.wreck && !b.shut && cfg.geyser;
      if (!cfg.flood) continue;
      if (leaking) floodGrow(room, sid, e, cfg.floodFlush / 6, b.leakDirty ?? null);
      if (geyser) floodGrow(room, sid, e, cfg.floodRate, 0);
    }
    // e as que já existem: secam devagar; recalcula quando muda ou quando portas/paredes mudam
    const ids = new Set([...Object.keys(L?.floods || {})]);
    for (const [key, m] of floodMem) if (key.startsWith(room.state.id + '|') && m.sid === sid) ids.add(key.slice(room.state.id.length + 1));
    for (const tid of ids) {
      const toilet = sc.entities[tid];
      const key = floodKey(room, tid);
      let m = floodMem.get(key);
      const cur = L?.floods?.[tid];
      if (!toilet) { if (cur) applyEntityChanges(SYS, room, sid, L, { [`floods.${tid}`]: null }); floodMem.delete(key); continue; }
      if (!m) { m = { a: Number(cur?.a) || 0, peak: Number(cur?.a) || 0, d: Number(cur?.d) || 0, sig: '', grid: null, last: 0, sid }; floodMem.set(key, m); }
      const b = bathOf(toilet);
      const active = isToilet(toilet) ? Number(b.leak) > now || (!!toilet.wreck && !b.shut && cfg.geyser) : (leakOf(room, sid, toilet, now)?.rate || 0) > 0;
      if (!active && cfg.floodDry > 0) m.a = Math.max(0, m.a - Math.max(m.peak, 1) / (cfg.floodDry * 60));
      const S = scanStructure(sc.entities || {});
      const changed = Math.abs(m.a - (Number(cur?.a) || 0)) >= 0.5 || S.sig !== m.sig || (!cur && m.a > 0.05) || (cur && m.a < 0.05);
      if (changed && now - m.last > 1500) { m.sig = S.sig; m.last = now; floodCompute(room, sid, sc, toilet, m); }
    }
  }
  /** Células inundadas (para molhar quem pisa) — lidas da camada já calculada (bits decodificados em cache). */
  const floodBits = new WeakMap();
  function inFlood(L, x, z) {
    for (const id in L?.floods || {}) {
      const f = L.floods[id];
      if (!f?.b) continue;
      const i = Math.floor((x - f.x0) / f.c), j = Math.floor((z - f.z0) / f.c);
      if (i < 0 || j < 0 || i >= f.w || j >= f.h) continue;
      let bin = floodBits.get(f);
      if (bin === undefined) { try { bin = atob(f.b); } catch { bin = ''; } floodBits.set(f, bin); }
      const k = j * f.w + i;
      if ((bin.charCodeAt(k >> 3) >> (k & 7)) & 1) return f;
    }
    return null;
  }

  // ---------------------------------------------------------------- relógio (1×/s)
  const urges = new Map();    // tokenId → { k, until, sid, room }
  const lastPos = new Map();  // tokenId → [x, z]
  const noseOut = new Map();  // tokenId → segundos fora do fedor
  const vomitCD = new Map();  // tokenId → instante liberado
  const washSeen = new Map(); // tokenId → até quando está banhando em água grande (ms)
  const wetAt = new Map();    // tokenId → próximo instante de molhar (chuveiro / inundação)
  let hooked = false;
  const P_SEC = pct => 1 - Math.pow(1 - Math.min(0.999, pct / 100), 1 / 60);

  function tickRoom(room) {
    const bcfg = cfgOf(room);
    if (!bcfg.on) return;
    const ncfg = ncfgOf(room);
    const now = Date.now();
    const sources = [];
    const combat = room.state.combat?.active ? new Set((room.state.combat.combatants || []).map(c => c.tokenId)) : null;
    for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
      const ents = sc.entities || {};
      let L = null, washers = null, any = false;
      for (const id in ents) {
        const e = ents[id];
        if (!e) continue;
        if (e.kind === 'filth') L = e;
        else if (e.kind === 'prop' && e.bath?.on && isWasher(e)) (washers ||= []).push(e);
        else if (e.kind === 'token') any = true;
      }
      try { tickFloods(room, sid, sc, bcfg, now); } catch (err) { console.warn('[banheiro] inundação', err.message); }
      if (!any) continue;
      stinkSources(ents, L, bcfg, sources);
      const grid = sources.length > 24 ? bucket(sources) : null;
      for (const id in ents) {
        const tok = ents[id];
        if (tok?.kind !== 'token') continue;
        try { tickToken(room, sid, sc, tok, { bcfg, ncfg, now, sources, grid, L, washers, combat }); } catch (err) { console.warn('[banheiro]', err); }
      }
    }
    // poças secam
    if (!(room._bathDry > now)) {
      room._bathDry = now + 10000;
      for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
        const L = layerOf(room, sid, false);
        if (!L?.list?.length) continue;
        const keep = L.list.filter(f => !((f.k === 'pee' && bcfg.dryPee > 0 && now - f.t > bcfg.dryPee * 60000) || (f.k === 'vomit' && bcfg.dryVomit > 0 && now - f.t > bcfg.dryVomit * 60000)));
        if (keep.length !== L.list.length) applyEntityChanges(SYS, room, sid, L, { list: keep });
        void sc;
      }
      expireDebuffs(room);
    }
  }
  /** Grade espacial das fontes de fedor (células de 6 m). */
  function bucket(sources) {
    const G = new Map(), C = 6;
    for (const s of sources) {
      const i0 = Math.floor((s.x - s.r) / C), i1 = Math.floor((s.x + s.r) / C), j0 = Math.floor((s.z - s.r) / C), j1 = Math.floor((s.z + s.r) / C);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 73856093 ^ j * 19349663; let l = G.get(k); if (!l) G.set(k, l = []); l.push(s); }
    }
    return { G, C };
  }
  const EMPTY = [];
  const near = (grid, sources, x, z) => (grid ? grid.G.get(Math.floor(x / grid.C) * 73856093 ^ Math.floor(z / grid.C) * 19349663) || EMPTY : sources);

  function tickToken(room, sid, sc, tok, X) {
    const { bcfg: cfg, ncfg, now } = X;
    const dead = isDead(room, tok);
    const b = bathOf(tok);
    if (dead) { if (b.act) applyEntityChanges(SYS, room, sid, tok, { 'bath.act': null }); return; }
    if (!qTracked(room, tok, ncfg, cfg)) { if (b.act) applyEntityChanges(SYS, room, sid, tok, { 'bath.act': null }); return; }
    const A = accOf(tok);
    const ch = {};
    const on = id => needOn(ncfg, id);
    // todo token (até NPC gerado) já nasce com as barras
    const init = !tok.needs || BATH_NEEDS.some(id => !Number.isFinite(tok.needs[id]));
    if (init) for (const id of BATH_NEEDS) A.w[id] = NaN;
    // 1) o que foi bebido/comido chega aos poucos (mais pendente = mais rápido)
    const p = pend.get(tok.id);
    if (p) {
      const kb = 1 - Math.exp(-1 / cfg.fillS), kw = 1 - Math.exp(-1 / cfg.bowelS);
      const tb = p.b * kb, tw = p.w * kw;
      p.b -= tb; p.w -= tw;
      if (on('bladder')) A.v.bladder += tb;
      if (on('bowel')) A.v.bowel += tw;
      if (p.b < 0.05 && p.w < 0.05) pend.delete(tok.id);
    }
    // 2) ação em andamento
    const act = b.act && typeof b.act === 'object' ? b.act : null;
    if (act) {
      const f = (now - (Number(act.t0) || now)) / Math.max(500, Number(act.d) || 3000);
      const moved = Array.isArray(act.p0) && Math.hypot(tok.position[0] - act.p0[0], tok.position[2] - act.p0[1]) > 0.7;
      if (act.k === 'pee' || act.k === 'both') A.v.bladder = Math.max(0, (act.v?.pee || 0) * (1 - Math.min(1, f)));
      if (act.k === 'poo' || act.k === 'both') A.v.bowel = Math.max(0, (act.v?.poo || 0) * (1 - Math.min(1, f)));
      if (f >= 1 || moved || (act.k === 'plunge' && f >= 1)) {
        if (act.k === 'plunge') applyEntityChanges(SYS, room, sid, tok, { 'bath.act': null });
        else finishAct(room, sid, sc, tok, act, Math.min(1, f));
        if (moved && act.k !== 'plunge' && act.k !== 'vomit') emote(room, tok, '🏃 parou no meio…');
        return;
      }
    }
    // 3) segurando: sobe 1% por minuto REAL; em 100% acontece na roupa
    const hold = b.hold && typeof b.hold === 'object' ? b.hold : null;
    if (hold && !act) {
      const k = cfg.holdRate / 60;
      if (hold.pee && on('bladder')) A.v.bladder += k;
      if (hold.poo && on('bowel')) A.v.bowel += k;
      if ((!hold.pee || A.v.bladder < 89.5) && (!hold.poo || A.v.bowel < 89.5)) ch['bath.hold'] = null; // aliviou de outro jeito
    }
    // 4) acidente: ≥ 100 → faz na roupa; ≥ 90 → chance (notificação só para o dono)
    if (!act && cfg.accidents) {
      const full = (on('bladder') && A.v.bladder >= 99.95) ? 'pee' : (on('bowel') && A.v.bowel >= 99.95) ? 'poo' : null;
      if (full) {
        urges.delete(tok.id);
        flush(room, sid, tok, A, true);
        if (Object.keys(ch).length) applyEntityChanges(SYS, room, sid, tok, ch);
        startAct(room, sid, sc, tok, full, { acc: true });
        toOwners(room, tok, { t: 'bath.urgeEnd', tokenId: tok.id });
        return;
      }
      const u = urges.get(tok.id);
      if (u && now > u.until) {
        // sem resposta: segura
        urges.delete(tok.id);
        ch[`bath.hold.${u.k}`] = { t: now };
        toOwners(room, tok, { t: 'bath.urgeEnd', tokenId: tok.id, auto: true });
      } else if (!u) {
        for (const [k, id] of [['pee', 'bladder'], ['poo', 'bowel']]) {
          if (!on(id) || A.v[id] < 90 || hold?.[k]) continue;
          if (Math.random() >= P_SEC(cfg.accChance)) continue;
          const until = now + cfg.answerS * 1000;
          const n = toOwners(room, tok, { t: 'bath.urge', sceneId: sid, tokenId: tok.id, name: tok.name || 'Token', k, until, rate: cfg.holdRate });
          if (n) urges.set(tok.id, { k, until, sid });
          else ch[`bath.hold.${k}`] = { t: now }; // NPC / dono fora: segura sozinho
          fx(room, sid, { type: 'needs.bubble', id: tok.id, emoji: k === 'pee' ? '😖' : '😣' });
          break;
        }
      }
    }
    // 5) banho: chuveiro/banheira ligados com o token dentro, ou água grande (o cliente do dono avisou)
    let washing = 0;
    if (X.washers) for (const w of X.washers) if (insideWasher(w, tok.position)) { washing = 1; break; }
    if (!washing && (washSeen.get(tok.id) || 0) > now) washing = 0.7;
    if (washing) {
      if (on('dirt')) A.v.dirt -= cfg.washRate * washing;
      if (on('disgust')) A.v.disgust -= 2;
      if (b.soiled) ch['bath.soiled'] = null;
      if (!(wetAt.get(tok.id) > now)) { wetAt.set(tok.id, now + 3000); fx(room, sid, { type: 'water.wet', id: tok.id, amount: 1 }); }
    }
    // 6) nojo: fedor por perto (o próprio não conta), máscara anula, nariz tapado reduz, Constituição/Vigor resistem
    if (cfg.stink && on('disgust')) {
      const x = tok.position[0], y = tok.position[1], z = tok.position[2];
      const ex = stinkAt(near(X.grid, X.sources, x, z), x, y, z, tok.id);
      let mask = dollMask(tok);
      if (b.mask) mask = Math.max(mask, Number(b.mask.p) || 1);
      let k = ex * 2 * cfg.disgustMul * (1 - Math.min(1, mask));
      if (b.nose) k *= cfg.nose;
      if (cfg.conRes) { const a = room.state.actors[tok.actorId]; k *= resistFactor(conMod(a, sysOf(room, a)?.id || a?.systemId)); }
      if (washing) k = 0;
      if (k > 0.02) A.v.disgust += k;
      else A.v.disgust -= cfg.disgustDecay;
      // nariz tapado solta sozinho longe do fedor
      if (b.nose) {
        if (ex < 0.01) { const n = (noseOut.get(tok.id) || 0) + 1; noseOut.set(tok.id, n); if (n >= 5) { ch['bath.nose'] = null; noseOut.delete(tok.id); } }
        else noseOut.delete(tok.id);
      }
      // nojo no máximo → vomita
      if (A.v.disgust >= 99.95 && cfg.vomit && !act && !(vomitCD.get(tok.id) > now)) {
        vomitCD.set(tok.id, now + 25000);
        flush(room, sid, tok, A, true);
        if (Object.keys(ch).length) applyEntityChanges(SYS, room, sid, tok, ch);
        startAct(room, sid, sc, tok, 'vomit');
        return;
      }
    } else if (on('disgust') && A.v.disgust > 0) A.v.disgust -= cfg.disgustDecay;
    // 7) sujeira/suor: correndo, em combate e no calor
    if (cfg.dirtOn && on('dirt') && !washing) {
      const lp = lastPos.get(tok.id);
      const x = tok.position[0], z = tok.position[2];
      let k = 0;
      if (lp) { const v = Math.hypot(x - lp[0], z - lp[1]); if (v > 2.6 && v < 30) k += 0.06; else if (v > 0.3 && v < 30) k += 0.006; }
      if (X.combat?.has(tok.id)) k += 0.03;
      const heat = Number(tok.needs?.heat) || 0, felt = Number(tok.thermo?.f);
      const hk = 1 + cfg.heatMul * (heat / 60 + (Number.isFinite(felt) && felt > 28 ? (felt - 28) / 12 : 0));
      A.v.dirt += k * cfg.dirtMul * hk;
    }
    lastPos.set(tok.id, [tok.position[0], tok.position[2]]);
    // molha quem pisa na inundação
    if (X.L?.floods && !(wetAt.get(tok.id) > now)) {
      const f = inFlood(X.L, tok.position[0], tok.position[2]);
      if (f && Math.abs(tok.position[1] - f.y) < 0.6) { wetAt.set(tok.id, now + 4000); fx(room, sid, { type: 'water.wet', id: tok.id, amount: 0.35 }); }
    }
    for (const id of BATH_NEEDS) A.v[id] = Math.max(0, Math.min(100, A.v[id]));
    flush(room, sid, tok, A, init);
    if (Object.keys(ch).length) applyEntityChanges(SYS, room, sid, tok, ch);
  }

  const timer = setInterval(() => {
    if (!hooked && api.needs?.onConsume) { hooked = true; api.needs.onConsume.push(onConsume); }
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      try { tickRoom(room); } catch (err) { console.warn('[banheiro] relógio', err); }
    }
    const old = Date.now() - 300000;
    for (const [id, A] of acc) if (A.t < old) { acc.delete(id); lastPos.delete(id); }
  }, 1000);
  timer.unref?.();

  // relógio de JOGO (pacote N): o pendente também chega quando o mestre adianta o tempo; sujeira sobe mais no calor
  for (const id of ['bladder', 'bowel', 'dirt']) {
    const d = needDef(id);
    if (!d) continue;
    registerNeed({
      ...d,
      tick: ({ value, hours, tok, cfg, resting }) => {
        const mul = resting === 'long' ? d.sleepMul : resting === 'short' ? d.restMul : 1;
        let v = value + d.rate * mul * cfg.speed * (cfg.needs[id]?.rate ?? 1) * hours;
        if (id === 'dirt') { const heat = Number(tok.needs?.heat) || 0; v += d.rate * cfg.speed * hours * (heat / 50); return v; }
        const p = pend.get(tok.id);
        if (p) {
          const k = 1 - Math.exp(-hours / 0.4);
          const key = id === 'bladder' ? 'b' : 'w';
          const t = p[key] * k;
          p[key] -= t;
          v += t;
        }
        return v;
      },
    });
  }

  // ---------------------------------------------------------------- comer e beber enchem (pendente)
  function onConsume(room, sceneId, tok, n) {
    const cfg = cfgOf(room);
    if (!tok || !n || !qTracked(room, tok, ncfgOf(room), cfg)) return '';
    const b = Math.max(0, Number(n.bladder) || 0) * cfg.drinkMul, w = Math.max(0, Number(n.bowel) || 0) * cfg.foodMul;
    if (!(b > 0) && !(w > 0)) return '';
    const p = pend.get(tok.id) || { b: 0, w: 0 };
    p.b += b; p.w += w;
    pend.set(tok.id, p);
    return '';
  }

  // ---------------------------------------------------------------- guardas
  messageGuards.push((client, room, msg) => {
    if (!room || isGM(client) || msg.t !== 'entity.update') return;
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) return;
    for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
      const c = u?.changes;
      if (!c || typeof c !== 'object') continue;
      const e = sc.entities[u.id];
      if (e?.kind === 'filth' || Object.keys(c).some(k => k.split('.')[0] === 'bath')) throw new Error('🔒 Só o mestre muda o banheiro (barras, vaso, sujeira).');
    }
  });

  // ---------------------------------------------------------------- jogador: urinar / evacuar
  handlers['bath.relieve'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const cfg = cfgOf(room), ncfg = ncfgOf(room);
    if (!qTracked(room, tok, ncfg, cfg)) throw new Error('O sistema de banheiro está desligado para este personagem.');
    if (tok.vehicleId || tok.mountId) throw new Error('Desça do veículo primeiro.');
    if (bathOf(tok).act) throw new Error('Já está ocupado(a) com isso…');
    let kind = ['pee', 'poo', 'both'].includes(msg.kind) ? msg.kind : 'pee';
    const pee = needOn(ncfg, 'bladder') ? valOf(tok, 'bladder') : 0, poo = needOn(ncfg, 'bowel') ? valOf(tok, 'bowel') : 0;
    if (kind === 'both') { if (pee < 1 && poo < 1) throw new Error('Não tem vontade nenhuma (precisa de pelo menos 1%).'); if (pee < 1) kind = 'poo'; else if (poo < 1) kind = 'pee'; }
    if (kind === 'pee' && pee < 1) throw new Error('💦 Bexiga vazia (precisa de pelo menos 1%).');
    if (kind === 'poo' && poo < 1) throw new Error('💩 Intestino vazio (precisa de pelo menos 1%).');
    let toilet = null, at = null;
    if (msg.toiletId) {
      toilet = propOf(sc, msg.toiletId, isToilet, 'Vaso');
      if (toilet.wreck) throw new Error('🚽 O vaso está quebrado.');
      if (dist2(tok.position, toilet.position) > NEAR_TOILET) throw new Error('Chegue perto do vaso.');
    } else if (Array.isArray(msg.at) && msg.at.length === 3 && msg.at.every(v => Number.isFinite(Number(v)))) {
      at = msg.at.map(Number);
      const d = dist2(tok.position, at);
      if (d > REACH) throw new Error('Longe demais — chegue mais perto do lugar.');
      if (Math.abs(at[1] - tok.position[1]) > 1.5) at[1] = tok.position[1];
      // vira para o lugar; o jato alcança até 1,4 m
      if (d > 0.05) {
        const f = Math.atan2(at[2] - tok.position[2], at[0] - tok.position[0]);
        if (d > 1.4) { at[0] = tok.position[0] + Math.cos(f) * 1.4; at[2] = tok.position[2] + Math.sin(f) * 1.4; }
        applyEntityChanges(client, room, msg.sceneId, tok, { facing: r3(f) });
      }
    } else if (tok.furniture?.id && isToilet(sc.entities[tok.furniture.id])) toilet = sc.entities[tok.furniture.id];
    urges.delete(tok.id);
    toOwners(room, tok, { t: 'bath.urgeEnd', tokenId: tok.id });
    const act = startAct(room, msg.sceneId, sc, tok, kind, { toilet, at });
    return { ok: true, act };
  };
  handlers['bath.answer'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const u = urges.get(tok.id);
    urges.delete(tok.id);
    const k = u?.k || (msg.k === 'poo' ? 'poo' : 'pee');
    if (msg.choice === 'here') return handlers['bath.relieve'](client, room, { sceneId: msg.sceneId, tokenId: tok.id, kind: k });
    applyEntityChanges(SYS, room, msg.sceneId, tok, { [`bath.hold.${k}`]: { t: Date.now() } });
    emote(room, tok, k === 'pee' ? '😖 está segurando o xixi…' : '😣 está segurando…');
    return { ok: true, hold: k };
  };
  handlers['bath.stop'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const act = bathOf(tok).act;
    if (!act) return { ok: true };
    if (act.k === 'vomit' && !isGM(client)) throw new Error('🤮 Não dá para parar de vomitar…');
    if (act.k === 'plunge') applyEntityChanges(SYS, room, msg.sceneId, tok, { 'bath.act': null });
    else finishAct(room, msg.sceneId, sc, tok, act, (Date.now() - act.t0) / Math.max(500, act.d));
    return { ok: true };
  };
  handlers['bath.nose'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    applyEntityChanges(SYS, room, msg.sceneId, tok, { 'bath.nose': msg.on ? true : null });
    noseOut.delete(tok.id);
    return { ok: true, on: !!msg.on };
  };
  handlers['bath.mask'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    if (!msg.itemId) { applyEntityChanges(SYS, room, msg.sceneId, tok, { 'bath.mask': null }); return { ok: true }; }
    const items = api.inventory?.get(room, msg.sceneId, tok.id)?.items || [];
    const it = items.find(x => x.id === msg.itemId) || (tok.held?.item?.id === msg.itemId ? tok.held.item : null);
    if (!it) throw new Error('A máscara não está com este personagem');
    const pw = maskPower(it);
    if (!(pw > 0) && !isGM(client)) throw new Error('Isto não é uma máscara');
    applyEntityChanges(SYS, room, msg.sceneId, tok, { 'bath.mask': { id: it.id, name: String(it.name || 'Máscara').slice(0, 40), p: r2(pw || 1) } });
    emote(room, tok, `😷 colocou ${String(it.name || 'a máscara').toLowerCase()}.`);
    return { ok: true };
  };
  /** Confere por alto se o ponto está na água (oceano infinito, rio pelo caminho, lago/mar pelo retângulo com folga). */
  function inWaterLoose(w, p) {
    if (w.infinite) return true;
    const ry = w.rotation?.[1] || 0, c = Math.cos(ry), sn = Math.sin(ry);
    const dx = p[0] - (w.position?.[0] || 0), dz = p[2] - (w.position?.[2] || 0);
    const px = c * dx - sn * dz, pz = sn * dx + c * dz; // local (igual a engine/water.js waterInfo)
    if (Array.isArray(w.path) && w.path.length >= 2) {
      const half = (Number(w.width) || 4) / 2 + 3;
      for (let i = 0; i < w.path.length - 1; i++) {
        const [ax, az] = w.path[i], [bx, bz] = w.path[i + 1];
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
        if (Math.hypot(px - ax - dx * t, pz - az - dz * t) <= half) return true;
      }
      return false;
    }
    const half = Math.max(...(Array.isArray(w.size) ? w.size.map(Number).filter(Number.isFinite) : [10]), 4) * 0.75 + 3;
    return Math.abs(px) <= half && Math.abs(pz) <= half;
  }
  handlers['bath.wash'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = actor(client, room, sc, msg.tokenId);
    const w = sc.entities[msg.waterId];
    if (!w || w.kind !== 'water') throw new Error('Água não encontrada');
    if (!inWaterLoose(w, tok.position)) throw new Error('Fora da água');
    washSeen.set(tok.id, Date.now() + 2500);
    return { ok: true };
  };

  // ---------------------------------------------------------------- vaso: descarga, itens, desentupidor
  function nearProp(client, room, sc, e, tokenId, max = NEAR_PROP) {
    if (isGM(client) && !tokenId) return null;
    const tok = tokenId ? actor(client, room, sc, tokenId) : nearestOwn(client, room, sc, e.position, max);
    if (!tok) { if (isGM(client)) return null; throw new Error('Chegue perto primeiro.'); }
    if (!isGM(client) && dist2(tok.position, e.position) > max) throw new Error('Chegue perto primeiro.');
    return tok;
  }
  handlers['bath.flush'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = propOf(sc, msg.id, isToilet, 'Vaso');
    const tok = nearProp(client, room, sc, e, msg.tokenId);
    if (e.wreck) throw new Error('🚽 O vaso está quebrado.');
    const cfg = cfgOf(room);
    const b = bathOf(e);
    const now = Date.now();
    const items = Array.isArray(b.items) ? b.items : [];
    const poo = Number(b.bowl?.poo) || 0, pee = Number(b.bowl?.pee) || 0;
    const clog = Number(b.clog) || 0;
    const load = items.reduce((s, it) => s + (Number(it.s) || 0), 0) + poo * 0.25;
    const biggest = items.reduce((m, it) => Math.max(m, Number(it.s) || 0), 0);
    const bp = bowlPoint(e);
    if (clog >= 1 || clog + biggest >= 1 || clog + load * 0.6 >= 1) {
      // entupiu (ou já estava): a água sobe e transborda
      const dirty = Math.min(1, poo > 0.01 ? 0.6 + poo * 0.4 : pee > 0.01 ? 0.35 : clog >= 1 ? 0.15 : 0);
      applyEntityChanges(SYS, room, msg.sceneId, e, { 'bath.clog': 1, 'bath.leak': now + 6000, 'bath.leakDirty': r2(dirty) });
      fx(room, msg.sceneId, { type: 'bath.fx', k: 'overflow', p: bp, id: e.id });
      if (tok) emote(room, tok, clog >= 1 ? '🌊 deu descarga no vaso entupido — a água está transbordando!' : '🚽 deu descarga… e o vaso ENTUPIU! A água está subindo!');
      return { ok: true, clogged: true };
    }
    const ch = { 'bath.bowl': null, 'bath.items': null, 'bath.clog': r2(Math.min(0.95, clog + load * 0.15)) };
    applyEntityChanges(SYS, room, msg.sceneId, e, ch);
    fx(room, msg.sceneId, { type: 'bath.fx', k: 'flush', p: bp, id: e.id });
    if (tok && items.length) emote(room, tok, `🚽 deu descarga (${items.map(i => i.n).join(', ')} foi junto).`);
    return { ok: true, clogged: false, clog: ch['bath.clog'] };
  };
  handlers['bath.toss'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = propOf(sc, msg.id, isToilet, 'Vaso');
    const tok = actor(client, room, sc, msg.tokenId);
    if (!isGM(client) && dist2(tok.position, e.position) > NEAR_PROP) throw new Error('Chegue perto do vaso.');
    if (e.wreck) throw new Error('🚽 O vaso está quebrado.');
    const items = Array.isArray(e.bath?.items) ? e.bath.items : [];
    if (items.length >= 20) throw new Error('O vaso já está cheio de coisas!');
    if (!api.inventory) throw new Error('Inventário indisponível');
    const it = api.inventory.remove(room, msg.sceneId, tok.id, msg.itemId, 1);
    if (!it) throw new Error('O item não está na mochila deste personagem');
    const s = itemSize(it, cfgOf(room));
    const one = { ...it, qty: 1 };
    const rec = { n: String(it.name || 'Item').slice(0, 40), i: String(it.icon || '📦').slice(0, 8), s: r2(s), it: one };
    applyEntityChanges(SYS, room, msg.sceneId, e, { 'bath.items': [...items, rec] });
    fx(room, msg.sceneId, { type: 'bath.fx', k: 'plop', p: bowlPoint(e), id: e.id, s });
    emote(room, tok, `🚽 jogou ${rec.n} no vaso.`);
    return { ok: true, size: s };
  };
  handlers['bath.retrieve'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = propOf(sc, msg.id, isToilet, 'Vaso');
    const tok = actor(client, room, sc, msg.tokenId);
    if (!isGM(client) && dist2(tok.position, e.position) > NEAR_PROP) throw new Error('Chegue perto do vaso.');
    const items = Array.isArray(e.bath?.items) ? e.bath.items : [];
    if (!items.length) throw new Error('Não tem nada no vaso.');
    let got = 0;
    for (const r of items) if (r.it && api.inventory) { try { api.inventory.add(room, msg.sceneId, tok.id, { ...r.it }); got++; } catch { } }
    applyEntityChanges(SYS, room, msg.sceneId, e, { 'bath.items': null });
    const A = accOf(tok);
    if (needOn(ncfgOf(room), 'disgust')) { A.v.disgust = Math.min(100, A.v.disgust + 18); flush(room, msg.sceneId, tok, A, true); }
    emote(room, tok, `🤢 enfiou a mão no vaso e tirou ${got} item(ns).`);
    return { ok: true, got };
  };
  handlers['bath.plunge'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = propOf(sc, msg.id, isToilet, 'Vaso');
    const tok = actor(client, room, sc, msg.tokenId);
    if (!isGM(client) && dist2(tok.position, e.position) > NEAR_PROP) throw new Error('Chegue perto do vaso.');
    if (e.wreck) throw new Error('🚽 O vaso está quebrado — só consertando.');
    const inv = api.inventory?.get(room, msg.sceneId, tok.id)?.items || [];
    const has = inv.some(isPlunger) || isPlunger(tok.held?.item) || /desentupidor|plunger/i.test(tok.held?.name || '');
    if (!has && !isGM(client)) throw new Error('🪠 Precisa de um desentupidor.');
    if (bathOf(tok).act) throw new Error('Já está ocupado(a) com isso…');
    const cfg = cfgOf(room);
    const b = bathOf(e);
    const before = Number(b.clog) || 0;
    const clog = r2(Math.max(0, before - (0.25 + Math.random() * 0.25) * cfg.plungeK));
    const items = (Array.isArray(b.items) ? b.items : []).map(r => ({ ...r, s: r2((Number(r.s) || 0) * 0.6) }));
    const ch = { 'bath.clog': clog };
    if (items.length) ch['bath.items'] = items;
    if (clog < 1) ch['bath.leak'] = null;
    applyEntityChanges(SYS, room, msg.sceneId, e, ch);
    startAct(room, msg.sceneId, sc, tok, 'plunge', { quiet: true });
    fx(room, msg.sceneId, { type: 'bath.fx', k: 'plunge', p: bowlPoint(e), id: e.id });
    if (before >= 1 && clog < 1) emote(room, tok, '🪠 desentupiu o vaso!');
    else emote(room, tok, `🪠 usou o desentupidor (${Math.round(clog * 100)}% entupido).`);
    return { ok: true, clog };
  };
  // chuveiro/banheira: abrir/fechar a água
  handlers['bath.shower'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = propOf(sc, msg.id, isWasher, 'Chuveiro');
    const tok = nearProp(client, room, sc, e, msg.tokenId, 2.6);
    if (e.wreck) throw new Error('Está quebrado.');
    if (e.powered === false && !isGM(client)) throw new Error('Sem água/energia.');
    const on = msg.on === undefined ? !e.bath?.on : !!msg.on;
    applyEntityChanges(SYS, room, msg.sceneId, e, { 'bath.on': on || null });
    if (tok && on && insideWasher(e, tok.position)) emote(room, tok, '🚿 está tomando banho.');
    return { ok: true, on };
  };

  // ---------------------------------------------------------------- mestre
  handlers['bath.cfg'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre configura o banheiro');
    const cur = room.state.settings.bath && typeof room.state.settings.bath === 'object' ? room.state.settings.bath : {};
    const ch = msg.changes && typeof msg.changes === 'object' ? msg.changes : {};
    const next = { ...cur };
    for (const k of Object.keys(BATH_DEFAULT)) if (k in ch) next[k] = typeof BATH_DEFAULT[k] === 'boolean' ? !!ch[k] : Number(ch[k]);
    if (ch.sizes && typeof ch.sizes === 'object') {
      next.sizes = { ...(cur.sizes || {}) };
      for (const [k, v] of Object.entries(ch.sizes)) {
        if (!(k in KIND_SIZES) && !/^[\w-]{1,24}$/.test(k)) continue;
        if (v === null || v === '') delete next.sizes[k];
        else next.sizes[k] = clampN(v, 0, 3, KIND_SIZES[k] ?? 0.3);
      }
    }
    room.state.settings.bath = next;
    scheduleSave(room);
    broadcast(room, { t: 'room.updated', name: room.state.name, settings: room.state.settings });
    return { ok: true, cfg: next };
  };
  handlers['bath.toilet'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.id];
    if (!e || !(isToilet(e) || isWasher(e) || isSink(e))) throw new Error('Vaso/chuveiro/pia não encontrado');
    const ch = {};
    if ('clog' in msg) { const c = r2(clampN(msg.clog, 0, 1, 0)); ch['bath.clog'] = c || null; if (c < 1) ch['bath.leak'] = null; }
    if ('shut' in msg) ch['bath.shut'] = msg.shut ? true : null;
    if (msg.clear) { ch['bath.bowl'] = null; ch['bath.items'] = null; }
    if (Number.isInteger(msg.removeItem)) { const items = (e.bath?.items || []).slice(); items.splice(msg.removeItem, 1); ch['bath.items'] = items.length ? items : null; }
    if ('on' in msg) ch['bath.on'] = msg.on ? true : null;
    if (Object.keys(ch).length) applyEntityChanges(client, room, msg.sceneId, e, ch);
    if (msg.repair && e.wreck) {
      if (api.destruction?.repairEntity) api.destruction.repairEntity(room, msg.sceneId, e);
      else applyEntityChanges(client, room, msg.sceneId, e, { wreck: null });
      applyEntityChanges(client, room, msg.sceneId, e, { 'bath.shut': null });
    }
    if (msg.dry) {
      const L = layerOf(room, msg.sceneId, false);
      floodMem.delete(floodKey(room, e.id));
      if (L?.floods?.[e.id]) applyEntityChanges(client, room, msg.sceneId, L, { [`floods.${e.id}`]: null });
      if (e.bath?.leak) applyEntityChanges(client, room, msg.sceneId, e, { 'bath.leak': null });
    }
    return { ok: true };
  };
  handlers['bath.token'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const toks = [...new Set((Array.isArray(msg.tokenIds) ? msg.tokenIds : [msg.tokenId]).filter(x => typeof x === 'string'))].slice(0, 80).map(id => sc.entities[id]).filter(t => t?.kind === 'token');
    for (const tok of toks) {
      const ch = {};
      if ('sex' in msg) ch['bath.sex'] = msg.sex === 'm' || msg.sex === 'f' ? msg.sex : null;
      if ('nose' in msg) ch['bath.nose'] = msg.nose ? true : null;
      if ('mask' in msg) ch['bath.mask'] = msg.mask ? { id: 'gm', name: 'Máscara (mestre)', p: r2(clampN(msg.mask, 0.05, 1, 1)) } : null;
      if ('soiled' in msg) ch['bath.soiled'] = msg.soiled ? { k: msg.soiled === 'poo' ? 'poo' : 'pee', t: Date.now() } : null;
      if ('hold' in msg) ch['bath.hold'] = msg.hold ? { [msg.hold === 'poo' ? 'poo' : 'pee']: { t: Date.now() } } : null;
      if (msg.pend === 0) pend.delete(tok.id);
      if (Object.keys(ch).length) applyEntityChanges(client, room, msg.sceneId, tok, ch);
      if (msg.wash) {
        const A = accOf(tok);
        A.v.dirt = 0; A.v.disgust = 0;
        flush(room, msg.sceneId, tok, A, true);
        applyEntityChanges(client, room, msg.sceneId, tok, { 'bath.soiled': null });
      }
      if (msg.debuff === false) clearDebuff(room, msg.sceneId, tok);
      if (msg.act) {
        const cur = bathOf(tok).act;
        if (msg.act === 'stop') { if (cur) finishAct(room, msg.sceneId, sc, tok, cur, (Date.now() - cur.t0) / Math.max(500, cur.d)); continue; }
        if (cur) continue;
        if (isDead(room, tok)) continue;
        if (msg.act === 'vomit') { vomitCD.set(tok.id, Date.now() + 25000); startAct(room, msg.sceneId, sc, tok, 'vomit'); }
        else if (msg.act === 'accident-pee' || msg.act === 'accident-poo') {
          const k = msg.act === 'accident-poo' ? 'poo' : 'pee';
          const A = accOf(tok);
          const id = k === 'pee' ? 'bladder' : 'bowel';
          if (A.v[id] < 20) { A.v[id] = 60; flush(room, msg.sceneId, tok, A, true); }
          startAct(room, msg.sceneId, sc, tok, k, { acc: true });
        } else if (['pee', 'poo', 'both'].includes(msg.act)) {
          const t = tok.furniture?.id && isToilet(sc.entities[tok.furniture.id]) ? sc.entities[tok.furniture.id] : null;
          startAct(room, msg.sceneId, sc, tok, msg.act, { toilet: t });
        }
      }
    }
    return { ok: true };
  };
  handlers['bath.clean'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre limpa a sujeira');
    sceneOf(room, msg.sceneId);
    const L = layerOf(room, msg.sceneId, false);
    if (!L) return { ok: true, removed: 0 };
    const list = Array.isArray(L.list) ? L.list : [];
    let keep = list;
    if (msg.all) keep = [];
    else if (Array.isArray(msg.at)) { const r = clampN(msg.r, 0.2, 50, 2); keep = list.filter(f => Math.hypot(f.x - msg.at[0], f.z - msg.at[2]) > r); }
    const ch = {};
    if (keep.length !== list.length) ch.list = keep;
    if (msg.all || msg.floods) {
      if (L.floods && Object.keys(L.floods).length) ch.floods = {};
      for (const k of [...floodMem.keys()]) if (k.startsWith(room.state.id + '|')) floodMem.delete(k);
      for (const e of Object.values(room.state.scenes[msg.sceneId].entities)) if (e?.bath?.leak) applyEntityChanges(client, room, msg.sceneId, e, { 'bath.leak': null });
    }
    if (Object.keys(ch).length) applyEntityChanges(client, room, msg.sceneId, L, ch);
    return { ok: true, removed: list.length - keep.length };
  };

  // ---------------------------------------------------------------- para outros módulos e testes
  api.bathroom = {
    cfg: cfgOf, tick: tickRoom, tracked: (room, tok) => qTracked(room, tok),
    pending: id => ({ ...(pend.get(id) || { b: 0, w: 0 }) }),
    /** Enche direto (pendente) — ex.: beber da torneira. */ drink: (room, tok, bladder = 0, bowel = 0) => onConsume(room, null, tok, { bladder, bowel }),
    flood: (room, sid, toiletId) => { const sc = room.state.scenes[sid]; const t = sc?.entities[toiletId]; if (t) floodGrow(room, sid, t, 0); },
    // V5 (pacote Q2): vazamentos de outros objetos (hidrante), sujeira vinda de fora (barro) e secar uma inundação
    leakers,
    addDirt(room, sid, tok, n) {
      if (!tok || !(n > 0) || !cfgOf(room).on || !needOn(ncfgOf(room), 'dirt') || !qTracked(room, tok)) return false;
      const A = accOf(tok);
      A.v.dirt = Math.max(0, Math.min(100, A.v.dirt + n));
      flush(room, sid, tok, A);
      return true;
    },
    dirtOf: tok => (tok ? valOf(tok, 'dirt') : 0),
    dry(room, sid, id) {
      floodMem.delete(floodKey(room, id));
      const L = layerOf(room, sid, false);
      if (L?.floods?.[id]) applyEntityChanges(SYS, room, sid, L, { [`floods.${id}`]: null });
    },
    floodOf: (room, sid, id) => layerOf(room, sid, false)?.floods?.[id] || null,
  };
}
