// V7 (pacote W1) — objetos novos do comércio e da comida: balcão de cortes de açougue, varal de carcaças, moedor,
// balança, balcão de frios, caixote de hortifruti, freezer com potes de sorvete, toldo listrado e marcos de fachada
// (cone de sorvete, placa de açougue). Cada um é UMA malha fundida com cor por vértice (CM) = 1 desenho.
// Registrado junto com os demais pacotes de places (mods/places.js → registerPlaces).
import * as THREE from 'three';
import { PI, geo, glass, grp, CM, M, mat, plane, ctex } from '../build/kit3d.js';
import { surfaceMaterial, surfaceInfo } from '../engine/proceduralTextures.js'; // V7 (W1c): piso xadrez da sorveteria

export const SHOP_DEFS = {};
const def = (id, d) => { SHOP_DEFS[id] = d; };

const CUT = { beef: '#a3262b', fat: '#f0d6c0', bone: '#f3e7d3', pork: '#e8a8a0', sausage: '#b8553a', chicken: '#e8b888', ground: '#7a1f1f', tray: '#8c9196', steel: '#e9ecef', label: '#ffffff', red: '#b3141f' };
const SORBET = ['#f8c8dc', '#bde0fe', '#cdeac0', '#fff1b6', '#e2c8f8', '#ffb3b3', '#c9f0e8', '#ffd6a5'];

/** Balcão refrigerado com cortes: bife (lombo), costela, linguiça, frango inteiro, carne moída, etiquetas. */
def('meat-cuts', {
  label: 'Balcão de cortes (açougue)', category: 'Açougue', icon: '🥩', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-meatcuts', (a, k) => {
      k.box(1.92, 0.8, 0.92, CUT.steel, 0, 0, 0);
      k.box(1.84, 0.04, 0.84, CUT.tray, 0, 0.8, 0);
      k.box(1.92, 0.03, 0.04, '#c5cad0', 0, 0.84, 0.46);
      // bifes (lombo, com gordura na borda) em fileira
      for (let i = 0; i < 4; i++) {
        const x = -0.78 + i * 0.22;
        k.box(0.18, 0.035, 0.2, CUT.beef, x, 0.84, -0.22, 0, 0, 0);
        k.box(0.19, 0.012, 0.21, CUT.fat, x, 0.875, -0.22, 0, 0, 0);
      }
      // costela: placa com 5 ossos para cima
      k.box(0.34, 0.05, 0.2, '#b5383a', -0.2, 0.84, 0.2);
      for (let i = 0; i < 5; i++) k.cyl(0.012, 0.012, 0.12, CUT.bone, -0.3 + i * 0.05, 0.85, 0.2, 5, 0, 0.35 * (i % 2 ? 1 : -1));
      // linguiças (fileira deitada)
      for (let i = 0; i < 5; i++) k.cyl(0.024, 0.024, 0.2, CUT.sausage, 0.14, 0.84, 0.16 + i * 0.05, 6, 0, 0);
      // frangos inteiros (dois, com pés)
      for (const [x, z, s] of [[0.52, -0.2, 1], [0.7, 0.12, 0.86]]) {
        k.sph(0.12 * s, CUT.chicken, x, 0.9, z, 1.2, 0.7, 0.9, 8, 6);
        k.rod([x - 0.04, 0.9, z], [x - 0.12, 0.84, z + 0.08], 0.012 * s, CUT.bone, 4);
        k.rod([x + 0.04, 0.9, z], [x + 0.12, 0.84, z + 0.08], 0.012 * s, CUT.bone, 4);
      }
      // carne moída em montinho e bandeja de picanha
      k.sph(0.09, CUT.ground, -0.5, 0.86, 0.18, 1.2, 0.5, 1, 8, 5);
      k.box(0.3, 0.05, 0.18, '#d46a5a', -0.32, 0.84, -0.2);
      // etiquetas de preço na frente de cada bandeja
      for (const x of [-0.78, -0.4, 0, 0.5]) k.box(0.1, 0.03, 0.01, CUT.label, x, 0.8, 0.46);
      // faixa vermelha de identificação
      k.box(1.92, 0.08, 0.01, CUT.red, 0, 0.36, 0.465);
    }, 0.6);
    M(g, geo('pp-meatglass', () => new THREE.BoxGeometry(1.84, 0.02, 0.84)), glass('#e8f6ff', 0.16), 0, 0.87, 0).castShadow = false;
    return g;
  },
});

