// V9 (3.1): um lugar, uma pessoa. Dois clientes que sentam no mesmo banco ao mesmo tempo: o segundo é recusado (vale para o mestre também).
import { seatClash } from '../../public/js/shared/seats.js';

export function register(api) {
  api.messageGuards.push((client, room, msg) => {
    if (msg?.t !== 'entity.update' || !room) return undefined;
    const sc = room.state.scenes[msg.sceneId]; if (!sc) return undefined;
    for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
      const f = u?.changes?.furniture, t = f?.id ? sc.entities[u.id] : null; if (t?.kind !== 'token') continue;
      const me = { position: Array.isArray(u.changes.position) ? u.changes.position : t.position, furniture: f };
      const o = Object.values(sc.entities).find(x => x.kind === 'token' && x.id !== t.id && seatClash(me, x));
      if (o) throw new Error(`🪑 Lugar ocupado por ${o.name || 'outra pessoa'}.`);
    }
    return undefined;
  });
}
