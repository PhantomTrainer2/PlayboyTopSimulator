// V7 (X3, 42): garagem cyberpunk — 🏠 estabelecimento 'cybergarage' (lote de cidade cyberpunk: ainda não ligado).
// Mesma oficina de build/garage.js, com: mecânicos de era cyberpunk (sem uniforme de comércio; implante não visível),
// holograma de diagnóstico, letreiro de neon e céu noturno com névoa. Não cria material nem luz novos: usa
// as primitivas que já existem (hologram, neon-anim, props de oficina).
import { garageKind } from './garage.js';
import { registerEstablishment } from './establishments.js';

const baseKind = garageKind({ cyber: true });
// V8 (P9): chão molhado global da cena (weather.wetGround do groundCover: concreto escuro, roughness baixa e poças refletivas no
// terreno em volta), sem chuva caindo. startedAt = 1 → já nasce totalmente molhado. Vale só para o mapa da garagem (o lote da cidade não passa por aqui).
export const cyberGarageKind = (o, R) => {
  const m = baseKind(o, R);
  m.scene = { ...m.scene, weather: { type: 'none', intensity: 0.5, ...(m.scene?.weather || {}), wetGround: { enabled: true, startedAt: 1 } } };
  return m;
};

registerEstablishment({
  id: 'cybergarage', label: 'Garagem cyberpunk', icon: '🤖',
  desc: 'Garagem cyberpunk: concreto molhado, vigas e dutos, portas blindadas com pistões, braços de solda animados, hologramas de peças, hovercar, moto, neons e poças refletivas, sob céu noturno',
  fn: cyberGarageKind, modernOnly: true,
  layouts: [['cyber', 'Cyberpunk']],
});