/** Varal de carcaças e presuntos pendurados em ganchos (câmara fria). */
def('carcass-rail', {
  label: 'Varal de carcaças (ganchos)', category: 'Açougue', icon: '🍖', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-carcassrail', (a, k) => {
      k.cyl(0.025, 0.025, 2.4, '#9aa3ab', -0.85, 0, 0, 6, 0, PI / 2);
      k.cyl(0.025, 0.025, 2.4, '#9aa3ab', 0.85, 0, 0, 6, 0, PI / 2);
      k.box(1.8, 0.05, 0.05, '#9aa3ab', 0, 2.3, 0);
      // meia-carcaça (vermelha, com osso) e presunto (rosado, redondo)
      for (const [x, s] of [[-0.55, 1], [-0.05, 0.8], [0.45, 1.1]]) {
        k.rod([x, 2.3, 0], [x, 2.3 - 0.06, 0], 0.01, '#9aa3ab', 4);
        k.box(0.42 * s, 0.95 * s, 0.14, '#8e2b2b', x, 1.1, 0);
        k.box(0.06, 0.9 * s, 0.05, CUT.bone, x - 0.04, 1.1, 0.08);
        k.sph(0.1, '#d98a7a', x, 0.95, 0.12, 1, 1.1, 0.8, 8, 6);
      }
      // linguiças penduradas em cordão
      for (let i = 0; i < 6; i++) k.cyl(0.022, 0.022, 0.2, CUT.sausage, 0.9 + (i % 2) * 0.06, 1.7 - Math.floor(i / 2) * 0.1, 0.02, 6, 0, 0);
    }, 0.7);
    return g;
  },
});

/** Moedor de carne (base, funil e manivela). */
def('butcher-grinder', {
  label: 'Moedor de carne', category: 'Açougue', icon: '⚙️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-grinder', (a, k) => {
      k.box(0.6, 0.5, 0.5, '#8d959e', 0, 0, 0);
      k.cyl(0.13, 0.1, 0.12, '#b8c0c8', 0, 0.5, 0.02, 10);
      k.cyl(0.19, 0.13, 0.28, '#c3cad2', 0, 0.62, 0.04, 12);
      k.cyl(0.04, 0.04, 0.12, '#5a6068', 0.32, 0.22, 0, 6, 0, PI / 2);
      k.box(0.12, 0.05, 0.05, '#2b2b2b', 0.38, 0.22, 0);
      k.box(0.6, 0.04, 0.02, CUT.red, 0, 0.35, 0.26);
    }, 0.4, 0.8);
    return g;
  },
});

/** Balança digital de balcão. */
def('butcher-scale', {
  label: 'Balança de balcão', category: 'Açougue', icon: '⚖️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-scale', (a, k) => {
      k.box(0.4, 0.06, 0.34, '#d9dde2', 0, 0, 0);
      k.box(0.12, 0.14, 0.04, '#2b2b2b', 0, 0.06, -0.14);
      k.box(0.1, 0.04, 0.02, '#ff4d4d', 0, 0.12, -0.12);
      k.box(0.2, 0.02, 0.2, '#f4f4f4', 0, 0.06, 0.04);
    }, 0.5, 0.2);
    return g;
  },
});

