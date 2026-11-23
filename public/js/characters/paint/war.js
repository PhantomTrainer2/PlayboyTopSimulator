// V7 (item 45) — peças de guerra futurista GENÉRICA no boneco: capacete com viseira, mochila de energia e as armas
// de guerra (fuzil de plasma, lança-granadas). Tudo original, sem nomes, símbolos ou desenhos registrados.
// Mesmo padrão de club.js/health.js: gear.js desvia para cá passando os auxiliares que precisa (sem importar gear.js,
// evita ciclo). Só Canvas2D (roda no worker); no toon a pintura usa as mesmas funções de tecido/metal do resto.
import { app, add3 } from '../rig.js';
import { shade, rgba } from './util.js';
import { hull } from './body.js';
import { paintCloth } from './clothes.js';
import { boxOf } from './hair.js';

/** Chapéus de guerra (gear.js desvia para cá no lado da frente). */
export const WAR_HATS = new Set(['war_helmet', 'war_helmet_officer']);
/** Costas de guerra (gear.js desvia para cá; a fase 'behind'/'front' segue a mochila comum). */
export const WAR_BACKS = new Set(['power_pack']);
/** Armas de guerra com desenho próprio (gear.js, weaponShape/gun). */
export const WAR_GUNS = new Set(['plasma_rifle', 'grenade_launcher', 'fuzil_projeteis', 'plasma_pesado', 'lanca_chamas', 'rifle_longo']); // V8 W2 (H): + 4 armas genéricas
const VISOR = '#0c1016', GLOW = '#7fe7ff';

/**
 * Capacete fechado: calota metálica lisa, viseira escura em fenda (com filete de luz) e, no oficial, faixa de posto.
 * `h` = { crown, band } de gear.js (crown = loft de anéis; band = faixa em volta da cabeça).
 */
export function drawWarHat(S, HC, id, col, h) {
  const { crown, band } = h;
  // V7 face5 (fv 2): a calota acompanha o crânio (cabeça 12% maior). Antes o cilindro ia até y=1,02 e ficava
  // alto e solto acima da cabeça. fv 1 mantém o desenho antigo.
  if (HC.f?.fv === 2) {
    // V7 Rostos 11b: calota um pouco mais alta e larga (cobre o volume do afro, que aparecia como halo acima do capacete)
    crown([
      { y: -0.02, hw: 1.08, zf: 1.1, zb: 1.08 }, { y: 0.2, hw: 1.14, zf: 1.16, zb: 1.14 },
      { y: 0.36, hw: 1.1, zf: 1.12, zb: 1.1 }, { y: 0.48, hw: 0.9, zf: 0.94, zb: 0.9 },
      { y: 0.57, hw: 0.6, zf: 0.62, zb: 0.6 }, { y: 0.63, hw: 0.3, zf: 0.32, zb: 0.3 },
    ], col);
  } else crown([
    { y: 0.1, hw: 1.04, zf: 1.06, zb: 1.04 }, { y: 0.5, hw: 1.13, zf: 1.15, zb: 1.13 },
    { y: 0.8, hw: 1.2, zf: 1.22, zb: 1.2 }, { y: 0.95, hw: 1.08, zf: 1.1, zb: 1.08 },
    { y: 1.02, hw: 0.7, zf: 0.72, zb: 0.7 },
  ], col);
  band(0.14, 0.27, 0.1, VISOR); // viseira em fenda
  band(0.2, 0.22, 0.11, GLOW); // filete de luz dentro da viseira (só pintura)
  const v2 = HC.f?.fv === 2;
  band(v2 ? -0.12 : 0.95, v2 ? -0.02 : 1.0, 0.12, shade(col, -0.2)); // aba traseira (nuca)
  if (id === 'war_helmet_officer') band(v2 ? 0.4 : 1.02, v2 ? 0.46 : 1.08, 0.15, '#e8c15a'); // faixa de posto (cor original)
}

/**
 * Mochila de energia: caixa de placas nas costas com duas células e um painel de luz. A geometria segue a mochila
 * comum (corners no nível 3 do tronco); fase igual à de drawBackItem: 'behind' quando fica atrás do tronco.
 */
