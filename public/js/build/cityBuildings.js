// V8 (D3b, 5.3) — peças da CIDADE MEDIEVAL MONUMENTAL, parte 2: edifícios (malhas fundidas, 2–3 desenhos cada).
//   pack:city-rowhouse   casa geminada de 3–4 andares: térreo de pedra com porta em arco e loja, andares de enxaimel em balanço (jettying),
//                        empena íngreme com polia de sótão (viga, roldana, corda e gancho), chaminé; janelas com postigos
//   pack:city-tradehall  Salão de Comércio: térreo em arcada de pedra (colunas e arcos), salão alto, telhado de 4 águas com lanterna
//   pack:city-campanile  torre do sino: fuste de pedra, janelas, mostradores, cela de sinos em arcos, pináculo de cobre oxidado
//   pack:city-pillory    pelourinho (plataforma de 2 degraus, poste e tábua com furos)
//   pack:city-warehouse  armazém de 3 andares: portões de carga em arco, alçapões e viga de guincho em cada andar, telhado de 2 águas
//   pack:city-mansion    mansão de pedra aparelhada (ashlar) de 2–3 andares com telhado de cobre oxidado e frontões
//   pack:city-cathedral-deco  torres gêmeas com pináculos de cobre, fachada com 3 portais, rosácea emissiva, arcobotantes e gárgulas
//   pack:city-cathedral-roof  telhado de cobre oxidado da nave, do transepto e do coro (entidade `roof`: some ao entrar)
import { THREE, PI, M, grp, rng, def, SM, CM, GLOW, C, gable, pyr, arch, registerCity, localRect, prism } from './cityKit.js';

const pick = (R, a) => a[Math.floor(R() * a.length)];

/** Uma janela de fachada (+Z) com moldura, vidro e um postigo aberto; (x, y) = centro da base. */
function win(k, x, y, z, w, h, R, tone) {
  k.box(w + 0.18, h + 0.18, 0.1, C.timber, x, y - 0.09, z);
  k.box(w, h, 0.12, C.glass, x, y, z + 0.01);
  k.box(0.05, h, 0.14, C.timber, x, y, z + 0.02);
  k.box(w, 0.05, 0.14, C.timber, x, y + h * 0.5, z + 0.02);
  if (R() < 0.6) { k.box(0.06, h, w * 0.5, tone, x - w / 2 - 0.08, y, z + 0.18, 0.5); }
  if (R() < 0.5) k.box(w + 0.1, 0.22, 0.28, C.wood2, x, y - 0.3, z + 0.14);   // floreira
}

// ======================== CASA GEMINADA (3–4 andares)
def('city-rowhouse', {
  label: 'Casa geminada (3–4 andares)', category: 'Cidade medieval', icon: '🏘️', collider: 'box', surface: 'wood',
  defaults: { w: 7.5, d: 9, floors: 3, seed: 1, tone: 0, jet: 0.5, pulley: true },
  build: p => {
    const W = Math.max(5, Math.min(11, +p.w || 7.5)), D = Math.max(6, Math.min(13, +p.d || 9)), F = Math.max(2, Math.min(4, p.floors | 0 || 3));
    const seed = (p.seed | 0) || 1, jet = Math.max(0, Math.min(0.9, Number.isFinite(+p.jet) ? +p.jet : 0.5)), pulley = p.pulley !== false, tone = (p.tone | 0) % 7;
    const key = `crh:${W}:${D}:${F}:${seed}:${tone}:${jet}:${pulley}`;
    if (p.open) return rowOpen(p, key);   // V8 (D3b): sobrado com interior (casco oco); a casa fechada abaixo segue igual
    const g = grp();
    const R0 = () => rng(seed * 733 + F)();
    const H0 = 3.3, FH = 2.9, top = H0 + (F - 1) * FH;
    SM(g, key, (add, k) => {
      k.box(W, H0, D, C.stone, 0, 0, 0);                                           // térreo de pedra
      k.box(W + 0.25, 0.35, D + 0.25, C.stone3, 0, 0, 0);                          // embasamento
      const dx = (seed % 2 ? -1 : 1) * W * 0.22;
      arch(k, 0.8, 0.14, C.stone2, dx, 2.15, D / 2 + 0.07);                          // arco da porta
      k.box(0.28, 2.15, 0.3, C.stone2, dx - 0.88, 0, D / 2 + 0.1); k.box(0.28, 2.15, 0.3, C.stone2, dx + 0.88, 0, D / 2 + 0.1);
      k.box(W * 0.28, 1.1, 0.26, C.stone2, -dx * 0.9, 1.0, D / 2 + 0.08);          // janela da loja: umbral e peitoril
    }, 'stone');
    CM(g, key + 'W', (add, k) => {
      const R = rng(seed * 733 + F);
      const pl = C.plaster[tone], pl2 = C.plaster[(tone + 3) % 7];
      const dx = (seed % 2 ? -1 : 1) * W * 0.22;
      k.box(1.5, 2.15, 0.1, C.wood, dx, 0, D / 2 + 0.05);                          // porta de carvalho
      k.box(0.07, 2.1, 0.12, C.iron, dx, 0.05, D / 2 + 0.07);
      k.box(W * 0.24, 0.95, 0.1, C.glass, -dx * 0.9, 1.05, D / 2 + 0.02);           // vitrine
      k.box(W * 0.28 + 0.1, 0.5, 0.9, '#9a4a3a', -dx * 0.9, 2.3, D / 2 + 0.45, 0, 0.35);   // toldo da loja
      // andares superiores em balanço: cada um avança `jet` sobre o de baixo
      for (let f = 1; f < F; f++) {
        const y = H0 + (f - 1) * FH, dj = jet * f, front = D / 2 + dj, dd = D + dj;
        k.box(W + 0.12, 0.34, dd + 0.05, C.timber, 0, y - 0.02, dj / 2);                       // viga/soleira do balanço
        for (let c = 0; c < 4; c++) k.box(0.22, 0.4, 0.55 + jet, C.wood2, -W / 2 + 0.35 + c * (W - 0.7) / 3, y - 0.34, D / 2 + dj / 2 + 0.1); // mãos-francesas
        k.box(W, FH - 0.34, dd, f % 2 ? pl : pl2, 0, y + 0.32, dj / 2);                          // reboco
        // enxaimel na frente: prumos, travessas e cruzes
        const nb = Math.max(3, Math.round(W / 1.6)), bw = (W - 0.3) / nb;
        for (let b = 0; b <= nb; b++) k.box(0.16, FH - 0.34, 0.1, C.timber, -W / 2 + 0.15 + b * bw, y + 0.32, front + 0.04);
        k.box(W, 0.16, 0.1, C.timber, 0, y + 0.32, front + 0.04); k.box(W, 0.16, 0.1, C.timber, 0, y + FH - 0.2, front + 0.04);
        for (let b = 0; b < nb; b++) { if (R() < 0.45) { k.rod([-W / 2 + 0.15 + b * bw + 0.08, y + 0.4, front + 0.06], [-W / 2 + 0.15 + (b + 1) * bw - 0.08, y + FH - 0.3, front + 0.06], 0.045, C.timber, 4); } }
        // janelas (2 ou 3 por andar)
        const nw = W > 8.2 ? 3 : 2;
        for (let j = 0; j < nw; j++) win(k, -W / 2 + (j + 0.5) * W / nw, y + 1.05, front + 0.07, 0.78, 1.05, R, '#6a8a52');
        // laterais: reboco liso com uma janelinha
        for (const s of [-1, 1]) k.box(0.06, 0.5, 0.5, C.glass, s * (W / 2 + 0.02), y + 1.3, -D * 0.12);
      }
      // empena íngreme sobre o último andar
      const yr = top, dj = jet * (F - 1), front = D / 2 + dj, rh = Math.min(W * 0.78, 6.4);
      gable(add, C.plaster[(tone + 3) % 7], 0, yr, dj / 2 - 0.0, W - 0.1, rh * 0.98, D + dj - 0.1, 0);
      gable(add, tone % 2 ? C.slate : C.tile, 0, yr - 0.04, dj / 2, W + 0.9, rh + 0.25, D + dj + 0.9, 0);
      // a empena da frente: triângulo de reboco com enxaimel e o óculo do sótão
      const fg = prism(W - 0.15, rh * 0.93, 0.12); fg.userData.temp = true; add(fg, pl2Of(tone), 0, yr, front + 0.1, 0, 0, 0);
      k.rod([-W / 2 + 0.2, yr + 0.05, front + 0.17], [0, yr + rh * 0.9, front + 0.17], 0.05, C.timber, 4); k.rod([W / 2 - 0.2, yr + 0.05, front + 0.17], [0, yr + rh * 0.9, front + 0.17], 0.05, C.timber, 4);
      k.box(W - 0.3, 0.14, 0.1, C.timber, 0, yr + 0.1, front + 0.17);
      k.box(1.0, 1.3, 0.1, C.dark, 0, yr + rh * 0.28, front + 0.18);                 // portinhola do sótão (içamento)
      k.box(1.14, 0.1, 0.16, C.timber, 0, yr + rh * 0.28 + 1.3, front + 0.2); k.box(0.1, 1.3, 0.16, C.timber, -0.57, yr + rh * 0.28, front + 0.2); k.box(0.1, 1.3, 0.16, C.timber, 0.57, yr + rh * 0.28, front + 0.2);
      if (pulley) { // viga de içamento no cume, roldana, corda e gancho com cesto
        const by = yr + rh * 0.28 + 1.6, bz = front + 0.2;
        k.box(0.16, 0.16, 1.4, C.wood2, 0, by, bz + 0.4); k.rod([0, by, bz + 0.5], [0, by - 0.5, bz - 0.1], 0.05, C.wood2, 4);
        k.cyl(0.2, 0.2, 0.08, C.iron, 0, by - 0.15, bz + 1.0, 12, PI / 2);
        k.rod([0, by - 0.15, bz + 1.15], [0, by - 2.6, bz + 1.15], 0.012, '#6a5a3a', 4);
        k.box(0.5, 0.3, 0.5, C.wood, 0, by - 3.0, bz + 1.15); k.box(0.1, 0.35, 0.02, C.iron, 0, by - 2.62, bz + 1.15);
      }
      // chaminé de pedra
      const cx = (seed % 3 - 1) * W * 0.25;
      k.box(0.8, rh * 0.9 + 1.6, 0.8, C.stone2, cx + W * 0.2, yr - 0.2, -D * 0.2); k.box(1.0, 0.18, 1.0, C.stone3, cx + W * 0.2, yr + rh * 0.9 + 1.4, -D * 0.2);
    }, 0.85);
    return g;
  },
  segments: (e, root) => rowOpenSegments(e, root),   // só com collider 'none' (sobrado); a fechada usa a caixa ('box')
}, [8, 9.5, 1, 'Casa geminada']);
const pl2Of = t => C.plaster[(t + 3) % 7];

