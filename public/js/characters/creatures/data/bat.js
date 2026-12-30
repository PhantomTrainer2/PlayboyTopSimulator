// V9 (3.3): dados da família 'bat' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'bat',
  spec: { u: 1.35, w: 2.2, g: 0.06, top: 1.17, deadDir: 0 },
  ids: {
    'morcego-gigante': { ready: true,
      colors: { color: '#6e4e42', wing: '#90505a', belly: '#ab8a6e', eye: '#ffb62e', claw: '#e9dcc0' },
      asym: { tornWing: true } },
  },
};
