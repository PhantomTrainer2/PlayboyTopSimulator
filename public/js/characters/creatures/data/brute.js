// V9 (3.3): dados da família 'brute' — quadro (alturas do corpo) e um registro por monstro. Arquivo sem import (ver ../spec.js).
// ready: o bicho já tem pintor (senão continua com a arte antiga) · asym: detalhes que quebram o espelho (o teste desliga só eles).
// style: corpo (troll por padrão, ogre, giant) · hump: corcunda · gut: pança · club: tamanho da clava na mão esquerda.
export default {
  family: 'brute',
  spec: { u: 1.35, w: 1.6, g: 0.06, top: 1.12, deadDir: 0 },
  ids: {
    'troll': { ready: true, bulk: 1, hump: 1,
      colors: { color: '#5a7a4a', belly: '#93a26c', spot: '#3d5c2e', hair: '#2e3a22', cloth: '#5a4428', claw: '#e2d9b6', eye: '#f0c838' },
      asym: { tornEar: true, moss: true, scar: true, buckle: true } },
    'ogro': { ready: true, style: 'ogre', hump: 0.4, gut: 1.3, club: 1.1,
      colors: { color: '#a8985e', belly: '#c6b886', spot: '#7a6a3c', hair: '#2e2018', cloth: '#5a4230', claw: '#d8cca0', eye: '#f0b030' },
      asym: { strap: true } },
    'gigante-colina': { ready: true, style: 'giant', hump: 0.2, gut: 1.06, club: 1.16,
      colors: { color: '#d49a72', belly: '#e0b08c', spot: '#a86a4a', hair: '#5a3820', cloth: '#7a6a44', claw: '#f0d0b8', eye: '#8ab0d0' },
      asym: { bag: true } },
  },
};
