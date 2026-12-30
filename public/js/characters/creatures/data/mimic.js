// V9 (3.3): dados da família 'mimic' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'mimic',
  spec: { u: 1.85, w: 2.4, g: 0.06, top: 1.10, deadDir: 0 },
  ids: {
    'mimico': { ready: true, pal: { metal: '#b08d3c', tongue: '#c0405a' }, asym: { handle: true, crack: true } },
  },
};
