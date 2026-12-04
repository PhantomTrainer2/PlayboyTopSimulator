// Ferramentas e abas que o mestre pode liberar para os jogadores (pedido 21 da V5).
// Usado no cliente (barra de ferramentas, abas, atalhos, menus) e no servidor (server/mods/gmtools.js
// recusa as mensagens das ferramentas que não foram liberadas).
//
// room.settings:
//   playersFullUI: true                → libera TUDO (modo antigo "interface completa")
//   playerTools: { [id]: bool }         → lista geral (vale para todos os jogadores)
//   playerToolsUser: { [userId]: { [id]: true } } → liberações extras só para um jogador
// O que é do mestre de verdade (construção, terreno, geradores, catálogo de objetos, cenas, iluminação,
// diretor, scripts...) nunca entra aqui: o servidor recusa para jogadores em qualquer caso.

export const PLAYER_TOOLS = [
  { id: 'measure', icon: '📏', label: 'Régua 3D', group: 'Ferramentas', hint: 'Medir distâncias no mapa (os outros veem a régua)' },
  { id: 'template', icon: '🔺', label: 'Áreas de efeito', group: 'Ferramentas', hint: 'Desenhar esferas/cones/linhas — inclusive as de magias e cartões com área' },
  { id: 'ping', icon: '📍', label: 'Ping no mapa (Alt+clique, menu)', group: 'Ferramentas', hint: 'Marcar um ponto para todos verem' },
  { id: 'mutilate', icon: '🪓', label: 'Decapitar/mutilar cadáveres (vale mesmo com o desmembramento de jogadores desligado)', group: 'Ferramentas', hint: 'V8: libera o item "Decapitar/Mutilar" do menu de um cadáver' },
  { id: 'library', icon: '🗂️', label: 'Aba Biblioteca', group: 'Abas', hint: 'Arquivos da mesa (imagens, modelos, áudio) e envio de arquivos' },
  { id: 'combat', icon: '⚔️', label: 'Aba Combate', group: 'Abas', hint: 'Lista de iniciativa (entrar no combate e rolar a própria iniciativa)' },
  { id: 'audio', icon: '🎵', label: 'Aba Áudio', group: 'Abas', hint: '"Tocando agora" e o mixer pessoal (quem controla a música é sempre o mestre)' },
  { id: 'macros', icon: '⚡', label: 'Aba Macros', group: 'Abas', hint: 'Criar e editar macros próprias' },
  { id: 'players', icon: '👥', label: 'Aba Jogadores', group: 'Abas', hint: 'Lista de jogadores, voz e volumes' },
];

/** Liberado por padrão (o resto começa bloqueado). O ping não é ferramenta de mestre: já existia para todos. */
export const PLAYER_TOOL_DEFAULTS = { ping: true };

/** Id da permissão de uma aba de módulo (app.extraPanels sem `gm` nem `player`). */
export const panelPermId = p => 'panel:' + clean(p?.id || p?.label);

/** Id da permissão de uma ferramenta de módulo sem `gm: true` (interaction.registerTool). */
export const toolPermId = id => (PLAYER_TOOLS.some(t => t.id === id) ? id : 'tool:' + clean(id));

// os ids viram caminhos com ponto em room.settings ('playerTools.<id>'): sem pontos nem espaços
const clean = s => String(s ?? '').trim().replace(/[.\s]+/g, '_').slice(0, 48);

/** O jogador `userId` pode usar a ferramenta/aba `id`? (não trata mestre/espectador — quem chama decide) */
export function playerCan(settings, id, userId = null) {
  if (!id) return false;
  if (settings?.playersFullUI === true) return true;
  if (userId && settings?.playerToolsUser?.[userId]?.[id] === true) return true;
  const v = settings?.playerTools?.[id];
  if (typeof v === 'boolean') return v;
  return PLAYER_TOOL_DEFAULTS[id] === true;
}
