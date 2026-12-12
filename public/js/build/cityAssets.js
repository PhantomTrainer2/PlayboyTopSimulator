// V8 (D3b, 5.3) — peças da CIDADE MEDIEVAL MONUMENTAL, parte 1: sistema defensivo e detalhes de rua.
//   pack:city-tower      torre de 16 m (redonda ou quadrada) com talude, seteiras, mata-cães (corbéis) e ameias; `stage` = só o andar de
//                        cima, para empilhar sobre a torre entrável (7 m) do portão; `roof` cone de cobre oxidado ou ameias
//   pack:city-talus      talude de pedra encostado na base da muralha (faixa de comprimento L)
//   pack:city-barbican   barbacã: pátio de saída diante do portão (2 muros laterais, 2 torrinhas, portal com grade/portcullis levantada)
//   pack:city-signpost   placa de orientação medieval (poste com 2–3 tábuas em seta)
//   pack:city-clothesline varal entre dois pontos (peças de roupa balançam)
//   pack:city-banner     estandarte de rua (mastro, pano longo que ondula)
//   pack:city-flock      bando de aves em voo (UMA malha instanciada, matrizes pré-alocadas, atualizada no tick)
//   pack:city-scaffold   casa em obra: esqueleto de madeira, andaimes, escada, pedras empilhadas e guincho
// Tudo é malha fundida de cor por vértice (1–3 desenhos por peça), sem luz própria.
import { THREE, PI, M, grp, rng, part, def, SM, CM, GLOW, C, gable, pyr, arch, registerCity, localRect } from './cityKit.js';
import { mat, box as boxGeo } from './kit3d.js';

const hex = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);

