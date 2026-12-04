// V7 (item 45) — peças de guerra futurista GENÉRICA no boneco: capacete com viseira, mochila de energia e as armas
// de guerra (fuzil de plasma, lança-granadas). Tudo original, sem nomes, símbolos ou desenhos registrados.
// Mesmo padrão de club.js/health.js: gear.js desvia para cá passando os auxiliares que precisa (sem importar gear.js,
// evita ciclo). Só Canvas2D (roda no worker); no toon a pintura usa as mesmas funções de tecido/metal do resto.
import { app, add3 } from '../rig.js';
import { shade, rgba } from './util.js';
import { hull, torsoSurf, torsoSurfLerp, levelEdges } from './body.js';
import { paintCloth, neonStroke } from './clothes.js';
import { boxOf } from './hair.js';

/** Chapéus de guerra (gear.js desvia para cá no lado da frente). */
export const WAR_HATS = new Set(['war_helmet', 'war_helmet_officer', 'vg_helm', 'sc_helm', 'rn_helm']); // V8 P-WAR: + elmos das facções
/** Costas de guerra (gear.js desvia para cá; a fase 'behind'/'front' segue a mochila comum). */
export const WAR_BACKS = new Set(['power_pack', 'vg_pack', 'sc_exhaust']); // V8 P-WAR: + mochila-reator e escapamentos
/** V8 P-WAR: itens de pescoço/peito das facções (brasão + pergaminhos, parafusos gigantes, runas) e armas corpo a corpo novas. */
export const WAR_NECKS = new Set(['vg_emblem', 'sc_bolts', 'rn_runes']);
export const WAR_MELEE = new Set(['espada_serra', 'martelo_energia', 'cutelo_sucata', 'lamina_arcana']);
/** Armas de guerra com desenho próprio (gear.js, weaponShape/gun). */
export const WAR_GUNS = new Set(['plasma_rifle', 'grenade_launcher', 'fuzil_projeteis', 'plasma_pesado', 'lanca_chamas', 'rifle_longo', 'rifle_industrial', 'baston_energia', 'arma_engrenagem']); // V8 W2 (H): + 4 armas genéricas; V8 P-WAR: + 3 das facções
const VISOR = '#0c1016', GLOW = '#7fe7ff';

/**
 * Capacete fechado: calota metálica lisa, viseira escura em fenda (com filete de luz) e, no oficial, faixa de posto.
 * `h` = { crown, band } de gear.js (crown = loft de anéis; band = faixa em volta da cabeça).
 */
export function drawWarHat(S, HC, id, col, h) {
  const { crown, band } = h;
  if (id === 'vg_helm' || id === 'sc_helm' || id === 'rn_helm') { drawFactionHat(S, HC, id, col, h); return; } // V8 P-WAR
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
  if (id === 'vg_pack' || id === 'sc_exhaust') { drawFactionBack(S, id, col, behind); return; } // V8 P-WAR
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
  if (type === 'rifle_industrial' || type === 'baston_energia' || type === 'arma_engrenagem') { drawFactionGun(S, type, g); return; } // V8 P-WAR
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

// =================================================================================================================
// V8 P-WAR (4.2) — peças das 5 facções (warFactions.js): elmos, mochilas, brasão/pergaminhos, parafusos, runas e armas.
// Tudo Canvas2D (worker), em 3D projetado pela vista θ, sem recurso novo. Cores originais; nada de marca registrada.
// =================================================================================================================
const RED_LENS = '#ff2a1a', ENERGY = '#7fe7ff', NEON = '#39ff14', EMBER = '#ff7a1a';
const bodyK = S => Math.max(0.9, (S.r.body?.height || 1.76) / 1.76); // peças acompanham a altura (Vanguarda 2,4 m)
function glowDot(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, color); g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
/** Traço afunilado (chifre, cano, espeto) por uma poligonal de pontos de tela. */
function taper(ctx, pts, w0, w1, color) {
  ctx.lineCap = 'round'; ctx.strokeStyle = color;
  for (let i = 0; i < pts.length - 1; i++) {
    ctx.lineWidth = w0 + (w1 - w0) * (i / Math.max(1, pts.length - 2));
    ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[i + 1].x, pts[i + 1].y); ctx.stroke();
  }
}
const headUnit = (S, HC) => { const a = S.pr(HC.P3(0, 0, 0)), b = S.pr(HC.P3(1, 0, 0)), c = S.pr(HC.P3(0, 0, 1)); return Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y), 0.01); };

