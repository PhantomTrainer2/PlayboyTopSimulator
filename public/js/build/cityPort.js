// V8 (D3b, 5.3) — peças da CIDADE MEDIEVAL MONUMENTAL, parte 3: distrito portuário.
//   pack:city-quay    cais de pedra (laje elevada, bitolas de amarração, argolas); eixo ao longo de X, água do lado +Z
//   pack:city-pier    píer de madeira que avança sobre o rio (tabuado, estacas, cabeços, lampião)
//   pack:city-crane   guindaste de roda de pisar (treadwheel): torre de madeira, roda grande que gira, lança com cabo e gancho
//   pack:city-boat    barco mercante (casco, mastro, vela enrolada, carga); balança na água
//   pack:city-bridge  ponte de pedra habitada: arcos ogivais, pilares com quebra-mar (espuma na água), tabuleiro andável e lojas de 2 andares nos dois lados
import { THREE, PI, M, grp, rng, part, def, SM, CM, GLOW, C, gable, pyr, arch, registerCity, localRect } from './cityKit.js';

const PLANK = '#8a6a42', PLANK2 = '#7a5c38', DECK = '#9a7a4e';

// ======================== CAIS
def('city-quay', {
  label: 'Cais de pedra', category: 'Cidade medieval', icon: '⚓', collider: 'none', surface: 'stone',
  defaults: { length: 12, depth: 3.2, h: 0.75 },
  build: p => {
    const L = Math.max(2, Math.min(40, +p.length || 12)), Dp = Math.max(1.5, Math.min(8, +p.depth || 3.2)), h = Math.max(0.3, Math.min(1.5, +p.h || 0.75));
    const g = grp();
    SM(g, `cquay:${L}:${Dp}:${h}`, (add, k) => {
      const R = rng(Math.round(L * 7 + Dp));
      k.box(L, h + 1.0, Dp, C.stone3, 0, -1.0, 0);                                                     // paramento até o leito
      k.box(L + 0.1, 0.3, Dp + 0.2, C.ashlar2, 0, h - 0.3, 0);                                         // coroamento (laje)
      for (let x = -L / 2 + 0.5; x < L / 2 - 0.3; x += 1.1 + R() * 0.4) k.box(0.05, 0.3, Dp + 0.22, C.stone2, x, h - 0.3, 0);   // juntas
      for (let x = -L / 2 + 0.9; x < L / 2 - 0.5; x += 1.6) k.box(0.7 + R() * 0.3, 0.5, 0.06, C.stone2, x, h - 1.0, Dp / 2 + 0.03);    // fiadas visíveis
    }, 'stone');
    CM(g, `cquayW:${L}:${Dp}:${h}`, (add, k) => {
      for (let x = -L / 2 + 1.2; x < L / 2 - 0.6; x += 4) { k.cyl(0.16, 0.2, 0.55, C.iron, x, h, Dp / 2 - 0.45, 8); k.cyl(0.24, 0.16, 0.12, C.iron, x, h + 0.55, Dp / 2 - 0.45, 8); }
      for (let x = -L / 2 + 3.2; x < L / 2 - 1; x += 6) k.torus(0.16, 0.03, C.iron, x, h - 0.3, Dp / 2 + 0.07, 0, 0);
      // caixotes e barris no cais
      const R = rng(Math.round(L * 13));
      for (let i = 0, x = -L / 2 + 1.5; x < L / 2 - 1 && i < 6; x += 3.2 + R() * 2, i++) { if (R() < 0.5) k.box(0.8, 0.7, 0.8, '#8a6a3a', x, h, -Dp / 2 + 0.8, R() * 0.5); else k.cyl(0.35, 0.35, 0.8, '#7a5a30', x, h, -Dp / 2 + 0.8, 10); k.box(0.7, 0.6, 0.7, '#9a7a48', x + 0.7, h, -Dp / 2 + 0.9, R()); }
    }, 0.9);
    return g;
  },
}, [12, 3.4, 0, 'Cais de pedra', 'none']);

