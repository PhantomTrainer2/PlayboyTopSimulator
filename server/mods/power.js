// Energia (pacote G): interruptores por cômodo, quadros de disjuntores por construção, cilindros e gerador.
//   - aparelhos/luzes têm `circuit: '<id>'`; interruptor: prop interact { type:'switch', state:'on'|'off', circuit }
//   - quadro: prop interact { type:'breaker', state:'on'|'off' (geral), circuits: { [id]: { name, on, locked? } },
//     locked?, fuses: N } + inventory { slots, items } — com `fuses` > 0 o quadro só funciona com N itens
//     `kind:'fuse'` (cilindros) dentro do inventário (contrato V4 §3.6)
//   - gerador: prop interact { type:'generator' } com `generatorFor: <id do quadro>`; o servidor grava `powered`
//     (ligado = geral ligado + cilindros) e o cliente toca a partida/parada/ronco em 3D
//   - um circuito tem energia se o(s) interruptor(es) estiverem ligados E todos os quadros que o listam
//     funcionarem (geral + cilindros + disjuntor do circuito). Luz/emissor → `off`; prop → `powered`.
// Mensagens: power.set { sceneId, entityId, circuit, on } · power.rename { …, name } · power.lock { …, circuit, locked } (mestre)
//            power.all { sceneId, entityId, on } (mestre) · power.assign { sceneId, ids, circuit, breakerId? } (mestre)
//            power.refresh { sceneId } · power.fuse { sceneId, entityId (quadro), tokenId, action:'insert'|'remove' }
//            power.takeFuse { sceneId, entityId (cilindro no chão), tokenId } · power.fuses { sceneId, entityId, need } (mestre)
import { FUSE_ITEM } from '../../public/js/build/loot.js';