// ======================== SALÃO DE COMÉRCIO (arcada)
def('city-tradehall', {
  label: 'Salão de Comércio (arcada)', category: 'Cidade medieval', icon: '🏛️', collider: 'none', surface: 'stone',
  defaults: { w: 24, d: 11, seed: 1 },
  build: p => {
    const W = Math.max(14, Math.min(34, +p.w || 24)), D = Math.max(8, Math.min(16, +p.d || 11)), seed = (p.seed | 0) || 1;
    const g = grp(), H0 = 4.8, arc = 2.0, nA = Math.max(4, Math.round(W / 3.4)), sp = (W - 1.0) / nA;
    const key = `cth:${W}:${D}:${seed}`;
    SM(g, key, (add, k) => {
      k.box(W + 0.6, 0.45, D + 0.6, C.stone3, 0, 0, 0);                                         // embasamento
      k.box(W, H0 - 0.45, D - arc, C.ashlar, 0, 0.45, -arc / 2 + 0.0);                              // miolo fechado (fundo)
      for (let i = 0; i <= nA; i++) { const x = -W / 2 + 0.5 + i * sp; k.cyl(0.34, 0.4, H0 - 1.0, C.ashlar2, x, 0.45, D / 2 - arc / 2 + 0.55, 12); k.cyl(0.5, 0.5, 0.3, C.stone2, x, H0 - 0.9, D / 2 - arc / 2 + 0.55, 12); k.box(0.7, 0.45, 0.7, C.stone2, x, 0.45, D / 2 - arc / 2 + 0.55); }
      for (let i = 0; i < nA; i++) { const x = -W / 2 + 0.5 + (i + 0.5) * sp; arch(k, sp / 2 - 0.3, 0.2, C.stone2, x, H0 - 1.55, D / 2 - arc / 2 + 0.55); }
      k.box(W, 0.4, arc + 0.4, C.stone2, 0, H0 - 0.45, D / 2 - arc / 2 + 0.2);                      // arquitrave e piso da galeria
      k.box(W, 3.6, D - 0.6, C.ashlar, 0, H0 - 0.05, -0.3);                                          // salão do 1º andar
      for (let x = -W / 2 + 0.3; x < W / 2 - 0.2; x += 1.8) k.box(0.3, 3.6, 0.2, C.stone2, x, H0 - 0.05, D / 2 - 0.2);  // pilastras
    }, 'stone');
    CM(g, key + 'W', (add, k) => {
      const R = rng(seed * 17);
      for (let i = 0; i < nA; i++) { const x = -W / 2 + 0.5 + (i + 0.5) * sp; k.box(sp - 1.1, H0 - 1.9, 0.14, C.dark, x, 0.45, D / 2 - arc + 0.0 - 0.2 + 0.4); }
      for (let x = -W / 2 + 1.2; x < W / 2 - 0.8; x += 3.6) { k.box(1.3, 1.9, 0.12, C.glass, x, H0 + 0.7, D / 2 - 0.05 + 0.1); k.box(1.46, 0.14, 0.16, C.stone2, x, H0 + 0.6, D / 2 + 0.05); k.box(0.12, 1.9, 0.16, C.timber, x, H0 + 0.7, D / 2 + 0.06); arch(k, 0.65, 0.08, C.timber, x, H0 + 2.6, D / 2 + 0.06); }
      // telhado de 4 águas com cumeeira e lanterna central
      const yt = H0 + 3.55;
      gable(add, C.tile, 0, yt, 0, D + 1.2, 3.2, W + 1.4, PI / 2);
      for (const s of [-1, 1]) { const g2 = prism(D + 1.0, 3.0, 0.1); g2.userData.temp = true; add(g2, C.tile2, s * (W / 2 + 0.6), yt, 0, 0, PI / 2, 0); }
      k.box(2.2, 1.7, 2.2, C.timber, 0, yt + 3.0, 0); pyr(add, C.verd, 0, yt + 4.7, 0, 1.9, 1.9, 4); k.sph(0.13, C.gold, 0, yt + 6.7, 0);
      for (const s of [-1, 1]) { k.rod([s * (W / 2 - 0.4), yt, -D / 4], [s * (W / 2 - 0.4), yt + 2.9, -D / 4], 0.05, C.iron, 4); }
      // brasão sobre a arcada
      k.box(1.6, 1.0, 0.1, '#7a1420', 0, H0 - 0.9 + 3.4 * 0.0, D / 2 + 0.3); k.box(1.2, 0.2, 0.12, C.gold, 0, H0 - 0.5, D / 2 + 0.31);
    }, 0.85);
    return g;
  },
  segments(e, root) { // fundo e lados fechados; a arcada (frente) fica livre para andar sob ela
    const W = Math.max(14, Math.min(34, +e.params?.w || 24)), D = Math.max(8, Math.min(16, +e.params?.d || 11));
    return localRect(e, root, 0, -1.0, W / 2, (D - 2.0) / 2, 9, 0);
  },
}, [24.6, 11.6, 0, 'Salão de Comércio']);