// ======================== TORRE DE 16 m
def('city-tower', {
  label: 'Torre da muralha (16 m)', category: 'Cidade medieval', icon: '🏰', collider: 'box', surface: 'stone',
  defaults: { r: 3.4, h: 16, y0: 0, shape: 'round', roof: 'cone', color: '#7a1420', seed: 1, stage: false },
  build: p => {
    const r = Math.max(2, Math.min(5.5, +p.r || 3.4)), H = Math.max(6, Math.min(30, +p.h || 16)), y0 = Math.max(0, +p.y0 || 0);
    const sq = p.shape === 'square', stage = !!p.stage, roof = p.roof || 'cone', flag = hex(p.color) || '#7a1420', seed = (p.seed | 0) || 1;
    const g = grp();
    const key = `ctw:${r}:${H}:${y0}:${sq}:${stage}:${seed}`;
    SM(g, key, (add, k) => {
      const R = rng(seed * 131 + 7);
      const body = (rr, h, col, y) => (sq ? k.box(rr * 2, h, rr * 2, col, 0, y, 0) : k.cyl(rr, rr * 1.01, h, col, 0, y, 0, 22));
      if (!stage) { // talude (base alargada) e embasamento
        if (sq) { k.box(r * 2 + 1.1, 0.9, r * 2 + 1.1, C.stone3, 0, 0, 0); k.box(r * 2 + 0.55, 0.9, r * 2 + 0.55, C.stone2, 0, 0.9, 0); }
        else { k.cyl(r * 1.16, r * 1.3, 0.9, C.stone3, 0, 0, 0, 22); k.cyl(r * 1.04, r * 1.16, 0.9, C.stone2, 0, 0.9, 0, 22); }
      }
      const yb = stage ? y0 : 1.8, hh = H - 0.7 - yb;
      body(r, hh, C.stone, yb);
      for (let y = yb + 3.6; y < H - 1.5; y += 3.6) { if (sq) k.box(r * 2 + 0.16, 0.18, r * 2 + 0.16, C.stone2, 0, y, 0); else k.cyl(r * 1.03, r * 1.03, 0.18, C.stone2, 0, y, 0, 22); }
      // seteiras (3 fiadas, deslocadas) com moldura
      const rows = [yb + 2.0, yb + 5.6, yb + 9.4].filter(y => y < H - 2.2);
      rows.forEach((y, ri) => {
        const n = sq ? 4 : 5;
        for (let j = 0; j < n; j++) {
          const a = (j / n) * PI * 2 + ri * 0.5 + (stage ? 0.25 : 0);
          const x = Math.sin(a) * (r + 0.02), z = Math.cos(a) * (r + 0.02);
          if (sq) { const q = Math.round(a / (PI / 2)) * PI / 2; k.box(0.5, 1.1, 0.14, C.stone2, Math.sin(q) * (r + 0.02), y - 0.05, Math.cos(q) * (r + 0.02), q); k.box(0.16, 0.95, 0.16, C.dark, Math.sin(q) * (r + 0.06), y, Math.cos(q) * (r + 0.06), q); }
          else { k.box(0.5, 1.1, 0.14, C.stone2, x, y - 0.05, z, a); k.box(0.16, 0.95, 0.16, C.dark, Math.sin(a) * (r + 0.06), y, Math.cos(a) * (r + 0.06), a); }
        }
      });
      // mata-cães: corbéis (mísulas) sob o coroamento projetado; fendas escuras entre eles
      const yc = H - 0.7;
      if (sq) { k.box(r * 2 + 1.0, 0.5, r * 2 + 1.0, C.stone2, 0, yc, 0); }
      else { k.cyl(r * 1.24, r * 1.24, 0.5, C.stone2, 0, yc, 0, 22); }
      const nc = sq ? 12 : Math.max(14, Math.round(r * 5));
      for (let j = 0; j < nc; j++) {
        const a = (j / nc) * PI * 2;
        if (sq) { const t = j / nc * 4, side = Math.floor(t), u = (t - side) - 0.5, q = side * PI / 2, rr = r + 0.38; k.box(0.34, 0.45, 0.5, C.stone3, Math.sin(q) * rr + Math.cos(q) * u * r * 1.9, yc - 0.42, Math.cos(q) * rr - Math.sin(q) * u * r * 1.9, q); }
        else { k.box(0.34, 0.45, 0.5, C.stone3, Math.sin(a) * (r + 0.5), yc - 0.42, Math.cos(a) * (r + 0.5), a); k.box(0.2, 0.3, 0.08, C.dark, Math.sin(a + PI / nc) * (r + 0.86), yc - 0.3, Math.cos(a + PI / nc) * (r + 0.86), a + PI / nc); }
      }
      // parapeito com merlões
      const pr = sq ? r + 0.5 : r * 1.24, nm = sq ? 16 : Math.max(12, Math.round(pr * 4.2));
      for (let j = 0; j < nm; j++) {
        if (sq) { const t = j / nm * 4, side = Math.floor(t), u = (t - side) - 0.5, q = side * PI / 2; k.box(0.62, 0.95, 0.4, C.stone, Math.sin(q) * pr + Math.cos(q) * u * (pr * 2 - 0.7), yc + 0.5, Math.cos(q) * pr - Math.sin(q) * u * (pr * 2 - 0.7), q); }
        else { const a = (j / nm) * PI * 2; k.box(0.62, 0.95, 0.4, R() < 0.5 ? C.stone : C.ashlar2, Math.sin(a) * (pr - 0.15), yc + 0.5, Math.cos(a) * (pr - 0.15), a); }
      }
    }, 'stone');
    CM(g, key + 'T', (add, k) => {
      const yTop = H - 0.2;
      if (roof === 'cone') {
        if (sq) pyr(add, C.verd, 0, yTop + 0.9, 0, r * 1.55, r * 1.6, 4); else k.cone(r * 1.4, r * 1.9, C.verd, 0, yTop + 0.9, 0, 22);
        const top = yTop + 0.9 + (sq ? r * 1.6 : r * 1.9);
        k.rod([0, top - 0.2, 0], [0, top + 2.6, 0], 0.045, C.iron);
        k.box(1.5, 0.8, 0.03, flag, 0.78, top + 1.9, 0); k.box(0.55, 0.22, 0.04, C.gold, 0.85, top + 2.25, 0);
        k.sph(0.16, C.gold, 0, top - 0.05, 0);
      } else {
        // terraço de ameias: piso de tábuas e mastro
        k.cyl(r * 1.2, r * 1.2, 0.12, C.wood2, 0, yTop + 0.5, 0, 22);
        k.rod([0, yTop + 0.5, 0], [0, yTop + 4.0, 0], 0.05, C.iron);
        k.box(1.6, 0.85, 0.03, flag, 0.82, yTop + 3.2, 0);
      }
    }, 0.7);
    return g;
  },
  segments(e, root) { // o miolo é sólido; a torre empilhada (stage) não tem colisão própria
    if (e.params?.stage) return [];
    const r = Math.max(2, +e.params?.r || 3.4), H = +e.params?.h || 16;
    return localRect(e, root, 0, 0, r, r, H, 0);
  },
}, [6.8, 6.8, 1, 'Torre da muralha']);