export function drawWarBack(S, phase, id, col, behind) {
  if (!WAR_BACKS.has(id)) return;
  if ((phase === 'behind') !== behind) return;
  const L3 = S.J.levels[3], R = L3.R;
  const c0 = add3(L3.c, app(R, [0, -0.02, -(L3.zb + 0.06)]));
  const corners = [];
  for (const x of [-0.11, 0.11]) for (const y of [-0.15, 0.15]) for (const z of [-0.06, 0.06]) corners.push(S.pr(add3(c0, app(R, [x, y, z]))));
  const hh = hull(corners);
  const cell = S.pr(add3(c0, app(R, [0, 0, -0.07])));
  paintCloth(S, c => { c.beginPath(); c.moveTo(hh[0].x, hh[0].y); for (const p of hh.slice(1)) c.lineTo(p.x, p.y); c.closePath(); }, behind ? shade(col, -0.15) : col, 'metal', boxOf(hh), {
    seed: 21, after: c => {
      if (behind) return;
      // duas células de energia (faixas) e um indicador de luz no centro
      c.fillStyle = rgba('#000', 0.25);
      c.fillRect(cell.x - 0.045, cell.y - 0.06, 0.028, 0.12);
      c.fillRect(cell.x + 0.017, cell.y - 0.06, 0.028, 0.12);
      c.fillStyle = GLOW; c.beginPath(); c.arc(cell.x, cell.y + 0.04, Math.max(S.px * 2.2, 0.004), 0, Math.PI * 2); c.fill();
    },
  });
}

/**
 * Arma de guerra (gear.js/weaponShape, ramo 'gun'): fuzil de plasma (corpo claro, câmara e ponta de energia) e
 * lança-granadas (tubo grosso com tambor). `g` = { P, flatFill, L, w, col } do ramo de arma de gear.js.
 */
