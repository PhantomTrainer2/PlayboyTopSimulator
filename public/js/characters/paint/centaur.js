// V8 P-BODY (4.1b): centauro — corpo equino completo (peito/cernelha, barril, garupa), 4 patas articuladas (cotovelo/joelho ou
// curvilhão, boleto, casco) com marcha de 4 tempos dirigida pela fase da animação de andar/correr, cauda volumosa em mechas com
// movimento e crina. O humano vira só o torso acima da cintura (painter.js corta o tronco em `centaurCut`).
// Tudo em 3D no espaço do quadril (P0 + J.Rp): y para cima, z para a frente, x = esquerda do personagem. Puro Canvas2D (worker).
import { app, add3, sub3 } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, tubePath, outline, roundedPoly } from './util.js';
import { paintCloth, boxOf } from './clothes.js';
import { paintTube, hull } from './body.js';

// Medidas do corpo equino (unidades do corpo; relativas ao quadril P0). Seções do barril: [z, meia-largura, topo, fundo].
export const HB = {
  secs: [[0.08, 0.062, 0.058, -0.102], [0.04, 0.080, 0.074, -0.142], [-0.09, 0.086, 0.064, -0.152], [-0.215, 0.082, 0.062, -0.126], [-0.34, 0.088, 0.074, -0.106], [-0.44, 0.072, 0.05, -0.078], [-0.49, 0.038, 0.032, -0.054]],
  cut: 0.07, // altura (acima do quadril) onde o torso humano é cortado: o corpo equino sobe até aqui
  zOff: 0.23, // o quadril humano avança 0,23 para o corpo ficar centrado no quadro (a cauda não corta)
  fore: { x: 0.066, z: 0.02, elbow: -0.085, a: 0.205, b: 0.185 }, // elbow = altura do cotovelo (relativa a P0)
  hind: { x: 0.074, z: -0.365, hip: -0.012, a: 0.205, b: 0.185, thigh: 0.13 },
  pastern: 0.062, fetlock: 0.056,
};

// ---------------------------------------------------------------- marcha (função pura: testável sem desenhar)
// Ordem das patas: 0 = dianteira esquerda (FL), 1 = dianteira direita (FR), 2 = traseira esquerda (HL), 3 = traseira direita (HR).
// off = atraso de fase de cada pata no ciclo; beta = fração do ciclo com o casco no chão; A = meio curso; lift = altura do casco no ar.
export const GAITS = {
  walk: { beta: 0.72, A: 0.085, lift: 0.05, off: [0.75, 0.25, 0, 0.5] }, // passo: 4 tempos laterais (HL, FL, HR, FR) espaçados de 1/4
  gallop: { beta: 0.4, A: 0.16, lift: 0.1, off: [0.5, 0.32, 0, 0.82] }, // galope: 4 batidas desiguais (HL, HR, FL, FR)
};
/** Marcha de cada animação do rig: 'walk' e 'run' guiam as patas; as demais deixam o cavalo parado. */
export function gaitOf(name) {
  name = String(name || '');
  if (/^run/.test(name)) return GAITS.gallop; // run, run_brute, run_swagger...
  if (/^drunk$/.test(name)) return { ...GAITS.walk, A: 0.075 };
  if (/^(sneak|crouch_walk)/.test(name)) return { ...GAITS.walk, A: 0.06, lift: 0.032 };
  if (/^walk/.test(name)) return GAITS.walk; // walk, walk_tired, walk_cool...
  return null;
}
/** Deslocamento do casco da pata i no instante t (0..1 do ciclo): { dz (para a frente +), dy (altura), stance (no chão?) }. */
export function hoofAt(g, i, t) {
  if (!g) return { dz: 0, dy: 0, stance: true };
  const u = (((t + g.off[i]) % 1) + 1) % 1;
  if (u < g.beta) return { dz: g.A * (1 - 2 * u / g.beta), dy: 0, stance: true }; // apoio: o casco anda para trás em relação ao corpo
  const s = (u - g.beta) / (1 - g.beta), e = s * s * (3 - 2 * s);
  return { dz: g.A * (-1 + 2 * e), dy: g.lift * Math.pow(Math.sin(Math.PI * s), 0.8), stance: false };
}

