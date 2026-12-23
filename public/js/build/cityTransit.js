// V9 (3.2): ponto único onde os geradores de cidade ganham trânsito e metrô, depois de todo o mapa pronto.
//   applyTransit(res, o, { style: 'moderno'|'toquio'|'cyber'|'fantasma', left, traffic }) → o mesmo `res`
// `res.roadSegs` (trechos de rua do gerador) só existe até aqui. Falha num planejador não derruba a geração.
// Os planejadores NÃO consomem o sorteio principal do mapa: cada um usa makeRng(seed + '-transito' | '-metro').
// Contrato das entidades que eles criam:
//  - a entidade referida vem SEMPRE antes de quem a refere (carro antes do motorista, linha antes do passageiro):
//    createInBatches envia os lotes em ordem;
//  - ids de carro e de linha são aleatórios, nunca derivados da semente (gerar o mesmo mapa duas vezes na mesma cena
//    colidiria e o servidor trocaria o id em silêncio): 'tv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10).
//    crypto.randomUUID não existe em página http da rede local.
import { setupTraffic } from './trafficSetup.js';
import { planMetro } from './metroPlan.js';

export function applyTransit(res, o, { style, left = false, traffic = true } = {}) {
  const opts = { style, left, traffic };
  for (const [name, plan] of [['trânsito', setupTraffic], ['metrô', planMetro]]) {
    try { plan(res, o, opts); } catch (err) { console.warn(`[${name}] planejamento falhou:`, err?.message || err); }
  }
  delete res.roadSegs;
  return res;
}