/** Balcão de frios e queijos (queijo, presunto, salame, azeitonas). */
def('deli-case', {
  label: 'Balcão de frios', category: 'Mercado', icon: '🧀', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-deli', (a, k) => {
      k.box(1.9, 0.8, 0.9, CUT.steel, 0, 0, 0);
      k.box(1.82, 0.04, 0.82, CUT.tray, 0, 0.8, 0);
      // queijos (rodas amarelas com furinhos) e pedaço de queijo
      for (let i = 0; i < 3; i++) k.cyl(0.12, 0.12, 0.06, '#f2c14e', -0.6 + i * 0.28, 0.84, -0.2, 12);
      k.box(0.24, 0.1, 0.14, '#f7d774', 0.2, 0.84, -0.2);
      // presunto fatiado (rosa) e salame (círculos escuros)
      for (let i = 0; i < 4; i++) k.box(0.22, 0.012, 0.22, '#e89a8a', -0.7 + i * 0.07, 0.85 + i * 0.012, 0.2);
      for (let i = 0; i < 3; i++) k.cyl(0.065, 0.065, 0.02, '#7a2e25', 0.45 + i * 0.16, 0.85, 0.2, 10);
      // potes de azeitona e de maionese
      k.cyl(0.07, 0.07, 0.16, '#3f6b2a', 0.82, 0.84, -0.22, 8);
      k.cyl(0.07, 0.07, 0.14, '#f4f1ea', 0.92, 0.84, 0.1, 8);
      k.box(1.9, 0.07, 0.01, '#2a9d8f', 0, 0.36, 0.455);
    }, 0.6);
    M(g, geo('pp-deliglass', () => new THREE.BoxGeometry(1.8, 0.02, 0.8)), glass('#e8f6ff', 0.16), 0, 0.87, 0).castShadow = false;
    return g;
  },
});

/** Caixote de hortifruti (laranjas, maçãs, limões, folhas). */
def('produce-crate', {
  label: 'Caixote de hortifruti', category: 'Mercado', icon: '🍎', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-produce', (a, k) => {
      k.box(0.74, 0.34, 0.54, '#b8854a', 0, 0, 0);
      for (const z of [-0.2, 0.2]) k.box(0.74, 0.02, 0.02, '#8a5e30', 0, 0.3, z);
      const fruit = ['#ff8c1a', '#d7362b', '#ffd23f', '#5aa64a', '#ff8c1a', '#d7362b'];
      for (let i = 0; i < 6; i++) k.sph(0.07, fruit[i], -0.24 + (i % 3) * 0.24, 0.36, -0.12 + Math.floor(i / 3) * 0.24, 1, 0.9, 1, 8, 6);
    }, 0.8);
    return g;
  },
});

/** Freezer horizontal com potes de sorvete (sabores) — a tampa aberta mostra as caixas. */
def('gelato-freezer', {
  label: 'Freezer de sorvetes (potes)', category: 'Sorveteria', icon: '🍦', collider: 'box', defaults: { color: '#f4f1ea' },
  build: p => {
    const g = grp();
    const body = p.color || '#f4f1ea';
    CM(g, 'pp-gelfreezer' + body, (a, k) => {
      k.box(1.6, 0.82, 0.8, body, 0, 0, 0);
      k.box(1.5, 0.02, 0.7, '#2b2b2b', 0, 0.82, 0);
      k.box(1.56, 0.02, 0.76, '#d8d2c4', 0, 0.84, 0);
      for (let i = 0; i < 6; i++) {
        const x = -0.6 + (i % 3) * 0.4, z = -0.16 + Math.floor(i / 3) * 0.32;
        k.cyl(0.13, 0.11, 0.14, SORBET[i % SORBET.length], x, 0.85, z, 10);
        k.cyl(0.135, 0.135, 0.02, '#fbfaf5', x, 0.99, z, 10);
      }
      k.box(0.6, 0.04, 0.02, '#ff4f8b', 0, 0.5, 0.41);
    }, 0.5);
    return g;
  },
});

/** Toldo listrado (lona inclinada com franjas). Origem: encosto na parede, y = base do toldo. */
def('awning-stripes', {
  label: 'Toldo listrado', category: 'Fachada', icon: '⛱️', collider: 'none',
  defaults: { w: 3, d: 1.1, n: 8, colors: ['#b3261e', '#f4f1ea'] },
  build: p => {
    const g = grp();
    const w = Number(p.w) || 3, d = Number(p.d) || 1.1, n = Math.max(2, Math.min(16, Number(p.n) || 8));
    const cols = Array.isArray(p.colors) && p.colors.length >= 2 ? p.colors : ['#b3261e', '#f4f1ea'];
    const sw = w / n;
    CM(g, `pp-awn${w},${d},${n},${cols.join('')}`, (a, k) => {
      for (let i = 0; i < n; i++) {
        const c = cols[i % 2], x = -w / 2 + (i + 0.5) * sw;
        // lona inclinada (a ponta de fora desce) e franja vertical
        k.box(sw, 0.03, d, c, x, 0, d / 2, 0, 0.22, 0);
        k.box(sw, 0.2, 0.02, c, x, -0.2, d);
      }
      k.box(w + 0.1, 0.05, 0.1, '#55595f', 0, -0.02, 0.02);
    }, 0.85);
    return g;
  },
});

