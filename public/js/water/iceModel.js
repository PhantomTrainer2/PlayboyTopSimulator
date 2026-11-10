// V6 (item 6) — água congelada: regras puras (cliente e servidor).
// Cena: scene.water.freeze = 'auto' (padrão: congela com NEVE NO MÁXIMO) | 'on' (mestre congelou) | 'off' (nunca congela)
//       scene.water.ice    = { from, to, at, dur } — transição suave escrita SÓ pelo servidor (server/mods/ice.js):
//                            quantidade = from → to entre `at` (ms do servidor) e at + dur (s).
// Gelo ≥ ICE_DEF.solid = firme: dá para andar por cima (deslizando e com chance de escorregar e cair).

export const ICE_MODES = [['auto', '❄️ Automático: congela com a neve no máximo'], ['on', '🧊 Congelar agora'], ['off', '💧 Nunca congelar (descongela)']];
export const ICE_DEF = {
  autoSnow: 0.95,   // intensidade da neve (0..1) que conta como "no máximo"
  freezeS: 40,      // automático: segundos para congelar
  thawS: 60,        // automático: segundos para derreter
  forceS: 6,        // mestre forçou: transição curta
  solid: 0.6,       // a partir daqui o gelo aguenta o peso
};

const clamp01 = v => Math.max(0, Math.min(1, v));

/** Maior intensidade de neve da cena (clima principal ou camada). */
export function snowLevel(weather) {
  const w = weather || {};
  let s = w.type === 'snow' ? Number(w.intensity ?? 0.5) || 0 : 0;
  for (const l of Array.isArray(w.layers) ? w.layers : []) if (l?.type === 'snow') s = Math.max(s, Number(l.intensity ?? 0.5) || 0);
  return clamp01(s);
}

export const freezeMode = scene => (['auto', 'on', 'off'].includes(scene?.water?.freeze) ? scene.water.freeze : 'auto');

/** Alvo (0 ou 1) pelo modo do mestre e pelo clima. */
export function iceTarget(scene) {
  const m = freezeMode(scene);
  if (m === 'on') return 1;
  if (m === 'off') return 0;
  return snowLevel(scene?.weather) >= ICE_DEF.autoSnow ? 1 : 0;
}

/** Quantidade de gelo agora (0..1) pelo estado gravado pelo servidor. */
export function iceAmount(scene, now = Date.now()) {
  const s = scene?.water?.ice;
  if (!s || typeof s !== 'object') return 0;
  const from = clamp01(Number(s.from) || 0), to = clamp01(Number(s.to) || 0);
  const dur = Math.max(0.1, Number(s.dur) || 1) * 1000;
  const t = clamp01((now - (Number(s.at) || 0)) / dur);
  const k = t * t * (3 - 2 * t);
  return from + (to - from) * k;
}

export const iceSolid = a => a >= ICE_DEF.solid;

/** Estado vivo no cliente (preenchido a cada quadro por water/ice.js): quantidade, firme, neve por cima. */
export const ICE_STATE = { amount: 0, solid: false, snow: 0 };