// ======================== PÍER
def('city-pier', {
  label: 'Píer de madeira', category: 'Cidade medieval', icon: '🪝', collider: 'none', surface: 'wood',
  defaults: { length: 9, width: 2.6, y: 0.55 },
  build: p => {
    const L = Math.max(3, Math.min(20, +p.length || 9)), W = Math.max(1.4, Math.min(5, +p.width || 2.6)), y = +p.y || 0.55;
    const g = grp();
    CM(g, `cpier:${L}:${W}:${y}`, (add, k) => {
      const R = rng(Math.round(L * 3 + W));
      for (let z = 0.15; z < L; z += 0.3) k.box(W, 0.08, 0.27, R() < 0.5 ? PLANK : PLANK2, 0, y - 0.08, z - L / 2 + 0.0);       // tábuas (eixo ao longo de Z, ponta em +Z)
      for (const x of [-W / 2 + 0.2, W / 2 - 0.2]) k.box(0.14, 0.18, L, C.wood2, x, y - 0.3, 0);
      for (let z = -L / 2 + 0.5; z <= L / 2 - 0.3; z += 2.4) for (const x of [-W / 2 + 0.2, W / 2 - 0.2]) k.cyl(0.11, 0.13, y + 2.6, C.wood2, x, -2.2, z, 7);
      for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) { k.cyl(0.14, 0.17, 0.5, C.wood2, x, y, L / 2 - 0.4, 8); k.cyl(0.14, 0.17, 0.5, C.wood2, x, y, -L / 2 + 1.0, 8); }
      k.rod([-W / 2 + 0.1, y, 0], [-W / 2 + 0.1, y + 2.4, 0], 0.045, C.wood2, 5); k.rod([-W / 2 + 0.1, y + 2.4, 0], [-W / 2 + 0.7, y + 2.4, 0], 0.035, C.iron, 4); k.box(0.2, 0.28, 0.2, '#e8c060', -W / 2 + 0.7, y + 2.1, 0);
      for (let i = 0; i < 3; i++) k.box(0.55, 0.5, 0.55, '#9a7a48', (i - 1) * 0.6, y, -L / 2 + 2.2 + (i % 2) * 0.6, R());
      k.cyl(0.3, 0.3, 0.1, '#6a5a3a', W / 2 - 0.5, y, L / 2 - 1.5, 10); k.cyl(0.22, 0.22, 0.14, '#6a5a3a', W / 2 - 0.5, y + 0.1, L / 2 - 1.5, 10);   // rolo de corda
    }, 0.9);
    return g;
  },
}, [2.8, 9, 0, 'Píer de madeira', 'none']);