// ======================== TALUDE (faixa de pedra inclinada na base da muralha)
def('city-talus', {
  label: 'Talude da muralha', category: 'Cidade medieval', icon: '🧱', collider: 'none', surface: 'stone',
  defaults: { length: 8, thick: 2, h: 2.6 },
  build: p => {
    const L = Math.max(1, Math.min(40, Math.round((+p.length || 8) * 2) / 2)), T = Math.max(0.4, Math.min(4, +p.thick || 2)), h = Math.max(1, Math.min(5, +p.h || 2.6));
    const g = grp();
    SM(g, `ctalus:${L}:${T}:${h}`, (add, k) => {
      const w = 1.25, hyp = Math.hypot(w, h), ang = Math.atan2(w, h);
      for (const s of [-1, 1]) k.box(L, hyp, 0.5, C.stone3, 0, (h - hyp) / 2, s * (T / 2 + w / 2 - 0.05), 0, -s * ang, 0); // ao longo de X (como a ameia)
    }, 'stone');
    return g;
  },
});

// ======================== BARBACÃ
def('city-barbican', {
  label: 'Barbacã', category: 'Cidade medieval', icon: '🏰', collider: 'none', surface: 'stone',
  defaults: { w: 27, d: 5.2, gate: 4.6, h: 9, color: '#7a1420' },
  build: p => {
    const W = +p.w || 27, D = +p.d || 5.2, GW = +p.gate || 4.6, H = +p.h || 9, flag = hex(p.color) || '#7a1420', T = 1.6;
    const g = grp();
    SM(g, `cbarb:${W}:${D}:${GW}:${H}`, (add, k) => {
      // muros laterais e frente com vão central (a frente fica em +Z: lado de fora)
      for (const s of [-1, 1]) k.box(T, H, D, C.stone, s * (W / 2 - T / 2), 0, D / 2);
      const fw = (W - GW) / 2;
      for (const s of [-1, 1]) k.box(fw, H, T, C.stone, s * (GW / 2 + fw / 2), 0, D - T / 2);
      k.box(GW + 0.8, H - 5.2, T, C.stone, 0, 5.2, D - T / 2);        // verga sobre o portal
      arch(k, GW / 2 + 0.1, 0.18, C.stone2, 0, 4.4, D + 0.05); // arco do portal
      for (const s of [-1, 1]) { k.box(0.5, 4.6, 0.5, C.stone2, s * (GW / 2 + 0.1), 0, D + 0.1); }
      // ameias e mata-cães
      for (const s of [-1, 1]) for (let z = 0.8; z < D; z += 1.1) k.box(0.4, 0.95, 0.62, C.stone, s * (W / 2 - 0.2), H, z);
      for (let x = -W / 2 + 0.7; x < W / 2; x += 1.1) { if (Math.abs(x) < GW / 2 - 0.2) continue; k.box(0.62, 0.95, 0.4, C.stone, x, H, D - 0.2); k.box(0.34, 0.5, 0.5, C.stone3, x, H - 0.55, D + 0.25); }
      k.box(W, 0.2, D, C.stone2, 0, H - 0.1, D / 2);
      // torrinhas redondas nos cantos da frente
      for (const s of [-1, 1]) { k.cyl(1.9, 2.05, H + 3.2, C.stone, s * (W / 2 + 0.3), 0, D, 18); k.cyl(2.4, 2.4, 0.5, C.stone2, s * (W / 2 + 0.3), H + 2.7, D, 18); for (let j = 0; j < 12; j++) { const a = j / 12 * PI * 2; k.box(0.55, 0.8, 0.36, C.stone, s * (W / 2 + 0.3) + Math.sin(a) * 2.3, H + 3.2, D + Math.cos(a) * 2.3, a); } }
    }, 'stone');
    const grate = p.grate !== false; // P5 (5.7): com `grate: false` a grade é a porta 'portcullis' do motor de portas (medievalCity.js monGateworks)
    CM(g, `cbarbm:${W}:${D}:${GW}:${H}${grate ? '' : ':ng'}`, (add, k) => {
      // portcullis (grade de ferro levantada pela metade) e cremalheira
      const gy = 4.0;
      if (grate) {
        for (let x = -GW / 2 + 0.25; x <= GW / 2 - 0.2; x += 0.45) k.box(0.07, 3.2, 0.07, C.iron, x, gy, D - 0.55);
        for (let y = gy + 0.3; y < gy + 3.1; y += 0.6) k.box(GW - 0.3, 0.06, 0.07, C.iron, 0, y, D - 0.55);
        for (let x = -GW / 2 + 0.25; x <= GW / 2 - 0.2; x += 0.45) k.cone(0.05, 0.28, C.iron, x, gy - 0.28, D - 0.55, 4, PI);
      }
      // portão de carvalho aberto (folhas encostadas) e estandarte
      for (const s of [-1, 1]) k.box(0.12, 3.6, 1.7, C.wood, s * (GW / 2 - 0.1), 0, D - 1.4, 0.0);
      for (const s of [-1, 1]) { k.rod([s * (W / 2 + 0.3), H + 3.0, D], [s * (W / 2 + 0.3), H + 6.2, D], 0.05, C.iron); k.box(0.03, 1.8, 1.1, flag, s * (W / 2 + 0.3), H + 4.3, D + 0.6); }
      // telhadinho de abrigo sobre o chemin-de-ronde
      for (const s of [-1, 1]) gable(add, C.slate, s * (W / 2 - T / 2), H + 0.1, D * 0.55, T + 0.6, 1.2, D * 0.5, 0);
    }, 0.7);
    return g;
  },
  segments(e, root) { // muros laterais, frente com o vão do portal livre e as duas torrinhas redondas (aproximadas por quadrados)
    const W = +e.params?.w || 27, D = +e.params?.d || 5.2, GW = +e.params?.gate || 4.6, H = +e.params?.h || 9, T = 1.6, fw = (W - GW) / 2, out = [];
    for (const s of [-1, 1]) {
      out.push(...localRect(e, root, s * (W / 2 - T / 2), D / 2, T / 2, D / 2, H, 0));
      out.push(...localRect(e, root, s * (GW / 2 + fw / 2), D - T / 2, fw / 2, T / 2, H, 0));
      out.push(...localRect(e, root, s * (W / 2 + 0.3), D, 1.7, 1.7, H + 3, 0));
    }
    return out;
  },
}, [27.6, 5.8, 0, 'Barbacã', 'none']);