// ---------------------------------------------------------------- geometria 3D do cavalo (uma vez por quadro)
const ik2d = (h, f, a, b, bend) => { // IK de 2 ossos no plano (z, y); bend > 0: a junta aponta para a frente
  let dz = f[0] - h[0], dy = f[1] - h[1];
  let d = Math.hypot(dz, dy) || 1e-6;
  d = clamp(d, Math.abs(a - b) + 1e-4, (a + b) * 0.9995);
  const uz = dz / (Math.hypot(dz, dy) || 1), uy = dy / (Math.hypot(dz, dy) || 1);
  const al = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  let pz = -uy, py = uz;
  if ((pz > 0) !== (bend > 0)) { pz = -pz; py = -py; }
  const kz = h[0] + uz * a * Math.cos(al) + pz * a * Math.sin(al), ky = h[1] + uy * a * Math.cos(al) + py * a * Math.sin(al);
  // pé alcançado de verdade (se o alvo estava longe demais, fica no máximo da perna)
  return { k: [kz, ky], f: [h[0] + uz * d, h[1] + uy * d] };
};

function horseRig(S) {
  if (S._hr) return S._hr;
  const { J, D } = S;
  const R = J.Rp, O = J.P0;
  // espaço do quadril → mundo: x/z giram com a pelve, mas y continua vertical (o chão não inclina com o balanço da pelve)
  const W = (x, y, z) => { const h = app(R, [x, 0, z]); return [O[0] + h[0], O[1] + y + h[1] * 0, O[2] + h[2]]; };
  const g = gaitOf(S.animName);
  const t = S.animT || 0;
  const ground = (S.pose.lift || 0) - O[1]; // altura do chão no espaço do quadril (y vertical)
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const fore = i < 2, side = i % 2 === 0 ? 1 : -1; // 0/2 = esquerda (+x)
    const P = fore ? HB.fore : HB.hind;
    const h = hoofAt(g, i, t);
    const fz = P.z + h.dz, fy = ground + HB.fetlock + h.dy;
    const x = side * P.x;
    let pts, K;
    if (fore) {
      const E = [P.z - 0.005, P.elbow];
      const r = ik2d(E, [fz, fy], P.a, P.b, +1);
      K = r.k;
      pts = { top: [x, P.elbow + 0.07, P.z - 0.02], E: [x, E[1], E[0]], K: [x, K[1], K[0]], F: [x, r.f[1], r.f[0]] };
    } else {
      // coxa (quadril → soldra) gira com o curso do casco; depois 2 ossos (gaskin → curvilhão → boleto) com o curvilhão para trás
      const Hh = [P.z, P.hip];
      const ang = 0.38 + 2.0 * (fz - P.z);
      const St = [Hh[0] + Math.sin(ang) * P.thigh, Hh[1] - Math.cos(ang) * P.thigh];
      const r = ik2d(St, [fz, fy], P.a, P.b, -1);
      K = r.k;
      pts = { top: [x, Hh[1] + 0.04, Hh[0] - 0.01], E: [x, St[1], St[0]], K: [x, K[1], K[0]], F: [x, r.f[1], r.f[0]], H: [x, Hh[1], Hh[0]] };
    }
    // casco: a quartela segue o canhão girada para a frente (assentada no chão em pé)
    const cz = pts.F[2] - pts.K[2], cy = pts.F[1] - pts.K[1], cl = Math.hypot(cz, cy) || 1;
    const ph = 0.45, ux = cz / cl, uy = cy / cl;
    const hz = pts.F[2] + (ux * Math.cos(ph) - uy * Math.sin(ph)) * HB.pastern, hy = pts.F[1] + (ux * Math.sin(ph) + uy * Math.cos(ph)) * HB.pastern;
    pts.hoof = [x, hy, hz];
    const w3 = {};
    for (const k of Object.keys(pts)) w3[k] = W(...pts[k]);
    legs.push({ i, fore, side, w: w3, stance: h.stance });
  }
  // barril: anéis elípticos por seção (a silhueta é o casco convexo de todos — topo/barriga quase convexos)
  const ring = [];
  for (const [z, hw, top, bot] of HB.secs) {
    const cy = (top + bot) / 2, ry = (top - bot) / 2;
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; ring.push(W(Math.cos(a) * hw, cy + Math.sin(a) * ry, z)); }
  }
  const topAt = z => { const s = HB.secs; for (let i = 0; i < s.length - 1; i++) if (z <= s[i][0] && z >= s[i + 1][0]) { const u = (s[i][0] - z) / (s[i][0] - s[i + 1][0]); return lerp(s[i][2], s[i + 1][2], u); } return s[s.length - 1][2]; };
  const cen = W(0, -0.04, -0.25);
  const R2 = {
    W, ring, legs, cen, topAt, g, t, ground,
    moving: !!g, speed: S.animName === 'run' ? 1 : g ? 0.35 : 0,
    xbb: [W(0, 0, 0.12), W(0, -0.1, -0.6), W(0.1, 0.06, -0.3), W(-0.1, 0.06, -0.3), ...legs.map(l => l.w.hoof), W(0, -0.4, -0.72)],
  };
  S._hr = R2;
  S.xbb = R2.xbb;
  return R2;
}