// ======================== TORRE DO SINO (campanário)
def('city-campanile', {
  label: 'Torre do sino (campanário)', category: 'Cidade medieval', icon: '🔔', collider: 'box', surface: 'stone',
  defaults: { w: 5.2, h: 28 },
  build: p => {
    const W = Math.max(4, Math.min(7, +p.w || 5.2)), H = Math.max(16, Math.min(40, +p.h || 28));
    const g = grp(), hb = H * 0.74, key = `ccamp:${W}:${H}`;
    SM(g, key, (add, k) => {
      k.box(W + 0.9, 1.2, W + 0.9, C.stone3, 0, 0, 0); k.box(W + 0.4, 1.0, W + 0.4, C.stone2, 0, 1.2, 0);
      k.box(W, hb - 2.2, W, C.ashlar, 0, 2.2, 0);
      for (let y = 6; y < hb - 1; y += 5) k.box(W + 0.3, 0.3, W + 0.3, C.stone2, 0, y, 0);
      // cela dos sinos: 4 pilares de canto e arcos em cada face
      k.box(W + 0.5, 0.5, W + 0.5, C.stone2, 0, hb, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.9, 4.2, 0.9, C.ashlar, sx * (W / 2 - 0.45), hb + 0.5, sz * (W / 2 - 0.45));
      for (const q of [0, PI / 2, PI, 3 * PI / 2]) { const nx = Math.sin(q), nz = Math.cos(q); arch(k, (W - 1.8) / 2, 0.18, C.stone2, nx * (W / 2 + 0.05), hb + 3.0, nz * (W / 2 + 0.05), q); }
      k.box(W + 0.7, 0.5, W + 0.7, C.stone2, 0, hb + 4.7, 0);
      for (let j = 0; j < 12; j++) { const t = j / 12 * 4, s = Math.floor(t), u = t - s - 0.5, q = s * PI / 2; k.box(0.55, 0.8, 0.4, C.stone, Math.sin(q) * (W / 2 + 0.3) + Math.cos(q) * u * (W - 0.6), hb + 5.2, Math.cos(q) * (W / 2 + 0.3) - Math.sin(q) * u * (W - 0.6), q); }
    }, 'stone');
    CM(g, key + 'T', (add, k) => {
      for (const q of [0, PI / 2, PI, 3 * PI / 2]) { const nx = Math.sin(q), nz = Math.cos(q); k.box(0.5, 1.5, 0.12, C.glass, nx * (W / 2 + 0.02) + nz * 0.0, hb * 0.35, nz * (W / 2 + 0.02), q); k.box(0.5, 1.5, 0.12, C.glass, nx * (W / 2 + 0.02), hb * 0.62, nz * (W / 2 + 0.02), q); k.cyl(1.0, 1.0, 0.12, '#e8e0c8', nx * (W / 2 + 0.07), hb - 1.4, nz * (W / 2 + 0.07), 20, q === 0 || q === PI ? PI / 2 : 0, q === 0 || q === PI ? 0 : PI / 2); k.box(0.07, 0.8, 0.14, C.dark, nx * (W / 2 + 0.16), hb - 1.2, nz * (W / 2 + 0.16), q); }
      for (const q of [0, PI / 2, PI, 3 * PI / 2]) { const nx = Math.sin(q), nz = Math.cos(q); k.box(W - 1.9, 3.3, 0.14, C.dark, nx * (W / 2 - 0.25), hb + 0.8, nz * (W / 2 - 0.25), q); }
      k.lathe([[0.0, 0], [0.35, 0.05], [0.62, 0.5], [0.8, 1.0], [0.9, 1.2], [0, 1.2]].map(([r, y]) => [r, y]), '#b8893a', 0, hb + 1.6, 0, 14);
      k.rod([0, hb + 3.2, 0], [0, hb + 2.8, 0], 0.05, C.iron, 4);
      pyr(add, C.verd, 0, hb + 5.0, 0, (W + 0.8) * 0.72, W * 1.9, 4); k.sph(0.22, C.gold, 0, hb + 5.0 + W * 1.9, 0);
      k.rod([0, hb + 5.0 + W * 1.9, 0], [0, hb + 7.4 + W * 1.9, 0], 0.04, C.iron, 4); k.box(0.6, 0.3, 0.03, C.gold, 0.35, hb + 7.0 + W * 1.9, 0);
    }, 0.6);
    return g;
  },
}, [6.2, 6.2, 1, 'Torre do sino']);

// ======================== PELOURINHO
def('city-pillory', {
  label: 'Pelourinho', category: 'Cidade medieval', icon: '⛓️', collider: 'box', surface: 'stone',
  defaults: {},
  build: () => {
    const g = grp();
    SM(g, 'cpillS', (add, k) => { k.box(3.0, 0.3, 3.0, C.stone2, 0, 0, 0); k.box(2.4, 0.3, 2.4, C.stone, 0, 0.3, 0); k.box(1.8, 0.3, 1.8, C.ashlar, 0, 0.6, 0); k.cyl(0.26, 0.32, 3.2, C.ashlar2, 0, 0.9, 0, 10); k.cyl(0.4, 0.3, 0.3, C.stone2, 0, 4.1, 0, 10); k.sph(0.3, C.stone, 0, 4.5, 0, 1, 1, 1, 8, 6); }, 'stone');
    CM(g, 'cpillW', (add, k) => { for (const s of [-1, 1]) k.box(0.14, 2.3, 0.14, C.wood2, s * 0.62, 0.9, 0.7); k.box(1.5, 0.12, 0.12, C.wood2, 0, 3.1, 0.7); k.box(1.4, 0.22, 0.08, C.wood, 0, 1.85, 0.7); k.box(1.4, 0.22, 0.08, C.wood, 0, 2.15, 0.7); for (const x of [-0.35, 0.35]) k.cyl(0.07, 0.07, 0.12, C.dark, x, 1.95, 0.7, 8, PI / 2); k.torus(0.18, 0.025, C.iron, 0, 3.4, 0, 0, 0); }, 0.8);
    return g;
  },
}, [3.2, 3.2, 1, 'Pelourinho']);