// ======================== PLACA DE ORIENTAÇÃO
const SIGN_SETS = [['Castelo', 'Catedral', 'Praça'], ['Porto', 'Mercado', 'Ponte'], ['Cidadela', 'Muralha', 'Taverna'], ['Cais', 'Armazéns', 'Ferraria'], ['Sé', 'Hospital', 'Biblioteca']];
def('city-signpost', {
  label: 'Placa de orientação', category: 'Cidade medieval', icon: '🪧', collider: 'none', surface: 'wood',
  defaults: { n: 3, seed: 0, yaw: 0 },
  build: p => {
    const n = Math.max(1, Math.min(3, p.n | 0 || 3)), seed = (p.seed | 0) % SIGN_SETS.length;
    const g = grp();
    const tex = mat(`csignT${seed}`, () => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
      x.fillStyle = '#c9a56a'; x.fillRect(0, 0, 512, 256);
      x.fillStyle = '#3a2410'; x.font = 'bold 34px serif'; x.textAlign = 'center';
      SIGN_SETS[seed].forEach((t, i) => { x.fillText(t + ' →', 256, 52 + i * 78); });
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true;
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 });
    });
    CM(g, 'csign', (add, k) => { k.cyl(0.07, 0.09, 2.7, C.wood2, 0, 0, 0, 7); k.sph(0.1, C.wood2, 0, 2.72, 0); k.box(0.5, 0.1, 0.5, C.stone2, 0, 0, 0); }, 0.9);
    for (let i = 0; i < n; i++) {
      const pv = grp(); pv.rotation.y = (i - 1) * 0.5 + seed * 0.7;
      const b = M(pv, boxGeo(1.15, 0.28, 0.05), tex, 0.42, 2.35 - i * 0.36, 0);
      g.add(pv);
    }
    return g;
  },
}, [0.6, 0.6, 0, 'Placa de orientação', 'none']);