export function drawWarGun(S, type, g) {
  const { P, flatFill, L, w, col } = g;
  const ctx = S.ctx;
  const body = col || '#c9ced6', dark = shade(body, -0.35);
  if (type === 'plasma_rifle') {
    flatFill([P(-L * 0.22, -w * 1.5), P(L * 0.12, -w * 1.2), P(L * 0.12, w * 2.4), P(-L * 0.22, w * 2.2)], dark); // coronha/punho
    flatFill([P(0, -w * 1.6), P(L * 0.62, -w * 1.5), P(L * 0.62, w * 1.4), P(0, w * 1.5)], body); // corpo
    flatFill([P(L * 0.62, -w * 0.9), P(L, -w * 0.6), P(L, w * 0.6), P(L * 0.62, w * 0.9)], dark); // cano
    flatFill([P(L * 0.22, w * 1.5), P(L * 0.3, w * 1.5), P(L * 0.27, w * 3.1), P(L * 0.19, w * 3.1)], '#1a1a1c'); // empunhadura
    const tip = P(L * 0.98, 0);
    ctx.fillStyle = GLOW; ctx.beginPath(); ctx.ellipse(tip.x, tip.y, Math.max(w * 0.9, 0.006), Math.max(w * 1.3, 0.008), 0, 0, Math.PI * 2); ctx.fill(); // boca de energia
    return;
  }
  if (type === 'grenade_launcher') {
    flatFill([P(-L * 0.2, -w * 1.3), P(L * 0.12, -w * 1.1), P(L * 0.12, w * 2.2), P(-L * 0.2, w * 2)], dark);
    flatFill([P(0, -w * 2.1), P(L * 0.85, -w * 2), P(L * 0.85, w * 2), P(0, w * 2.1)], body); // tubo grosso
    flatFill([P(L * 0.85, -w * 2.4), P(L, -w * 2.2), P(L, w * 2.2), P(L * 0.85, w * 2.4)], dark); // boca
    flatFill([P(L * 0.3, w * 2), P(L * 0.45, w * 2), P(L * 0.45, w * 3.6), P(L * 0.3, w * 3.6)], '#1a1a1c'); // tambor/carregador
    return;
  }
  // V8 W2 (H): fuzil de projéteis explosivos (corpo escuro, carregador caixa, freio de boca; sem brilho)
  if (type === 'fuzil_projeteis') {
    flatFill([P(-L * 0.22, -w * 1.5), P(L * 0.12, -w * 1.2), P(L * 0.12, w * 2.4), P(-L * 0.22, w * 2.2)], dark); // coronha
    flatFill([P(0, -w * 1.5), P(L * 0.66, -w * 1.4), P(L * 0.66, w * 1.3), P(0, w * 1.4)], body); // receptor
    flatFill([P(L * 0.66, -w * 0.8), P(L * 0.9, -w * 0.7), P(L * 0.9, w * 0.7), P(L * 0.66, w * 0.8)], dark); // cano
    flatFill([P(L * 0.9, -w * 1.2), P(L, -w * 1.1), P(L, w * 1.1), P(L * 0.9, w * 1.2)], '#1a1a1c'); // freio de boca
    flatFill([P(L * 0.3, w * 1.4), P(L * 0.44, w * 1.4), P(L * 0.44, w * 3.3), P(L * 0.3, w * 3.3)], '#1a1a1c'); // carregador caixa
  }
  // V8 W2 (H): canhão de plasma pesado (corpo largo, anel de emissão em brilho)
  if (type === 'plasma_pesado') {
    flatFill([P(-L * 0.2, -w * 1.6), P(L * 0.1, -w * 1.4), P(L * 0.1, w * 2.6), P(-L * 0.2, w * 2.4)], dark);
    flatFill([P(0, -w * 2.4), P(L * 0.7, -w * 2.2), P(L * 0.7, w * 2.2), P(0, w * 2.4)], body); // corpo largo
    flatFill([P(L * 0.7, -w * 1.2), P(L * 0.95, -w * 1.0), P(L * 0.95, w * 1.0), P(L * 0.7, w * 1.2)], dark); // cano curto
    ctx.strokeStyle = GLOW; ctx.lineWidth = Math.max(w * 0.5, 0.004); const ring = P(L * 0.98, 0);
    ctx.beginPath(); ctx.ellipse(ring.x, ring.y, Math.max(w * 1.5, 0.01), Math.max(w * 2.2, 0.012), 0, 0, Math.PI * 2); ctx.stroke(); // anel de emissão
    return;
  }
  // V8 W2 (H): lança-chamas (tanque nas costas, mangueira e bico com brilho de chama)
  if (type === 'lanca_chamas') {
    flatFill([P(-L * 0.3, -w * 3.2), P(L * 0.1, -w * 3.2), P(L * 0.1, w * 1.6), P(-L * 0.3, w * 1.6)], dark); // tanque
    flatFill([P(0, -w * 1.2), P(L * 0.75, -w * 1.0), P(L * 0.75, w * 1.0), P(0, w * 1.2)], body); // corpo
    flatFill([P(L * 0.75, -w * 0.5), P(L, -w * 0.4), P(L, w * 0.4), P(L * 0.75, w * 0.5)], dark); // bico
    ctx.fillStyle = '#ffb040'; ctx.beginPath(); ctx.ellipse(P(L * 1.05, 0).x, P(L * 1.05, 0).y, Math.max(w * 1.2, 0.008), Math.max(w * 1.6, 0.01), 0, 0, Math.PI * 2); ctx.fill(); // brilho da chama
    return;
  }
  // V8 W2 (H): rifle de longo alcance (cano fino, mira no topo, bípode)
  if (type === 'rifle_longo') {
    flatFill([P(-L * 0.2, -w * 1.2), P(L * 0.12, -w * 1.0), P(L * 0.12, w * 2.0), P(-L * 0.2, w * 1.8)], dark);
    flatFill([P(0, -w * 0.9), P(L, -w * 0.6), P(L, w * 0.6), P(0, w * 0.9)], body); // cano fino
    flatFill([P(L * 0.3, -w * 2.2), P(L * 0.55, -w * 2.2), P(L * 0.55, -w * 1.0), P(L * 0.3, -w * 1.0)], '#1a1a1c'); // mira
    flatFill([P(L * 0.72, w * 0.9), P(L * 0.78, w * 0.9), P(L * 0.74, w * 2.6), P(L * 0.7, w * 2.6)], '#1a1a1c'); // bípode
  }
}
