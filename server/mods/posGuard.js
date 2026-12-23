// V9 (2.1a/2.1f/2.1h): guarda de posição dos tokens de JOGADOR pedida por cliente (o mestre continua livre; movimentos do próprio
// servidor — NPCs andando, trânsito, montaria, veículos, mods — não passam por aqui: eles não usam estes handlers).
//  - borda do mapa (public/js/shared/mapEdge.js, mesma conta do cliente): fora do retângulo andável → para na borda. Quem JÁ está fora
//    (cena antiga, mestre pôs lá) nunca é preso nem teleportado: só não pode se afastar mais (pode voltar ou deslizar ao longo da borda);
//  - teleporte de postura (encostar = mudança com `social`, sentar/levantar = com `furniture`) que ATRAVESSA parede/porta/janela
//    fechada (shared/reach.js) → fica onde estava; quem ENTRAVA na postura também não muda de postura (o servidor não grava "sentado
//    no lugar antigo"), quem SAÍA é solto. O andar comum não é conferido contra parede (o P2P só manda amostras). O cliente grava a
//    posição da 3ª pessoa antes de sentar/encostar (actions/util.js flushMove): a posição daqui é a atual, não a de antes da esquina.
import { boundsRect, walkRect, inRect, clampToRect } from '../../public/js/shared/mapEdge.js';
import { structureBetween } from '../../public/js/shared/reach.js';

export function register(api) {
  const { handlers, isGM } = api;
  const sceneOf = (room, id) => room.state.scenes[id] || null;
  const wrap = (name, fn) => { const orig = handlers[name]; if (orig) handlers[name] = (client, room, msg) => fn(orig, client, room, msg); };
  // veículo, montaria, assento e escalada têm controle próprio: não passam pela borda
  const guarded = (client, sc, tok, ch = tok) => tok?.kind === 'token' && !isGM(client) && sc?.physics?.tokenCollision !== false
    && !ch.vehicleId && !tok.vehicleId && !ch.mountId && !tok.mountId && !ch.seat && !tok.seat && !ch.climbing && !tok.climbing && !ch.ride && !tok.ride;
  // postura recusada: os campos da postura ficam como estão no token (o eco ressincroniza quem pediu)
  const STANCE = ['pose', 'furniture', 'social', 'anim', 'facing', 'concealed', 'expression'];
  function refuse(tok, ch) {
    ch.position = tok.position.slice();
    if (ch.furniture || ch.social) for (const k of STANCE) if (k in ch) ch[k] = tok[k] ?? (k === 'facing' ? 0 : null);
  }
  function edge(sc, tok, pos) {
    if (!Array.isArray(pos) || pos.length < 3 || !pos.every(n => Number.isFinite(Number(n))) || inRect(boundsRect(sc), +pos[0], +pos[2])) return pos;
    return clampToRect(walkRect(sc, Object.values(sc.entities).filter(e => e.kind === 'terrain')), tok.position, pos);
  }
  wrap('token.move', (orig, client, room, msg) => { const sc = sceneOf(room, msg?.sceneId), tok = sc?.entities[msg?.id]; if (guarded(client, sc, tok)) msg.position = edge(sc, tok, msg.position); return orig(client, room, msg); });
  wrap('drag', (orig, client, room, msg) => { const sc = sceneOf(room, msg?.sceneId), tok = sc?.entities[msg?.id]; if (guarded(client, sc, tok)) msg.position = edge(sc, tok, msg.position); return orig(client, room, msg); });
  wrap('entity.update', (orig, client, room, msg) => {
    const sc = sceneOf(room, msg?.sceneId);
    if (sc && !isGM(client)) for (const u of (msg.updates || [{ id: msg.id, changes: msg.changes }])) {
      const tok = sc.entities[u?.id], ch = u?.changes;
      if (!ch || !Array.isArray(ch.position) || !guarded(client, sc, tok, ch)) continue;
      if (('social' in ch || 'furniture' in ch) && Array.isArray(tok.position)) {
        const a = tok.position, b = ch.position;
        if (structureBetween(Object.values(sc.entities), [a[0], (a[1] || 0) + 1, a[2]], [b[0], (b[1] || 0) + 1, b[2]], new Set([tok.id]))) { refuse(tok, ch); continue; }
      }
      ch.position = edge(sc, tok, ch.position);
    }
    return orig(client, room, msg);
  });
}
