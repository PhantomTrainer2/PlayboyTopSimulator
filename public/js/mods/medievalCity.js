// V5 (67) — pacote T2: cidade medieval grande (cliente). O gerador fica em build/medieval.js (importado aqui: registra o
// tipo de mapa "🏰 Cidade medieval" na aba 🏗️ → Mapas, com o formato da muralha) e os objetos novos em
// build/castleAssets.js (torres, ameias, trono real, tapeçarias, estandartes, cama real, treino, estábulo, tenda de
// feira, chafariz, sebe, canteiro, plantação, espantalho, meda de feno e os animais: vaca, ovelha, cervo, javali,
// coelho e galinha). Nada roda por quadro aqui: os animais se animam pelo tick da própria primitiva.
//   app.medievalCity = { generate(opts) → { entities, scene, city } }
import { generateMap } from '../engine/generators.js';
import '../build/medieval.js';

export function install(app) {
  app.medievalCity = { generate: (opts = {}) => generateMap('medieval-city', opts) };
}