// ---------------------------------------------------------------- cortes e juntas com o torso humano (painter.js)
/** Corte do torso humano na cintura: o tronco/roupa só aparece acima da linha do dorso do cavalo. null se não for centauro. */
export function centaurCut(S) {
  if (S.r.feat?.legs !== 'horse') return null;
  const { J, pr } = S;
  const Pc = add3(J.P0, app(J.Rp, [0, HB.cut, 0]));
  const c = pr(Pc);
  let u = pr.dir(app(J.Rp, [1, 0, 0]));
  if (Math.hypot(u.x, u.y) < 0.4) u = pr.dir(app(J.Rp, [0, 0, 1]));
  const ul = Math.hypot(u.x, u.y) || 1;
  const ux = u.x / ul, uy = u.y / ul;
  const up = pr.dir(app(J.Rp, [0, 1, 0]));
  let nx = up.x, ny = up.y; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  const B = 3;
  const path = ctx => { ctx.beginPath(); ctx.moveTo(c.x - ux * B, c.y - uy * B); ctx.lineTo(c.x + ux * B, c.y + uy * B); ctx.lineTo(c.x + ux * B + nx * B, c.y + uy * B + ny * B); ctx.lineTo(c.x - ux * B + nx * B, c.y - uy * B + ny * B); ctx.closePath(); };
  return {
    begin(ctx) { ctx.save(); path(ctx); ctx.clip(); },
    // sombra suave do torso sobre o dorso (a junção cintura/cavalo não vira uma régua)
    end(ctx) {
      const g = ctx.createLinearGradient(c.x, c.y, c.x + nx * 0.03, c.y + ny * 0.03);
      g.addColorStop(0, rgba(S.L.skinShadow, 0.34)); g.addColorStop(1, rgba(S.L.skinShadow, 0));
      ctx.save(); ctx.globalCompositeOperation = 'source-atop'; path(ctx); ctx.clip(); ctx.fillStyle = g;
      ctx.fillRect(c.x - 1, c.y - 1, 2, 2); ctx.restore();
      ctx.restore();
    },
  };
}

// ---------------------------------------------------------------- pintura
const coatOf = S => S.r.feat.tailColor || mix(S.r.hair.color || '#6e4a2a', '#7a5233', 0.5);