/** Elmos: Vanguarda (fechado angular, lentes vermelhas e grade frontal), Sucata (panela aparafusada de rosto aberto) e Renegados (chifres e espetos). */
function drawFactionHat(S, HC, id, col, h) {
  const { crown, band } = h;
  const ctx = S.ctx, cd = S.pr(HC.c).d, at = y => HC.at(y), U = headUnit(S, HC);
  const front = p => p.d >= cd - 0.0005;
  const P = (x, y, z) => S.pr(HC.P3(x, y, z));
  if (id === 'vg_helm') {
    crown([
      { y: -0.44, hw: 0.9, zf: 0.98, zb: 0.92 }, { y: -0.26, hw: 1.05, zf: 1.12, zb: 1.04 }, { y: 0, hw: 1.16, zf: 1.2, zb: 1.12 },
      { y: 0.24, hw: 1.18, zf: 1.2, zb: 1.16 }, { y: 0.4, hw: 1.1, zf: 1.1, zb: 1.1 }, { y: 0.5, hw: 0.86, zf: 0.9, zb: 0.86 },
      { y: 0.58, hw: 0.55, zf: 0.58, zb: 0.55 }, { y: 0.63, hw: 0.28, zf: 0.3, zb: 0.28 },
    ], col);
    band(-0.02, 0.27, 0.17, '#0c0608'); // visor escura
    band(0.08, 0.2, 0.18, RED_LENS); // faixa das lentes
    // lentes brilhantes (duas) e grade frontal (ranhuras verticais sob a visor)
    for (const sd of [-1, 1]) { const p = P(sd * 0.42, 0.14, at(0.14)[2] * 0.9 + 0.22); if (front(p)) glowDot(ctx, p.x, p.y, U * 0.12, RED_LENS); }
    ctx.strokeStyle = rgba('#0c0608', 0.9); ctx.lineWidth = Math.max(S.px * 1.4, U * 0.035); ctx.lineCap = 'round';
    for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const z = y => at(y)[2] * Math.sqrt(1 - x * x) + 0.16;
      const a = P(x, -0.1, z(-0.1)), b = P(x, -0.36, z(-0.36));
      if (front(a) && front(b)) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    // crista central angulada (lê de lado e de costas)
    const ridge = [0.6, 0.5, 0.36, 0.2].map((y, i) => P(0, y, [-0.1, 0.2, 0.7, 1.02][i]));
    ctx.strokeStyle = shade(col, 0.28); ctx.lineWidth = Math.max(S.px * 1.6, U * 0.05);
    ctx.beginPath(); ctx.moveTo(ridge[0].x, ridge[0].y); for (const q of ridge.slice(1)) ctx.lineTo(q.x, q.y); ctx.stroke();
    return;
  }
  if (id === 'sc_helm') {
    crown([
      { y: 0.22, hw: 1.1, zf: 1.12, zb: 1.1 }, { y: 0.34, hw: 1.14, zf: 1.16, zb: 1.14 }, { y: 0.46, hw: 0.94, zf: 0.98, zb: 0.94 },
      { y: 0.56, hw: 0.62, zf: 0.64, zb: 0.62 }, { y: 0.62, hw: 0.3, zf: 0.32, zb: 0.3 },
    ], col);
    band(0.2, 0.31, 0.12, shade(col, -0.3)); // aro de chapa
    // parafusos gigantes no aro, remendos de ferrugem e um espeto soldado no topo
    for (let i = 0; i < 6; i++) {
      const a = -1.15 + i * 0.46, p = P(Math.sin(a) * 1.04, 0.26, Math.cos(a) * at(0.26)[2] * 1.02);
      if (!front(p)) continue;
      ctx.fillStyle = '#a89a88'; ctx.beginPath(); ctx.arc(p.x, p.y, U * 0.055, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba('#241a12', 0.9); ctx.lineWidth = S.px; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - U * 0.04, p.y); ctx.lineTo(p.x + U * 0.04, p.y); ctx.stroke();
    }
    ctx.fillStyle = rgba('#8a4a22', 0.45);
    for (const [x, y, z, r] of [[-0.5, 0.42, 0.8, 0.12], [0.35, 0.5, 0.6, 0.09], [0.1, 0.36, 0.9, 0.1]]) { const p = P(x, y, z); if (front(p)) { ctx.beginPath(); ctx.ellipse(p.x, p.y, U * r, U * r * 0.7, 0.3, 0, Math.PI * 2); ctx.fill(); } }
    taper(ctx, [P(0, 0.58, 0), P(0.05, 0.85, -0.05), P(0.08, 1.05, -0.08)], U * 0.12, U * 0.015, shade(col, -0.15));
    return;
  }
  // rn_helm: elmo corrompido de bronze com visor em fenda de brasa, chifres curvos e espetos na crista
  crown([
    { y: -0.14, hw: 1.04, zf: 1.08, zb: 1.04 }, { y: 0.2, hw: 1.14, zf: 1.18, zb: 1.14 }, { y: 0.36, hw: 1.1, zf: 1.12, zb: 1.1 },
    { y: 0.48, hw: 0.9, zf: 0.94, zb: 0.9 }, { y: 0.57, hw: 0.6, zf: 0.62, zb: 0.6 }, { y: 0.63, hw: 0.3, zf: 0.32, zb: 0.3 },
  ], col);
  band(0.05, 0.25, 0.1, '#120a08');
  band(0.13, 0.18, 0.12, EMBER);
  for (const sd of [-1, 1]) {
    const hp = [P(sd * 1.0, 0.42, 0), P(sd * 1.38, 0.62, -0.1), P(sd * 1.55, 1.02, -0.15), P(sd * 1.3, 1.45, -0.1)];
    taper(ctx, hp, U * 0.2, U * 0.02, shade(col, -0.25));
    taper(ctx, hp.map(q => ({ x: q.x - sd * U * 0.03, y: q.y - U * 0.02 })), U * 0.07, U * 0.01, shade(col, 0.25)); // brilho do bronze
  }
  for (const [y, z, l] of [[0.6, -0.1, 0.16], [0.5, 0.2, 0.13], [0.36, 0.6, 0.1]]) taper(ctx, [P(0, y, z), P(0, y + l * 3, z - 0.1)], U * 0.07, U * 0.01, shade(col, -0.2));
}