// ======================== VARAL
def('city-clothesline', {
  label: 'Varal', category: 'Cidade medieval', icon: '👕', collider: 'none', surface: 'wood',
  defaults: { length: 6, h: 3.4, seed: 1 },
  build: p => {
    const L = Math.max(2, Math.min(14, +p.length || 6)), h = +p.h || 3.4, seed = (p.seed | 0) || 1;
    const g = grp();
    const cloth = part(grp());
    CM(g, `cline:${L}:${h}`, (add, k) => {
      const n = 10;
      for (let i = 0; i < n; i++) k.rod([-L / 2 + L * i / n, h - Math.sin(i / n * PI) * 0.35, 0], [-L / 2 + L * (i + 1) / n, h - Math.sin((i + 1) / n * PI) * 0.35, 0], 0.012, '#4a3a2a', 4);
    }, 0.9);
    const R = rng(seed * 17);
    const cols = ['#e8e4d8', '#b8403a', '#3a5a8a', '#d8c070', '#6a8a52', '#e8e4d8'];
    const geoK = `clinec:${L}:${seed}`;
    M(cloth, colored2(geoK, (add, k) => {
      for (let x = -L / 2 + 0.5; x < L / 2 - 0.3; x += 0.55 + R() * 0.4) {
        const sag = Math.sin(((x + L / 2) / L) * PI) * 0.35, hh = 0.5 + R() * 0.5, w = 0.4 + R() * 0.25;
        k.box(w, hh, 0.03, cols[Math.floor(R() * cols.length)], x, h - sag - hh - 0.02, 0, 0, 0, 0);
      }
    }), vcolStd, 0, 0, 0);
    g.add(cloth);
    g.userData.animated = true;
    const ph = seed * 1.3;
    return { object: g, tick: (dt, t) => { cloth.rotation.x = Math.sin(t * 1.6 + ph) * 0.07; cloth.rotation.z = Math.sin(t * 1.1 + ph) * 0.015; } };
  },
}, [6, 0.3, 0, 'Varal', 'none']);

// vcol compartilhado para peças animadas (pano do varal, estandarte)
import { colored as colored2, vcol } from './kit3d.js';
const vcolStd = vcol(0.9, 0);

// ======================== ESTANDARTE DE RUA
def('city-banner', {
  label: 'Estandarte de rua', category: 'Cidade medieval', icon: '🚩', collider: 'none', surface: 'wood',
  defaults: { color: '#7a1420', h: 5.4, long: 2.6 },
  build: p => {
    const col = hex(p.color) || '#7a1420', h = Math.max(3, Math.min(9, +p.h || 5.4)), L = Math.max(1, Math.min(5, +p.long || 2.6));
    const g = grp();
    CM(g, `cban:${h}`, (add, k) => { k.cyl(0.07, 0.1, h, C.wood2, 0, 0, 0, 7); k.sph(0.12, C.gold, 0, h + 0.1, 0); k.box(0.07, 0.07, 1.0, C.wood2, 0, h - 0.25, 0.5); }, 0.9);
    const cl = part(grp()); cl.position.set(0, h - 0.3, 0.1);
    M(cl, colored2(`cbanc:${col}:${L}`, (add, k) => { k.box(0.025, L, 0.85, col, 0, -L, 0.4); k.box(0.03, 0.14, 0.85, C.gold, 0, -0.18, 0.4); k.box(0.03, 0.14, 0.85, C.gold, 0, -L + 0.1, 0.4); k.cone(0.06, 0.5, col, 0, -L - 0.5, 0.4, 3, PI); k.box(0.035, 0.5, 0.3, C.gold, 0, -L * 0.55, 0.4); }), vcolStd);
    g.add(cl);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { cl.rotation.x = Math.sin(t * 1.8 + h) * 0.09; cl.rotation.z = Math.sin(t * 1.2 + h * 2) * 0.05; } };
  },
}, [0.5, 0.5, 0, 'Estandarte de rua', 'none']);