export function register(api) {
  const { interactHooks, handlers, applyEntityChanges, isGM, requireGM, ownsEntity, newId, postSystem, broadcast, canSeeEntity } = api;
  const itemHooks = (api.itemHooks ||= {});

  const switchesOf = (scene, cid) => Object.values(scene.entities).filter(e => e.kind === 'prop' && e.interact?.type === 'switch' && e.interact.circuit === cid);
  const breakersOf = (scene, cid) => Object.values(scene.entities).filter(e => e.kind === 'prop' && e.interact?.type === 'breaker' && e.interact.circuits?.[cid]);
  const fuseCount = (b, ov = {}) => (ov[b.id + ':fuses'] ?? (b.inventory?.items || []).reduce((s, it) => s + (it?.kind === 'fuse' ? (Number(it.qty) || 1) : 0), 0));
  const fusesNeeded = b => Math.max(0, Number(b.interact?.fuses) || 0);
  /** O quadro funciona? (geral ligado + cilindros suficientes) */
  const running = (b, ov = {}) => (ov[b.id] ?? b.interact.state) === 'on' && fuseCount(b, ov) >= fusesNeeded(b);

  /** Energia do circuito (override: estados que ainda vão ser aplicados nesta ação). */
  function powered(scene, cid, ov = {}) {
    const st = e => ov[e.id] ?? e.interact.state;
    const sw = switchesOf(scene, cid);
    const swOn = !sw.length || sw.some(s => st(s) === 'on');
    const brOn = breakersOf(scene, cid).every(b => running(b, ov) && (ov[b.id + ':' + cid] ?? b.interact.circuits[cid].on) !== false);
    return swOn && brOn;
  }

  /** Aplica o estado de energia nos aparelhos dos circuitos (e nos geradores dos quadros). */
  function recompute(client, room, sceneId, cids, ov = {}) {
    const scene = room.state.scenes[sceneId];
    if (!scene) return 0;
    let n = 0;
    for (const cid of new Set(cids)) {
      if (!cid) continue;
      const on = powered(scene, cid, ov);
      for (const e of Object.values(scene.entities)) {
        if (e.circuit !== cid || e.interact?.type === 'switch') continue;
        if (e.kind === 'light' || e.kind === 'emitter') { if (!!e.off === on) { applyEntityChanges(client, room, sceneId, e, { off: !on }); n++; } }
        else if (e.kind === 'prop' && (e.powered ?? true) !== on) { applyEntityChanges(client, room, sceneId, e, { powered: on }); n++; }
      }
    }
    // geradores ligados aos quadros
    for (const g of Object.values(scene.entities)) {
      if (g.kind !== 'prop' || g.interact?.type !== 'generator' || !g.generatorFor) continue;
      const b = scene.entities[g.generatorFor];
      if (!b) continue;
      const run = running(b, ov);
      if (g.powered !== run) { applyEntityChanges(client, room, sceneId, g, { powered: run }); n++; }
    }
    return n;
  }
  const allCircuits = b => Object.keys(b.interact?.circuits || {});

  interactHooks.switch = (e, action, value, gm, ctx) => {
    if (!['toggle', 'on', 'off'].includes(action)) return null;
    const cur = e.interact.state === 'on';
    const next = action === 'on' ? true : action === 'off' ? false : !cur;
    const state = next ? 'on' : 'off';
    const cid = e.interact.circuit;
    if (cid && ctx?.room) {
      const scene = ctx.room.state.scenes[ctx.sceneId];
      // circuito bloqueado pelo mestre no quadro: o jogador não acende
      if (next && !gm && breakersOf(scene, cid).some(b => b.interact.circuits[cid]?.locked && b.interact.circuits[cid]?.on === false)) return { changes: null, result: 'blocked' };
      for (const s of switchesOf(scene, cid)) if (s.id !== e.id && s.interact.state !== state) applyEntityChanges(ctx.client, ctx.room, ctx.sceneId, s, { 'interact.state': state });
      recompute(ctx.client, ctx.room, ctx.sceneId, [cid], { [e.id]: state });
    }
    return { changes: { 'interact.state': state }, result: next ? 'on' : 'off' };
  };

  interactHooks.breaker = (e, action, value, gm, ctx) => {
    if (!['toggle', 'on', 'off'].includes(action)) return null;
    if (!gm && e.interact.locked && !value?.fromLink) return { changes: null, result: 'locked' };
    const next = action === 'on' ? true : action === 'off' ? false : e.interact.state !== 'on';
    const state = next ? 'on' : 'off';
    if (ctx?.room) recompute(ctx.client, ctx.room, ctx.sceneId, allCircuits(e), { [e.id]: state });
    const result = next ? (fuseCount(e) >= fusesNeeded(e) ? 'on' : 'nofuse') : 'off';
    return { changes: { 'interact.state': state }, result };
  };

  // gerador: ligar/desligar = chave geral do quadro ligado a ele
  interactHooks.generator = (e, action, value, gm, ctx) => {
    if (!['toggle', 'on', 'off'].includes(action) || !ctx?.room) return null;
    const scene = ctx.room.state.scenes[ctx.sceneId];
    const b = scene?.entities[e.generatorFor];
    if (!b || b.interact?.type !== 'breaker') return { changes: null, result: 'nobreaker' };
    if (!gm && b.interact.locked) return { changes: null, result: 'locked' };
    const r = interactHooks.breaker(b, action, value, gm, ctx);
    if (r?.changes) applyEntityChanges(ctx.client, ctx.room, ctx.sceneId, b, r.changes);
    broadcast(ctx.room, null, c => (canSeeEntity(c, b) || isGM(c) ? { t: 'interact', sceneId: ctx.sceneId, entityId: b.id, action, result: r?.result, by: ctx.client.user.id, linked: e.id } : null));
    return { changes: null, result: r?.result || 'off' };
  };

  // cilindro no chão: interação = pegar (vai para o inventário do token)
  interactHooks.pickup = (e, action) => (['toggle', 'open', 'take'].includes(action) && e.interact?.item === 'fuse' ? { changes: null, result: 'pickup' } : null);

  const sceneOf = (room, msg) => { const s = room.state.scenes[msg.sceneId]; if (!s) throw new Error('Cena não encontrada'); return s; };
  const breakerOf = (room, msg) => {
    const b = sceneOf(room, msg).entities[msg.entityId];
    if (!b || b.interact?.type !== 'breaker') throw new Error('Quadro de disjuntores não encontrado');
    return b;
  };
  const near = (a, b, r = 2.6) => Math.hypot(a[0] - b[0], a[2] - b[2]) <= r && Math.abs((a[1] || 0) - (b[1] || 0)) <= 2.6;
  const myToken = (client, room, scene, id, target) => {
    const t = scene.entities[id];
    if (!t || t.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Esse token não é seu');
    if (!isGM(client) && target && !near(t.position, target.position)) throw new Error('Chegue mais perto.');
    return t;
  };

  // disjuntor de um circuito (jogadores podem se o quadro não estiver trancado e o circuito não estiver bloqueado)
  handlers['power.set'] = (client, room, msg) => {
    const b = breakerOf(room, msg);
    if (!isGM(client) && (b.hidden || b.interact.locked)) throw new Error('O quadro está trancado');
    const c = b.interact.circuits?.[msg.circuit];
    if (!c) throw new Error('Circuito não encontrado');
    if (!isGM(client) && c.locked) throw new Error('O mestre bloqueou este disjuntor');
    applyEntityChanges(client, room, msg.sceneId, b, { [`interact.circuits.${msg.circuit}.on`]: !!msg.on });
    recompute(client, room, msg.sceneId, [msg.circuit]);
    return { ok: true };
  };
  // mestre: liga/desliga todos os disjuntores do quadro
  handlers['power.all'] = (client, room, msg) => {
    requireGM(client);
    const b = breakerOf(room, msg);
    const ch = {};
    for (const cid of allCircuits(b)) ch[`interact.circuits.${cid}.on`] = !!msg.on;
    if (Object.keys(ch).length) applyEntityChanges(client, room, msg.sceneId, b, ch);
    recompute(client, room, msg.sceneId, allCircuits(b));
    return { ok: true };
  };
  // mestre: bloqueia um disjuntor (o jogador não consegue mudar; com "off" o cômodo não acende)
  handlers['power.lock'] = (client, room, msg) => {
    requireGM(client);
    const b = breakerOf(room, msg);
    if (!b.interact.circuits?.[msg.circuit]) throw new Error('Circuito não encontrado');
    applyEntityChanges(client, room, msg.sceneId, b, { [`interact.circuits.${msg.circuit}.locked`]: !!msg.locked });
    return { ok: true };
  };
  handlers['power.rename'] = (client, room, msg) => {
    requireGM(client);
    const b = breakerOf(room, msg);
    if (!b.interact.circuits?.[msg.circuit]) throw new Error('Circuito não encontrado');
    applyEntityChanges(client, room, msg.sceneId, b, { [`interact.circuits.${msg.circuit}.name`]: String(msg.name || '').slice(0, 60) || 'Circuito' });
    return { ok: true };
  };
  // mestre: quantos cilindros o quadro exige (0 = nenhum)
  handlers['power.fuses'] = (client, room, msg) => {
    requireGM(client);
    const b = breakerOf(room, msg);
    const need = Math.max(0, Math.min(6, Math.round(Number(msg.need) || 0)));
    const ch = { 'interact.fuses': need };
    if (!b.inventory) ch.inventory = { slots: Math.max(2, need), items: [] };
    else if ((b.inventory.slots || 0) < need) ch['inventory.slots'] = need;
    applyEntityChanges(client, room, msg.sceneId, b, ch);
    recompute(client, room, msg.sceneId, allCircuits(b));
    return { ok: true };
  };

  // ---------------------------------------------------------------- cilindros (funciona com ou sem o pacote de inventário)
  const invItems = e => (e.inventory?.items || []);
  function writeItems(client, room, sceneId, e, items) {
    applyEntityChanges(client, room, sceneId, e, e.inventory ? { 'inventory.items': items } : { inventory: { slots: e.kind === 'token' ? 12 : Math.max(2, items.length), items } });
  }
  /** Tira 1 cilindro de uma entidade → o item (qty 1) ou null. */
  function takeFuse(client, room, sceneId, e) {
    const items = invItems(e).map(x => ({ ...x }));
    const i = items.findIndex(x => x?.kind === 'fuse');
    if (i < 0) return null;
    const it = items[i];
    const q = Number(it.qty) || 1;
    if (q > 1) it.qty = q - 1; else items.splice(i, 1);
    writeItems(client, room, sceneId, e, items);
    return { ...it, qty: 1, id: newId('it') };
  }
  function giveFuse(client, room, sceneId, e, item) {
    const items = invItems(e).map(x => ({ ...x }));
    const same = e.kind === 'token' && items.find(x => x?.kind === 'fuse');
    if (same) same.qty = (Number(same.qty) || 1) + 1; else items.push(item);
    writeItems(client, room, sceneId, e, items);
  }
  handlers['power.fuse'] = (client, room, msg) => {
    const scene = sceneOf(room, msg);
    const b = breakerOf(room, msg);
    // V8 (2.4c): fusível arrastado sobre o GERADOR — a distância vale até o gerador (o disjuntor ligado a ele pode estar longe)
    const gen = msg.generatorId ? scene.entities[msg.generatorId] : null;
    const viaGen = gen && gen.kind === 'prop' && gen.interact?.type === 'generator' && gen.generatorFor === b.id ? gen : null;
    const t = myToken(client, room, scene, msg.tokenId, viaGen || b);
    if (!isGM(client) && b.interact.locked) throw new Error('O quadro está trancado');
    const wasRunning = running(b);
    if (msg.action === 'remove') {
      const it = takeFuse(client, room, msg.sceneId, b);
      if (!it) throw new Error('Não há cilindros no quadro');
      giveFuse(client, room, msg.sceneId, t, it);
      postSystem(room, `🔋 ${t.name || 'Alguém'} tirou um cilindro do ${b.name || 'quadro de disjuntores'}.`, client.user.id);
    } else {
      if (fuseCount(b) >= Math.max(fusesNeeded(b), b.inventory?.slots || 2)) throw new Error('O quadro já está cheio');
      const it = takeFuse(client, room, msg.sceneId, t);
      if (!it) throw new Error('Você não tem um cilindro de energia');
      giveFuse(client, room, msg.sceneId, b, it);
      postSystem(room, `🔋 ${t.name || 'Alguém'} encaixou um cilindro no ${b.name || 'quadro de disjuntores'} (${fuseCount(b)}/${fusesNeeded(b)}).`, client.user.id);
    }
    if (running(b) !== wasRunning) recompute(client, room, msg.sceneId, allCircuits(b));
    return { fuses: fuseCount(b), need: fusesNeeded(b), running: running(b) };
  };
  handlers['power.takeFuse'] = (client, room, msg) => {
    const scene = sceneOf(room, msg);
    const f = scene.entities[msg.entityId];
    if (!f || f.kind !== 'prop' || f.interact?.item !== 'fuse') throw new Error('Cilindro não encontrado');
    if (!isGM(client) && f.hidden) throw new Error('Cilindro não encontrado');
    const t = myToken(client, room, scene, msg.tokenId, f);
    giveFuse(client, room, msg.sceneId, t, { id: newId('it'), qty: 1, ...FUSE_ITEM });
    delete scene.entities[f.id];
    api.scheduleSave(room);
    broadcast(room, null, c => (canSeeEntity(c, f) ? { t: 'entity.deleted', sceneId: msg.sceneId, ids: [f.id] } : null));
    postSystem(room, `🔋 ${t.name || 'Alguém'} pegou um cilindro de energia.`, client.user.id);
    return { ok: true };
  };
  // pacote de inventário: "usar" um cilindro = encaixar no quadro mais próximo
  itemHooks.fuse = ctx => {
    const { room, sceneId, token, client } = ctx;
    const scene = room?.state.scenes[sceneId];
    if (!scene || !token) return { message: 'Chegue perto de um quadro de disjuntores.' };
    const b = Object.values(scene.entities).filter(e => e.kind === 'prop' && e.interact?.type === 'breaker' && near(e.position, token.position, 3)).sort((p, q) => Math.hypot(p.position[0] - token.position[0], p.position[2] - token.position[2]) - Math.hypot(q.position[0] - token.position[0], q.position[2] - token.position[2]))[0];
    if (!b) return { message: 'Nenhum quadro de disjuntores por perto.' };
    return handlers['power.fuse'](client, room, { sceneId, entityId: b.id, tokenId: token.id, action: 'insert' });
  };

  // mestre: liga entidades (luzes, aparelhos, interruptor) a um circuito; cria o circuito se preciso
  handlers['power.assign'] = (client, room, msg) => {
    requireGM(client);
    const scene = room.state.scenes[msg.sceneId];
    if (!scene) throw new Error('Cena não encontrada');
    const cid = String(msg.circuit || '').slice(0, 120) || ('c-' + api.newId(''));
    for (const id of msg.ids || []) {
      const e = scene.entities[id];
      if (!e) continue;
      if (e.kind === 'prop' && e.interact?.type === 'switch') applyEntityChanges(client, room, msg.sceneId, e, { 'interact.circuit': msg.clear ? null : cid, circuit: msg.clear ? null : cid });
      else applyEntityChanges(client, room, msg.sceneId, e, msg.clear ? { circuit: null } : { circuit: cid, ...(e.kind === 'prop' ? { powered: true } : {}) });
    }
    if (msg.breakerId) {
      const b = scene.entities[msg.breakerId];
      if (b?.interact?.type === 'breaker' && !b.interact.circuits?.[cid]) applyEntityChanges(client, room, msg.sceneId, b, { [`interact.circuits.${cid}`]: { name: String(msg.name || 'Circuito novo').slice(0, 60), on: true } });
    }
    recompute(client, room, msg.sceneId, [cid]);
    return { circuit: cid };
  };

  handlers['power.refresh'] = (client, room, msg) => {
    const scene = room.state.scenes[msg.sceneId];
    if (!scene) throw new Error('Cena não encontrada');
    if (!isGM(client) && !msg.breakerId) throw new Error('Apenas o mestre');
    const cids = msg.breakerId ? allCircuits(scene.entities[msg.breakerId] || {}) : [...new Set(Object.values(scene.entities).map(e => e.circuit).filter(Boolean))];
    return { changed: recompute(client, room, msg.sceneId, cids) };
  };

  // o inventário do quadro pode mudar por outros caminhos (pacote de inventário: arrastar o cilindro para
  // o quadro; mestre editando): depois dessas mensagens, se algum quadro mudou de "funciona", recalcula.
  const lastRun = new Map(); // `${sala}|${quadro}` → bool
  /** Só os quadros citados na mensagem (ids envolvidos) — nada de varrer a cena a cada atualização. */
  function idsOf(msg) {
    const out = new Set();
    for (const k of ['entityId', 'id', 'from', 'to', 'targetId']) if (typeof msg?.[k] === 'string') out.add(msg[k]);
    for (const u of msg?.updates || []) if (u?.id) out.add(u.id);
    return out;
  }
  function recheck(client, room, sceneId, ids) {
    const scene = room?.state?.scenes?.[sceneId];
    if (!scene || !ids.size) return;
    for (const id of ids) {
      const b = scene.entities[id];
      if (b?.kind !== 'prop' || b.interact?.type !== 'breaker') continue;
      const k = `${room.state.id}|${b.id}`, r = running(b);
      if (lastRun.has(k) && lastRun.get(k) !== r) recompute(client, room, sceneId, allCircuits(b));
      lastRun.set(k, r);
    }
  }
  const wrap = name => {
    const orig = handlers[name];
    if (typeof orig !== 'function' || orig._powerWrapped) return;
    const w = (client, room, msg) => {
      const ids = idsOf(msg);
      try { recheck(client, room, msg?.sceneId, ids); } catch { }
      const out = orig(client, room, msg);
      const after = () => { try { recheck(client, room, msg?.sceneId, ids); } catch (err) { console.warn('[energia]', err); } };
      if (out && typeof out.then === 'function') return out.then(r => { after(); return r; });
      after();
      return out;
    };
    w._powerWrapped = true;
    handlers[name] = w;
  };
  for (const n of ['inv.move', 'inv.add', 'inv.remove', 'inv.edit', 'inv.drop', 'inv.use', 'inv.create', 'inv.steal', 'entity.update', 'entity.updates']) wrap(n);
  // mods que carregam depois (ordem alfabética) também podem mexer no inventário
  setTimeout(() => { for (const n of Object.keys(handlers)) if (/^inv\./.test(n)) wrap(n); }, 0);
}
