// V6 (20) — interação através de paredes: o jogador não senta, não abre armário/baú/porta/geladeira, não pega item,
// não liga aparelho… se o objeto estiver do outro lado de uma parede (ou porta/janela fechada). Regra:
//   os tokens do jogador PERTO do objeto (até R m — quem está longe é assunto do próprio módulo: "chegue mais perto")
//   precisam de linha livre da mão até o objeto (public/js/shared/reach.js, a mesma conta do cliente).
// O mestre continua livre. Também expõe api.reach (blocked / check) para os outros módulos (inventário, guardar…).
import { reachBlocked, reachMessage } from '../../public/js/shared/reach.js';

const R = 4.2;           // m: só os tokens nesta distância (no plano) contam
const DY = 2.6;          // m: e mais ou menos no mesmo andar

export function register(api) {
  const { isGM, ownsEntity, messageGuards } = api;

  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const pointOf = e => (e?.a && e?.b ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : e?.position);

  /** null = pode; senão o aviso. tokenId = quem age (se o pedido diz); sem ele, vale qualquer token do jogador perto. */
  function check(client, room, sceneId, targetId, tokenId = null) {
    if (!room || isGM(client)) return null;
    const sc = room.state.scenes[sceneId];
    const target = sc?.entities?.[targetId];
    const tp = pointOf(target);
    if (!target || !Array.isArray(tp)) return null;
    let cands;
    if (tokenId && sc.entities[tokenId]?.kind === 'token') cands = [sc.entities[tokenId]];
    else cands = (api.invLink?.tokensIn?.(sc.entities) || Object.values(sc.entities)).filter(t => t.kind === 'token' && ownsEntity(client, room, t)); // V7 Z: tokens pelo índice
    cands = cands.filter(t => t.id !== target.id && Array.isArray(t.position) && flat(t.position, tp) <= R && Math.abs((t.position[1] || 0) - (tp[1] || 0)) <= DY);
    if (!cands.length) return null; // ninguém perto: o módulo do objeto decide (distância, controle remoto…)
    const ents = Object.values(sc.entities);
    let hit = null;
    for (const t of cands) {
      const h = reachBlocked(ents, t, target);
      if (!h) return null;
      hit ||= h;
    }
    return reachMessage(hit);
  }
  api.reach = {
    check,
    /** Bloqueado entre um token e um alvo (sem regra de distância)? → { id, kind } | null */
    blocked: (room, sceneId, tok, target) => reachBlocked(Object.values(room.state.scenes[sceneId]?.entities || {}), tok, target),
    message: reachMessage,
  };

  // mensagem → { alvo, quem age } (null = não confere)
  const T = {
    'interact': m => (['damage', 'shake', 'reveal', 'hide', 'show'].includes(m.action) ? null : [m.entityId, m.value?.tokenId || null]),
    'chest.take': m => [m.entityId], 'chest.put': m => [m.entityId],
    'actions.pickUp': m => [m.propId, m.tokenId],
    'actions.carry': m => [m.targetId, m.carrierId],
    'food.consume': m => [m.entityId], 'food.refill': m => [m.entityId],
    'power.fuse': m => [m.entityId, m.tokenId], 'power.takeFuse': m => [m.entityId, m.tokenId],
    'bath.relieve': m => [m.toiletId, m.tokenId],
    'bath.flush': m => [m.id, m.tokenId], 'bath.shower': m => [m.id, m.tokenId], 'bath.plunge': m => [m.id, m.tokenId],
    'bath.toss': m => [m.id, m.tokenId], 'bath.retrieve': m => [m.id, m.tokenId],
    'fw.tap': m => [m.id, m.tokenId], 'fw.sip': m => [m.id, m.tokenId], 'fw.hydrant': m => [m.id, m.tokenId],
    'fw.fill': m => [m.srcId, m.tokenId], 'fw.hose': m => [m.srcId, m.tokenId],
    'nature.shake': m => [m.treeId, m.tokenId], 'nature.tree': m => [m.treeId, m.tokenId],
    'water.rod.take': m => [m.propId, m.tokenId],
    'inv.steal': m => [m.targetId, m.tokenId],
    'npc.sell': m => [m.targetId, m.tokenId],
    'cook.make': m => (m.stationId ? [m.stationId, m.tokenId] : null),
    'inv.pickStow': m => [m.propId, m.tokenId],
  };

  messageGuards.push((client, room, msg) => {
    if (!room || isGM(client)) return;
    const sid = msg.sceneId;
    if (msg.t === 'temp.device') {
      const dev = room.state.scenes[sid]?.entities?.[msg.id];
      if (dev?.interact?.remote) return; // controle remoto: funciona de qualquer lugar
      const err = check(client, room, sid, msg.id, msg.tokenId);
      if (err) throw new Error(err);
      return;
    }
    // sentar/deitar/esconder (o dono grava furniture no próprio token)
    if (msg.t === 'entity.update') {
      for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
        const f = u?.changes?.furniture;
        if (!f || typeof f !== 'object' || typeof f.id !== 'string') continue;
        const err = check(client, room, sid, f.id, u.id);
        if (err) throw new Error(err);
      }
      return;
    }
    const fn = T[msg.t];
    if (!fn) return;
    const r = fn(msg);
    if (!r || typeof r[0] !== 'string') return;
    const err = check(client, room, sid, r[0], typeof r[1] === 'string' ? r[1] : null);
    if (err) throw new Error(err);
  });
}