// ======================== BANDO DE AVES (instanciado)
// params: { n, r (raio do voo), h (altura), seed }. Uma InstancedMesh (asa dupla), matrizes pré-alocadas; o tick só reescreve as matrizes.
def('city-flock', {
  label: 'Bando de aves', category: 'Cidade medieval', icon: '🕊️', collider: 'none', surface: 'none',
  defaults: { n: 9, r: 24, h: 30, seed: 1 },
  build: p => {
    const n = Math.max(3, Math.min(24, p.n | 0 || 9)), rr = Math.max(6, +p.r || 24), hh = +p.h || 30, seed = (p.seed | 0) || 1;
    const g = grp();
    const geo = geoBird();
    const material = mat('cflockM', () => new THREE.MeshBasicMaterial({ color: '#2a2a30', side: THREE.DoubleSide }));
    const im = new THREE.InstancedMesh(geo, material, n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false;
    im.userData.noPick = true; im.raycast = () => { };
    g.add(im);
    const R = rng(seed * 977), ph = [], rad = [], hs = [], sp = [];
    for (let i = 0; i < n; i++) { ph.push(R() * PI * 2); rad.push(rr * (0.55 + R() * 0.5)); hs.push(hh + R() * 6 - 3); sp.push(0.16 + R() * 0.08); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    g.userData.animated = true;
    const upd = t => {
      for (let i = 0; i < n; i++) {
        const a = ph[i] + t * sp[i];
        const flap = Math.sin(t * 7 + i * 1.7) * 0.5;
        v.set(Math.cos(a) * rad[i], hs[i] + Math.sin(t * 0.5 + i) * 1.2, Math.sin(a) * rad[i]);
        q.setFromAxisAngle(up, -a);           // asas ao longo da tangente
        s.set(1.6, 0.4 + 2.4 * flap, 1.6);
        m4.compose(v, q, s);
        im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
    };
    upd(0);
    return { object: g, tick: (dt, t) => upd(t), dispose: () => { } };
  },
}, [1, 1, 0, 'Bando de aves', 'none']);
let _bird = null;
function geoBird() {
  if (_bird) return _bird;
  // corpo + duas asas em "V" achatado (triângulos): 3 triângulos, sem textura
  const P = new Float32Array([
    0.0, 0, 0.18, -0.07, 0, -0.14, 0.07, 0, -0.14,                  // corpo
    0.0, 0, 0.05, -0.62, 0.12, -0.05, -0.1, 0, -0.14,               // asa esquerda
    0.0, 0, 0.05, 0.1, 0, -0.14, 0.62, 0.12, -0.05,                 // asa direita
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.computeVertexNormals();
  g.userData.shared = true;
  _bird = g;
  return g;
}

// ======================== CASA EM OBRA (andaimes)
def('city-scaffold', {
  label: 'Casa em obra (andaimes)', category: 'Cidade medieval', icon: '🏗️', collider: 'box', surface: 'wood',
  defaults: { w: 8, d: 7, seed: 1 },
  build: p => {
    const W = Math.max(5, Math.min(12, +p.w || 8)), D = Math.max(5, Math.min(11, +p.d || 7)), seed = (p.seed | 0) || 1;
    const g = grp();
    SM(g, `cscf:${W}:${D}:${seed}`, (add, k) => {
      // térreo de pedra pronto até 1,8 m, depois só o enchimento; blocos cortados no chão
      k.box(W, 1.9, 0.5, C.stone, 0, 0, D / 2 - 0.25); k.box(W, 3.2, 0.5, C.stone, 0, 0, -D / 2 + 0.25);
      k.box(0.5, 3.2, D - 1, C.stone, -W / 2 + 0.25, 0, 0); k.box(0.5, 2.4, D - 1, C.stone, W / 2 - 0.25, 0, 0);
      const R = rng(seed * 53);
      for (let i = 0; i < 9; i++) k.box(0.5 + R() * 0.3, 0.3, 0.35, R() < 0.5 ? C.ashlar : C.stone2, W / 2 + 1.6 + (i % 3) * 0.6, Math.floor(i / 3) * 0.3, -1 + (i % 3) * 0.45 - Math.floor(i / 3) * 0.1, R() * 0.6);
    }, 'stone');
    CM(g, `cscfw:${W}:${D}:${seed}`, (add, k) => {
      // esqueleto de madeira dos andares de cima (prumos, vigas, empenas sem telhado, uma parte já coberta)
      const y0 = 3.2;
      for (const x of [-W / 2 + 0.15, 0, W / 2 - 0.15]) for (const z of [-D / 2 + 0.15, D / 2 - 0.15]) k.box(0.28, 3.4, 0.28, C.timber, x, y0 - 0.1, z);
      for (const z of [-D / 2 + 0.15, D / 2 - 0.15]) k.box(W, 0.26, 0.28, C.timber, 0, y0 + 3.2, z);
      for (const x of [-W / 2 + 0.15, W / 2 - 0.15]) k.box(0.28, 0.26, D, C.timber, x, y0 + 3.2, 0);
      k.box(W - 0.3, 0.18, D - 0.3, '#7a5a38', 0, y0 + 0.0, 0);                     // soalho do 1º andar
      for (let i = -3; i <= 3; i++) k.rod([i * W / 8, y0 + 3.3, -D / 2], [0, y0 + 5.4, 0], 0.07, C.timber, 5); // caibros da cobertura (parcial)
      k.box(0.18, 0.18, D, C.timber, 0, y0 + 5.4, 0);                                // cumeeira
      // andaimes de bambu/madeira na frente (+Z): 3 níveis de plataformas, escada e cordas
      for (const x of [-W / 2 - 0.4, -W / 4, 0, W / 4, W / 2 + 0.4]) { k.rod([x, 0, D / 2 + 1.5], [x, 6.4, D / 2 + 1.5], 0.07, '#a88a5a', 5); k.rod([x, 1.8, D / 2 + 1.5], [x, 1.8, D / 2 + 0.05], 0.05, '#a88a5a', 4); }
      for (const y of [1.9, 3.8, 5.7]) { k.box(W + 1.2, 0.07, 1.4, '#9a7a4a', 0, y, D / 2 + 0.8); k.box(W + 1.2, 0.5, 0.05, '#9a7a4a', 0, y + 0.6, D / 2 + 1.5); }
      k.rod([W / 2 + 0.2, 0, D / 2 + 2.4], [W / 2 + 0.2, 5.8, D / 2 + 1.0], 0.05, '#8a6a3a', 4);
      for (let y = 0.4; y < 5.6; y += 0.45) k.box(0.4, 0.04, 0.04, '#8a6a3a', W / 2 + 0.2, y, D / 2 + 2.4 - (y / 5.8) * 1.4);
      // guincho (a tripé) para subir pedras, com caixa pendurada
      k.rod([-W / 2 - 2.6, 0, 0.8], [-W / 2 - 1.5, 4.6, 0], 0.09, C.wood2, 5); k.rod([-W / 2 - 2.6, 0, -0.8], [-W / 2 - 1.5, 4.6, 0], 0.09, C.wood2, 5); k.rod([-W / 2 - 0.6, 0, 0], [-W / 2 - 1.5, 4.6, 0], 0.09, C.wood2, 5);
      k.rod([-W / 2 - 1.5, 4.6, 0], [-W / 2 - 1.5, 1.4, 0], 0.012, '#6a5a3a', 4); k.box(0.7, 0.5, 0.7, C.wood, -W / 2 - 1.5, 0.9, 0);
      // lona e tábuas empilhadas
      k.box(1.4, 0.04, 1.0, '#c9b78a', W / 2 + 1.7, 1.3, 1.6, 0.4);
      for (let i = 0; i < 5; i++) k.box(2.4, 0.07, 0.3, '#a07a48', -W / 2 - 3.6, 0.07 + i * 0.075, -2.5);
    }, 0.9);
    return g;
  },
}, [9, 8, 1, 'Casa em obra']);

registerCity();