/**
 * V8 (W2 D6): fachada FUNDIDA de uma loja: toldo listrado, vitrines (dois painéis com moldura, vão da porta no centro),
 * moldura e placa com símbolo. Origem: centro da fachada no piso, +z = rua. Uma entidade: a malha de cor por vértice
 * (toldo, vitrine, moldura) é uma só (CM) e a placa é um plano com textura. Substitui o toldo + letreiro + marco.
 */
def('facade-awning', {
  label: 'Fachada (toldo, vitrine e placa)', category: 'Fachada', icon: '🏷️', collider: 'none',
  defaults: { w: 6, d: 1.4, n: 10, ay: 2.45, colors: ['#b3261e', '#f4f1ea'], frame: '#2b2f36', glass: '#9fb8c4', text: 'LOJA', symbol: '', color: '#ffffff', bg: '#1d1f22' },
  build: p => {
    const g = grp();
    const w = Math.max(2.2, Number(p.w) || 6), d = Math.max(0.6, Number(p.d) || 1.4), n = Math.max(4, Math.min(16, Number(p.n) || 10));
    const ay = Number(p.ay) || 2.45;
    const cols = Array.isArray(p.colors) && p.colors.length >= 2 ? p.colors : ['#b3261e', '#f4f1ea'];
    const frame = p.frame || '#2b2f36', gl = p.glass || '#9fb8c4', bg = p.bg || '#1d1f22', fg = p.color || '#ffffff';
    const label = `${p.symbol ? p.symbol + ' ' : ''}${String(p.text || 'LOJA')}`.slice(0, 24);
    const sw = w / n;
    const sgW = Math.min(Math.max(2.0, w * 0.8), 3.2), sgH = sgW / 5, yc = ay + 0.6; // placa: 5:1, logo acima do toldo
    CM(g, `pp-fac${w},${d},${n},${ay},${cols.join('')},${frame},${gl}`, (a, k) => {
      for (let i = 0; i < n; i++) {
        const c = cols[i % 2], x = -w / 2 + (i + 0.5) * sw;
        k.box(sw, 0.03, d, c, x, ay, d / 2, 0, 0.22, 0); // lona inclinada (a ponta de fora desce)
        k.box(sw, 0.2, 0.02, c, x, ay - 0.2, d); // franja
      }
      // vitrines: dois painéis de vidro opaco com moldura, deixando o vão da porta (1,6 m) no centro
      const vx0 = 0.9, vx1 = w / 2 - 0.2, pw = vx1 - vx0;
      for (const sg of [-1, 1]) {
        const cx = sg * (vx0 + vx1) / 2;
        k.box(pw, 1.9, 0.03, gl, cx, 0.3, 0.01);
        k.box(pw + 0.08, 0.06, 0.08, frame, cx, 0.22, 0.04);
        k.box(pw + 0.08, 0.06, 0.08, frame, cx, 2.2, 0.04);
      }
      k.box(sgW + 0.1, sgH + 0.1, 0.06, frame, 0, yc - (sgH + 0.1) / 2, 0.2); // moldura da placa
      k.box(0.06, 0.2, 0.2, frame, -w / 2 + 0.05, ay - 0.2, 0.1); // suporte do toldo (canto)
    }, 0.85);
    const tex = ctex(`facetex:${label}:${fg}:${bg}`, 640, 128, (c, tw, th) => {
      c.fillStyle = bg; c.fillRect(0, 0, tw, th);
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      let fs = label.length > 12 ? 56 : 76; // reduz a fonte até o texto caber na placa (sem cortar)
      do { c.font = `bold ${fs}px sans-serif`; fs -= 4; } while (c.measureText(label).width > tw * 0.9 && fs > 20);
      c.fillText(label, tw / 2, th / 2 + 4);
    });
    M(g, plane(sgW, sgH), mat(`facesign:${label}:${fg}:${bg}`, () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.9, roughness: 0.5 })), 0, yc, 0.25);
    return g;
  },
});

