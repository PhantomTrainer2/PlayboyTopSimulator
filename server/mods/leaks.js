// V8 (2.4d) — Vasos, pias e hidrantes que vazam: conserto.
//   leak.fix    { sceneId, id }                                    (mestre) — ação direta ÚNICA: fecha o vazamento, seca, restaura o objeto.
//                                                                  Por trás chama as rotas que já existiam (bath.toilet repair / fw.hydrant repair / repairEntity).
//   leak.repair { sceneId, id, tokenId, rollId?, skipped? }        (jogador ou mestre com token) — precisa de ferramenta (item com
//                                                                  data.tool = 'repair', na mochila ou na mão), alcance ≤ 2 m e teste de perícia
//                                                                  ('repair', CD 12) conferido no chat (verifyRoll de server/mods/rules.js).
// Os cacos e o toco de cano são só VISUAIS (public/js/mods/leaks.js, derivados do estado `wreck`); o servidor só guarda o estado.
import { isToilet, isSink, isCeramic } from '../../public/js/bathroom/model.js';
import { isHydrant } from '../../public/js/firewater/model.js';

const REACH = 2.0;     // m entre o token e o objeto
const GMSYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };

export function register(api) {
  const { handlers, isGM, ownsEntity, newId, broadcast } = api;
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const isTool = it => !!it && (it.data?.tool === 'repair' || it.vttData?.tool === 'repair' || /caixa de ferramentas|chave inglesa|kit de ferramentas|toolbox|wrench/i.test(it.name || ''));

  /** O objeto tem o que consertar? (quebrado, vazando, registro fechado/aberto) */
  function broken(e, now = Date.now()) {
    if (!e || e.kind !== 'prop') return false;
    if (isToilet(e) || isSink(e) || isCeramic(e)) return !!e.wreck || (isToilet(e) && Number(e.bath?.leak) > now);
    if (isHydrant(e)) return !!e.wreck || !!e.hydrant?.shut || !!e.hydrant?.open || !!e.hydrant?.pipe; // V9 (3.2d): cano quebrado tem conserto
    return false;
  }
  /** Conserta de verdade (sem checar permissão — quem chama já checou). */
  function fix(room, sid, e) {
    const H = api.handlers;
    if (isToilet(e) || isSink(e)) {
      H['bath.toilet'](GMSYS, room, { sceneId: sid, id: e.id, repair: !!e.wreck, dry: true, shut: false, clog: 0 });
    } else if (isHydrant(e)) {
      H['fw.hydrant'](GMSYS, room, { sceneId: sid, id: e.id, op: 'repair' });
      H['fw.hydrant'](GMSYS, room, { sceneId: sid, id: e.id, op: 'dry' });
    } else if (e.wreck) {
      api.destruction?.repairEntity?.(room, sid, e);
    }
    api.bathroom?.dry?.(room, sid, e.id);
  }
  const point = e => (Array.isArray(e.position) ? e.position : [0, 0, 0]);
  const fx = (room, sid, e, ok) => broadcast(room, { t: 'fx', sceneId: sid, by: null, fx: { type: 'leak.fix', id: e.id, p: point(e).map(n => Math.round(n * 100) / 100), ok } });

  handlers['leak.fix'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre conserta direto');
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.id];
    if (!e || e.kind !== 'prop') throw new Error('Objeto não encontrado');
    fix(room, msg.sceneId, e);
    fx(room, msg.sceneId, e, true);
    return { ok: true };
  };

  handlers['leak.repair'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    const e = sc.entities[msg.id];
    if (!e || !broken(e)) throw new Error('Não há nada para consertar aqui');
    if (dist(tok.position, point(e)) > REACH + (isHydrant(e) ? 0.4 : 0.2)) throw new Error('🔧 Chegue mais perto (até 2 m).');
    if (api.isDeadTok?.(room, tok) || api.isDownTok?.(room, tok)) throw new Error('Você não está em condições de consertar.');
    // ferramenta: na mochila ou na mão (o mestre também precisa, ao usar um token; o botão "Consertar (mestre)" não)
    const held = tok.held?.item ?? tok.held;
    const has = isTool(held) || api.inventory?.has?.(room, msg.sceneId, tok.id, isTool);
    if (!has) throw new Error('🧰 Você precisa de uma ferramenta (caixa de ferramentas ou chave inglesa) na mochila ou na mão.');
    // teste de perícia (quando a mesa pede e o personagem tem ficha): verificado no chat, do mesmo usuário, uma vez só
    const R = api.rulesCheck;
    if (!isGM(client)) {
      if (!R) throw new Error('Regras indisponíveis'); // sem o pacote de regras não há como conferir a rolagem
      R.requireCheck(client, room, msg, 'repair', tok);
    }
    fix(room, msg.sceneId, e);
    fx(room, msg.sceneId, e, true);
    const text = `🔧 consertou ${e.name || 'o objeto'} com a ferramenta.`;
    const out = { id: newId('m'), ts: Date.now(), userId: client.user?.id || null, type: 'emote', text, speaker: { name: tok.name || 'Alguém', tokenId: tok.id, actorId: tok.actorId || null }, rollMode: 'public' };
    room.state.chat.push(out);
    broadcast(room, { t: 'chat.message', message: out });
    return { ok: true };
  };
}