// ======================== ARMAZÉM DE 3 ANDARES
def('city-warehouse', {
  label: 'Armazém (3 andares)', category: 'Cidade medieval', icon: '🏭', collider: 'box', surface: 'wood',
  defaults: { w: 12, d: 9, seed: 1, floors: 3 },
  build: p => {
    const W = Math.max(8, Math.min(18, +p.w || 12)), D = Math.max(7, Math.min(14, +p.d || 9)), F = Math.max(2, Math.min(4, p.floors | 0 || 3)), seed = (p.seed | 0) || 1;
    const g = grp(), H0 = 4.0, FH = 3.0, top = H0 + (F - 1) * FH, key = `cwh:${W}:${D}:${F}:${seed}`;
    SM(g, key, (add, k) => { k.box(W, H0, D, C.stone, 0, 0, 0); k.box(W + 0.25, 0.4, D + 0.25, C.stone3, 0, 0, 0); for (const s of [-1, 1]) for (let b = 0; b < 3; b++) k.box(0.7, H0, 0.7, C.stone2, s * (W / 2 - 0.1), 0, -D / 2 + 0.2 + b * (D - 0.4) / 2); }, 'stone');
    CM(g, key + 'W', (add, k) => {
      const R = rng(seed * 311), nd = W > 11 ? 2 : 1;
      for (let i = 0; i < nd; i++) { const x = nd === 1 ? 0 : (i - 0.5) * W * 0.46; k.box(2.8, 3.0, 0.14, C.wood, x, 0, D / 2 + 0.06); arch(k, 1.4, 0.18, C.stone2, x, 3.0, D / 2 + 0.1); k.box(0.08, 3.0, 0.16, C.iron, x, 0, D / 2 + 0.08); k.box(0.3, 3.4, 0.3, C.stone2, x - 1.55, 0, D / 2 + 0.1); k.box(0.3, 3.4, 0.3, C.stone2, x + 1.55, 0, D / 2 + 0.1); }
      for (let f = 1; f < F; f++) {
        const y = H0 + (f - 1) * FH;
        k.box(W, FH, D, f % 2 ? '#8a6a42' : '#7c5e3a', 0, y, 0);
        const nb = Math.round(W / 1.5);
        for (let b = 0; b <= nb; b++) k.box(0.14, FH, 0.08, C.timber, -W / 2 + b * W / nb, y, D / 2 + 0.05);
        k.box(W, 0.18, 0.1, C.timber, 0, y, D / 2 + 0.06); k.box(W, 0.18, 0.1, C.timber, 0, y + FH - 0.18, D / 2 + 0.06);
        for (let j = 0; j < 3; j++) { const x = (j - 1) * W * 0.3; if (j === 1) { k.box(1.5, 2.0, 0.1, C.dark, x, y + 0.5, D / 2 + 0.08); k.box(0.7, 1.9, 0.06, C.wood, x - 0.36, y + 0.5, D / 2 + 0.14); k.box(0.7, 1.9, 0.06, C.wood, x + 0.36, y + 0.5, D / 2 + 0.14); } else win(k, x, y + 0.9, D / 2 + 0.08, 0.7, 0.9, R, '#6a6a52'); }
      }
      const rh = Math.min(D * 0.62, 4.6);
      gable(add, '#8a6a42', 0, top + FH, 0, D, rh * 0.96, W, PI / 2);
      gable(add, C.slate, 0, top + FH - 0.04, 0, D + 1.0, rh + 0.3, W + 1.0, PI / 2);
      // viga de guincho na empena com roldana, corda e fardo
      const by = top + FH + rh * 0.45;
      k.box(0.2, 0.2, 2.4, C.wood2, 0, by, D / 2 + 0.9); k.cyl(0.26, 0.26, 0.1, C.iron, 0, by - 0.2, D / 2 + 1.9, 12, PI / 2);
      k.rod([0, by - 0.2, D / 2 + 2.05], [0, by - 4.4, D / 2 + 2.05], 0.015, '#6a5a3a', 4); k.box(0.8, 0.7, 0.8, '#b89a68', 0, by - 5.0, D / 2 + 2.05);
      k.box(1.4, 0.9, 0.1, C.dark, 0, top + FH + 0.2, D / 2 + 0.06);
      k.box(0.9, 1.1, 0.9, C.stone2, W * 0.3, top + FH + rh * 0.6, -D * 0.2);   // chaminé
      // lampião na esquina
      k.rod([W / 2, 3.2, D / 2 + 0.2], [W / 2 + 0.7, 3.4, D / 2 + 0.7], 0.04, C.iron, 4); k.box(0.2, 0.3, 0.2, '#e8c060', W / 2 + 0.7, 3.1, D / 2 + 0.7);
    }, 0.85);
    return g;
  },
}, [12.6, 9.6, 1, 'Armazém']);

// ======================== MANSÃO DE PEDRA APARELHADA
def('city-mansion', {
  label: 'Mansão de pedra (ashlar)', category: 'Cidade medieval', icon: '🏛️', collider: 'box', surface: 'stone',
  defaults: { w: 13, d: 10, floors: 2, seed: 1 },
  build: p => {
    const W = Math.max(9, Math.min(18, +p.w || 13)), D = Math.max(7, Math.min(14, +p.d || 10)), F = Math.max(2, Math.min(3, p.floors | 0 || 2)), seed = (p.seed | 0) || 1;
    const g = grp(), FH = 3.5, top = F * FH, key = `cmn:${W}:${D}:${F}:${seed}`;
    SM(g, key, (add, k) => {
      k.box(W + 0.3, 0.5, D + 0.3, C.stone3, 0, 0, 0);
      k.box(W, top, D, C.ashlar, 0, 0.5 - 0.5 + 0.0, 0);
      for (let f = 1; f <= F; f++) k.box(W + 0.28, 0.24, D + 0.28, C.stone2, 0, f * FH - 0.12, 0);
      for (const sx of [-1, 1]) { k.box(0.8, top, 0.8, C.ashlar2, sx * (W / 2 - 0.1), 0, D / 2 - 0.1); k.box(0.8, top, 0.8, C.ashlar2, sx * (W / 2 - 0.1), 0, -D / 2 + 0.1); }
      // pórtico: duas colunas e frontão sobre a porta
      for (const sx of [-1, 1]) k.cyl(0.26, 0.3, 3.2, C.ashlar2, sx * 1.4, 0.5, D / 2 + 0.9, 12);
      k.box(3.6, 0.4, 1.4, C.stone2, 0, 3.7, D / 2 + 0.5);
      const fg = prism(3.8, 1.0, 1.5); fg.userData.temp = true; add(fg, C.stone, 0, 4.1, D / 2 + 0.5, 0, 0, 0);
    }, 'stone');
    CM(g, key + 'R', (add, k) => {
      const R = rng(seed * 59);
      k.box(1.5, 2.6, 0.12, C.wood, 0, 0.5, D / 2 + 0.03); k.box(0.1, 2.6, 0.14, C.iron, 0, 0.5, D / 2 + 0.05);
      for (let f = 0; f < F; f++) for (let j = 0; j < 4; j++) { const x = (j - 1.5) * (W - 2.4) / 3; if (f === 0 && Math.abs(x) < 1.5) continue; win(k, x, f * FH + 1.3, D / 2 + 0.05, 0.9, 1.6, R, '#4a6a52'); }
      // telhado de cobre oxidado: 4 águas com frontões laterais e lucarnas
      const rh = Math.min(D * 0.45, 3.2);
      gable(add, C.verd, 0, top, 0, D + 0.6, rh, W + 0.6, PI / 2);
      for (const s of [-1, 1]) { const g2 = prism(D + 0.4, rh * 0.95, 0.12); g2.userData.temp = true; add(g2, C.verd2, s * (W / 2 + 0.3), top, 0, 0, PI / 2, 0); }
      k.box(W - 0.4, 0.14, 0.14, C.verd3, 0, top + rh, 0);
      for (const x of [-W * 0.28, W * 0.28]) { k.box(1.1, 1.3, 0.9, C.ashlar, x, top + 0.3, D * 0.22); gable(add, C.verd3, x, top + 1.6, D * 0.22, 1.5, 0.8, 1.1, 0); k.box(0.7, 0.85, 0.06, C.glass, x, top + 0.55, D * 0.22 + 0.46); }
      k.box(0.9, 3.6, 0.9, C.stone2, -W * 0.3, top - 0.4, -D * 0.2);
    }, 0.55, 0.15);
    return g;
  },
}, [13.6, 10.6, 1, 'Mansão']);