/** Mochilas: Vanguarda (reator com dois exaustores esféricos) e Sucata (dois escapamentos soltando fumaça preta). */
function drawFactionBack(S, id, col, behind) {
  const L3 = S.J.levels[3], R = L3.R, k = bodyK(S), ctx = S.ctx;
  const c0 = add3(L3.c, app(R, [0, -0.02, -(L3.zb + 0.07 * k)]));
  const pj = (x, y, z) => S.pr(add3(c0, app(R, [x * k, y * k, z * k])));
  if (id === 'vg_pack') {
    const corners = [];
    for (const x of [-0.15, 0.15]) for (const y of [-0.17, 0.17]) for (const z of [-0.07, 0.07]) corners.push(pj(x, y, z));
    const hh = hull(corners), cell = pj(0, 0, -0.08);
    paintCloth(S, c => { c.beginPath(); c.moveTo(hh[0].x, hh[0].y); for (const p of hh.slice(1)) c.lineTo(p.x, p.y); c.closePath(); }, behind ? shade(col, -0.15) : col, 'metal', boxOf(hh), {
      seed: 31, after: c => {
        if (behind) return;
        // reator central: núcleo azul-ciano num anel preto, com grade de ventilação abaixo
        c.fillStyle = rgba('#000', 0.45); c.beginPath(); c.arc(cell.x, cell.y - 0.01 * k, 0.034 * k, 0, Math.PI * 2); c.fill();
        glowDot(c, cell.x, cell.y - 0.01 * k, 0.03 * k, ENERGY);
        c.strokeStyle = rgba('#000', 0.5); c.lineWidth = S.px * 1.1;
        for (let i = 0; i < 4; i++) { const y = cell.y + (0.04 + i * 0.016) * k; c.beginPath(); c.moveTo(cell.x - 0.05 * k, y); c.lineTo(cell.x + 0.05 * k, y); c.stroke(); }
      },
    });
    // dois exaustores esféricos nos cantos superiores (esfera metálica com anel de brasa na boca)
    for (const sd of [-1, 1]) {
      const e = pj(sd * 0.1, 0.2, -0.01), r = 0.052 * k;
      const g = ctx.createRadialGradient(e.x - r * 0.35, e.y - r * 0.4, r * 0.1, e.x, e.y, r);
      g.addColorStop(0, shade(col, 0.45)); g.addColorStop(0.55, behind ? shade(col, -0.2) : col); g.addColorStop(1, shade(col, -0.6));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba('#181412', 0.95); ctx.lineWidth = Math.max(S.px * 2, 0.004); ctx.stroke();
      ctx.fillStyle = '#0c0a0a'; ctx.beginPath(); ctx.ellipse(e.x, e.y - r * 0.55, r * 0.5, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      if (!behind) glowDot(ctx, e.x, e.y - r * 0.55, r * 0.42, EMBER);
    }
    return;
  }
  // sc_exhaust: dois canos de escape enferrujados, em leque, com fumaça preta saindo das bocas
  const dark = behind ? shade(col, -0.25) : col;
  for (const sd of [-1, 1]) {
    const b = pj(sd * 0.07, -0.12, 0), m = pj(sd * 0.1, 0.06, -0.03), t = pj(sd * 0.13, 0.24, -0.03);
    taper(ctx, [b, m, t], 0.042 * k, 0.034 * k, dark);
    taper(ctx, [b, m, t].map(q => ({ x: q.x - 0.01 * k, y: q.y })), 0.012 * k, 0.01 * k, shade(dark, 0.3));
    ctx.fillStyle = '#0c0a0a'; ctx.beginPath(); ctx.ellipse(t.x, t.y, 0.019 * k, 0.009 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba('#241a12', 0.9); ctx.lineWidth = S.px * 1.5; ctx.beginPath(); ctx.ellipse(m.x, m.y, 0.02 * k, 0.007 * k, 0, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 5; i++) { // fumaça: bolhas crescentes e translúcidas subindo e abrindo (determinística)
      const q = i / 4;
      ctx.fillStyle = rgba('#14110f', 0.62 - q * 0.45);
      ctx.beginPath(); ctx.arc(t.x + sd * (0.012 + q * 0.03) * k + Math.sin(i * 2.1 + sd) * 0.008 * k, t.y - (0.03 + q * 0.12) * k, (0.016 + q * 0.03) * k, 0, Math.PI * 2); ctx.fill();
    }
  }
  const base = pj(0, -0.1, 0.02), bw = 0.12 * k; // chapa de apoio dos escapes
  ctx.fillStyle = dark; ctx.fillRect(base.x - bw / 2, base.y - 0.03 * k, bw, 0.06 * k); ctx.strokeStyle = rgba('#241a12', 0.9); ctx.lineWidth = S.px * 1.4; ctx.strokeRect(base.x - bw / 2, base.y - 0.03 * k, bw, 0.06 * k);
}

/** Peito: Vanguarda = brasão de espada alada com estrela e crânio + pergaminhos de juramento (lacres de cera vermelha); Sucata = parafusos gigantes; Renegados = runas incandescentes. */
export function drawWarNeck(S, id, col) {
  const fv = Math.cos(S.theta - S.J.yawAt[2]);
  if (fv < 0.2) return;
  const ctx = S.ctx, k = bodyK(S);
  const e3 = levelEdges(S, 3, 0.01), cw = Math.abs(e3.r - e3.l);
  if (id === 'sc_bolts') {
    for (const [lv, u] of [[2, -0.55], [2, 0.55], [4, -0.4], [4, 0.45], [3, 0]]) {
      const p = torsoSurf(S, lv, u, 1, 0.016); if (p.vis < 0.15) continue;
      const r = 0.017 * k;
      ctx.fillStyle = rgba('#3a2a1c', 0.4); ctx.fillRect(p.x - r * 0.35, p.y + r * 0.6, r * 0.7, r * 2.6); // pinga de ferrugem
      const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.1, p.x, p.y, r);
      g.addColorStop(0, '#d6c8b4'); g.addColorStop(0.6, col); g.addColorStop(1, '#3a3028');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba('#181412', 0.95); ctx.lineWidth = Math.max(S.px * 1.4, 0.0022); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - r * 0.65, p.y); ctx.lineTo(p.x + r * 0.65, p.y); ctx.moveTo(p.x, p.y - r * 0.65); ctx.lineTo(p.x, p.y + r * 0.65); ctx.stroke();
    }
    return;
  }
  if (id === 'rn_runes') {
    const glyphs = [[[0, 0], [0.5, 0.3], [0, 0.6], [0.5, 1]], [[0.5, 0], [0, 0.4], [0.5, 0.6], [0, 1]], [[0, 0], [0, 1], [0.5, 0.5]], [[0.25, 0], [0.25, 1], [0, 0.5], [0.5, 0.5]], [[0, 0.1], [0.5, 0.1], [0.25, 0.55], [0.25, 1]]];
    let i = 0;
    for (const [lv, u] of [[2, 0], [3, -0.35], [3, 0.35], [4, 0], [5, 0]]) {
      const p = torsoSurf(S, lv, u, 1, 0.016); if (p.vis < 0.15) { i++; continue; }
      const gl = glyphs[(i++ + (S.r.seed | 0)) % glyphs.length], sz = 0.034 * k;
      neonStroke(S, ctx, col || EMBER, Math.max(S.px * 1.2, 0.0024), () => {
        ctx.beginPath();
        gl.forEach(([x, y], j) => { const X = p.x + (x - 0.25) * sz * p.vis, Y = p.y + (y - 0.5) * sz * 1.4; if (j) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
      });
    }
    return;
  }
  // vg_emblem: brasão em escala do peito (espada alada, crânio e estrela) e três pergaminhos presos por lacres de cera
  const c = torsoSurfLerp(S, 2, 3, 0.55, 0, 1, 0.016), s = cw * 0.2;
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(Math.min(1, fv), 1);
  const gold = col || '#c9a24a', lw = Math.max(S.px * 1.4, 0.0022);
  ctx.lineJoin = 'round'; ctx.strokeStyle = rgba('#181412', 0.95); ctx.lineWidth = lw;
  for (const sd of [-1, 1]) { // asas de penas
    const pts = [[0.15, -0.1], [0.5, -0.55], [1.05, -0.72], [1.15, -0.45], [0.9, -0.36], [1.0, -0.12], [0.74, -0.02], [0.78, 0.2], [0.5, 0.14], [0.15, 0.2]];
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(sd * x * s, y * s) : ctx.moveTo(sd * x * s, y * s))); ctx.closePath();
    const g = ctx.createLinearGradient(0, -0.7 * s, 0, 0.2 * s); g.addColorStop(0, shade(gold, 0.35)); g.addColorStop(1, shade(gold, -0.25));
    ctx.fillStyle = g; ctx.fill(); ctx.stroke();
    ctx.beginPath(); for (const [x1, y1, x2, y2] of [[0.3, -0.25, 0.95, -0.5], [0.3, -0.12, 0.88, -0.22], [0.3, 0, 0.72, 0.08]]) { ctx.moveTo(sd * x1 * s, y1 * s); ctx.lineTo(sd * x2 * s, y2 * s); } ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-0.07 * s, -0.3 * s); ctx.lineTo(0.07 * s, -0.3 * s); ctx.lineTo(0.06 * s, 0.85 * s); ctx.lineTo(0, 1.05 * s); ctx.lineTo(-0.06 * s, 0.85 * s); ctx.closePath(); // lâmina da espada
  ctx.fillStyle = '#d8dde4'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = shade(gold, -0.1); ctx.fillRect(-0.3 * s, -0.38 * s, 0.6 * s, 0.09 * s); ctx.strokeRect(-0.3 * s, -0.38 * s, 0.6 * s, 0.09 * s); // guarda
  ctx.beginPath(); ctx.arc(0, -0.62 * s, 0.2 * s, 0, Math.PI * 2); ctx.fillStyle = '#e8e0c8'; ctx.fill(); ctx.stroke(); // crânio
  ctx.fillStyle = '#14100e'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 0.075 * s, -0.64 * s, 0.045 * s, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillRect(-0.02 * s, -0.58 * s, 0.04 * s, 0.05 * s);
  ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.07 * s : 0.17 * s, a = -Math.PI / 2 + i * Math.PI / 5; const X = Math.cos(a) * r, Y = -1.08 * s + Math.sin(a) * r; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); } ctx.closePath(); // estrela
  ctx.fillStyle = shade(gold, 0.2); ctx.fill(); ctx.stroke();
  ctx.restore();
  // pergaminhos de juramento: tiras de pergaminho com lacre de cera vermelha no topo, caindo do peitoral
  for (const [lv, u, len] of [[4, -0.62, 0.15], [4, 0.6, 0.17], [5, 0.05, 0.12]]) {
    const p = torsoSurf(S, lv, u, 1, 0.02); if (p.vis < 0.2) continue;
    const w = 0.03 * k * p.vis, L = len * k;
    ctx.fillStyle = '#e8dcc0'; ctx.fillRect(p.x - w / 2, p.y, w, L); ctx.strokeStyle = rgba('#6a5a3a', 0.9); ctx.lineWidth = lw; ctx.strokeRect(p.x - w / 2, p.y, w, L);
    ctx.strokeStyle = rgba('#6a5a3a', 0.55); for (let i = 0; i < 4; i++) { const y = p.y + L * (0.3 + i * 0.16); ctx.beginPath(); ctx.moveTo(p.x - w * 0.35, y); ctx.lineTo(p.x + w * 0.35, y); ctx.stroke(); }
    ctx.fillStyle = '#a01818'; ctx.beginPath(); ctx.arc(p.x, p.y + 0.004 * k, 0.014 * k, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = rgba('#4a0a0a', 0.95); ctx.stroke();
    ctx.fillStyle = rgba('#ffd0c0', 0.6); ctx.beginPath(); ctx.arc(p.x - 0.004 * k, p.y, 0.004 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a01818'; ctx.fillRect(p.x - 0.003 * k, p.y + 0.014 * k, 0.006 * k, 0.03 * k); // fita de cera
  }
}

/** Armas de fogo das facções (gear.js, ramo 'gun'): rifle industrial pesado, rifle de bastão energético e arma de engrenagens expostas. */
function drawFactionGun(S, type, g) {
  const { P, flatFill, L, w, col } = g, ctx = S.ctx;
  const body = col || '#5a626e', dark = shade(body, -0.4);
  if (type === 'rifle_industrial') {
    flatFill([P(-L * 0.24, -w * 1.8), P(L * 0.1, -w * 1.4), P(L * 0.1, w * 2.8), P(-L * 0.24, w * 2.5)], dark); // coronha larga
    flatFill([P(0, -w * 2.2), P(L * 0.62, -w * 2.1), P(L * 0.62, w * 2.0), P(0, w * 2.1)], body); // receptor
    flatFill([P(L * 0.6, -w * 1.6), P(L * 0.94, -w * 1.5), P(L * 0.94, w * 1.5), P(L * 0.6, w * 1.6)], shade(body, -0.15)); // cano largo
    ctx.strokeStyle = rgba('#000', 0.45); ctx.lineWidth = S.px; for (let i = 0; i < 5; i++) { const a = P(L * (0.64 + i * 0.055), -w * 1.5), b = P(L * (0.64 + i * 0.055), w * 1.5); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } // aletas de resfriamento
    flatFill([P(L * 0.94, -w * 2.2), P(L, -w * 2.0), P(L, w * 2.0), P(L * 0.94, w * 2.2)], '#1a1a1c'); // freio de boca
    flatFill([P(L * 0.3, w * 2.0), P(L * 0.46, w * 2.0), P(L * 0.46, w * 4.2), P(L * 0.3, w * 4.2)], '#1a1a1c'); // carregador
    flatFill([P(L * 0.12, -w * 3.4), P(L * 0.4, -w * 3.4), P(L * 0.4, -w * 2.2), P(L * 0.12, -w * 2.2)], dark); // mira
    const l = P(L * 0.16, -w * 2.8); glowDot(ctx, l.x, l.y, Math.max(w * 1.2, 0.006), EMBER);
    return;
  }
  if (type === 'baston_energia') {
    flatFill([P(-L * 0.2, -w * 1.2), P(L * 0.12, -w * 1.0), P(L * 0.12, w * 2.2), P(-L * 0.2, w * 2.0)], '#15171b');
    flatFill([P(0, -w * 1.3), P(L * 0.42, -w * 1.2), P(L * 0.42, w * 1.1), P(0, w * 1.2)], body);
    for (const sd of [-1, 1]) flatFill([P(L * 0.4, sd * w * 0.9 - w * 0.25), P(L * 0.98, sd * w * 0.7 - w * 0.2), P(L * 0.98, sd * w * 0.7 + w * 0.2), P(L * 0.4, sd * w * 0.9 + w * 0.25)], '#1c1f24'); // dois trilhos
    for (const t of [0.5, 0.65, 0.8]) { const a = P(L * t, -w * 1.1), b = P(L * t, w * 1.1); neonStroke(S, ctx, NEON, Math.max(S.px * 1.2, w * 0.45), () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }); } // bobinas verdes
    const tip = P(L * 1.0, 0); glowDot(ctx, tip.x, tip.y, Math.max(w * 2.2, 0.012), NEON);
    return;
  }
  // arma_engrenagem: corpo grosso de chapas, duas engrenagens expostas, cano de escape e boca larga
  flatFill([P(-L * 0.22, -w * 1.6), P(L * 0.1, -w * 1.4), P(L * 0.1, w * 2.6), P(-L * 0.22, w * 2.4)], dark);
  flatFill([P(0, -w * 2.5), P(L * 0.7, -w * 2.4), P(L * 0.7, w * 2.3), P(0, w * 2.5)], body);
  flatFill([P(L * 0.7, -w * 1.8), P(L * 0.98, -w * 1.6), P(L * 0.98, w * 1.6), P(L * 0.7, w * 1.8)], '#2a2420');
  const gear = (a, b, r, teeth, color) => {
    const c = P(a, b); ctx.fillStyle = color; ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) { const an = i / (teeth * 2) * Math.PI * 2, rr = i % 2 ? r : r * 1.28; const X = c.x + Math.cos(an) * rr, Y = c.y + Math.sin(an) * rr; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = rgba('#181412', 0.95); ctx.lineWidth = Math.max(S.px * 1.2, 0.002); ctx.stroke();
    ctx.fillStyle = '#14100e'; ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.38, 0, Math.PI * 2); ctx.fill();
  };
  gear(L * 0.3, -w * 0.1, w * 1.55, 8, '#9a8a74'); gear(L * 0.5, w * 0.7, w * 1.0, 6, '#7a6a58');
  flatFill([P(L * 0.12, -w * 2.5), P(L * 0.2, -w * 2.5), P(L * 0.2, -w * 5.2), P(L * 0.12, -w * 5.2)], '#3a3028'); // escape
  const sp = P(L * 0.16, -w * 6); ctx.fillStyle = rgba('#14110f', 0.5); ctx.beginPath(); ctx.arc(sp.x, sp.y, w * 1.6, 0, Math.PI * 2); ctx.fill();
}