// ======================== GUINDASTE DE RODA DE PISAR
def('city-crane', {
  label: 'Guindaste treadwheel', category: 'Cidade medieval', icon: '🏗️', collider: 'box', surface: 'wood',
  defaults: { h: 9, seed: 1 },
  build: p => {
    const H = Math.max(6, Math.min(14, +p.h || 9)), seed = (p.seed | 0) || 1;
    const g = grp();
    SM(g, `ccraneS:${H}`, (add, k) => { k.box(3.4, 0.5, 3.4, C.stone3, 0, 0, 0); k.box(3.0, 0.3, 3.0, C.stone2, 0, 0.5, 0); }, 'stone');
    CM(g, `ccraneW:${H}`, (add, k) => {
      // torre de madeira (prumos em A, travessas e cruzetas), cabine do mestre e telhadinho
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.rod([sx * 1.4, 0.8, sz * 1.4], [sx * 0.55, H, sz * 0.55], 0.13, C.wood2, 6);
      for (let y = 1.8; y < H - 0.5; y += 1.6) { const w = 1.4 - (y / H) * 0.85; k.box(w * 2, 0.12, 0.14, C.wood, 0, y, w); k.box(w * 2, 0.12, 0.14, C.wood, 0, y, -w); k.box(0.14, 0.12, w * 2, C.wood, w, y, 0); k.box(0.14, 0.12, w * 2, C.wood, -w, y, 0); }
      k.box(1.6, 0.9, 1.6, C.wood, 0, H, 0); gable(add, C.tile, 0, H + 0.9, 0, 2.2, 0.9, 2.2, 0);
      // a roda de pisar (eixo X) sai do lado: aro duplo e travessas; fica no grupo animado abaixo
      // plataforma de carga e caixotes
      k.box(2.4, 0.1, 1.4, PLANK, 0, 0.8, 2.4); for (let i = 0; i < 3; i++) k.box(0.7, 0.55, 0.7, '#9a7a48', -0.6 + i * 0.6, 0.9, 2.4 + (i % 2) * 0.1);
    }, 0.9);
    // lança giratória (animada): braço, contrapeso, cabo e gancho
    const jib = part(grp());
    jib.position.set(0, H + 0.5, 0);
    M(jib, colored2(`ccraneJ:${H}`, (add, k) => {
      k.box(0.22, 0.22, 7.2, C.wood2, 0, 0, 2.4);                       // lança para +Z (rio)
      k.box(0.22, 0.22, 2.4, C.wood2, 0, 0, -1.4); k.box(1.0, 0.8, 0.8, '#6b5a3a', 0, -0.6, -2.4);        // contrapeso
      k.rod([0, 0.1, 0], [0, 1.6, 0.8], 0.06, C.wood2, 4); k.rod([0, 1.6, 0.8], [0, 0.1, 5.6], 0.025, '#6a5a3a', 4);
      k.cyl(0.22, 0.22, 0.12, C.iron, 0, -0.05, 5.7, 10, 0, PI / 2);
    }), vcolStd);
    const hook = part(grp()); hook.position.set(0, 0, 5.7);
    M(hook, colored2('ccraneH', (add, k) => { k.rod([0, 0, 0], [0, -H + 1.4, 0], 0.014, '#6a5a3a', 4); k.box(0.1, 0.4, 0.1, C.iron, 0, -H + 1.0, 0); k.box(0.9, 0.7, 0.9, '#9a7a48', 0, -H + 0.3, 0); }), vcolStd);
    jib.add(hook); g.add(jib);
    // roda de pisar (diâmetro 4,2 m) no lado -X, com 12 raios e degraus por dentro; gira devagar
    const wheel = part(grp()); wheel.position.set(-1.9, 3.0, 0);
    M(wheel, colored2('ccraneR', (add, k) => {
      for (const sx of [-0.45, 0.45]) k.torus(2.1, 0.09, C.wood2, sx, 0, 0, 0, PI / 2);
      for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; for (const sx of [-0.45, 0.45]) k.rod([sx, 0, 0], [sx, Math.cos(a) * 2.1, Math.sin(a) * 2.1], 0.05, C.wood, 4); k.box(0.95, 0.06, 0.4, '#8a6a3a', 0, Math.cos(a) * 2.0, Math.sin(a) * 2.0, 0, a); }
      k.cyl(0.14, 0.14, 1.4, C.iron, 0, 0, 0, 8, 0, PI / 2);
    }), vcolStd);
    g.add(wheel);
    g.userData.animated = true;
    const ph = seed * 0.9;
    return { object: g, tick: (dt, t) => { wheel.rotation.x = t * 0.18; jib.rotation.y = Math.sin(t * 0.12 + ph) * 0.35; hook.rotation.z = Math.sin(t * 1.1 + ph) * 0.03; } };
  },
}, [3.6, 3.6, 1, 'Guindaste treadwheel']);

