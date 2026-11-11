// V7 (X3, 42): garagem cyberpunk — 🏠 estabelecimento 'cybergarage' (lote de cidade cyberpunk: ainda não ligado).
// Mesma oficina de build/garage.js, com: mecânicos de era cyberpunk (sem uniforme de comércio; implante não visível),
// holograma de diagnóstico, letreiro de neon e céu noturno com névoa. Não cria material nem luz novos: usa
// as primitivas que já existem (hologram, neon-anim, props de oficina).
import { garageKind } from './garage.js';
import { registerEstablishment } from './establishments.js';

export const cyberGarageKind = garageKind({ cyber: true });

registerEstablishment({
  id: 'cybergarage', label: 'Garagem cyberpunk', icon: '🤖',
  desc: 'Oficina cyberpunk: elevador de carro, dois mecânicos, holograma de diagnóstico e letreiro de neon, sob céu noturno',
  fn: cyberGarageKind, modernOnly: true,
  layouts: [['cyber', 'Cyberpunk']],
});
