// V5 (S, pedido 12) — natação e FÔLEGO. Módulo puro (sem DOM/three): importado pelo cliente (HUD, nado) e pelo
// servidor (server/mods/swim.js simula o fôlego 1×/s em TEMPO REAL — prender a respiração é coisa de segundos).
//   token.swim  = 0..100 (mestre): quão bem o token nada — 0 não sabe nadar · 50 normal · 100 excelente.
//                 Sem valor: 50 (o cliente usa Atletismo/Natação da ficha, quando houver, para a velocidade).
//   token.dive  = metros abaixo da superfície que o token está mergulhado (dono escreve; 0/nulo = boiando).
//   token.needs.breath = 0..100 (servidor): barra "Fôlego" (registerNeed do pacote N) — esvazia submerso sem
//                 equipamento, recupera na superfície; em 0 o mestre escolhe o afogamento (⚙️ Ajustes → Água).
//   Equipamento de mergulho no inventário (itens prontos "Máscara de mergulho", "Snorkel", "Cilindro de mergulho",
//   ou qualquer item com data.dive = 'mask' | 'snorkel' | 'tank' ou com esses nomes): tanque = não perde fôlego;
//   snorkel = não perde perto da superfície (cabeça até 45 cm abaixo); máscara = perde 15% mais devagar e enxerga
//   melhor debaixo d'água.
import { registerNeed } from '../needs/registry.js';

registerNeed({
  id: 'breath', label: 'Fôlego', icon: '🫁', color: '#7fd4ff', order: 5, start: 100, rate: 0, sleepMul: 1, restMul: 1,
  hud: 'warn',
  desc: 'Só aparece debaixo d’água: esvazia prendendo a respiração (mais rápido para quem nada mal) e enche de novo na superfície.',
  thresholds: [
    { below: 99.5, id: 'holding', label: 'Prendendo a respiração', icon: '🫧', sev: 0.2 },
    { below: 35, id: 'noair', label: 'Ficando sem ar', icon: '😣', warn: 'está ficando sem ar!', bubble: '🫧', expr: 'pain', fx: { vignette: 0.45 } },
    { below: 0.5, id: 'drowning', label: 'Afogando', icon: '🌊', warn: 'está se afogando!', bubble: '🆘', expr: 'pain', fx: { vignette: 0.9, saturation: 0.7 } },
  ],
});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Quão bem nada (0..100). */
export function swimSkill(tok) {
  const v = Number(tok?.swim);
  return Number.isFinite(v) && tok?.swim !== null && tok?.swim !== '' ? clamp(v, 0, 100) : 50;
}
/** Segundos prendendo o ar até o fôlego zerar: 0 → 15 s · 50 → 60 s · 100 → 120 s. */
export const breathSeconds = skill => { const s = clamp(skill, 0, 100); return s <= 50 ? 15 + s * 0.9 : 60 + (s - 50) * 1.2; };
/** Multiplicador da velocidade de nado: 0 → 0,45× · 50 → 1× · 100 → 1,45×. */
export const swimSpeedMul = skill => 0.45 + clamp(skill, 0, 100) * 0.011;
/** Quem nada mal afunda devagar se não bater as pernas (m/s): 0 → 0,22 · ≥ 35 → 0. */
export const sinkRate = skill => Math.max(0, (35 - clamp(skill, 0, 100)) / 35) * 0.22;
/** Rótulo do nível. */
export function swimLabel(skill) {
  if (skill < 12) return 'não sabe nadar';
  if (skill < 35) return 'nada mal';
  if (skill < 65) return 'nada normal';
  if (skill < 88) return 'nada bem';
  return 'excelente nadador';
}

const DIVE_RX = [
  ['tank', /cilindro de mergulho|tanque de (ar|oxig[eê]nio|mergulho)|scuba|aqualung|garrafa de mergulho/i],
  ['snorkel', /snorkel|tubo de respira|respirador de mergulho/i],
  ['mask', /m[aá]scara de mergulho|[oó]culos de nata|[oó]culos de mergulho|diving mask|goggles/i],
];
/** Equipamento de mergulho que o token carrega: { tank, snorkel, mask }. */
export function diveGear(tok) {
  const out = { tank: false, snorkel: false, mask: false };
  const items = Array.isArray(tok?.inventory?.items) ? tok.inventory.items : [];
  for (const it of items) {
    if (!it) continue;
    const d = it.data?.dive;
    if (d === 'tank' || d === 'snorkel' || d === 'mask') { out[d] = true; continue; }
    const name = `${it.name || ''}`;
    for (const [k, rx] of DIVE_RX) if (rx.test(name)) out[k] = true;
  }
  if (tok?.gear && typeof tok.gear === 'object') for (const k of ['tank', 'snorkel', 'mask']) if (tok.gear[k] || tok.gear['dive' + k[0].toUpperCase() + k.slice(1)]) out[k] = true;
  return out;
}

/**
 * Variação do fôlego por segundo (pontos/s): negativa submerso sem equipamento, positiva na superfície.
 * headDepth = metros da cabeça abaixo da superfície (≤ 0 = respirando).
 */
export function breathRate(tok, headDepth, gear = diveGear(tok)) {
  if (!(headDepth > 0.02)) return 100 / 6; // na superfície: enche em ~6 s
  if (gear.tank) return 0;
  if (gear.snorkel && headDepth < 0.45) return 0;
  return -100 / breathSeconds(swimSkill(tok)) * (gear.mask ? 0.85 : 1);
}

/** Regra de afogamento da mesa (room.state.settings.swim): { drown: 'hp'|'down'|'none', dmg, every }. */
export function drownCfg(settings) {
  const s = settings?.swim && typeof settings.swim === 'object' ? settings.swim : {};
  return {
    drown: ['hp', 'down', 'none'].includes(s.drown) ? s.drown : 'hp',
    dmg: clamp(Math.round(Number(s.dmg) || 2), 1, 100),
    every: clamp(Number(s.every) || 3, 1, 60),
    on: s.on !== false,
  };
}