// ======================== BARCO MERCANTE
def('city-boat', {
  label: 'Barco mercante', category: 'Cidade medieval', icon: '⛵', collider: 'none', surface: 'wood',
  defaults: { len: 9, seed: 1 },
  build: p => {
    const L = Math.max(5, Math.min(16, +p.len || 9)), seed = (p.seed | 0) || 1, Wd = L * 0.3;
    const g = grp();
    const body = part(grp());
    // casco: contorno em planta extrudado (proa em +Z)
    const pts = [];
    for (let i = 0; i <= 12; i++) { const u = i / 12, z = -L / 2 + u * L, hw = Wd / 2 * Math.pow(Math.sin(Math.min(1, 0.25 + u * 0.78) * PI * 0.5), 0.6) * (u > 0.8 ? (1 - (u - 0.8) / 0.2 * 0.92) : 1); pts.push([hw, z]); }
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], -pts[0][1]);
    for (const [x, z] of pts) sh.lineTo(x, -z);
    for (let i = pts.length - 1; i >= 0; i--) sh.lineTo(-pts[i][0], -pts[i][1]);
    sh.closePath();
    M(body, colored2(`cboatH:${L}`, (add, k) => {
      const hull = new THREE.ExtrudeGeometry(sh, { depth: 0.95, bevelEnabled: false }); hull.rotateX(-PI / 2); hull.userData.temp = true;
      add(hull, '#5a3c22', 0, -0.35, 0);
      const inner = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false }); inner.rotateX(-PI / 2); inner.userData.temp = true;
      add(inner, '#8a6a42', 0, 0.5, 0, 0, 0, 0, 0.86, 1, 0.9);                                     // convés (menor)
      for (const s of [-1, 1]) for (let i = 1; i < pts.length - 1; i++) k.rod([s * pts[i - 1][0], 0.58, pts[i - 1][1]], [s * pts[i][0], 0.58, pts[i][1]], 0.05, '#3a2614', 4);     // borda
      k.box(Wd * 0.6, 0.9, 1.6, '#6a4a2a', 0, 0.55, -L * 0.36); gable(add, C.tile2, 0, 1.45, -L * 0.36, Wd * 0.7, 0.45, 1.8, 0);   // cabine da popa
      k.rod([0, 0.5, L * 0.12], [0, 5.4, L * 0.12], 0.09, '#3a2614', 6);                           // mastro
      k.rod([0, 4.3, L * 0.12], [0, 4.3, L * 0.12 + 0.01], 0.01, C.iron, 3); k.box(Wd * 1.4, 0.14, 0.14, '#3a2614', 0, 4.4, L * 0.12);   // verga
      k.cyl(0.2, 0.2, Wd * 1.35, '#d8cdb0', 0, 4.15, L * 0.12, 10, 0, PI / 2);                      // vela enrolada
      for (const s of [-1, 1]) k.rod([s * Wd * 0.45, 0.6, L * 0.12 + 0.2], [0, 5.3, L * 0.12], 0.012, '#5a4a30', 3);
      const R = rng(seed * 41);
      for (let i = 0; i < 6; i++) { const x = (R() - 0.5) * Wd * 0.5, z = -L * 0.15 + (i % 3) * 0.9 - 0.4; if (i % 2) k.cyl(0.3, 0.3, 0.7, '#7a5a30', x, 0.58, z, 10); else k.box(0.75, 0.6, 0.75, R() < 0.5 ? '#8a6a3a' : '#a88a58', x, 0.58, z, R()); }
      for (let i = 0; i < 3; i++) k.box(0.6, 0.35, 0.4, '#d8cdb0', (i - 1) * 0.5, 0.58, L * 0.32);           // sacos
      k.rod([0, 0.55, L / 2 - 0.1], [0, 1.1, L / 2 + 0.5], 0.06, '#5a3c22', 4);                       // gurupés
      k.box(0.18, 0.28, 0.18, '#e8c060', Wd / 2 - 0.1, 1.3, -L * 0.42); k.rod([Wd / 2 - 0.1, 0.55, -L * 0.42], [Wd / 2 - 0.1, 1.2, -L * 0.42], 0.03, C.iron, 4);     // lampião
    }), vcolStd);
    g.add(body);
    g.userData.animated = true;
    const ph = seed * 1.7;
    return { object: g, tick: (dt, t) => { body.position.y = Math.sin(t * 0.9 + ph) * 0.05; body.rotation.z = Math.sin(t * 0.7 + ph) * 0.025; body.rotation.x = Math.sin(t * 0.6 + ph * 2) * 0.012; } };
  },
}, [3.2, 9.5, 0, 'Barco mercante', 'none']);

