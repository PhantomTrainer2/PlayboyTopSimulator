// V8 (D1, 5.1b) — CONSTRUTOR DE PUZZLES (servidor). Definições/paleta em public/js/build/puzzleBuilderDefs.js; cliente em
// public/js/mods/puzzleBuilder.js. TODAS as rotas são só do mestre (jogador recebe erro e nada muda).
//   pb.place { sceneId, type, x, z, … }            cria um elemento da paleta (sala abobadada, porta, chave, placa, alavanca,
//                                                   alçapão, gatilho, luz, baú, parede secreta, inscrição, condição E/OU)
//   pb.link { sceneId, causeId, targetId, action, when } / pb.unlink   seta causa → efeito (validada por tipo de alvo)
//   pb.test { sceneId, causeId } / pb.reset { sceneId }               simula a causa (com desfazer) e volta tudo ao início
//   pb.list { sceneId }                                                elementos, vínculos e modelos
//   pb.template.save / .list / .place / .delete                        modelos reutilizáveis (room.state.puzzleTemplates, com
//                                                                      troca completa de ids ao instanciar)
// Em jogo (servidor autoritativo): placa de pressão (interact.type 'plate') afunda quando um token pisa e dispara os vínculos
// 'on'; sai → 'off'. Alçapão aberto fere quem pisa. Zona-gatilho (zone.trigger) dispara efeitos quando um token entra.
import { PB_ACTIONS, PB_PALETTE, make, remapIds, placeEntity, targetKind, pbRole } from '../../public/js/build/puzzleBuilderDefs.js';

const TYPES = new Set(PB_PALETTE.map(p => p.id));
const MAX_TEMPLATES = 40, MAX_TEMPLATE_ENTS = 600, MAX_TEMPLATE_BYTES = 700_000;
const PLATE_R = 0.75;
const GENERIC = new Set(['reveal', 'hide', 'toggle']);