function paintLeg(S, R, L, coat) {
  const { pr, D } = S, ctx = S.ctx;
  const w = L.w, fore = L.fore;
  const p = k => { const q = pr(w[k]); return { x: q.x, y: q.y, d: q.d }; };
  const sc = 1;
  const upperC = coat, lowerC = shade(coat, -0.22), hoofC = '#2a201a';
  const mid = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), d: lerp(a.d, b.d, t) });
  const top = p('top'), E = p('E'), K = p('K'), F = p('F'), Hf = p('hoof');
  const wd = (pt, l) => ({ x: pt.x, y: pt.y, d: pt.d, l: l * sc, r: l * sc });
  if (fore) {
    // antebraço grosso → joelho (carpo) → canhão fino → boleto → quartela → casco
    const up = [wd(top, 0.040), wd(mid(top, E, 0.6), 0.040), wd(E, 0.037), wd(mid(E, K, 0.5), 0.030), wd(mid(E, K, 0.9), 0.0235), wd(K, 0.0225)];
    paintTube(S, up, upperC, { gloss: 0, k: 0.9, capStart: true, capEnd: false });
    const lo = [wd(K, 0.0205), wd(mid(K, F, 0.25), 0.0145), wd(mid(K, F, 0.8), 0.0135), wd(F, 0.0185), wd(mid(F, Hf, 0.5), 0.0135), wd(Hf, 0.0145)];
    paintTube(S, lo, lowerC, { gloss: 0, k: 0.9, capStart: false, capEnd: false });
    // casco
    const hb = { x: Hf.x, y: Hf.y }, dx = Hf.x - F.x, dy = Hf.y - F.y, hl = Math.hypot(dx, dy) || 1;
    const hf = [wd(mid(F, Hf, 0.55), 0.0155), wd({ x: Hf.x + dx / hl * 0.012, y: Hf.y + dy / hl * 0.012, d: Hf.d }, 0.0195)];
    paintTube(S, hf, hoofC, { gloss: 0.5, k: 0.8, capStart: false, capEnd: true });
    void hb;
  } else {
    const H = p('H');
    // coxa/garupa → soldra → gaskin → curvilhão (junta aguda para trás) → canhão → boleto → quartela → casco
    const up = [wd(H, 0.052), wd(mid(H, E, 0.5), 0.050), wd(E, 0.040), wd(mid(E, K, 0.55), 0.028), wd(K, 0.0245)];
    paintTube(S, up, upperC, { gloss: 0, k: 0.9, capStart: true, capEnd: false });
    const lo = [wd(K, 0.021), wd(mid(K, F, 0.3), 0.0155), wd(mid(K, F, 0.8), 0.0142), wd(F, 0.0195), wd(mid(F, Hf, 0.5), 0.0142), wd(Hf, 0.015)];
    paintTube(S, lo, lowerC, { gloss: 0, k: 0.9, capStart: false, capEnd: false });
    const dx = Hf.x - F.x, dy = Hf.y - F.y, hl = Math.hypot(dx, dy) || 1;
    const hf = [wd(mid(F, Hf, 0.55), 0.016), wd({ x: Hf.x + dx / hl * 0.012, y: Hf.y + dy / hl * 0.012, d: Hf.d }, 0.02)];
    paintTube(S, hf, hoofC, { gloss: 0.5, k: 0.8, capStart: false, capEnd: true });
  }
  // marca do joelho/curvilhão: luz curta no ponto da junta
  if (S.detail > 0) {
    ctx.fillStyle = rgba('#ffffff', 0.12); ctx.beginPath(); ctx.arc(K.x - 0.003, K.y - 0.004, fore ? 0.009 : 0.008, 0, Math.PI * 2); ctx.fill();
  }
  void D; void E;
}

function paintBarrel(S, R, coat) {
  const { pr } = S, ctx = S.ctx;
  const pts = hull(R.ring.map(p => pr(p)));
  const build = c => { c.beginPath(); roundedPoly(c, pts, true); };
  const box = boxOf(pts);
  paintCloth(S, build, coat, 'fur', box, { seed: 71, k: 0.9, inner: 0.5, after: c => {
    if (S.detail < 1) return;
    // volume: luz nos ombros e na garupa, sombra na barriga e entre as patas
    const W = R.W;
    const spot = (z, y, rx, ry, a, col) => { const q = pr(W(0, y, z)); const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, Math.max(rx, ry)); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0)); c.save(); c.translate(q.x, q.y); c.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); c.translate(-q.x, -q.y); c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, Math.max(rx, ry), 0, Math.PI * 2); c.fill(); c.restore(); };
    const sinT = Math.abs(S.pr.sin), cosT = Math.abs(S.pr.cos);
    spot(0.02, 0.0, 0.09 * sinT + 0.05, 0.07, 0.22, S.L.light); // ombro
    spot(-0.40, 0.01, 0.09 * sinT + 0.05, 0.07, 0.2, S.L.light); // garupa
    spot(-0.2, -0.13, 0.22 * sinT + 0.07, 0.04, 0.3, deepen(coat, 0.7)); // barriga
    void cosT;
  } });
  // contorno da silhueta (o acabamento do painter faz o externo; aqui o interno da peça)
}