// ======================== PONTE HABITADA
// Eixo ao longo de X (pontas em ±L/2), largura em Z. A água corre por baixo (a cena põe a ponte atravessando o rio). params: { L, W, seed, shops }
const bridgeH = (L, x) => { const u = Math.min(1, Math.min(x + L / 2, L / 2 - x) / 6.5); return 0.4 + 2.4 * u * u * (3 - 2 * u); };
/** Arco elíptico de aduelas (caixas) no plano XY (rx × ry), centro (x, y, z), espessura t. */
function archE(k, rx, ry, t, color, x, y, z, n = 11) { for (let i = 0; i < n; i++) { const a0 = i / n * PI, a1 = (i + 1) / n * PI, am = (a0 + a1) / 2, px = Math.cos(am) * rx, py = Math.sin(am) * ry, tx = -Math.sin(am) * rx, ty = Math.cos(am) * ry; k.box(Math.hypot(tx, ty) * PI / n + 0.04, t, t * 1.2, color, x + px, y + py - t / 2, z, 0, 0, Math.atan2(ty, tx)); } }
def('city-bridge', {
  label: 'Ponte de pedra habitada', category: 'Cidade medieval', icon: '🌉', collider: 'none', surface: 'stone',
  defaults: { L: 28, W: 8.6, seed: 1, shops: true },
  build: p => {
    const L = Math.max(16, Math.min(60, +p.L || 28)), W = Math.max(5, Math.min(12, +p.W || 8.6)), seed = (p.seed | 0) || 1, shops = p.shops !== false;
    const g = grp(), key = `cbr:${L}:${W}:${seed}:${shops}`;
    const nA = Math.max(2, Math.round((L - 8) / 8)), span = (L - 6) / nA;     // vão entre pilares
    SM(g, key, (add, k) => {
      const R = rng(seed * 223);
      // tabuleiro em lajes curtas acompanhando o perfil (andável: malha visível) e muretas laterais
      for (let x = -L / 2 + 0.25; x < L / 2; x += 0.5) {
        const y = bridgeH(L, x), y2 = bridgeH(L, x + 0.5);
        k.box(0.52, 0.6, W, R() < 0.5 ? C.ashlar2 : C.ashlar, x, y - 0.6, 0, 0, 0, Math.atan2(y2 - y, 0.5));
      }
      // pilares com quebra-mar (cutwater) a montante e a jusante, e arcos de aduelas entre eles
      const yd = bridgeH(L, 0);
      for (let i = 0; i <= nA; i++) {
        const x = -L / 2 + 3 + i * span;
        if (i === 0 || i === nA) { k.box(2.6, 2.4, W + 0.4, C.stone3, x, -1.6, 0); continue; }
        k.box(1.9, yd + 2.4, W - 0.4, C.stone3, x, -2.4, 0);
        for (const s of [-1, 1]) { const wedge = new THREE.CylinderGeometry(0.95, 0.95, yd + 1.2, 3); wedge.userData.temp = true; add(wedge, C.stone2, x, (yd - 1.2) / 2, s * (W / 2 - 0.65), 0, s > 0 ? 0 : PI, 0); }
      }
      for (let i = 0; i < nA; i++) {
        const x = -L / 2 + 3 + (i + 0.5) * span, rx = span / 2 - 0.95, ry = Math.min(2.3, yd - 0.6);
        for (const s of [-1, 1]) { archE(k, rx, ry, 0.5, C.ashlar2, x, -0.2, s * (W / 2 - 0.2)); k.box(span - 1.9, Math.max(0.3, yd - 0.5 - (ry - 0.2)), 0.45, C.stone3, x, ry - 0.1, s * (W / 2 - 0.2)); }
      }
    }, 'stone');
    CM(g, key + 'W', (add, k) => {
      const R = rng(seed * 331), tones = [0, 2, 4, 5, 1, 3];
      // lojas dos dois lados (2 andares, balanço sobre a água, telhado de 2 águas); passagem central livre de ~4 m
      if (shops) {
        const ns = Math.floor((L - 9) / 3.7);
        for (const side of [-1, 1]) for (let i = 0; i < ns; i++) {
          const x = -((ns - 1) / 2) * 3.7 + i * 3.7, y = bridgeH(L, 0), zc = side * (W / 2 - 1.45), dd = 2.9, wd = 3.5, tone = tones[(i + (side > 0 ? 2 : 0)) % 6];
          k.box(wd, 3.0, dd, C.plaster[tone], x, y - 0.05, zc);                                      // térreo
          k.box(wd + 0.15, 0.2, dd + 0.15, C.timber, x, y + 2.9, zc);
          k.box(wd, 2.6, dd + 0.5, C.plaster[(tone + 2) % 7], x, y + 3.05, zc + side * 0.25);        // andar de cima em balanço sobre a água
          for (let b = 0; b <= 3; b++) k.box(0.14, 2.6, 0.08, C.timber, x - wd / 2 + 0.1 + b * (wd - 0.2) / 3, y + 3.05, zc + side * (dd / 2 + 0.52));
          k.box(1.1, 1.0, 0.1, C.glass, x, y + 3.9, zc + side * (dd / 2 + 0.54)); k.box(1.3, 0.12, 0.2, C.timber, x, y + 3.85, zc + side * (dd / 2 + 0.56));
          gable(add, i % 2 ? C.slate : C.tile, x, y + 5.65, zc + side * 0.25, dd + 0.9, 1.7, wd + 0.5, PI / 2);
          // porta e vitrine para a passagem central, com toldo e placa pendurada
          const fz = zc - side * (dd / 2 + 0.02);
          k.box(0.9, 2.0, 0.1, C.wood, x - 0.7, y - 0.05, fz); k.box(1.2, 0.9, 0.08, C.glass, x + 0.7, y + 0.8, fz); k.box(wd, 0.4, 0.7, '#9a4a3a', x, y + 2.4, fz - side * 0.3, 0, side * 0.4);
          k.box(0.05, 0.5, 0.6, '#c9a56a', x + wd / 2 - 0.2, y + 2.0, fz - side * 0.6); k.rod([x + wd / 2 - 0.2, y + 2.4, fz], [x + wd / 2 - 0.2, y + 2.4, fz - side * 0.7], 0.03, C.iron, 4);
          const cx = x + (i % 3 - 1) * 0.5; k.box(0.5, 1.1, 0.5, C.stone2, cx, y + 5.4, zc - side * 0.3); // chaminé
        }
      }
      // lampiões nos extremos da pista e marcos de pedra
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * (L / 2 - 1.2), y = bridgeH(L, x); k.cyl(0.14, 0.17, 1.2, '#6b6256', x, y, sz * (W / 2 - 0.25), 8); k.rod([x, y + 1.2, sz * (W / 2 - 0.25)], [x, y + 3.2, sz * (W / 2 - 0.25)], 0.05, C.iron, 4); k.box(0.24, 0.34, 0.24, '#e8c060', x, y + 3.0, sz * (W / 2 - 0.25)); }
    }, 0.85);
    return g;
  },
  segments(e, root) {
    const L = +e.params?.L || 28, W = +e.params?.W || 8.6;
    if (e.params?.shops === false) return [];
    const ns = Math.floor((L - 9) / 3.7), out = [];
    const y = e.position?.[1] || 0; // P5 5.1: localRect soma o y da peça; 8,0 e 0,9 já são alturas do mundo (ponte em y = PL − 0,4)
    for (const side of [-1, 1]) { const zc = side * (W / 2 - 1.45); out.push(...localRect(e, root, 0, zc, (ns * 3.7) / 2, 1.45, 8.0 - y, 0.9 - y)); }
    return out;
  },
}, [28, 8.8, 0, 'Ponte habitada', 'none']);

import { colored as colored2, vcol } from './kit3d.js';
const vcolStd = vcol(0.85, 0);
export { bridgeH };

registerCity();