/** Jukebox de sorveteria americana (cabine de cromo, cúpula de acrílico com luz de neon, discos). */
def('diner-jukebox', {
  label: 'Jukebox', category: 'Sorveteria', icon: '🎵', collider: 'box', defaults: { color: '#c8102e' },
  build: p => {
    const g = grp();
    const c = p.color || '#c8102e';
    CM(g, 'pp-jukebox' + c, (a, k) => {
      k.box(0.62, 0.22, 0.42, '#c9ced6', 0, 0, 0);
      k.box(0.58, 0.9, 0.4, c, 0, 0.22, 0);
      k.box(0.5, 0.42, 0.02, '#1d1f22', 0, 0.45, 0.2);
      for (let i = 0; i < 5; i++) k.box(0.42, 0.012, 0.02, ['#ffd23f', '#3fe0ff', '#ff4f8b', '#b6ff00', '#ffffff'][i], 0, 0.5 + i * 0.05, 0.215);
      k.box(0.56, 0.12, 0.44, '#e8e4dc', 0, 1.12, 0);
      k.sph(0.09, '#ffd166', 0, 1.2, 0.2, 1, 0.6, 0.6, 8, 6);
    }, 0.4, 0.5);
    M(g, geo('pp-jukeboxglass', () => new THREE.BoxGeometry(0.5, 0.2, 0.36)), glass('#e8f6ff', 0.2), 0, 1.22, 0).castShadow = false;
    return g;
  },
});

/** Marco de sorveteria: cone gigante num poste (ponto de referência de longe). */
def('giant-cone-sign', {
  label: 'Cone de sorvete gigante', category: 'Fachada', icon: '🍦', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-conesign', (a, k) => {
      k.cyl(0.05, 0.06, 2.2, '#8a9199', 0, 0, 0, 8);
      k.cone(0.2, 0.55, '#d9a25a', 0, 2.2, 0, 10, PI, 0);
      k.sph(0.24, '#ff4f8b', 0, 2.5, 0, 1, 0.75, 1, 10, 7);
      k.sph(0.2, '#fbd6e6', 0.0, 2.72, 0, 1, 0.8, 1, 8, 6);
      k.sph(0.05, '#d62828', 0, 2.92, 0, 1, 1, 1, 6, 5);
    }, 0.6);
    return g;
  },
});

/** Placa de açougue (vermelha, com bife e osso) para pendurar sobre a porta. */
def('butcher-sign', {
  label: 'Placa de açougue', category: 'Fachada', icon: '🥩', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'pp-butchersign', (a, k) => {
      k.box(1.3, 0.5, 0.08, '#7a0f14', 0, 0, 0);
      k.box(1.18, 0.38, 0.09, '#ffe9d6', 0, 0.06, 0);
      k.sph(0.13, '#a3262b', -0.3, 0.25, 0.06, 1.5, 0.7, 0.5, 10, 6);
      k.rod([-0.18, 0.25, 0.06], [-0.1, 0.25, 0.06], 0.02, CUT.bone, 4);
      k.sph(0.035, CUT.bone, -0.08, 0.31, 0.06, 1, 1, 1, 6, 5);
      k.sph(0.035, CUT.bone, -0.08, 0.19, 0.06, 1, 1, 1, 6, 5);
      k.box(0.05, 0.22, 0.02, '#c5cad0', 0.25, 0.1, 0.07);
      k.box(0.2, 0.05, 0.02, '#c5cad0', 0.2, 0.22, 0.07);
    }, 0.5);
    return g;
  },
});


// V7 (W1c) — piso xadrez da sorveteria: um plano com a textura 'checker' (2 × 2 quadrados por repetição), um desenho.
// Vai por cima do piso do cômodo (F.deco com y pequeno); não tem colisão.
def('checker-floor', {
  label: 'Piso xadrez (sorveteria)', category: 'Sorveteria', icon: '🏁', collider: 'none', defaults: { w: 4, d: 4 },
  build: p => {
    const w = Math.max(0.5, Number(p.w) || 4), d = Math.max(0.5, Number(p.d) || 4);
    const sc = surfaceInfo('checker')?.scale || 0.6;
    const m = mat(`dchecker|${Math.round(w * 4)}|${Math.round(d * 4)}`, () => surfaceMaterial('checker', { repeat: [w / sc, d / sc] }));
    const g = grp();
    M(g, plane(w, d), m, 0, 0.002, 0, -PI / 2);
    return g;
  },
});
