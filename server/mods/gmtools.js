// Ferramentas do mestre × jogadores (V5, pedido 21): o servidor recusa as ferramentas que o mestre não liberou
// (régua, áreas de efeito, ping, macros). A lista fica em room.settings.playerTools / playerToolsUser /
// playersFullUI (ver public/js/shared/playerTools.js). Construção, terreno, geradores, cenas etc. já são
// recusados pelas regras do núcleo (entity.create/update, requireGM) — aqui só as ferramentas "liberáveis".
import { playerCan } from '../../public/js/shared/playerTools.js';

const LABEL = { measure: 'a régua', template: 'as áreas de efeito', ping: 'o ping', macros: 'as macros' };

export function register(api) {
  const { isGM } = api;
  const WATCH = new Set(['entity.create', 'ruler', 'ping', 'macro.save']);

  const deny = id => { throw new Error(`🔒 O mestre não liberou ${LABEL[id] || 'esta ferramenta'} para os jogadores.`); };
  const can = (client, room, id) => playerCan(room.state.settings, id, client.user?.id);

  (api.messageGuards || []).push((client, room, msg) => {
    if (!WATCH.has(msg.t) || !room || isGM(client)) return;
    switch (msg.t) {
      case 'entity.create': {
        const list = msg.entities || [msg.entity];
        if (list.some(e => e?.kind === 'template') && !can(client, room, 'template')) deny('template');
        return;
      }
      // régua: apagar a própria (points null) sempre passa; desenhar exige permissão (ignora em silêncio:
      // o cliente manda várias por segundo enquanto mede)
      case 'ruler': if (msg.points && !can(client, room, 'measure')) return false; return;
      case 'ping': if (!can(client, room, 'ping')) deny('ping'); return;
      case 'macro.save': if (!can(client, room, 'macros')) deny('macros'); return;
    }
  });
}
