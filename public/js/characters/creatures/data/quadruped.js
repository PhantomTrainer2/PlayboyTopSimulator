// V9 (3.3): dados da família 'quadruped' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles)
// · colors: o que muda em relação a m.art (dnd/monsters.js) para o bicho não sumir contra o contorno.
export default {
  family: 'quadruped',
  spec: { u: 1.30, w: 2.2, g: 0.06, top: 1.10, deadDir: 2 },
  ids: {
    'cao-infernal': { ready: true, colors: { color: '#3a2e34', belly: '#5e3f3c', eye: '#ffb030', claw: '#8a7a70', breath: '#ff7a1e' }, asym: { crack: true } },
    'lobo': { ready: true, asym: { tornEar: true, scar: true } },
    'lobo-atroz': { ready: true, colors: { color: '#4a443f', belly: '#8a8378' }, asym: { scar: true } },
    'urso-pardo': { ready: true, colors: { color: '#6a4428', belly: '#8a603c', eye: '#c08830' }, asym: { blaze: true, scar: true } },
    'urso-coruja': { ready: true, colors: { color: '#74502e', eye: '#ffb428' }, asym: { bigTuft: true, patch: true } },
    'rato-gigante': { ready: true, colors: { color: '#6a574c', belly: '#a8968a', eye: '#e0242e' }, asym: { tornEar: true, scar: true } },
    'basilisco': { ready: true, colors: { color: '#607442', eye: '#59ff2a', spot: '#3a4a2a' }, asym: { brokenSpike: true, scar: true } },
  },
};
