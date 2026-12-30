// V9 (3.3): dados da família 'dragon' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
// Proporções (1 = dragão jovem): head, neck, wing, eye, snout, bulk (largura do tronco) e len (comprimento).
export default {
  family: 'dragon',
  spec: { u: 1.35, w: 2.3, g: 0.06, top: 1.10, deadDir: 2 },
  ids: {
    'filhote-dragao-vermelho': { ready: true, baby: true, head: 1.35, bulk: 0.9, len: 0.82, neck: 0.75, wing: 0.7, eye: 1.3, snout: 0.78,
      colors: { breath: '#ff7a1e' },
      asym: { hornBud: true } },
    'dragao-vermelho-jovem': { ready: true, bulk: 1,
      colors: { breath: '#ff7a1e' }, // o resto das cores vem de m.art (dnd/monsters.js)
      asym: { brokenHorn: true, eyeScar: true, tornWing: true } },
    'serpe': { ready: true, wyvern: true, asym: { sting: true, tornWing: true } },
  },
};
