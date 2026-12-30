// V9 (3.3): dados da família 'elemental' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'elemental',
  spec: { u: 1.55, w: 2.1, g: 0.06, top: 1.15, deadDir: 0 },
  ids: {
    'elemental-fogo': { ready: true, asym: { tallFlame: true } },
    'elemental-agua': { ready: true, asym: { seaweed: true } },
    'elemental-terra': { ready: true, asym: { crystal: true } },
    'elemental-ar': { ready: true, asym: { twig: true } },
  },
};