function strand(S, R, i, n, hairC) {
  const { pr } = S, ctx = S.ctx;
  const W = R.W;
  const k = (i - (n - 1) / 2) / ((n - 1) / 2 || 1); // -1..1 espalha as mechas
  const root = [k * 0.022, 0.058 - Math.abs(k) * 0.012, -0.47];
  const len = 0.27 - Math.abs(k) * 0.05 + 0.02 * Math.sin(i * 1.7);
  const run = clamp(R.speed, 0, 1);
  const sw = (S.hairSwing || 0);
  const pts = [], N = 6;
  for (let j = 0; j < N; j++) {
    const u = j / (N - 1);
    // cauda: sobe da garupa, cai e, correndo, é puxada para trás pelo vento (+ balanço lateral defasado ao longo da mecha)
    const lag = R.t * Math.PI * 2 * (R.moving ? 1 : 0) - u * 1.4 - i * 0.5;
    const swayX = k * 0.03 * u + (R.moving ? 0.035 * Math.sin(lag) * u * (0.5 + 0.5 * run) : 0) + sw * 0.05 * u + 0.012 * Math.sin(R.t * 6.283 * 0 + i + u * 2) * 0;
    const fall = lerp(1, 0.35, run); // 1 = cai reto; 0 = flutua para trás
    const vr = 0.8 + 0.4 * ((i * 37 % 11) / 10); // cada mecha tem um comprimento/arqueio próprio (a cauda abre em leque)
    const back = u * len * lerp(0.28, 0.92, run) * vr + Math.sin(u * Math.PI) * 0.03 * (k + 0.2 * Math.sin(i * 2.3)) * (0.4 + run);
    const y = root[1] + 0.025 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * (0.5 + run) - u * len * fall * 0.98;
    pts.push(pr(W(root[0] + swayX, y, root[2] - back)));
  }
  const wMax = 0.027 - Math.abs(k) * 0.005;
  const tp = pts.map((p, j) => { const u = j / (N - 1); const w = wMax * (j === 0 ? 0.7 : lerp(1, 0.18, Math.pow(u, 1.4))) * (1 + 0.25 * Math.sin(u * 3 + i)); return { x: p.x, y: p.y, d: p.d, l: w, r: w }; });
  const col = shade(hairC, -0.08 * (i % 3) + 0.04);
  paintTube(S, tp, col, { gloss: 0.4, k: 0.8, capStart: false, capEnd: true, line: 1 });
  if (S.detail > 1) { // fios claros ao longo da mecha
    ctx.strokeStyle = rgba(mix(col, '#ffffff', 0.35), 0.5); ctx.lineWidth = S.px * 1.1; ctx.beginPath();
    for (let j = 1; j < pts.length; j++) { const o = tp[j].l * 0.35; if (j === 1) ctx.moveTo(pts[j].x - o, pts[j].y); else ctx.lineTo(pts[j].x - o, pts[j].y); }
    ctx.stroke();
  }
  return pts[pts.length - 1].d;
}

/** Crina (X9, 4.1b): mechas finas e irregulares só na cernelha — da cintura humana até ~38% do dorso, afinando até sumir (sem borda reta) — na cor do cabelo
 *  misturada ao pelo (~45%, como a cauda). Raízes na linha do dorso (topAt; mesmas juntas do barril, giram com a pelve); as mechas deitam pelo lado esquerdo e, andando/correndo,
 *  balançam e são puxadas para trás. Largura, espaçamento, comprimento e tom variam por ruído determinístico do índice (nada de listras paralelas). */
function maneStrands(S, R, maneC) {
  const { pr } = S, W = R.W, ctx = S.ctx;
  const hs = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const zA = -0.03, zB = -0.42, span = 0.38; // fração do dorso coberta
  const run = clamp(R.speed, 0, 1), sw = S.hairSwing || 0;
  const tones = [shade(maneC, -0.14), maneC, shade(maneC, 0.1)];
  let u = 0.02, i = 0;
  while (u < 0.97 && i < 24) {
    const taper = 1 - Math.pow(Math.min(1, u), 2.2); // some no fim da faixa
    const z = lerp(zA, zB, u * span), top = R.topAt(z);
    const len = (0.032 + 0.05 * hs(i, 1)) * taper + 0.006;
    const w0 = (0.005 + 0.006 * hs(i, 2)) * (0.5 + 0.5 * taper);
    const lag = R.t * Math.PI * 2 * (R.moving ? 1 : 0) - u * 1.4 - i * 0.7;
    const swx = (R.moving ? 0.01 * Math.sin(lag) : 0) + sw * 0.03;
    const bz = -(0.006 + 0.04 * run) * (0.6 + 0.4 * hs(i, 3)) - (R.moving ? 0.008 * Math.sin(lag + 1) : 0);
    const off = (hs(i, 4) - 0.5) * 0.012; // a raiz não fica sempre na mesma linha
    const P = [];
    for (let j = 0; j < 4; j++) {
      const t = j / 3;
      P.push(pr(W((0.035 + 0.02 * hs(i, 5)) * Math.pow(t, 1.2) + swx * t + off * (1 - t), top + 0.004 * Math.sin(Math.PI * Math.min(1, t * 1.4)) - t * len * 0.9, z + bz * t)));
    }
    // tira afilada: polígono com a largura caindo de w0 a ~0 na ponta
    const L = [], Rr = [];
    for (let j = 0; j < 4; j++) {
      const a = P[Math.max(0, j - 1)], b = P[Math.min(3, j + 1)];
      let dx = b.x - a.x, dy = b.y - a.y; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const w = w0 * (1 - j / 3 * 0.92);
      L.push({ x: P[j].x - dy * w, y: P[j].y + dx * w }); Rr.push({ x: P[j].x + dy * w, y: P[j].y - dx * w });
    }
    const col = tones[Math.floor(hs(i, 6) * 3) % 3];
    ctx.beginPath(); ctx.moveTo(L[0].x, L[0].y);
    for (let j = 1; j < 4; j++) ctx.lineTo(L[j].x, L[j].y);
    for (let j = 3; j >= 0; j--) ctx.lineTo(Rr[j].x, Rr[j].y);
    ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    ctx.strokeStyle = rgba(shade(col, -0.5), 0.75); ctx.lineWidth = Math.max(S.px * 0.9, 0.0022); ctx.lineJoin = 'round'; ctx.stroke();
    u += 0.05 + 0.13 * hs(i, 7); i++;
  }
}