// ======================== CATEDRAL — decoração (torres gêmeas, fachada, rosácea, arcobotantes, gárgulas)
// Quadro local: +Z = fachada (oeste), nave ao longo de Z. params: { W (largura da nave), Ln (comprimento até a fachada z1), z0 (início da nave), tw (lado da torre), th (altura da torre) }
def('city-cathedral-deco', {
  label: 'Catedral: torres, fachada e arcobotantes', category: 'Cidade medieval', icon: '⛪', collider: 'none', surface: 'stone',
  defaults: { W: 13, z0: -11, z1: 13, tw: 4.8, th: 31, wallH: 12 },
  build: p => {
    const W = +p.W || 13, z0 = +p.z0 || -11, z1 = +p.z1 || 13, tw = +p.tw || 4.8, th = +p.th || 31, wh = +p.wallH || 12;
    const g = grp(), key = `ccd:${W}:${z0}:${z1}:${tw}:${th}:${wh}`;
    const xs = W / 2 + 0.2;
    SM(g, key, (add, k) => {
      // torres gêmeas no canto da fachada, com contrafortes diagonais, frisos, cela dos sinos e mata-cães
      for (const s of [-1, 1]) {
        const cx = s * (W / 2 + tw / 2 - 1.2), cz = z1 - tw / 2 + 0.3;
        k.box(tw + 0.9, 1.4, tw + 0.9, C.stone3, cx, 0, cz); k.box(tw, th - 7, tw, C.ashlar, cx, 1.4, cz);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box(0.8, th - 11, 0.8, C.ashlar2, cx + sx * (tw / 2 + 0.2), 0, cz + sz * (tw / 2 + 0.2)); }
        for (let y = 5; y < th - 8; y += 5) k.box(tw + 0.35, 0.3, tw + 0.35, C.stone2, cx, y, cz);
        const yb = th - 7;
        k.box(tw + 0.5, 0.5, tw + 0.5, C.stone2, cx, yb, cz);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.8, 4.2, 0.8, C.ashlar, cx + sx * (tw / 2 - 0.4), yb + 0.5, cz + sz * (tw / 2 - 0.4));
        k.box(tw + 0.5, 0.5, tw + 0.5, C.stone2, cx, yb + 4.7, cz);
        for (const q of [0, PI / 2, PI, 3 * PI / 2]) arch(k, (tw - 1.6) / 2, 0.16, C.stone2, cx + Math.sin(q) * (tw / 2 + 0.05), yb + 3.0, cz + Math.cos(q) * (tw / 2 + 0.05), q);
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { k.cyl(0.2, 0.28, 2.2, C.ashlar, cx + dx * (tw / 2 + 0.1), yb + 5.2, cz + dz * (tw / 2 + 0.1), 8); k.cone(0.34, 0.9, C.stone2, cx + dx * (tw / 2 + 0.1), yb + 7.4, cz + dz * (tw / 2 + 0.1), 8); }
      }
      // fachada central: 3 portais em arco ogival, galeria de reis e empena sobre a nave
      // V8 (P5): a parede da fachada (entidade wall de 1,0 m, centrada em z1) tem a face externa em z1 + 0,5: portais, galeria, rosácea e aro ficam SOBRE essa face (antes ficavam dentro da parede e sumiam)
      const fz = z1 + 0.52;
      { // empena da fachada com os 3 vãos dos portais abertos (porta: 3,6 m; verga de pedra a partir de 4,3 m)
        const fx0 = W / 2 - 1.2; let xc = -fx0;
        for (const [px, pw] of [[-3.6, 2.3], [0, 3.4], [3.6, 2.3]]) { if (px - pw / 2 > xc + 0.02) k.box(px - pw / 2 - xc, wh + 3.4, 0.8, C.ashlar, (xc + px - pw / 2) / 2, 0, z1 + 0.09); k.box(pw, wh + 3.4 - 4.3, 0.8, C.ashlar, px, 4.3, z1 + 0.09); xc = px + pw / 2; }
        if (fx0 > xc + 0.02) k.box(fx0 - xc, wh + 3.4, 0.8, C.ashlar, (xc + fx0) / 2, 0, z1 + 0.09);
      }
      for (let i = -1; i <= 1; i++) { const px = i * 3.6, pw = i === 0 ? 3.4 : 2.3; for (let r = 0; r < 3; r++) arch(k, pw / 2 + r * 0.28, 0.14, r % 2 ? C.stone2 : C.stone, px, 3.2 + (i === 0 ? 0.6 : 0.0), fz + 0.12 + r * 0.02); k.box(0.3, 3.2 + (i === 0 ? 0.6 : 0), 0.4, C.stone2, px - pw / 2 - 0.15, 0, fz + 0.1); k.box(0.3, 3.2 + (i === 0 ? 0.6 : 0), 0.4, C.stone2, px + pw / 2 + 0.15, 0, fz + 0.1); }
      for (let x = -W / 2 + 2.0; x < W / 2 - 1.6; x += 1.15) { k.box(0.5, 1.4, 0.3, C.ashlar2, x, wh * 0.46, fz + 0.15); k.sph(0.2, C.stone, x, wh * 0.46 + 1.65, fz + 0.15, 1, 1, 1, 6, 5); } // galeria de reis
      k.box(W - 2.4, 0.4, 0.9, C.stone2, 0, wh * 0.4, fz + 0.1);
      // contrafortes e arcobotantes (flying buttresses) dos dois lados da nave: pilar baixo + arco inclinado até a parede alta
      const nB = Math.max(3, Math.floor((z1 - 5 - z0) / 5.0));
      for (const s of [-1, 1]) for (let i = 0; i < nB; i++) {
        const z = z0 + 2.4 + i * ((z1 - 5.6 - z0 - 2.4) / Math.max(1, nB - 1)), xo = s * (W / 2 + 3.6);
        k.box(1.0, wh * 0.72, 1.3, C.ashlar2, xo, 0, z); k.box(0.7, 0.5, 0.9, C.stone2, xo, wh * 0.72, z);
        k.cyl(0.2, 0.28, 2.6, C.ashlar, xo, wh * 0.72 + 0.5, z, 8); k.cone(0.34, 1.0, C.stone2, xo, wh * 0.72 + 3.1, z, 8);
        // o arco: 3 blocos inclinados entre o pilar e a parede alta
        for (let q = 0; q < 6; q++) { const t = q / 5, x = xo - s * t * 3.2, y = wh * 0.72 + 0.4 + Math.sin(t * PI * 0.5) * (wh - wh * 0.72 + 0.9) * 0.9 + 0.0; k.box(0.5, 0.55, 0.55, C.ashlar, x, y, z, 0, 0, -s * (0.9 - t * 0.9)); }
        // gárgula projetada e pináculo na parede
        k.cyl(0.14, 0.14, 1.1, C.stone2, s * (W / 2 + 0.55), wh - 0.9, z + 1.4, 6, PI / 2 + 0.0, 0);
        k.box(0.3, 0.3, 0.3, C.stone, s * (W / 2 + 1.1), wh - 1.05, z + 1.4);
      }
      for (const s of [-1, 1]) for (let z = z0 + 1; z < z1 - 4; z += 2.6) { k.box(0.6, 0.7, 0.4, C.stone, s * (W / 2 + 0.1), wh + 0.1, z); } // ameias da nave
    }, 'stone');
    CM(g, key + 'M', (add, k) => {
      // flechas de cobre oxidado das torres, cruz e catavento
      for (const s of [-1, 1]) {
        const cx = s * (W / 2 + tw / 2 - 1.2), cz = z1 - tw / 2 + 0.3, yb = th - 7 + 5.0;
        pyr(add, C.verd, cx, yb, cz, (tw + 0.8) * 0.72, 9.5, 8, PI / 8);
        k.sph(0.3, C.gold, cx, yb + 9.5, cz); k.rod([cx, yb + 9.5, cz], [cx, yb + 11.8, cz], 0.05, C.gold, 4); k.box(0.7, 0.08, 0.08, C.gold, cx, yb + 11.2, cz); k.box(0.08, 0.7, 0.08, C.gold, cx, yb + 11.3, cz);
        for (const q of [0, PI / 2, PI, 3 * PI / 2]) { k.box(tw - 1.8, 3.3, 0.12, C.dark, cx + Math.sin(q) * (tw / 2 - 0.25), th - 7 + 0.8 + 0.5, cz + Math.cos(q) * (tw / 2 - 0.25), q); }
      }
      // portas de carvalho dos 3 portais
      for (let i = -1; i <= 1; i++) { const pw = i === 0 ? 3.0 : 1.9; k.box(pw, 3.2 + (i === 0 ? 0.4 : -0.2), 0.14, C.wood, i * 3.6, 0, z1 + 0.15); k.box(0.07, 3.0, 0.16, C.iron, i * 3.6, 0.1, z1 + 0.17); }
    }, 0.6, 0.1);
    // rosácea: vitral emissivo (anéis de cores) sobre o portal central
    GLOW(g, key + 'G', (add, k) => {
      const cz = z1 + 0.53, cy = wh * 0.74, R0 = 2.15;
      const cols = ['#d83a3a', '#2a5ad8', '#e8b030', '#2aa86a', '#9a3ad8', '#e87a2a'];
      for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2, a2 = (i + 1) / 12 * PI * 2; const col = cols[i % 6]; const gg = new THREE.CircleGeometry(R0, 3, a, a2 - a); gg.userData.temp = true; add(gg, col, 0, cy, cz); }
      for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * PI * 2; const gg = new THREE.CircleGeometry(0.42, 10); gg.userData.temp = true; add(gg, cols[(i + 3) % 6], Math.cos(a) * 1.42, cy + Math.sin(a) * 1.42, cz + 0.01); }
      const gg = new THREE.CircleGeometry(0.5, 12); gg.userData.temp = true; add(gg, '#fff0b0', 0, cy, cz + 0.015);
      // duas lancetas de vitral ladeando a rosácea (antes: 2 planos sobrepostos por lado, a 3,6 m de altura, dentro do vão dos portais e escondidas na parede)
      for (const s of [-1, 1]) { const w = new THREE.PlaneGeometry(0.5, 2.0); w.userData.temp = true; add(w, cols[(s + 2) % 6], s * 3.0, cy, cz); }
    }, 2.4);
    SM(g, key + 'F', (add, k) => { // aro de pedra da rosácea e raios
      const cz = z1 + 0.55, cy = wh * 0.74;
      k.torus(2.25, 0.16, C.stone2, 0, cy, cz, 0, 0); k.torus(1.5, 0.08, C.stone2, 0, cy, cz + 0.02, 0, 0);
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI, dx = Math.cos(a) * 2.25, dy = Math.sin(a) * 2.25; k.rod([-dx, cy - dy, cz + 0.03], [dx, cy + dy, cz + 0.03], 0.05, C.stone2, 4); }   // seis raios passando pelo centro, até o aro (antes: caixas de 4,3 m presas no centro que saíam só para um lado, fora do aro)
    }, 'stone');
    return g;
  },
}, [18, 8, 0, 'Catedral (torres e fachada)', 'none']);