/**
 * Armas corpo a corpo das facções (gear.js weaponShape desvia para cá): espada-serra mecânica, martelo energético,
 * cutelo de sucata e lâmina de chamas arcanas. g = { P, flatFill, L, w, col, hilt }.
 */
export function drawWarMelee(S, type, g) {
  const { P, flatFill, L, w, col } = g, ctx = S.ctx;
  const hilt = g.hilt ?? Math.min(L * 0.24, 0.08);
  const metal = col || '#b9c0c9';
  if (type === 'espada_serra') {
    flatFill([P(-0.014, -w * 0.7), P(hilt, -w * 0.7), P(hilt, w * 0.7), P(-0.014, w * 0.7)], '#1c1c22'); // cabo
    flatFill([P(hilt - 0.006, -w * 2.6), P(hilt + L * 0.12, -w * 2.6), P(hilt + L * 0.12, w * 2.6), P(hilt - 0.006, w * 2.6)], shade(metal, -0.45)); // carcaça do motor
    const v1 = P(hilt + L * 0.03, -w * 1.2), v2 = P(hilt + L * 0.1, -w * 1.2); neonStroke(S, ctx, EMBER, Math.max(S.px, w * 0.4), () => { ctx.beginPath(); ctx.moveTo(v1.x, v1.y); ctx.lineTo(v2.x, v2.y); }); // respiro quente
    const x0 = hilt + L * 0.12, teeth = 10, step = (L - x0) / teeth, pts = [P(x0, -w * 1.5)];
    pts.push(P(L - step * 0.5, -w * 1.5), P(L, 0)); // dorso reto até a ponta
    for (let i = teeth; i > 0; i--) { const xa = x0 + step * i; pts.push(P(xa - step * 0.5, w * 2.8), P(xa - step, w * 1.5)); } // dentes de serra
    flatFill(pts, metal);
    const a = P(x0 + 0.004, -w * 0.4), b = P(L * 0.94, -w * 0.4); ctx.strokeStyle = rgba('#ffffff', 0.5); ctx.lineWidth = S.px; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    return;
  }
  if (type === 'martelo_energia') {
    flatFill([P(-L * 0.18, -w * 0.7), P(L * 0.86, -w * 0.7), P(L * 0.86, w * 0.7), P(-L * 0.18, w * 0.7)], '#2a2d33'); // cabo
    flatFill([P(L * 0.74, -w * 4.2), P(L, -w * 4.2), P(L, w * 4.2), P(L * 0.74, w * 4.2)], metal); // cabeça
    flatFill([P(L * 0.72, -w * 4.8), P(L * 0.78, -w * 4.8), P(L * 0.78, w * 4.8), P(L * 0.72, w * 4.8)], shade(metal, 0.2));
    flatFill([P(L * 0.97, -w * 4.8), P(L * 1.03, -w * 4.8), P(L * 1.03, w * 4.8), P(L * 0.97, w * 4.8)], shade(metal, 0.2));
    const c = P(L * 0.87, 0); glowDot(ctx, c.x, c.y, Math.max(w * 3.6, 0.02), ENERGY); // núcleo de energia
    return;
  }
  if (type === 'cutelo_sucata') {
    flatFill([P(-0.014, -w * 0.8), P(hilt, -w * 0.8), P(hilt, w * 0.8), P(-0.014, w * 0.8)], '#2a2018');
    flatFill([P(hilt - 0.004, -w * 3), P(hilt + 0.01, -w * 3), P(hilt + 0.01, w * 3), P(hilt - 0.004, w * 3)], '#5a4a3a'); // guarda de chapa
    flatFill([P(hilt + 0.01, -w * 1.6), P(L * 0.55, -w * 3.4), P(L * 0.62, -w * 2.8), P(L * 0.72, -w * 3.8), P(L, -w * 2.6), P(L * 1.02, w * 2.6), P(L * 0.8, w * 3.8), P(L * 0.7, w * 3.0), P(L * 0.55, w * 4.0), P(hilt + 0.01, w * 1.6)], metal); // lâmina de chapa
    ctx.fillStyle = '#4a3a2c'; for (const t of [0.35, 0.55, 0.78]) { const q = P(L * t, 0); ctx.beginPath(); ctx.arc(q.x, q.y, w * 0.7, 0, Math.PI * 2); ctx.fill(); } // rebites
    ctx.fillStyle = rgba('#8a4a22', 0.5); for (const t of [0.45, 0.7]) { const q = P(L * t, w * 1.8); ctx.beginPath(); ctx.ellipse(q.x, q.y, w * 1.6, w * 1.0, 0.4, 0, Math.PI * 2); ctx.fill(); } // ferrugem
    return;
  }
  // lamina_arcana: lâmina de bronze escuro com fio incandescente e línguas de chama arcana subindo
  flatFill([P(-0.014, -w * 0.7), P(hilt, -w * 0.7), P(hilt, w * 0.7), P(-0.014, w * 0.7)], '#2a1a12');
  flatFill([P(hilt - 0.006, -w * 2.8), P(hilt + 0.008, -w * 2.8), P(hilt + 0.008, w * 2.8), P(hilt - 0.006, w * 2.8)], '#8a5a2b');
  flatFill([P(hilt + 0.008, -w * 1.1), P(L * 0.62, -w * 1.2), P(L, 0), P(L * 0.62, w * 1.2), P(hilt + 0.008, w * 1.1)], metal);
  const e0 = P(hilt + 0.01, 0), e1 = P(L * 0.97, 0); neonStroke(S, ctx, EMBER, Math.max(S.px * 1.2, w * 0.5), () => { ctx.beginPath(); ctx.moveTo(e0.x, e0.y); ctx.lineTo(e1.x, e1.y); });
  for (let i = 0; i < 7; i++) { // chamas arcanas (violeta e brasa) ao longo da lâmina
    const t = 0.16 + i * 0.12, b = P(L * t, 0), up = P(L * (t - 0.05), -w * (5 + (i % 3) * 2.4));
    const col2 = i % 2 ? '#c05aff' : EMBER, g2 = ctx.createRadialGradient(b.x, b.y, 0, up.x, up.y, Math.hypot(up.x - b.x, up.y - b.y) + w);
    g2.addColorStop(0, rgba('#ffffff', 0.9)); g2.addColorStop(0.35, rgba(col2, 0.85)); g2.addColorStop(1, rgba(col2, 0));
    ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(b.x - w, b.y); ctx.quadraticCurveTo(b.x, (b.y + up.y) / 2, up.x, up.y); ctx.quadraticCurveTo((b.x + up.x) / 2 + w * 2, (b.y + up.y) / 2, b.x + w * 1.4, b.y); ctx.closePath(); ctx.fill();
  }
}
