// V9 (3.3): dados da família 'cube' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'cube',
  spec: { u: 1.55, w: 2.3, g: 0.06, top: 1.15, deadDir: 0 },
  ids: {
    'cubo-gelatinoso': { ready: true, asym: { shield: true } },
  },
};