export function register(api) {
  const { handlers, isGM, applyEntityChanges, broadcast, postSystem, scheduleSave, newId, interactHooks, clone } = api;
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };
  const r3 = n => Math.round(n * 1000) / 1000;
  const sceneOf = (room, sid) => { const sc = room.state.scenes[sid]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const gmOnly = client => { if (!isGM(client)) throw new Error('Apenas o mestre usa o construtor de puzzles'); };
  const set = (client, room, sid, e, ch) => applyEntityChanges(client || SYS, room, sid, e, ch);
  const P = () => api.puzzles || null; // carregado depois (ordem alfabética): resolve sob demanda
  const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
  const isBuilt = e => !!e?.pb && typeof e.pb === 'object';

  // ---------------------------------------------------------------- interações dos tipos novos (vínculos/efeitos usam isto)
  // placa: jogador não "usa" (pisa); mestre/vínculo não mexe no estado por aqui. alçapão: abrir/fechar por vínculo.
  interactHooks.plate = (e, action) => ({ changes: null, result: action === 'toggle' ? 'nothing' : action });
  interactHooks.trapdoor = (e, action, value, gm, ctx) => {
    const open = e.interact?.state === 'open';
    const linked = !!(ctx?.linked || value?.fromLink);
    if (!gm && !linked) return { changes: null, result: 'nothing' };
    if (action === 'open') return { changes: open ? null : { 'interact.state': 'open' }, result: 'open' };
    if (action === 'close') return { changes: open ? { 'interact.state': 'closed' } : null, result: 'close' };
    if (action === 'toggle') return { changes: { 'interact.state': open ? 'closed' : 'open' }, result: open ? 'close' : 'open' };
    if (action === 'reveal' || action === 'hide') return { changes: { hidden: action === 'hide' }, result: action };
    return { changes: null, result: 'nothing' };
  };

  // notas (inscrições, condições): o núcleo não as conhece — revelar/esconder por vínculo
  if (!interactHooks['kind:note']) interactHooks['kind:note'] = (e, action, value, gm, ctx) => {
    if (!gm && !ctx?.linked) return null;
    if (action === 'reveal' || action === 'show') return { changes: e.hidden ? { hidden: false } : null, result: action };
    if (action === 'hide') return { changes: { hidden: true }, result: action };
    return null;
  };

  // ---------------------------------------------------------------- criação (paleta)
  const nid = p => newId(p === 'it' ? 'it' : 'e');
  const finite = (v, lim = 5000) => Number.isFinite(Number(v)) && Math.abs(Number(v)) <= lim;
  function createRaw(client, room, sid, list) {
    if (!list.length || list.length > 600) throw new Error('Quantidade de objetos inválida');
    const r = handlers['entity.create'](client, room, { sceneId: sid, entities: list });
    return r?.ids || [];
  }
  handlers['pb.place'] = (client, room, msg) => {
    gmOnly(client);
    sceneOf(room, msg.sceneId);
    if (!TYPES.has(msg.type)) throw new Error('Elemento desconhecido');
    if (!finite(msg.x) || !finite(msg.z) || (msg.y !== undefined && !finite(msg.y, 500))) throw new Error('Posição inválida');
    const o = { ...msg };
    const built = make(msg.type, o, nid);
    let ents = built.entities;
    const meta = { ...built.meta };
    if (msg.type === 'room') { // atalhos: já com a porta (trancada) e a chave dentro de um caixote
      const hasDoor = o.door !== false, b = built.meta.bounds;
      if (hasDoor && built.meta.doorAt) {
        const d = make('door', { ...built.meta.doorAt, y: o.y, state: o.doorState || 'locked', gate: !!o.gate, name: o.doorName }, nid);
        ents = ents.concat(d.entities); meta.doorId = d.primary;
        if (o.key !== false) { const k = make('key', { x: b.x0 + 1.2, z: b.z0 + 1.2, y: o.y, doorId: d.primary, inCrate: true }, nid); ents = ents.concat(k.entities); meta.keyId = k.primary; }
      }
    }
    const ids = createRaw(client, room, msg.sceneId, ents);
    return { ok: true, ids, primary: built.primary, meta };
  };

  // ---------------------------------------------------------------- vínculos
  function linkStore(cause) {
    if (cause.kind === 'zone' && cause.trigger) return { path: 'trigger.effects', list: cause.trigger.effects || [], when: false };
    if (cause.kind === 'note' && cause.puzzle) return { path: 'puzzle.effects', list: cause.puzzle.effects || [], when: false };
    if (cause.kind === 'prop' && ['lever', 'plate', 'chest', 'button'].includes(cause.interact?.type)) return { path: 'interact.links', list: cause.interact.links || [], when: true };
    return null;
  }
  const allowedAction = (t, action) => !!(PB_ACTIONS[targetKind(t)]?.some(a => a[0] === action) || GENERIC.has(action) || (t.kind === 'zone' && ['disarm', 'on', 'off'].includes(action)) || (t.kind === 'light' && ['on', 'off'].includes(action)));
  handlers['pb.link'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId);
    const cause = sc.entities[msg.causeId], t = sc.entities[msg.targetId];
    if (!cause || !t) throw new Error('Causa ou efeito não encontrado');
    if (cause.id === t.id) throw new Error('Uma peça não liga a si mesma');
    const st = linkStore(cause);
    if (!st) throw new Error('Este objeto não pode ser causa (use alavanca, placa, baú, zona-gatilho ou enigma)');
    let action = String(msg.action || '');
    if (!allowedAction(t, action)) throw new Error('Ação inválida para este alvo');
    if (action === 'reveal' && t.kind === 'prop') action = 'show'; // o núcleo (vínculos de alavanca/placa) conhece 'show' para objetos
    const when = st.when ? (['on', 'off', 'press', 'open', 'close', 'any'].includes(msg.when) ? msg.when : 'on') : undefined;
    const entry = { targetId: t.id, action, ...(st.when ? { when } : {}) };
    if (st.list.some(l => l.targetId === entry.targetId && l.action === entry.action && (l.when || 'on') === (entry.when || 'on'))) return { ok: true, links: st.list };
    if (st.list.length >= 24) throw new Error('Vínculos demais nesta causa');
    // evita ciclo de alavancas ligando umas às outras sem fim
    const links = [...st.list, entry];
    set(client, room, msg.sceneId, cause, { [st.path]: links });
    return { ok: true, links };
  };
  handlers['pb.unlink'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId);
    const cause = sc.entities[msg.causeId];
    const st = cause && linkStore(cause);
    if (!st) throw new Error('Causa não encontrada');
    const links = st.list.filter(l => !(l.targetId === msg.targetId && (!msg.action || l.action === msg.action)));
    set(client, room, msg.sceneId, cause, { [st.path]: links });
    return { ok: true, links };
  };

  // ---------------------------------------------------------------- teste / reset (com desfazer)
  const undoOf = (room, sid) => { room.state.pbUndo ||= {}; return (room.state.pbUndo[sid] ||= {}); };
  const KEYS = ['state', 'hidden', 'off', 'interact.state', 'interact.locked', 'trigger.fired', 'trap.armed', 'puzzle.solved'];
  function snapshot(room, sid, e) {
    const u = undoOf(room, sid);
    if (!e || u[e.id]) return;
    const prev = {};
    for (const k of KEYS) { const v = get(e, k); if (v !== undefined) prev[k] = JSON.parse(JSON.stringify(v)); }
    u[e.id] = prev;
  }
  /** alvos (1 nível) de uma causa: ids dos vínculos */
  const targetsOf = (cause) => { const st = linkStore(cause); return st ? st.list.map(l => l.targetId) : []; };
  handlers['pb.test'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId), sid = msg.sceneId;
    const cause = sc.entities[msg.causeId];
    if (!cause) throw new Error('Causa não encontrada');
    const st = linkStore(cause);
    if (!st) throw new Error('Este objeto não dispara nada');
    snapshot(room, sid, cause);
    const seen = new Set();
    const walk = id => { if (seen.has(id) || seen.size > 60) return; seen.add(id); const t = sc.entities[id]; if (!t) return; snapshot(room, sid, t); for (const x of targetsOf(t)) walk(x); };
    for (const id of targetsOf(cause)) walk(id);
    const before = Object.fromEntries([...seen].map(id => [id, JSON.stringify(KEYS.map(k => get(sc.entities[id] || {}, k)))]));
    if (cause.kind === 'zone') { runTrigger(client, room, sid, cause, true); }
    else if (cause.kind === 'note' && cause.puzzle) P()?.solve(client, room, sid, cause, 'o teste do mestre');
    else if (cause.interact.type === 'plate') { set(client, room, sid, cause, { 'interact.state': 'down' }); api.runLinks(client, room, sid, cause, 'on'); }
    else if (cause.interact.type === 'lever') { const on = cause.interact.state !== 'on'; set(client, room, sid, cause, { 'interact.state': on ? 'on' : 'off' }); api.runLinks(client, room, sid, cause, on ? 'on' : 'off'); }
    else if (cause.interact.type === 'chest') { set(client, room, sid, cause, { 'interact.state': 'open' }); api.runLinks(client, room, sid, cause, 'open'); }
    const changed = [...seen].filter(id => sc.entities[id] && JSON.stringify(KEYS.map(k => get(sc.entities[id], k))) !== before[id]).map(id => ({ id, name: sc.entities[id].name }));
    return { ok: true, changed };
  };
  /** Volta tudo ao início: desfaz os testes e põe cada elemento do construtor no estado de partida (pb.init). */
  handlers['pb.reset'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId), sid = msg.sceneId;
    let n = 0;
    const u = undoOf(room, sid);
    for (const [id, prev] of Object.entries(u)) { const e = sc.entities[id]; if (e && Object.keys(prev).length) { set(client, room, sid, e, prev); n++; } }
    room.state.pbUndo[sid] = {};
    for (const e of Object.values(sc.entities)) {
      if (!isBuilt(e) || !e.pb.init) continue;
      const ch = {}, I = e.pb.init;
      if (e.kind === 'door' && I.state && e.state !== I.state) ch.state = I.state;
      else if (e.kind === 'prop' && e.interact && I.state !== undefined && e.interact.state !== I.state) ch['interact.state'] = I.state;
      if (e.kind === 'prop' && e.interact?.type === 'chest' && I.locked !== undefined && !!e.interact.locked !== I.locked) ch['interact.locked'] = I.locked;
      if (I.hidden !== undefined && !!e.hidden !== I.hidden) ch.hidden = I.hidden;
      if (e.kind === 'light' && I.off !== undefined && !!e.off !== I.off) ch.off = I.off;
      if (e.kind === 'wall' && I.state && e.state !== I.state) ch.state = I.state;
      if (e.kind === 'zone' && e.trigger && e.trigger.fired) ch['trigger.fired'] = false;
      if (Object.keys(ch).length) { set(client, room, sid, e, ch); n++; }
    }
    for (const c of Object.values(sc.entities)) if (c.kind === 'note' && c.puzzle && c.pb && c.puzzle.solved) { P()?.resetCtrl(client, room, sid, sc, c, { quiet: true }); n++; }
    inside.clear();
    scheduleSave(room);
    return { ok: true, restored: n };
  };

  handlers['pb.list'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId);
    const items = Object.values(sc.entities).filter(isBuilt).map(e => ({
      id: e.id, type: e.pb.type, role: pbRole(e), name: e.name || e.pb.type, kind: e.kind,
      links: (linkStore(e)?.list || []).map(l => ({ ...l })),
      state: e.kind === 'door' ? e.state : e.interact?.state ?? (e.kind === 'zone' ? (e.trigger?.fired ? 'fired' : 'armed') : undefined),
    }));
    const templates = Object.values(room.state.puzzleTemplates || {}).map(t => ({ id: t.id, name: t.name, count: t.ents.length, size: t.size, createdAt: t.createdAt }));
    return { ok: true, items, templates, undo: Object.keys(room.state.pbUndo?.[msg.sceneId] || {}).length };
  };

  // ---------------------------------------------------------------- modelos reutilizáveis
  const ID_FIELDS = [['interact', 'links'], ['trigger', 'effects'], ['puzzle', 'effects']];
  /** Remove referências a ids fora do conjunto (o modelo não pode ligar a objetos da cena de origem). */
  function scrub(e, inSet) {
    const keep = l => l && inSet.has(l.targetId);
    for (const [a, b] of ID_FIELDS) if (Array.isArray(e[a]?.[b])) e[a][b] = e[a][b].filter(keep);
    if (e.puzzle) {
      for (const k of ['requires', 'pieces', 'fragmentIds', 'zones', 'doors']) if (Array.isArray(e.puzzle[k])) e.puzzle[k] = e.puzzle[k].filter(i => inSet.has(i));
      for (const k of ['plaque', 'scale', 'source', 'receiver']) if (e.puzzle[k] && !inSet.has(e.puzzle[k])) e.puzzle[k] = null;
      e.puzzle.undo = []; e.puzzle.solved = false; e.puzzle.progress = 0; e.puzzle.attempts = 0; e.puzzle.timerEnd = null; delete e.puzzle.solvedBy; delete e.puzzle.solvedAt;
    }
    if (e.interact?.puzzle && !inSet.has(e.interact.puzzle)) e.interact.puzzle = null;
    for (const it of [...(e.inventory?.items || []), ...(e.interact?.items || [])]) if (Array.isArray(it?.data?.doorIds)) it.data.doorIds = it.data.doorIds.filter(i => inSet.has(i));
    // estado de partida
    if (e.pb?.init) {
      const I = e.pb.init;
      if (e.kind === 'door' && I.state) e.state = I.state;
      if (e.kind === 'prop' && e.interact && I.state !== undefined) e.interact.state = I.state;
      if (e.kind === 'prop' && e.interact?.type === 'chest' && I.locked !== undefined) e.interact.locked = I.locked;
      if (I.hidden !== undefined) e.hidden = I.hidden;
      if (e.kind === 'light' && I.off !== undefined) e.off = I.off;
      if (e.kind === 'zone' && e.trigger) e.trigger.fired = false;
    }
    return e;
  }
  const itemIds = e => [...(e.inventory?.items || []), ...(e.interact?.items || [])].map(i => i?.id).filter(x => typeof x === 'string');

  handlers['pb.template.save'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId);
    const name = String(msg.name || '').trim().slice(0, 60);
    if (!name) throw new Error('Dê um nome ao modelo');
    const ids = [...new Set((Array.isArray(msg.ids) ? msg.ids : []).map(String))].filter(i => sc.entities[i] && sc.entities[i].kind !== 'token');
    if (!ids.length) throw new Error('Selecione os objetos do modelo no mapa');
    if (ids.length > MAX_TEMPLATE_ENTS) throw new Error(`Modelo grande demais (máx. ${MAX_TEMPLATE_ENTS} objetos)`);
    const T = (room.state.puzzleTemplates ||= {});
    if (Object.keys(T).length >= MAX_TEMPLATES) throw new Error(`Limite de ${MAX_TEMPLATES} modelos — apague algum`);
    const inSet = new Set(ids);
    const xz = ids.flatMap(i => { const e = sc.entities[i]; return Array.isArray(e.position) ? [[e.position[0], e.position[2]]] : Array.isArray(e.a) ? [e.a, e.b] : []; });
    const x0 = Math.min(...xz.map(p => p[0])), x1 = Math.max(...xz.map(p => p[0])), z0 = Math.min(...xz.map(p => p[1])), z1 = Math.max(...xz.map(p => p[1]));
    const ox = r3((x0 + x1) / 2), oz = r3((z0 + z1) / 2);
    const ents = ids.map(i => {
      const e = scrub(clone(sc.entities[i]), inSet);
      delete e.groupId;
      if (Array.isArray(e.position)) e.position = [r3(e.position[0] - ox), e.position[1], r3(e.position[2] - oz)];
      if (Array.isArray(e.a)) { e.a = [r3(e.a[0] - ox), r3(e.a[1] - oz)]; e.b = [r3(e.b[0] - ox), r3(e.b[1] - oz)]; }
      return e;
    });
    const bytes = JSON.stringify(ents).length;
    if (bytes > MAX_TEMPLATE_BYTES) throw new Error('Modelo grande demais');
    const id = newId('pt');
    T[id] = { id, name, ents, size: [r3(x1 - x0), r3(z1 - z0)], createdAt: Date.now() };
    scheduleSave(room);
    return { ok: true, id, count: ents.length };
  };
  handlers['pb.template.list'] = (client, room) => {
    gmOnly(client);
    return { ok: true, templates: Object.values(room.state.puzzleTemplates || {}).map(t => ({ id: t.id, name: t.name, count: t.ents.length, size: t.size, createdAt: t.createdAt })) };
  };
  handlers['pb.template.delete'] = (client, room, msg) => {
    gmOnly(client);
    if (!room.state.puzzleTemplates?.[msg.id]) throw new Error('Modelo não encontrado');
    delete room.state.puzzleTemplates[msg.id];
    scheduleSave(room);
    return { ok: true };
  };
  handlers['pb.template.place'] = (client, room, msg) => {
    gmOnly(client);
    sceneOf(room, msg.sceneId);
    const tpl = room.state.puzzleTemplates?.[msg.id];
    if (!tpl) throw new Error('Modelo não encontrado');
    if (!finite(msg.x) || !finite(msg.z)) throw new Error('Posição inválida');
    const rot = ((Math.round(Number(msg.rot) || 0) % 360) + 360) % 360 * Math.PI / 180;
    const map = new Map();
    for (const e of tpl.ents) { map.set(e.id, newId('e')); for (const it of itemIds(e)) map.set(it, newId('it')); }
    const list = tpl.ents.map(e => {
      const out = placeEntity(remapIds(clone(e), map), Number(msg.x), Number(msg.z), rot);
      if (Array.isArray(out.position) && Number.isFinite(Number(msg.y))) out.position[1] = r3(out.position[1] + Number(msg.y));
      if (Array.isArray(out.rotation) === false && out.kind === 'prop') out.rotation = [0, rot, 0];
      return out;
    });
    const ids = createRaw(client, room, msg.sceneId, list);
    return { ok: true, ids, map: Object.fromEntries([...map].filter(([k]) => tpl.ents.some(e => e.id === k))) };
  };

  // ---------------------------------------------------------------- em jogo: placas, alçapões e gatilhos (token.move)
  const inside = new Map(); // 'sala|token|objeto' → true (para disparar na entrada)
  const idx = new Map();    // sala|cena → { plates:[ids], traps:[ids], zones:[ids] }
  const idxKey = (room, sid) => `${room.state.id || room.id}|${sid}`;
  function index(room, sid) {
    const k = idxKey(room, sid);
    let l = idx.get(k);
    if (!l) {
      const es = Object.values(room.state.scenes[sid]?.entities || {});
      l = { plates: es.filter(e => e.kind === 'prop' && e.interact?.type === 'plate').map(e => e.id), traps: es.filter(e => e.kind === 'prop' && e.interact?.type === 'trapdoor').map(e => e.id), zones: es.filter(e => e.kind === 'zone' && e.trigger?.enabled).map(e => e.id) };
      idx.set(k, l);
      if (idx.size > 200) idx.clear();
    }
    return l;
  }
  const dirty = (room, sid) => idx.delete(idxKey(room, sid));
  for (const h of ['entity.create', 'entity.delete', 'scene.delete']) {
    const orig = handlers[h];
    if (orig) handlers[h] = (client, room, msg) => { const r = orig(client, room, msg); try { dirty(room, msg.sceneId); } catch { /* ignora */ } return r; };
  }
  // propriedades editadas à mão (ex.: o mestre troca interact.type) também invalidam
  const origUpdate = handlers['entity.update'];
  if (origUpdate) handlers['entity.update'] = (client, room, msg) => { const r = origUpdate(client, room, msg); try { dirty(room, msg.sceneId); } catch { /* ignora */ } return r; };

  /** ponto (x, z) dentro de um retângulo centrado em c, de largura w (x local), profundidade d (z local), girado ry */
  function inRect(x, z, c, w, d, ry, m = 0) {
    const dx = x - c[0], dz = z - c[2], cs = Math.cos(ry || 0), sn = Math.sin(ry || 0);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; // inverso do giro Y do three (x' = x·cos + z·sin; z' = −x·sin + z·cos)
    return Math.abs(lx) <= w / 2 + m && Math.abs(lz) <= d / 2 + m;
  }
  const dead = (room, t) => { try { return !!api.isDeadToken?.(room, t) || t.pose === 'dead'; } catch { return false; } };

  function runTrigger(client, room, sid, z, force = false) {
    const T = z.trigger;
    if (!T || (!force && !T.enabled)) return;
    const undo = P() ? P().runEffects(client, room, sid, T.effects || [], z.id) : [];
    void undo;
    if (T.once || force) set(client, room, sid, z, { 'trigger.fired': true });
  }
  const origMove = handlers['token.move'];
  if (origMove) handlers['token.move'] = (client, room, msg) => {
    const sc = room.state.scenes[msg?.sceneId];
    const before = sc?.entities[msg.id]?.position?.slice();
    const r = origMove(client, room, msg);
    try {
      const t = sc?.entities[msg.id];
      if (!t || t.kind !== 'token' || !Array.isArray(t.position)) return r;
      const L = index(room, msg.sceneId);
      if (!L.plates.length && !L.traps.length && !L.zones.length) return r;
      const far = !isGM(client) && before && Math.hypot(before[0] - t.position[0], before[2] - t.position[2]) > 8; // teleporte de longe não pisa
      const key = o => `${room.state.id || room.id}|${t.id}|${o.id}`;
      // placas de pressão: afundam com QUALQUER token em cima; sobem quando ninguém mais está
      for (const id of L.plates) {
        const p = sc.entities[id];
        if (!p) { dirty(room, msg.sceneId); continue; }
        const on = Object.values(sc.entities).some(q => q.kind === 'token' && !dead(room, q) && Array.isArray(q.position) && Math.hypot(q.position[0] - p.position[0], q.position[2] - p.position[2]) <= PLATE_R && Math.abs((q.position[1] || 0) - (p.position[1] || 0)) <= 0.6 && !(q.id === t.id && far));
        const down = p.interact.state === 'down';
        if (on && !down) {
          snapshot(room, msg.sceneId, p);
          set(client, room, msg.sceneId, p, { 'interact.state': 'down' });
          broadcast(room, { t: 'puzzle.fx', sceneId: msg.sceneId, kind: 'reset', pos: p.position, title: '' });
          api.runLinks(client, room, msg.sceneId, p, 'on');
        } else if (!on && down) {
          set(client, room, msg.sceneId, p, { 'interact.state': 'up' });
          api.runLinks(client, room, msg.sceneId, p, 'off');
        }
      }
      // alçapões abertos
      for (const id of L.traps) {
        const e = sc.entities[id];
        if (!e) { dirty(room, msg.sceneId); continue; }
        const w = Number(e.interact.w) || 1.6, d = Number(e.interact.d) || 1.6;
        const here = e.interact.state === 'open' && !far && !dead(room, t) && inRect(t.position[0], t.position[2], e.position, w, d, e.rotation?.[1] || 0);
        const k = key(e);
        if (here && !inside.has(k)) {
          inside.set(k, true);
          const m = /^(\d{1,2})d(\d{1,3})([+-]\d{1,3})?$/i.exec(String(e.interact.damage || '').replace(/\s+/g, ''));
          let amount = 0;
          if (m) { amount = Number(m[3] || 0); for (let i = 0; i < Math.min(20, +m[1]); i++) amount += 1 + Math.floor(Math.random() * Math.max(1, +m[2])); amount = Math.max(0, amount); }
          try { if (amount > 0) api.destruction?.hurt?.(room, msg.sceneId, [{ id: t.id, amount, type: 'contundente' }], e.position); } catch (err) { console.warn('[construtor] dano', err); }
          postSystem(room, `🕳️ ${e.interact.message || 'O alçapão cede!'} ${t.name || 'Alguém'} cai${amount ? ` e sofre ${amount} de dano (${e.interact.damage})` : ''}.`, client?.user?.id || null);
          broadcast(room, { t: 'puzzle.fx', sceneId: msg.sceneId, kind: 'fail', pos: e.position, title: 'Alçapão' });
        } else if (!here) inside.delete(k);
      }
      // zonas-gatilho
      for (const id of L.zones) {
        const z = sc.entities[id];
        if (!z) { dirty(room, msg.sceneId); continue; }
        if (!z.trigger?.enabled) continue;
        const here = !far && !dead(room, t) && inRect(t.position[0], t.position[2], z.position, z.size?.[0] || 3, z.size?.[2] || 3, z.rotation?.[1] || 0);
        const k = key(z);
        if (here && !inside.has(k)) {
          inside.set(k, true);
          if (z.trigger.once && z.trigger.fired) continue;
          snapshot(room, msg.sceneId, z);
          for (const f of z.trigger.effects || []) snapshot(room, msg.sceneId, sc.entities[f.targetId]);
          runTrigger(client, room, msg.sceneId, z);
        } else if (!here) inside.delete(k);
      }
      if (inside.size > 4000) inside.clear();
    } catch (err) { console.warn('[construtor] token.move', err); }
    return r;
  };
}
