// V9 (3.2): metrô do mapa gerado. Esqueleto: só o cyberpunk ganha as estações de rua (enfeite), como antes.
// Chamado por build/cityTransit.js; recebe o resultado do gerador ainda com `roadSegs`.
import { stationsAfter } from './cyberBlocks.js';

export function planMetro(res, o, { style }) {
  // W2-D: estações depois de todo o mapa (sorteio próprio: não muda o que já foi sorteado)
  if (style === 'cyber') res.entities.push(...stationsAfter(res.entities, res.roadSegs, o.seed, { small: 0, medium: 1, large: 2 }[o.size] ?? 1));
}