// ======================== CATEDRAL — telhado (entidade `roof`)
def('city-cathedral-roof', {
  label: 'Catedral: telhado de cobre', category: 'Cidade medieval', icon: '⛪', collider: 'none', surface: 'tile',
  defaults: { W: 13, z0: -11, z1: 13, tx: 11, tz0: -6, tz1: 0.5, wallH: 12, apseD: 5, apseW: 9 },
  build: p => {
    const W = +p.W || 13, z0 = +p.z0 || -11, z1 = +p.z1 || 13, tx = +p.tx || 11, tz0 = +p.tz0 ?? -6, tz1 = +p.tz1 ?? 0.5, wh = +p.wallH || 12, aw = +p.apseW || 9, ad = +p.apseD || 5;
    const g = grp(), key = `ccr:${W}:${z0}:${z1}:${tx}:${tz0}:${tz1}:${wh}`;
    const rhN = W * 0.5, rhT = (tz1 - tz0) * 0.55;
    CM(g, key, (add, k) => {
      gable(add, C.verd, 0, wh, (z0 + z1) / 2, W + 1.0, rhN, z1 - z0 + 0.8, 0);                              // nave
      gable(add, C.verd2, 0, wh - 1.0, (tz0 + tz1) / 2, (tz1 - tz0) + 0.8, rhT, tx * 2 + W + 0.6 - 0.0, PI / 2); // transepto (cumeeira ao longo de X)
      gable(add, C.verd, 0, wh - 2.0, z0 - ad / 2 + 0.6, aw + 0.8, aw * 0.45, ad + 1.6, 0);                  // coro
      k.box(0.2, 0.16, z1 - z0 + 0.6, C.verd3, 0, wh + rhN - 0.02, (z0 + z1) / 2);                           // cumeeira
      // flecha sobre o cruzeiro (encontro nave–transepto) com cruz dourada
      pyr(add, C.verd, 0, wh + rhN - 0.4, (tz0 + tz1) / 2, 1.5, 7.5, 8, PI / 8); k.rod([0, wh + rhN + 7.0, (tz0 + tz1) / 2], [0, wh + rhN + 9.2, (tz0 + tz1) / 2], 0.05, C.gold, 4); k.box(0.7, 0.08, 0.08, C.gold, 0, wh + rhN + 8.6, (tz0 + tz1) / 2);
    }, 0.55, 0.15);
    return g;
  },
}, [20, 40, 0, 'Telhado da catedral', 'none']);

