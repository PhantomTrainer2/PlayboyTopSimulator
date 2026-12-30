// V9 (3.3): dados da família 'eye' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'eye',
  spec: { u: 1.45, w: 2.0, g: 0.06, top: 1.15, deadDir: 0 },
  ids: {
    'olho-flutuante': { ready: true, pal: { iris: '#39c050' }, asym: { cutStalk: true, scar: true } },
  },
};
