// V5 — interface ajustável: menus/HUDs móveis e escaláveis (pedido 9, ui/layout.js) e HUD de combate compacta e
// configurável (pedido 43, ui/combatHud.js). Vale para o mestre e para os jogadores (preferência por navegador).
import { installLayout } from '../ui/layout.js';
import { installCombatHud } from '../ui/combatHud.js';

export function install(app) {
  installLayout(app);
  installCombatHud(app);
}