// ======================== SOBRADO (V8 D3b, decisão do dono 2026-12-10): casa geminada COM interior
// A peça pack:city-rowhouse com params.open = 1 vira CASCO OCO (térreo de pedra + 1º andar de paredes finas, porta de verdade
// é a entidade 'door'); os andares 2..F-1 e a empena vão para pack:city-rowhouse-top (entidade `roof`). Pisos e escada são
// peças desta família (material de pedra/tábua do castelo, compartilhado: nenhum material novo por casa, nenhum programa novo).
// Medidas: g = altura do piso do térreo sobre a base da peça (o terreno não fura o piso); 1º andar em g+3; teto dele em g+6.
const ROW_T = { F: 0.45, S: 0.3, U: 0.2 };          // espessuras: frente/fundos e meeiras do térreo, paredes do 1º andar
const rowDims = p => ({ W: Math.max(5, Math.min(11, +p.w || 7.5)), D: Math.max(6, Math.min(13, +p.d || 9)), F: Math.max(2, Math.min(4, p.floors | 0 || 3)), seed: (p.seed | 0) || 1, jet: Math.max(0, Math.min(0.9, Number.isFinite(+p.jet) ? +p.jet : 0.5)), tone: (p.tone | 0) % 7, g0: Math.max(0, Math.min(0.6, +p.g || 0)) });
/** Fachada de um andar de enxaimel (frente em z = front): prumos, travessas, cruzes e janelas (com o vidro também na face de dentro, a `inner` m). */
function rowTimber(k, R, W, y, h, front, inner) {
  const nb = Math.max(3, Math.round(W / 1.6)), bw = (W - 0.3) / nb;
  for (let b = 0; b <= nb; b++) k.box(0.16, h, 0.1, C.timber, -W / 2 + 0.15 + b * bw, y, front + 0.04);
  k.box(W, 0.16, 0.1, C.timber, 0, y, front + 0.04); k.box(W, 0.16, 0.1, C.timber, 0, y + h - 0.16, front + 0.04);
  for (let b = 0; b < nb; b++) if (R() < 0.45) k.rod([-W / 2 + 0.15 + b * bw + 0.08, y + 0.08, front + 0.06], [-W / 2 + 0.15 + (b + 1) * bw - 0.08, y + h - 0.18, front + 0.06], 0.045, C.timber, 4);
  const nw = W > 8.2 ? 3 : 2;
  for (let j = 0; j < nw; j++) {
    const x = -W / 2 + (j + 0.5) * W / nw;
    win(k, x, y + 0.73, front + 0.07, 0.78, 1.05, R, '#6a8a52');
    if (inner != null) k.box(0.78, 1.05, 0.03, C.glass, x, y + 0.73, inner);
  }
}
/** Casco aberto (térreo + 1º andar ocos). */
function rowOpen(p, key) {
  const { W, D, seed, jet, tone, g0 } = rowDims(p), T = ROW_T, yF = g0 + 3, dx = (seed % 2 ? -1 : 1) * W * 0.22;
  const g = grp(), kk = `${key}:o${g0}`, hS = yF + 0.6;
  SM(g, kk, (add, k) => {
    k.box(W, hS, T.F, C.stone, 0, -0.6, -D / 2 + T.F / 2);                                                  // fundos (da saia sob o terreno ao piso do 1º andar)
    for (const s of [-1, 1]) k.box(T.S, hS, D - 2 * T.F, C.stone, s * (W / 2 - T.S / 2), -0.6, 0);         // meeiras
    const a1 = dx - 0.75, b0 = dx + 0.75;
    k.box(a1 + W / 2, hS, T.F, C.stone, (a1 - W / 2) / 2, -0.6, D / 2 - T.F / 2);                          // frente, dos dois lados do vão da porta
    k.box(W / 2 - b0, hS, T.F, C.stone, (b0 + W / 2) / 2, -0.6, D / 2 - T.F / 2);
    k.box(1.5, yF - g0 - 2.2, T.F, C.stone, dx, g0 + 2.2, D / 2 - T.F / 2);                                 // tímpano sobre a porta
    k.box(1.5, g0 + 0.6, T.F, C.stone3, dx, -0.6, D / 2 - T.F / 2);                                         // soleira (topo = piso)
    if (g0 > 0.2) k.box(1.7, g0 / 2 + 0.6, 0.4, C.stone3, dx, -0.6, D / 2 + 0.2);                           // degrau de fora
    k.box(a1 + W / 2 + 0.125, 0.35, 0.2, C.stone3, (a1 - W / 2 - 0.125) / 2, 0, D / 2 + 0.05);               // embasamento (frente e fundos)
    k.box(W / 2 + 0.125 - b0, 0.35, 0.2, C.stone3, (b0 + W / 2 + 0.125) / 2, 0, D / 2 + 0.05);
    k.box(W + 0.25, 0.35, 0.2, C.stone3, 0, 0, -D / 2 - 0.05);
    arch(k, 0.8, 0.14, C.stone2, dx, g0 + 2.15, D / 2 + 0.07);                                              // arco da porta e umbrais
    k.box(0.28, 2.15, 0.3, C.stone2, dx - 0.88, g0, D / 2 + 0.1); k.box(0.28, 2.15, 0.3, C.stone2, dx + 0.88, g0, D / 2 + 0.1);
    k.box(W * 0.28, 1.1, 0.26, C.stone2, -dx * 0.9, g0 + 1.0, D / 2 + 0.08);                               // umbral e peitoril da vitrine
  }, 'stone');
  CM(g, kk + 'W', (add, k) => {
    const R = rng(seed * 911 + 7), pl = C.plaster[tone], T2 = T.U;
    k.box(W * 0.24, 0.95, 0.1, C.glass, -dx * 0.9, g0 + 1.05, D / 2 + 0.02);                                // vitrine (fora e dentro)
    k.box(W * 0.24, 0.95, 0.03, C.glass, -dx * 0.9, g0 + 1.05, D / 2 - T.F - 0.015);
    k.box(W * 0.28 + 0.1, 0.5, 0.9, '#9a4a3a', -dx * 0.9, g0 + 2.3, D / 2 + 0.45, 0, 0.35);                  // toldo
    // 1º andar em balanço: vigas do contorno sob o piso, forro do balanço, mãos-francesas e 4 paredes finas de reboco
    const front = D / 2 + jet;
    k.box(W + 0.12, 0.34, 0.25, C.timber, 0, yF - 0.36, front - 0.125); k.box(W + 0.12, 0.34, 0.25, C.timber, 0, yF - 0.36, -D / 2 + 0.125);
    for (const s of [-1, 1]) k.box(0.25, 0.34, D + jet, C.timber, s * (W / 2 - 0.065), yF - 0.36, jet / 2);
    if (jet > 0) k.box(W, 0.08, jet, C.timber, 0, yF - 0.36, D / 2 + jet / 2);
    for (let c = 0; c < 4; c++) k.box(0.22, 0.4, 0.55 + jet, C.wood2, -W / 2 + 0.35 + c * (W - 0.7) / 3, yF - 0.76, D / 2 + jet / 2 + 0.1);
    k.box(W, 3, T2, pl, 0, yF, front - T2 / 2); k.box(W, 3, T2, pl, 0, yF, -D / 2 + T2 / 2);
    for (const s of [-1, 1]) { k.box(T2, 3, D + jet, pl, s * (W / 2 - T2 / 2), yF, jet / 2); k.box(0.06, 0.5, 0.5, C.glass, s * (W / 2 + 0.02), yF + 1.3, -D * 0.12); }
    rowTimber(k, R, W, yF, 3, front, front - T2 - 0.015);
  }, 0.85);
  return g;
}
/** Colisão do casco aberto (y ABSOLUTO: base da peça no mundo + alturas locais). Só vale com collider 'none' (propView). */
const ROW_SEGS = new WeakMap();   // cache: rebuildSegments não realoca a cada chamada
function rowOpenSegments(e, root) {
  const p = e.params || {};
  if (!p.open) return [];
  const { W, D, seed, jet, g0 } = rowDims(p), yF = g0 + 3, yT = g0 + 6, dx = (seed % 2 ? -1 : 1) * W * 0.22, sg = seed % 2 ? 1 : -1;
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, key = `${m.join(',')}|${p.w}|${p.d}|${p.jet}|${p.g}|${p.seed}`;
  const c = ROW_SEGS.get(e); if (c && c.key === key) return c.segs;
  const y0 = m[13];
  const P = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  const out = [];
  const seg = (x0, z0, x1, z1, b, t, th, full = true) => out.push({ id: e.id, a: P(x0, z0), b: P(x1, z1), bottom: y0 + b, top: y0 + t, thickness: th, move: true, vision: full, light: full, sound: full });
  const zf = D / 2 - 0.225, zk = -D / 2 + 0.225, xs = W / 2 - 0.15;
  seg(-W / 2, zk, W / 2, zk, -0.6, yF, 0.45); seg(-xs, -D / 2, -xs, D / 2, -0.6, yF, 0.3); seg(xs, -D / 2, xs, D / 2, -0.6, yF, 0.3);
  seg(-W / 2, zf, dx - 0.75, zf, -0.6, yF, 0.45); seg(dx + 0.75, zf, W / 2, zf, -0.6, yF, 0.45); seg(dx - 0.75, zf, dx + 0.75, zf, g0 + 2.2, yF, 0.45);
  const zF = D / 2 + jet - 0.1, xu = W / 2 - 0.1;
  seg(-W / 2, -D / 2 + 0.1, W / 2, -D / 2 + 0.1, yF, yT, 0.2); seg(-W / 2, zF, W / 2, zF, yF, yT, 0.2); seg(-xu, -D / 2, -xu, D / 2 + jet, yF, yT, 0.2); seg(xu, -D / 2, xu, D / 2 + jet, yF, yT, 0.2);
  const hx = sg * (W / 2 - 1.35), zb = D / 2 - 1.25, zt = zb - 4.2;   // guarda-corpo do vão da escada (só movimento)
  seg(hx, zt, hx, zb, yF, yF + 1.0, 0.1, false); seg(hx, zb, sg * (W / 2 - 0.2), zb, yF, yF + 1.0, 0.1, false);
  ROW_SEGS.set(e, { key, segs: out }); return out;
}
def('city-rowhouse-top', {
  label: 'Sobrado: andares de cima e telhado', category: 'Cidade medieval', icon: '🏘️', hidden: true, collider: 'none', surface: 'tile',
  defaults: { w: 7.5, d: 9, floors: 3, seed: 1, tone: 0, jet: 0.5, pulley: true },
  build: p => {
    const { W, D, F, seed, jet, tone } = rowDims(p), pulley = p.pulley !== false, g = grp();
    CM(g, `crt:${W}:${D}:${F}:${seed}:${tone}:${jet}:${pulley}`, (add, k) => {
      const R = rng(seed * 733 + F), pl = C.plaster[tone], pl2 = C.plaster[(tone + 3) % 7];
      for (let f = 2; f < F; f++) {   // andares fechados (sem interior); y = 0 é o teto do 1º andar
        const y = (f - 2) * 3, dj = jet * f, front = D / 2 + dj, dd = D + dj;
        k.box(W + 0.12, 0.34, dd + 0.05, C.timber, 0, y, dj / 2);
        for (let c = 0; c < 4; c++) k.box(0.22, 0.4, 0.55 + jet, C.wood2, -W / 2 + 0.35 + c * (W - 0.7) / 3, y - 0.4, D / 2 + dj / 2 + 0.1);
        k.box(W, 3 - 0.34, dd, f % 2 ? pl : pl2, 0, y + 0.34, dj / 2);
        rowTimber(k, R, W, y + 0.34, 3 - 0.34, front, null);
        for (const s of [-1, 1]) k.box(0.06, 0.5, 0.5, C.glass, s * (W / 2 + 0.02), y + 1.3, -D * 0.12);
      }
      const yr = (F - 2) * 3, dj = jet * (F - 1), front = D / 2 + dj, rh = Math.min(W * 0.78, 6.4);
      gable(add, pl2, 0, yr, dj / 2, W - 0.1, rh * 0.98, D + dj - 0.1, 0);
      gable(add, tone % 2 ? C.slate : C.tile, 0, yr - 0.04, dj / 2, W + 0.9, rh + 0.25, D + dj + 0.9, 0);
      const fg = prism(W - 0.15, rh * 0.93, 0.12); fg.userData.temp = true; add(fg, pl2, 0, yr, front + 0.1, 0, 0, 0);
      k.rod([-W / 2 + 0.2, yr + 0.05, front + 0.17], [0, yr + rh * 0.9, front + 0.17], 0.05, C.timber, 4); k.rod([W / 2 - 0.2, yr + 0.05, front + 0.17], [0, yr + rh * 0.9, front + 0.17], 0.05, C.timber, 4);
      k.box(W - 0.3, 0.14, 0.1, C.timber, 0, yr + 0.1, front + 0.17);
      k.box(1.0, 1.3, 0.1, C.dark, 0, yr + rh * 0.28, front + 0.18);
      k.box(1.14, 0.1, 0.16, C.timber, 0, yr + rh * 0.28 + 1.3, front + 0.2); k.box(0.1, 1.3, 0.16, C.timber, -0.57, yr + rh * 0.28, front + 0.2); k.box(0.1, 1.3, 0.16, C.timber, 0.57, yr + rh * 0.28, front + 0.2);
      if (pulley) {
        const by = yr + rh * 0.28 + 1.6, bz = front + 0.2;
        k.box(0.16, 0.16, 1.4, C.wood2, 0, by, bz + 0.4); k.rod([0, by, bz + 0.5], [0, by - 0.5, bz - 0.1], 0.05, C.wood2, 4);
        k.cyl(0.2, 0.2, 0.08, C.iron, 0, by - 0.15, bz + 1.0, 12, PI / 2);
        k.rod([0, by - 0.15, bz + 1.15], [0, by - 2.6, bz + 1.15], 0.012, '#6a5a3a', 4);
        k.box(0.5, 0.3, 0.5, C.wood, 0, by - 3.0, bz + 1.15); k.box(0.1, 0.35, 0.02, C.iron, 0, by - 2.62, bz + 1.15);
      }
      const cx = (seed % 3 - 1) * W * 0.25;
      k.box(0.8, rh * 0.9 + 1.6, 0.8, C.stone2, cx + W * 0.2, yr - 0.2, -D * 0.2); k.box(1.0, 0.18, 1.0, C.stone3, cx + W * 0.2, yr + rh * 0.9 + 1.4, -D * 0.2);
    }, 0.85);
    return g;
  },
});
def('city-rowhouse-floor', {
  label: 'Sobrado: piso', category: 'Cidade medieval', icon: '🟫', hidden: true, collider: 'none', surface: 'wood',
  defaults: { w: 7.5, d: 9, jet: 0.5, lv: 0, sg: 1 },
  build: p => {
    const { W, D, jet } = rowDims(p), lv = p.lv | 0, sg = +p.sg < 0 ? -1 : 1, T = ROW_T, g = grp(), key = `crf:${W}:${D}:${jet}:${lv}:${sg}`;
    const zb = D / 2 - 1.25, zt = zb - 4.2, hx = sg * (W / 2 - 1.35), wx = sg * (W / 2 - T.U), xn = -wx;   // vão da escada: x entre hx e wx, z entre zt e zb
    const z0 = -D / 2 + T.U, z1 = D / 2 + jet - T.U, wd = W - 2 * T.U;
    SM(g, key, (add, k) => {
      if (!lv) { k.box(W - 2 * T.S + 0.02, 0.3, D - 2 * T.F + 0.02, '#9a7a58', 0, -0.3, 0); return; }   // térreo: topo em y = 0
      k.box(wd, 0.22, zt - z0, '#9a7a58', 0, -0.22, (z0 + zt) / 2);                                     // 1º andar: atrás da escada
      k.box(Math.abs(hx - xn), 0.22, zb - zt, '#9a7a58', (hx + xn) / 2, -0.22, (zt + zb) / 2);           // ao lado do vão
      k.box(wd, 0.22, z1 - zb, '#9a7a58', 0, -0.22, (zb + z1) / 2);                                      // na frente do vão
    }, 'planks');
    if (lv) CM(g, key + 'R', (add, k) => {   // guarda-corpo do vão (1 m): lado de dentro e frente
      for (let z = zt; z <= zb + 0.01; z += (zb - zt) / 4) k.box(0.08, 0.95, 0.08, C.timber, hx, 0, z);
      k.box(0.08, 0.06, zb - zt, C.wood2, hx, 0.95, (zt + zb) / 2); k.box(0.06, 0.06, zb - zt, C.wood2, hx, 0.45, (zt + zb) / 2);
      k.box(Math.abs(wx - hx), 0.06, 0.08, C.wood2, (hx + wx) / 2, 0.95, zb); k.box(0.08, 0.95, 0.08, C.timber, (hx + wx) / 2, 0, zb);
    }, 0.8);
    return g;
  },
});
def('city-rowhouse-stairs', {
  label: 'Sobrado: escada', category: 'Cidade medieval', icon: '🪜', hidden: true, collider: 'box', surface: 'wood',
  defaults: { w: 1.0, length: 4.2, height: 3, steps: 14 },
  build: p => {   // degraus maciços até o chão (como a escada 'stairs'), sobem para +Z; corrimão do lado de dentro fica no guarda-corpo do piso
    const w = Math.max(0.6, +p.w || 1), len = Math.max(1, +p.length || 4.2), hgt = Math.max(0.5, +p.height || 3), n = Math.max(2, p.steps | 0 || 14), run = len / n, g = grp();
    SM(g, `crs:${w}:${len}:${hgt}:${n}`, (add, k) => { for (let i = 0; i < n; i++) k.box(w, (i + 1) * hgt / n, run, i % 2 ? '#8a6a48' : '#94724e', 0, 0, i * run + run / 2); }, 'planks');
    return g;
  },
});

registerCity();
