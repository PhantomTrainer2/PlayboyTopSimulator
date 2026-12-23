// V9 (F3P-6b) — linha de visão do ataque conferida no SERVIDOR (o cliente já faz a sua em engine/combatRules.js `losGate`, mas
// atraso, cliente velho ou porta fechada no meio do golpe passavam). O cliente declara a origem nos golpes que passaram por lá:
//   combat.hitRoll / actor.applyDelta (delta < 0) + src { sceneId, attackerId, targetId, ranged }
// Sem `src` nada muda (dano de habilidade, chat, teste coletivo, queda, arremesso não têm linha de visão). Mestre isento.
// Só recusa quando TODAS as combinações (posição gravada/viva de cada um × centro e ±0,35 m de lado) estão bloqueadas.
import { structureBetween } from '../../public/js/shared/reach.js';

// os mesmos textos de LOS_MSG (engine/combatRules.js): o cliente reconhece a recusa pelo texto (rollToHit)
const LOS_MSG = { wall: '🧱 Tem uma parede no caminho.', door: '🚪 A porta está fechada no caminho.', window: '🪟 A janela está fechada no caminho.' };
const SIDE = 0.35; // m: folga de lado do atacante (ombro para fora da quina)

export function register(api) {
  const { isGM, ownsEntity, messageGuards } = api;
  const finite = p => Array.isArray(p) && p.length >= 3 && [p[0], p[1], p[2]].every(Number.isFinite);
  const attached = t => !!(t.vehicleId || t.mountId || t.ride); // a altura real não está na entidade

  /** Posições candidatas: a gravada e a viva (3ª pessoa: o token.move só vem depois de parar); corpo carregado: também as de quem carrega. */
  function positions(room, sid, tok) {
    const out = [];
    const by = Object.values(room.state.scenes[sid].entities).find(e => e.kind === 'token' && e.carry?.id === tok.id);
    for (const p of [tok.position, api.livePos?.(room, sid, tok), by?.position, by && api.livePos?.(room, sid, by)]) {
      if (finite(p) && !out.some(q => q[0] === p[0] && q[1] === p[1] && q[2] === p[2])) out.push(p);
    }
    return out;
  }

  /** null = há pelo menos um caminho livre; senão o que bloqueia o primeiro. */
  function blockedBy(room, sid, atk, tgt, ranged) {
    const all = Object.values(room.state.scenes[sid].entities);
    const skip = new Set([atk.id, tgt.id]);
    // tiro: janela fechada vai no `skip` (sem tirar da lista: ela é o vão que dispensa a parede em volta)
    if (ranged) for (const e of all) if (e.kind === 'window') skip.add(e.id);
    let first = null;
    for (const a of positions(room, sid, atk)) {
      for (const b of positions(room, sid, tgt)) {
        const dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz);
        const sx = d > 1e-6 ? -dz / d : 0, sz = d > 1e-6 ? dx / d : 0;
        for (const s of [0, SIDE, -SIDE]) {
          const hit = structureBetween(all, [a[0] + sx * s, a[1] + 1.2, a[2] + sz * s], [b[0], b[1] + 1.0, b[2]], skip);
          if (!hit) return null;
          first ||= hit;
        }
      }
    }
    return first;
  }

  messageGuards.push((client, room, msg) => {
    if (!room || isGM(client) || !msg.src) return;
    const roll = msg.t === 'combat.hitRoll';
    if (!roll && !(msg.t === 'actor.applyDelta' && Number(msg.delta) < 0)) return;
    const { sceneId, attackerId, targetId, ranged } = msg.src;
    const ents = room.state.scenes[sceneId]?.entities;
    const atk = ents?.[attackerId];
    if (atk?.kind !== 'token' || !ownsEntity(client, room, atk)) throw new Error('Você não controla este token');
    const tgt = ents[targetId];
    if (tgt?.kind !== 'token' || !(roll ? targetId === msg.targetId : tgt.actorId && tgt.actorId === msg.id)) throw new Error('Alvo inválido');
    if (attached(atk) || attached(tgt)) return;
    const hit = blockedBy(room, sceneId, atk, tgt, !!ranged);
    if (hit) throw new Error(LOS_MSG[hit.kind] || LOS_MSG.wall);
  });
}