/** Corpo de cavalo (centauro). phase: 'behind' (atrás do humano) ou 'front' (na frente, vistas de costas). */
export function drawHorseBody(S, phase) {
  if (S.r.feat?.legs !== 'horse') return;
  const { pr, J } = S;
  const R = horseRig(S);
  const behind = pr(R.cen).d < pr(add3(J.P0, [0, 0, 0])).d + 0.02;
  if ((phase === 'behind') !== behind) return;
  const coat = coatOf(S);
  const hairC = shade(S.r.hair.color && S.r.hair.color !== coat ? mix(S.r.hair.color, coat, 0.55) : coat, -0.28);
  // itens com profundidade: patas, cauda (mechas) e o barril; ordenados do fundo para a frente (barril = profundidade do centro)
  const items = [];
  items.push({ d: pr(R.cen).d, draw: () => paintBarrel(S, R, coat), barrel: true });
  for (const L of R.legs) {
    const ds = ['top', 'E', 'K', 'F'].map(k => pr(L.w[k]).d);
    items.push({ d: ds.reduce((a, b) => a + b, 0) / ds.length, draw: () => paintLeg(S, R, L, coat) });
  }
  const tailD = pr(R.W(0, 0.05, -0.47)).d;
  const hasTail = S.r.feat.tail === 'horse';
  if (hasTail) items.push({ d: tailD - 0.0001, draw: () => { const n = S.detail > 0 ? 7 : 4; for (let i = 0; i < n; i++) strand(S, R, i, n, hairC); }, tail: true });
  { // crina: item próprio na profundidade do lado onde as mechas caem (esquerda do personagem), para aparecer só por cima do dorso quando é o lado de longe
    const mc = mix(S.r.hair.color || coat, coat, 0.45); // cor do cabelo da receita misturada ao pelo (~45%), como a cauda
    items.push({ d: pr(R.W(0.04, R.topAt(-0.2), -0.2)).d, draw: () => maneStrands(S, R, mc), mane: true });
  }
  items.sort((a, b) => a.d - b.d);
  // na vista de costas a cauda cobre o barril; de frente o barril cobre a cauda (ordem pela profundidade do centro da cauda)
  for (const it of items) it.draw();
}
void sub3; void tubePath; void outline; void rgba;

/** V8 P-PIPE (4.1a): pontos 3D do corpo equino (cascos, cauda, barril) de uma pose, para o auto-enquadramento medir sem desenhar. */
export function centaurPoints(J, D, pose, animName, animT) {
  const R = horseRig({ J, D, pose, animName, animT });
  const body = [...R.ring];
  for (const l of R.legs) body.push(l.w.hoof, l.w.F, l.w.K);
  // cauda: ponta da mecha mais longa (correndo ela vai para trás e lateral)
  const tail = [R.W(0, -0.28, -0.72 - 0.12 * R.speed), R.W(0.06, -0.2, -0.7), R.W(-0.06, -0.2, -0.7)];
  for (const z of [-0.03, -0.1, -0.18]) body.push(R.W(0.04, R.topAt(z) + 0.01, z)); // crina (X9)
  return { body, tail, xbb: R.xbb };
}
