// V9 (3.3): dados da família 'spider' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
export default {
  family: 'spider',
  spec: { u: 1.45, w: 2.3, g: 0.06, top: 1.2, deadDir: 0 },
  ids: {
    'aranha-gigante': { ready: true,
      // as cores de m.art são escuras demais (somem no contorno); 'spot' é a ampulheta
      colors: { color: '#584640', belly: '#86695a', spot: '#d8181e', hair: '#a38a76', eye: '#ff3038', claw: '#efe4c8' },
      asym: { shortLeg: true, scar: true } },
  },
};
