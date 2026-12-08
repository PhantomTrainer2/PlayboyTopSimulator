// V8 (D2, 5.2a) — registra a taverna medieval completa como tipo de mapa 'tavern' (build/tavern.js; sobrepõe o antigo via registerMapType).
// Também registra as peças da torre redonda (build/roundTower.js, usada por build/towers.js) e das vendinhas (build/stallGoods3d.js),
// para a mesa de edição já ter tudo carregado antes de gerar mapas.
import '../build/tavern.js';

export function install() { /* nada por quadro: só registra primitivas e o tipo de mapa */ }
