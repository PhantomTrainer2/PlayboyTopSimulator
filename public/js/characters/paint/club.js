// V7 (W2i, 38) — faixa de LED de balada (acessório de cabeça "led_headband", catalog.js) pintada no boneco.
// Mesmo padrão de service.js: gear.js desvia para cá e passa os auxiliares que precisa (band), sem importar gear.js
// (evita ciclo). As outras roupas e cabelos de balada usam a pintura genérica (tronco/cabelo) que já existe.

/** Chapéus/acessórios desta peça (gear.js desvia para cá). */
export const CLUB_HATS = new Set(['led_headband']);

/** Desenha a faixa de LED no lado da frente: anel colorido na testa e um filete claro (o "tubo" aceso). */
export function drawClubHat(S, HC, id, col, h) {
  const { band } = h;
  if (id !== 'led_headband') return;
  // V7 face9: fv 2 (cabeça maior, olhos mais altos) sobe a faixa: antes cobria as pálpebras
  const up = S.r?.face?.fv === 2 ? 0.06 : 0;
  band(0.1 + up, 0.2 + up, 0.2, col);
  band(0.14 + up, 0.17 + up, 0.22, '#fff4fb');
}
