// V9 (3.3): dados da família 'skeleton' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'skeleton',
  spec: { u: 1.50, w: 2.0, g: 0.06, top: 1.21, deadDir: 0 },
  ids: {
    'esqueleto': { ready: true,
      colors: { eye: '#ff6a30', cloth: '#7a2e28' }, // o osso vem de m.art (dnd/monsters.js)
      asym: { brokenRib: true, pauldron: true, rag: true } },
  },
};
