// V9 (3.2c): onde o token está AGORA. Em 3ª pessoa o cliente só grava a posição (token.move) depois de parar; enquanto anda, o
// servidor recebe apenas o `drag` (ou a amostra `audit` do P2P, anotada por mods/moveLimit.js). Quem mede dano/atropelamento lê
// api.livePos(room, sid, token) na hora da chamada. Nada disto é salvo, fora a amostra de quem parou de mandar (queda de conexão).
//   api.livePos(room, sid, tok) → [x,y,z]: vagão (api.metroPos) → veículo (position) → amostra com até 2 s → position.
//   api.livePosNote(room, sid, tok, pos, foot): anota; `foot` = andando em 3ª pessoa (só essa pode ser gravada).
import { allLiveRooms } from '../rooms.js';

export const FRESH_MS = 2000; // validade da amostra; passado isso, a amostra `foot` é gravada no token
const TICK_MS = 500;
const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };

export function register(api) {
  const { applyEntityChanges, entityChangeHooks, isDeadToken } = api;
  const samples = new WeakMap(); // room → Map("sid|tokenId" → { sid, id, p, base, t, foot })
  const finite = p => Array.isArray(p) && p.length >= 3 && [p[0], p[1], p[2]].every(n => typeof n === 'number' && Number.isFinite(n));
  const moved = (a, b) => !finite(a) || !finite(b) || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.05;
  const attached = tok => !!(tok.vehicleId || tok.mountId || tok.ride);

  api.livePos = (room, sid, tok) => {
    try {
      if (tok?.ride) { const p = api.metroPos?.(room, sid, tok); if (finite(p)) return p; }
      else if (tok && !tok.vehicleId && !tok.mountId && !tok.furniture) { // sentado/deitado: um `drag` atrasado não vale
        const s = samples.get(room)?.get(`${sid}|${tok.id}`);
        // `base`: o servidor mexeu no token por fora dos ganchos (teleporte de área, veh.sync) → a amostra é velha
        if (s && Date.now() - s.t <= FRESH_MS && !moved(s.base, tok.position)) return s.p.slice();
      }
    } catch (err) { console.warn('[posição viva]', err?.message || err); }
    return finite(tok?.position) ? tok.position : [0, 0, 0];
  };

  api.livePosNote = (room, sid, tok, pos, foot) => {
    if (!tok?.id || !finite(pos) || !finite(tok.position) || attached(tok) || tok.furniture) return; // sentado: `drag` atrasado, de antes de sentar
    // teleporte de área (mods/gmAreas.js) há pouco: `drag` que estava a caminho traz a posição de antes (mesma regra do token.move)
    const tp = room.gmTp?.get(tok.id);
    if (tp && Date.now() - tp.at < 1500 && Math.hypot(pos[0] - tp.pos[0], pos[2] - tp.pos[2]) > 4) return;
    let m = samples.get(room);
    if (!m) samples.set(room, (m = new Map()));
    m.set(`${sid}|${tok.id}`, { sid, id: tok.id, p: [pos[0], pos[1], pos[2]], base: tok.position.slice(0, 3), t: Date.now(), foot: !!foot });
  };

  // V9 (F3P-6a): a amostra crua (com idade e `foot`), para quem decide se a adota (mods/deathState.js)
  api.livePosRaw = (room, sid, tok) => { const s = samples.get(room)?.get(`${sid}|${tok.id}`); return s && !moved(s.base, tok.position) ? { p: s.p.slice(), t: s.t, foot: s.foot } : null; };

  // posição gravada (token.move, mestre, ejeção) ou vínculo mudou: a amostra não vale mais
  entityChangeHooks?.push((client, room, sid, e, changes) => {
    if (e?.kind !== 'token' || !changes) return;
    if ('position' in changes || 'vehicleId' in changes || 'mountId' in changes || 'ride' in changes || changes.furniture) samples.get(room)?.delete(`${sid}|${e.id}`);
  });

  function flush(room, now) {
    const m = samples.get(room);
    if (!m?.size) return;
    for (const [key, s] of m) {
      if (now - s.t <= FRESH_MS) continue;
      m.delete(key);
      const tok = room.state.scenes[s.sid]?.entities?.[s.id];
      if (!s.foot || !tok || attached(tok) || room.state.combat?.active || isDeadToken?.(room, tok) || moved(s.base, tok.position)) continue;
      // parado numa postura: a amostra é um `drag` atrasado do throttle, de antes de sentar/escalar/encostar (carregar alguém não conta: anda)
      if (tok.furniture || tok.climbing || tok.social) continue;
      if (Math.hypot(s.p[0] - tok.position[0], s.p[1] - tok.position[1], s.p[2] - tok.position[2]) <= 0.3) continue;
      applyEntityChanges(SYS, room, s.sid, tok, { position: s.p });
    }
  }
  // sem filtrar salas vazias: se quem caiu era o único conectado, a amostra ainda precisa ser gravada
  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of allLiveRooms()) {
      try { flush(room, now); } catch (err) { console.warn('[posição viva]', err?.message || err); }
    }
  }, TICK_MS);
  timer.unref?.();
}
