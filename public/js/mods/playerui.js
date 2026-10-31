// Pacote H — Interface do jogador (pedido 58): aba "📖 Diário" (entradas do mestre com permissão por
// jogador + anotações dos jogadores, texto rico, imagens, links) e a aba "🎒 Inventário" (pessoal +
// inventários vinculados com a regra dos 2 m; o mestre vincula). As duas com `player: true`: aparecem
// para os jogadores no modo enxuto (app.playerRestricted). Instala app.journal.
import { Journal } from '../playerui/journal.js';
import { renderInventoryTab } from '../playerui/inventoryTab.js';
import { injectPlayerUiStyle } from '../playerui/style.js';

export function install(app) {
  injectPlayerUiStyle();
  const journal = app.journal = new Journal(app);
  app.extraPanels.push({ id: 'journal', icon: '📖', label: 'Diário', player: true, render: el => journal.renderPanel(el) });

  // a aba de inventário é do pacote I (id 'inventory'); aqui ela ganha a seção de vinculados + mestre
  const invTab = app.extraPanels.find(p => p.id === 'inventory');
  if (invTab) { invTab.render = el => renderInventoryTab(app, el); invTab.player = true; }
  else app.extraPanels.push({ id: 'inventory', icon: '🎒', label: 'Inventário', player: true, render: el => renderInventoryTab(app, el) });

}
