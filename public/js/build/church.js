// V5 (60) — pacote F: estabelecimento IGREJA (medieval ou moderna), gerável sozinho (aba 🏗️ → Estabelecimentos) e
// dentro de vilas e cidades (engine/generators.js chama EXTRA_BUILDINGS.church quando este arquivo está carregado).
//   - nave com bancos dos dois lados do corredor central (tapete), altar no fundo virado para a entrada,
//     crucifixo, púlpito, confessionário(s), velas votivas, pia batismal perto da porta, lustres;
//   - vitrais nas janelas da nave e rosácea na fachada; torre do sino ao lado (o sino toca: E/duplo clique,
//     sincronizado — server/mods/church.js + mods/church.js);
//   - sacristia (e capela lateral nas maiores) no fundo; padre (NPC) junto ao altar.
// Objetos registrados como "pack:<id>" (categoria "Igreja"). Brilho por emissivo; luz real = entidades 'light'.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import {
  buildFromPlan, registerRoomType, registerMapType, registerFootprints, makeRng, clamp, r3, bySize, boundsOf, Builder,
  EXTRA_BUILDINGS, pickCar,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { PI, geo, mat, std, glow, M, grp, CM, colored, ctex, rng, part, liveEntity, cyl, plane } from './kit3d.js';

// ================================================================== OBJETOS
const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const texV = id => mat('churchv:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const SM = (parent, key, fill, tex = 'stone') => M(parent, colored(key, fill), texV(tex));
const WOOD = { medieval: ['#5a3a22', '#4a2f1b', '#6b4426'], modern: ['#b0814f', '#9a6c3e', '#c49a68'] };
const woodOf = p => WOOD[p.style === 'modern' ? 'modern' : 'medieval'];

def('pew', {
  label: 'Banco de igreja', category: 'Igreja', icon: '🪑', collider: 'box', surface: 'wood', defaults: { style: 'medieval' },
  build: p => {
    const g = grp(); const [a, b, c] = woodOf(p);
    SM(g, 'pew:' + a, (add, k) => {
      k.box(2.36, 0.06, 0.42, a, 0, 0.42, 0.02);                  // assento
      k.box(2.36, 0.5, 0.05, b, 0, 0.5, -0.2, 0, -0.12);         // encosto inclinado
      k.box(2.36, 0.05, 0.08, c, 0, 0.98, -0.25);                 // apoio do livro (atrás)
      for (const s of [-1, 1]) {
        k.box(0.06, 0.98, 0.5, b, s * 1.18, 0, -0.04);            // cabeceiras
        k.box(0.08, 0.05, 0.56, c, s * 1.18, 0.98, -0.04);
      }
      k.box(2.3, 0.05, 0.12, b, 0, 0.12, 0.3);                    // genuflexório
      k.box(2.3, 0.12, 0.04, b, 0, 0, -0.18);                     // travessa
    }, 'wood');
    return g;
  },
});

def('church-altar', {
  label: 'Altar da igreja', category: 'Igreja', icon: '⛪', collider: 'box', surface: 'stone', defaults: { style: 'medieval' },
  build: p => {
    const g = grp();
    const modern = p.style === 'modern';
    SM(g, 'calt:' + modern, (add, k) => {
      k.box(2.0, 0.95, 0.85, modern ? '#e8e4dc' : '#b8b0a2', 0, 0, 0);
      k.box(2.1, 0.06, 0.95, modern ? '#d6d0c4' : '#a39b8f', 0, 0.95, 0);
    }, modern ? 'marble' : 'stone');
    CM(g, 'calt-cloth', (add, k) => {
      k.box(2.12, 0.012, 0.97, '#f4f1ea', 0, 1.01, 0);
      k.box(2.12, 0.42, 0.012, '#f4f1ea', 0, 0.6, 0.49);           // toalha caindo na frente
      k.box(0.5, 0.42, 0.014, '#b3201f', 0, 0.6, 0.495);           // faixa
      k.box(0.16, 0.42, 0.016, '#d8a93c', 0, 0.6, 0.5);
    }, 0.85);
    CM(g, 'calt-top', (add, k) => {
      // crucifixo dourado no centro, castiçais, livro
      k.box(0.05, 0.55, 0.05, '#d8a93c', 0, 1.02, -0.15); k.box(0.3, 0.05, 0.05, '#d8a93c', 0, 1.38, -0.15); k.cyl(0.1, 0.12, 0.04, '#d8a93c', 0, 1.02, -0.15, 12);
      for (const x of [-0.7, -0.45, 0.45, 0.7]) { k.cyl(0.05, 0.07, 0.04, '#d8a93c', x, 1.02, -0.2, 10); k.cyl(0.012, 0.012, 0.22, '#d8a93c', x, 1.06, -0.2, 6); k.cyl(0.028, 0.028, 0.22, '#f3ecd9', x, 1.28, -0.2, 10); }
      k.box(0.32, 0.05, 0.24, '#7a1420', 0.3, 1.02, 0.1, 0.2);
    }, 0.4, 0.4);
    for (const x of [-0.7, -0.45, 0.45, 0.7]) M(g, geo('cflame', () => { const s = new THREE.SphereGeometry(0.022, 8, 6); s.scale(1, 1.9, 1); return s; }), glow('#ffb347', 5, '#ffaa33'), x, 1.53, -0.2);
    return g;
  },
});

def('pulpit', {
  label: 'Púlpito', category: 'Igreja', icon: '📖', collider: 'box', surface: 'wood', defaults: { style: 'medieval' },
  build: p => {
    const g = grp(); const [a, b, c] = woodOf(p);
    CM(g, 'pulpit:' + a, (add, k) => {
      k.box(1.0, 0.3, 1.0, b, 0, 0, 0);                          // base elevada
      for (let i = 0; i < 2; i++) k.box(0.7, 0.1, 0.25, c, 0, i * 0.1, -0.62 + i * 0.12);  // degraus atrás
      // caixa hexagonal (6 painéis)
      for (let i = 0; i < 6; i++) { const ang = i / 6 * PI * 2; if (i === 3) continue; const r = 0.42; k.box(0.46, 0.95, 0.05, i % 2 ? a : c, Math.sin(ang) * r, 0.3, Math.cos(ang) * r, ang); }
      k.box(0.6, 0.04, 0.42, a, 0, 1.25, 0.18, 0, -0.35);       // tampo inclinado (estante)
      k.box(0.36, 0.05, 0.26, '#7a1420', 0, 1.29, 0.2, 0, -0.35); // livro
      k.box(0.86, 0.06, 0.86, c, 0, 1.24, 0);
    }, 0.75);
    return g;
  },
});

def('confessional', {
  label: 'Confessionário', category: 'Igreja', icon: '🚪', collider: 'box', surface: 'wood', defaults: { style: 'medieval' },
  build: p => {
    const g = grp(); const [a, b, c] = woodOf(p);
    CM(g, 'conf:' + a, (add, k) => {
      k.box(1.9, 0.08, 0.9, b, 0, 0, 0);
      k.box(1.9, 2.15, 0.06, b, 0, 0.08, -0.42);
      for (const x of [-0.92, -0.32, 0.32, 0.92]) k.box(0.06, 2.15, 0.9, a, x, 0.08, 0);
      k.box(2.0, 0.12, 1.0, c, 0, 2.23, 0); k.box(1.2, 0.18, 0.6, c, 0, 2.35, -0.1);  // cornija
      k.box(0.6, 1.9, 0.04, a, 0, 0.15, 0.43);                   // porta do meio (padre)
      k.box(0.04, 0.12, 0.04, '#d8a93c', 0.22, 1.05, 0.46);
      k.box(0.3, 0.3, 0.02, '#2a2420', 0, 1.6, 0.455);           // grade
    }, 0.75);
    CM(g, 'conf-curt', (add, k) => { for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box(0.11, 1.75, 0.03, i % 2 ? '#5a1a5e' : '#4a1450', s * 0.62 - 0.22 + i * 0.11, 0.3, 0.44 - (i % 2) * 0.02); }, 0.95);
    return g;
  },
});

/** Vitral: mosaico de vidro colorido com chumbo (emissivo, dupla face). params: { w, h, seed } */
function stainedTex(seed, aspect) {
  const key = `vitral${seed}|${aspect.toFixed(2)}`;
  return ctex(key, 256, Math.round(256 * aspect), (c, w, h) => {
    const r = rng(seed * 977 + 13);
    const COLS = ['#1f4fbf', '#c8202a', '#e8b93a', '#2a8a4a', '#6a2a9a', '#2a7fbf', '#d86a1a', '#9fd0ff'];
    c.fillStyle = '#1a1714'; c.fillRect(0, 0, w, h);
    const cell = 22;
    for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
      c.fillStyle = COLS[Math.floor(r() * COLS.length)];
      const jx = (r() - 0.5) * 6, jy = (r() - 0.5) * 6;
      c.beginPath(); c.moveTo(x + 2 + jx, y + 2); c.lineTo(x + cell - 2, y + 2 + jy); c.lineTo(x + cell - 2 - jx, y + cell - 2); c.lineTo(x + 2, y + cell - 2 - jy); c.closePath(); c.fill();
    }
    // figura central: cruz ou círculo dourado (santo estilizado)
    c.strokeStyle = '#1a1714'; c.lineWidth = 6;
    c.fillStyle = '#f2d16b';
    if (seed % 2) { c.fillRect(w / 2 - 12, h * 0.18, 24, h * 0.6); c.fillRect(w / 2 - 55, h * 0.32, 110, 22); }
    else { c.beginPath(); c.arc(w / 2, h * 0.35, w * 0.2, 0, PI * 2); c.fill(); c.stroke(); c.fillStyle = '#f4f1ea'; c.fillRect(w / 2 - 30, h * 0.5, 60, h * 0.32); }
    c.strokeRect(3, 3, w - 6, h - 6);
    // arco gótico no topo
    c.fillStyle = '#1a1714'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, w * 0.5); c.quadraticCurveTo(0, 0, w / 2, 0); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(w, 0); c.lineTo(w, w * 0.5); c.quadraticCurveTo(w, 0, w / 2, 0); c.closePath(); c.fill();
  });
}
def('stained-glass', {
  label: 'Vitral', category: 'Igreja', icon: '🪟', collider: 'none', defaults: { w: 0.9, h: 1.9, seed: 1 },
  build: p => {
    const g = grp();
    const w = clamp(+p.w || 0.9, 0.3, 4), h = clamp(+p.h || 1.9, 0.3, 4), seed = Math.floor(+p.seed || 1) % 6;
    const tex = stainedTex(seed, h / w);
    const m = mat('vitralm' + seed + '|' + (h / w).toFixed(2), () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 2.3, roughness: 0.3, side: THREE.DoubleSide })); // V8 (U-B, 6.2/4): vitral emissivo dedicado (o bloom pega a cor saturada); antes 0,85
    const o = M(g, plane(w, h), m, 0, h / 2, 0);
    o.castShadow = false;
    return g;
  },
});
def('rose-window', {
  label: 'Rosácea (vitral redondo)', category: 'Igreja', icon: '🌹', collider: 'none', defaults: { r: 0.9 },
  build: p => {
    // W4 (estabelecimentos): `depth` (espessura do tambor, padrão 0,7 m = igual ao de antes: mapas já gerados não mudam); a igreja nova passa 0,2 m
    const g = grp(); const r = clamp(+p.r || 0.9, 0.3, 3), depth = clamp(+p.depth || 0.7, 0.1, 1.5);
    const tex = ctex('rosacea', 256, 256, (c, w, h) => {
      const COLS = ['#1f4fbf', '#c8202a', '#e8b93a', '#2a8a4a', '#6a2a9a'];
      c.fillStyle = '#1a1714'; c.fillRect(0, 0, w, h);
      for (let ring = 4; ring >= 1; ring--) for (let i = 0; i < 12; i++) {
        c.fillStyle = COLS[(i + ring) % COLS.length];
        c.beginPath(); c.moveTo(w / 2, h / 2); c.arc(w / 2, h / 2, ring * w / 9, i / 12 * PI * 2 + 0.04, (i + 1) / 12 * PI * 2 - 0.04); c.closePath(); c.fill();
      }
      c.fillStyle = '#f2d16b'; c.beginPath(); c.arc(w / 2, h / 2, w / 14, 0, PI * 2); c.fill();
    });
    const m = mat('rosaceam', () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.9, roughness: 0.3 }));
    M(g, cyl(r, r, depth, 32), [std('#9a9286', 0.9), m, m], 0, 0, 0, PI / 2);
    M(g, geo('rosering' + r, () => new THREE.TorusGeometry(r, 0.09, 8, 36)), std('#8f877c', 0.9), 0, 0, depth / 2 + 0.01);
    return g;
  },
});
def('crucifix', {
  label: 'Crucifixo de parede', category: 'Igreja', icon: '✝️', collider: 'none', defaults: { style: 'medieval' },
  build: p => {
    const g = grp(); const modern = p.style === 'modern';
    CM(g, 'cruc:' + modern, (add, k) => {
      const wood = modern ? '#c8ccd2' : '#4a2f1b';
      k.box(0.12, 1.7, 0.08, wood, 0, 1.15, 0.04);
      k.box(0.95, 0.12, 0.08, wood, 0, 2.3, 0.04);
      if (!modern) { k.box(0.1, 0.55, 0.08, '#d9c3a3', 0, 1.82, 0.1); k.box(0.62, 0.07, 0.07, '#d9c3a3', 0, 2.3, 0.1); k.sph(0.06, '#d9c3a3', 0, 2.43, 0.11); }
    }, modern ? 0.3 : 0.8, modern ? 0.8 : 0);
    return g;
  },
});
def('baptismal-font', {
  label: 'Pia batismal', category: 'Igreja', icon: '⛲', collider: 'box', surface: 'stone',
  build: () => {
    const g = grp();
    SM(g, 'bfont', (add, k) => { k.cyl(0.32, 0.38, 0.12, '#b8b0a2', 0, 0, 0, 12); k.cyl(0.14, 0.18, 0.62, '#aaa296', 0, 0.12, 0, 10); k.lathe([[0.1, 0], [0.42, 0.08], [0.46, 0.28], [0.42, 0.3], [0.36, 0.12], [0.0, 0.1]], '#c2baae', 0, 0.72, 0, 16); }, 'stone');
    M(g, cyl(0.38, 0.38, 0.01, 20), std('#4f7fa8', 0.08, 0.1), 0, 0.98, 0);
    return g;
  },
});
def('votive-candles', {
  label: 'Velas votivas', category: 'Igreja', icon: '🕯️', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'votive', (add, k) => {
      k.box(0.9, 0.04, 0.4, '#26282b', 0, 0.9, 0); k.box(0.7, 0.04, 0.3, '#26282b', 0, 1.06, -0.05);
      for (const x of [-0.4, 0.4]) for (const z of [-0.16, 0.16]) k.box(0.03, 0.9, 0.03, '#26282b', x, 0, z);
      for (let i = 0; i < 14; i++) { const row = i < 8 ? 0 : 1; const x = row ? -0.3 + (i - 8) * 0.12 : -0.38 + i * 0.108; k.cyl(0.025, 0.025, 0.07, '#c8202a', x, row ? 1.1 : 0.94, row ? -0.05 : 0.08, 8); }
    }, 0.6, 0.3);
    M(g, colored('votive-fl', (add, k) => { for (let i = 0; i < 14; i++) { const row = i < 8 ? 0 : 1; const x = row ? -0.3 + (i - 8) * 0.12 : -0.38 + i * 0.108; k.sph(0.012, '#ffffff', x, (row ? 1.1 : 0.94) + 0.09, row ? -0.05 : 0.08, 1, 1.8, 1, 6, 4); } }), glow('#ffb347', 5, '#ffaa33'));
    return g;
  },
});

/** Torre do sino: fuste, campanário aberto com o sino (balança quando toca) e flecha com a cruz. */
def('bell-tower', {
  label: 'Torre do sino', category: 'Igreja', icon: '🔔', collider: 'box', surface: 'stone', defaults: { style: 'medieval', h: 12 },
  interact: { type: 'bell', state: 'idle' },
  build: (p, ctx) => {
    const g = grp();
    const modern = p.style === 'modern';
    const H = clamp(+p.h || 12, 7, 24), bel = H - 3.2;
    const wallC = modern ? '#ece8e0' : '#a39b8f', trim = modern ? '#cfc9bd' : '#8f877c';
    SM(g, `btower:${modern}:${H}`, (add, k) => {
      k.box(3.2, bel, 3.2, wallC, 0, 0, 0);                     // fuste
      k.box(3.4, 0.25, 3.4, trim, 0, bel, 0);                   // cornija
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.55, 2.4, 0.55, wallC, sx * 1.32, bel + 0.25, sz * 1.32); // pilares do campanário
      k.box(3.4, 0.3, 3.4, trim, 0, bel + 2.65, 0);             // laje de cima
      k.box(1.1, 2.0, 0.06, '#3a2a1c', 0, 0, 1.61);            // porta da base
      for (const y of [bel * 0.35, bel * 0.65]) k.box(0.35, 1.0, 0.05, '#2a2420', 0, y, 1.61);  // seteiras
      k.box(0.1, 0.9, 0.1, '#d8a93c', 0, H + 1.6, 0); k.box(0.55, 0.1, 0.1, '#d8a93c', 0, H + 2.15, 0);  // cruz
    }, modern ? 'plaster' : 'stone');
    // flecha (pirâmide) de telhas
    M(g, geo('btspire', () => { const c = new THREE.ConeGeometry(2.4, 2.2, 4, 1); c.rotateY(PI / 4); return c; }), std(modern ? '#6a6f78' : '#7a3a2a', 0.8), 0, bel + 2.95 + 1.1, 0);
    // sino (peça animada)
    const bell = part(grp());
    bell.position.set(0, bel + 2.5, 0);
    CM(bell, 'btbell', (add, k) => {
      k.lathe([[0.0, -1.05], [0.55, -1.05], [0.5, -0.95], [0.4, -0.6], [0.32, -0.25], [0.26, -0.08], [0.0, -0.05]], '#a8792a', 0, 0, 0, 20);
      k.box(0.12, 0.25, 0.12, '#4a3a2a', 0, -0.1, 0); k.rod([0, -0.1, 0], [0, -0.95, 0], 0.03, '#3a3a3a'); k.sph(0.07, '#3a3a3a', 0, -0.95, 0);
      k.box(1.5, 0.12, 0.12, '#4a2f1b', 0, -0.02, 0);
    }, 0.35, 0.85);
    g.add(bell);
    g.userData.animated = true;
    let t0 = -1, lastRung = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const r = e?.interact?.rungAt || 0;
      if (r && r !== lastRung) { lastRung = r; t0 = Math.max(0, (Date.now() - r) / 1000); }
      if (t0 < 0) return;
      t0 += dt;
      bell.rotation.x = Math.sin(t0 * 3.2) * 0.55 * Math.exp(-t0 / 4);
      if (t0 > 16) { t0 = -1; bell.rotation.x = 0; }
    };
    return { object: g, tick };
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
registerFootprints({
  pew: [2.4, 0.75, 0, 'Banco de igreja'], 'church-altar': [2.1, 0.95, 0, 'Altar'], pulpit: [1.0, 1.25, 0, 'Púlpito'],
  confessional: [1.9, 0.9, 1, 'Confessionário'], 'stained-glass': [0.9, 0.05, 0, 'Vitral', 'none'], 'rose-window': [1.8, 0.7, 0, 'Rosácea', 'none'],
  crucifix: [0.95, 0.1, 0, 'Crucifixo', 'none'], 'baptismal-font': [0.9, 0.9, 0, 'Pia batismal'], 'votive-candles': [0.9, 0.45, 0, 'Velas votivas'],
  'bell-tower': [3.4, 3.4, 1, 'Torre do sino'],
});
export const CHURCH_IDS = Object.keys(DEFS);

// ================================================================== CÔMODOS
const T = (type, d) => registerRoomType(type, d);
/** Lustres (medieval) ou pendentes (moderno) + poucas luzes reais no eixo da nave. */
function churchLights(ctx) {
  const { B, F, L, by, modern, circuit, rect: r } = ctx;
  const cx = (r.x0 + r.x1) / 2, d = r.z1 - r.z0;
  const n = clamp(Math.round(d / 6), 2, 4);
  for (let k = 0; k < n; k++) {
    const z = r.z0 + (k + 0.5) * d / n;
    if (modern) F.deco('ceiling-lamp', cx, z, 0, { circuit }); else F.deco('chandelier', cx, z, 0, {});
    B.light(cx, by + 2.55, z, modern ? { kelvin: 3600, intensity: 4.5, distance: 11, level: L, name: 'Luz da nave', circuit } : { kelvin: 1900, intensity: 5, distance: 11, level: L, name: 'Lustre', animation: 'flicker' });
  }
}
T('nave', { label: 'Nave', hub: true, windows: true, floor: { modern: 'marble', medieval: 'stone' }, lights: churchLights, furnish(ctx) {
  const { F, B, modern, R, room } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2, style = modern ? 'modern' : 'medieval';
  // presbitério: altar no fundo (−Z), virado para a entrada; crucifixo na parede atrás
  // W4 (estabelecimentos): altar a 2,0 m da parede do fundo (antes 1,5 m): com 1,5 m a folga da porta da sacristia/capela (1,1 m + 0,25)
  // sempre barrava o altar na nave e só a capela de trás ficava com altar. Aqui o fundo da caixa (com folga) começa em z0+1,175, depois da porta.
  let alt = null;
  for (const dx of [0, -1, 1, -2, 2]) if ((alt = F.place('church-altar', cx + dx, i.z0 + 2.0, 0, { pad: 0.35, params: { style } }))) break;
  if (!alt) alt = F.place('church-altar', cx, i.z0 + 2.0, 0, { pad: 0.35, force: true, params: { style } });
  const ax = alt ? alt.x : cx;
  F.deco('crucifix', ax, i.z0 + 0.06, 0, { params: { style } });
  if (alt) ctx.altar = { x: ax, z: alt.z };
  // W4 (estabelecimentos): estrado de tapete roxo sob o altar (sem degrau: o chão do mapa é plano, só a marcação visual)
  if (alt) B.prop('floor', ax, room.y + 0.012, i.z0 + 1.45, 0, { name: 'Estrado do altar', collider: 'none', level: room.level, surface: 'carpet', params: { w: 3.6, d: 2.9, thickness: 0.01, material: 'carpet', color: '#5a1a5e' } });
  // púlpito de um lado do presbitério, pia batismal perto da entrada
  const side = R.chance(0.5) ? -1 : 1;
  F.place('pulpit', side > 0 ? i.x1 - 1.3 : i.x0 + 1.3, i.z0 + 2.4, side > 0 ? -PI / 4 : PI / 4, { pad: 0.1, params: { style } });
  F.place('baptismal-font', cx + side * -2.4, i.z1 - 1.6, 0, { pad: 0.2 });
  // confessionário(s) e velas votivas nas laterais (antes dos bancos)
  F.wallItem('confessional', { sides: R.shuffle(['left', 'right']), params: { style } });
  if (ctx.area > 160) F.wallItem('confessional', { sides: ['left', 'right'], params: { style } });
  const vs = F.wallItem('votive-candles', { sides: ['left', 'right'] });
  if (vs) vs.ents.push(B.light(vs.x, room.y + 1.3, vs.z, { kelvin: 1800, intensity: 1.6, distance: 4, animation: 'flicker', level: room.level, name: 'Velas votivas' }));
  // tapete no corredor central + bancos dos dois lados, olhando para o altar (banco: quem senta olha para +Z → giro π)
  const zA = i.z0 + 3.4, zB = i.z1 - 1.0;
  if (zB - zA > 2) B.prop('floor', cx, room.y + 0.012, (zA + zB) / 2, 0, { name: 'Tapete do corredor', collider: 'none', level: room.level, surface: 'carpet', params: { w: 1.3, d: r3(zB - zA), thickness: 0.01, material: 'carpet', color: '#7a1420' } });
  const aisle = 0.85;
  for (const [x0, x1] of [[i.x0 + 0.45, cx - aisle], [cx + aisle, i.x1 - 0.45]]) F.grid('pew', { x0, x1, z0: i.z0 + 3.4, z1: i.z1 - 2.1, rot: PI, gapX: 0.15, gapZ: 0.32, max: 14, o: { params: { style } } });
  // V8 (W2 D1): fiéis rezando sentados (um em cada três bancos) e um coroinha de pé ao lado do altar
  const pews = F.items.filter(r => r.id === 'pew' && r.ents && r.ents[0]);
  pews.forEach((b, k) => {
    if (k % 10 !== 0 || R.next() > 0.9) return; // poucos fiéis: cada pessoa custa ~7 desenhos (medido)
    b.ents[0].id ||= uid('chpew');
    churchPerson(ctx, b.x, b.z, b.rot, 'Fiel ' + R.pick(CHURCH_NAMES), 'visitor', { sit: { id: b.ents[0].id, kind: 'chair', h: 0.45 }, anim: 'clin_pray' });
  });
} });

/** V8 (W2 D1): nomes para fiéis e coroinhas. */
const CHURCH_NAMES = ['Ana', 'Bento', 'Cida', 'Dora', 'Elias', 'Fátima', 'Gilda', 'Hélio', 'Ivone', 'Jorge', 'Lúcia', 'Mário'];
/**
 * V8 (W2 D1): pessoa da igreja (fiel ou coroinha), no formato do npc da escola. o.sit = { id, kind, h } senta no banco;
 * o.anim = clip fixo (clinic.anim, lido por mods/clinicPeople.js). Roupa comum no moderno; medieval sem mídia própria.
 */
function churchPerson(ctx, x, z, rot, name, role, o = {}) {
  const { B, R, room } = ctx;
  const L = room.level || 0;
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  const seed = Math.floor(R.next() * 1e9);
  // V8 (W2 D1): fiéis e coroinha sem boneco próprio (como o padre): cada boneco custa ~7 desenhos por quadro
  const media = null;
  return B.push(createEntity('token', {
    name, position: [r3(X), r3(room.y + B.baseY + (L === 0 ? 0.02 : 0)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L, groupId: B.groupId,
    npc: { role, seed }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
    ...(media ? { media } : {}), ...(o.sit ? { pose: 'sit', furniture: o.sit } : {}), ...(o.anim ? { clinic: { anim: o.anim } } : {}),
  }));
}
T('sacristy', { label: 'Sacristia', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  // W4 (estabelecimentos): + cabide de vestes (moderno); no medieval o guarda-roupa antigo já guarda as vestes
  for (const id of modern ? ['closet', 'clothes-rack', 'desk-office', 'bookshelf-modern', 'filing-cabinet', 'potted-plant'] : ['wardrobe-old', 'table-long', 'bookshelf-old', 'chest-drawers-old', 'candelabra']) F.wallItem(id);
} });
T('chapel', { label: 'Capela lateral', leaf: true, floor: { modern: 'marble', medieval: 'stone' }, furnish(ctx) {
  const { F, B, room, modern } = ctx;
  const style = modern ? 'modern' : 'medieval';
  const s = F.wallItem('church-altar', { sides: ['back'], params: { style } });
  if (s) F.deco('crucifix', s.x, s.z - 0.45, 0, { params: { style } });
  const v = F.wallItem('votive-candles');
  if (v) v.ents.push(B.light(v.x, room.y + 1.3, v.z, { kelvin: 1800, intensity: 1.4, distance: 4, animation: 'flicker', level: room.level, name: 'Velas votivas' }));
  const i = F.inner;
  F.grid('pew', { x0: i.x0 + 0.3, x1: i.x1 - 0.3, z0: i.z0 + 2.2, z1: i.z1 - 0.9, rot: PI, gapX: 0.2, gapZ: 0.3, max: 3, o: { params: { style } } });
} });

// ================================================================== CONSTRUÇÃO
const NAMES = {
  medieval: ['Igreja de São Jorge', 'Capela de Santa Luzia', 'Igreja da Ordem', 'Abadia de São Bento', 'Igreja de Nossa Senhora'],
  modern: ['Paróquia São José', 'Igreja Matriz', 'Paróquia Nossa Senhora Aparecida', 'Igreja do Sagrado Coração', 'Paróquia Santo Antônio'],
};
const PRIESTS = ['Padre Antônio', 'Padre Bento', 'Padre Inácio', 'Frei Tomás', 'Padre João', 'Irmã Clara'];

/**
 * Igreja completa (dados). o: { style: 'medieval'|'modern', seed, size, origin:[x,z], rotation (graus), baseY, furnish, lights, material }
 * → { entities, size:[W,D], groupId, title, front:[x,z] (ponto diante do portal, mundo) }
 */
export function buildChurch(o = {}) {
  const style = o.style === 'modern' ? 'modern' : 'medieval';
  const R = makeRng(`igreja-${o.seed ?? 1}`);
  const size = o.size || 'medium';
  const so = { size };
  const W = bySize(so, [12, 13.5, 16.5]), D = bySize(so, [18, 21, 25.5]);
  const backD = 4.5;
  const backTypes = bySize(so, [['sacristy'], ['sacristy', 'chapel'], ['chapel', 'sacristy', 'chapel']]);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + backD;
  const rooms = [{ x0, x1, z0: zb, z1, type: 'nave' }];
  let x = x0;
  backTypes.forEach((t, k) => { const xe = k === backTypes.length - 1 ? x1 : r3(x + W / backTypes.length); rooms.push({ x0: x, x1: xe, z0, z1: zb, type: t }); x = xe; });
  const material = o.material || (style === 'modern' ? R.pick(['plaster', 'plaster', 'brick', 'concrete']) : R.pick(['stone', 'stone', 'brick']));
  const res = buildFromPlan({
    style, material, seed: `${o.seed ?? 1}-igreja`, furnish: o.furnish !== false, roof: 'gable', roofCeiling: true, origin: o.origin || [0, 0], rotation: o.rotation || 0,
    baseY: o.baseY || 0, power: style === 'modern' && o.power !== false, doorType: null,
  }, {
    W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 2.4, name: 'Portal da igreja', doorType: 'double' }, prefix: 'igreja-',
    window: { width: 0.9, height: 1.8, sill: 0.95, spacing: 3.4 }, innerMat: style === 'modern' ? 'plaster' : 'stone',
  });
  const B = new Builder({ groupId: res.groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0 });
  B.ents = res.entities;
  const title = R.pick(NAMES[style]);
  const th = (o.rotation || 0) * PI / 180, c = Math.cos(th), s = Math.sin(th);
  const toLocal = (X, Z) => { const dx = X - (o.origin?.[0] || 0), dz = Z - (o.origin?.[1] || 0); return [dx * c - dz * s, dx * s + dz * c]; };
  // vitrais nas janelas da nave (do lado de dentro, sem brigar com o vidro) + rosácea no frontão
  let seed = 0;
  const sideZ = { '-1': [], '1': [] }; // V8 (U-B, 6.2/4): z das janelas das paredes laterais (contrafortes ficam entre elas)
  for (const w of res.entities.filter(e => e.kind === 'window' && (e.level ?? 0) === 0)) {
    const a = toLocal(...w.a), b = toLocal(...w.b);
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (mz < zb + 0.2) continue; // só a nave
    const along = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]);
    const wlen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // normal para dentro (para o centro da nave)
    const nx = along ? 0 : (mx > 0 ? -1 : 1), nz = along ? (mz > (zb + z1) / 2 ? -1 : 1) : 0;
    const rot = along ? 0 : PI / 2;
    if (!along) sideZ[mx < 0 ? '-1' : '1'].push(mz);
    B.item('stained-glass', mx + nx * 0.2, (w.sill ?? 0.95), mz + nz * 0.2, rot, { collider: 'none', name: 'Vitral', params: { w: r3(wlen - 0.06), h: r3((w.height ?? 1.8) - 0.06), seed: (seed++ % 6) + 1 }, extra: { castShadow: false } });
  }
  // W4 (estabelecimentos): rosácea fina (0,2 m) encostada no oitão: o plano do oitão fica em z1 + wallT/2 (telhado tem d = D + wallT)
  const wallT = { wood: 0.25, stone: 0.4, brick: 0.3, metal: 0.15, concrete: 0.3, plaster: 0.25 }[material] ?? 0.25;
  // W4: a rosácea faz parte do telhado (roof:true, nível do telhado): some junto com ele — sem o oitão (que é do telhado) ela ficava flutuando acima das paredes.
  // Sem footprint de propósito: o LOD de cidade (cityLod) e a escalada usam o footprint do telhado, e uma 2ª peça com footprint tomaria o lugar dele.
  B.item('rose-window', 0, 3 + clamp(Math.min(W, D) * 0.38, 1.2, 3.6) * 0.42, z1 + wallT / 2 + 0.1, 0, { level: 1, collider: 'none', name: 'Rosácea', params: { r: r3(Math.min(1.1, W * 0.075)), depth: 0.2 }, extra: { castShadow: false, roof: true, roofHidden: false } });
  // torre do sino encostada na fachada (lado sorteado)
  const ts = R.chance(0.5) ? -1 : 1;
  const tower = B.item('bell-tower', ts * (W / 2 + 1.75), 0, z1 - 1.75, 0, { name: 'Torre do sino', params: { style, h: bySize(so, [11, 12.5, 14]) } });
  tower.interact = { type: 'bell', state: 'idle' };
  // V8 (6.2/4, P8): jardim lateral no lote da cidade (o.garden, build/city.js) — na faixa livre de 3,5 m do lado OPOSTO ao da torre
  // (o lote reserva `extW` = 7 m): jardineiras ao longo da nave, banco virado para elas e vasos. Fora do lote avulso (genChurch tem o adro).
  if (o.garden && style === 'modern') {
    const gs = -ts, gx = r3(gs * (W / 2 + 2.6)), bx = r3(gs * (W / 2 + 1.2));
    for (let k = 0; k < 3; k++) B.item('planter-box', gx, 0.006, r3(z1 - 2.6 - k * 2.0), PI / 2, { collider: 'none', params: { w: 1.5 } });
    B.item('bench-park', bx, 0.006, r3(z1 - 4.6), gs * PI / 2, {});
    for (const zz of [z1 - 1.5, z1 - 7.7]) B.item('potted-plant', r3(gs * (W / 2 + 1.5)), 0.006, r3(zz), 0, {});
  }
  // V8 (U-B, 6.2/4): contrafortes de pedra entre as janelas da nave (menos junto à torre) e portal em arco ogival na porta
  for (const sd of [-1, 1]) {
    const zs = sideZ[sd].sort((p, q) => p - q);
    for (let k = 0; k < zs.length - 1; k++) {
      const z = r3((zs[k] + zs[k + 1]) / 2);
      if (sd === ts && Math.abs(z - (z1 - 1.75)) < 2.4) continue;
      B.item('church-buttress', sd * (W / 2 + wallT / 2), 0, z, sd * PI / 2, { collider: 'none', name: 'Contraforte', params: { h: 3.3 } });
    }
  }
  B.item('church-portal', 0, 0, r3(z1 + wallT / 2), 0, { collider: 'none', name: 'Portal em arco', params: { w: 2.4, h: 2.9 } });
  // padre junto ao altar
  const meta = res.rooms.find(r => r.type === 'nave');
  if (o.furnish !== false && meta) {
    // W4 (estabelecimentos): padre atrás do altar da nave (x do altar), de frente para os fiéis
    const al0 = res.entities.find(e => e.primitive === 'pack:church-altar');
    const [pxl] = al0 ? toLocal(al0.position[0], al0.position[2]) : [0];
    const [px, pz] = B.P(pxl, zb + 0.65);
    B.push(createEntity('token', {
      name: R.pick(PRIESTS), position: [r3(px), r3((o.baseY || 0) + 0.02), r3(pz)], facing: r3(Math.atan2(c, s)), disposition: 'neutral', level: 0, groupId: res.groupId,
      npc: { role: 'priest', seed: Math.floor(R.next() * 1e9), era: style === 'medieval' ? 'medieval' : null }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
    }));
  }
  // velas do altar acesas (luz pequena)
  if (o.lights !== false) {
    const al = res.entities.find(e => e.primitive === 'pack:church-altar');
    if (al) B.push(createEntity('light', { name: 'Velas do altar', type: 'point', position: [al.position[0], r3(al.position[1] + 1.6), al.position[2]], useKelvin: true, kelvin: 1800, intensity: 1.8, distance: 5, decay: 2, animation: 'flicker', animSpeed: 1, animStrength: 0.4, groupId: res.groupId, level: 0 }));
  }
  const [fx, fz] = B.P(0, z1 + 3);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title, front: [fx, fz], towerSide: ts, building: res };
}
EXTRA_BUILDINGS.church = buildChurch;

function genChurch(o, R) {
  const style = o.style === 'medieval' ? 'medieval' : 'modern';
  const r = buildChurch({ ...o, style, seed: o.seed });
  const [W, D] = r.size;
  const B = new Builder({ groupId: r.groupId });
  B.ents = r.entities;
  const big = Math.max(W, D) + 16;
  if (style === 'modern') {
    B.prop('floor', 0, 0.006, D / 2 + 4, 0, { name: 'Adro', collider: 'none', surface: 'stone', params: { w: W + 12, d: 8, thickness: 0.05, material: 'concrete' } });
    B.prop('floor', 0, 0.004, D / 2 + 11, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: big + 10, d: 6, thickness: 0.05, material: 'asphalt' } });
    if (o.vehicles !== false) { const v = pickCar(R); B.vehicle(v.kind, R.pick([-1, 1]) * R.range(3, W / 2 + 2), 0.03, D / 2 + 9.4, R.chance(0.5) ? PI / 2 : -PI / 2, { color: v.color }); }
    for (const sx of [-1, 1]) B.item('streetlight', sx * (W / 2 + 3), 0.006, D / 2 + 7.6, 0, {});
    // V8 (U-B, 6.2/4): jardim lateral no adro, do lado oposto ao da torre: jardineiras, banco e vasos
    {
      const gx = -r.towerSide * (W / 2 + 3.2);
      for (let k = 0; k < 3; k++) B.item('planter-box', gx, 0.006, D / 2 + 1.4 + k * 1.7, PI / 2, { collider: 'none', params: { w: 1.5 } });
      B.item('bench-park', r3(gx - r.towerSide * -1.4), 0.006, D / 2 + 3.2, -r.towerSide * PI / 2, {});
      B.item('potted-plant', gx, 0.006, D / 2 + 6.4, 0, {});
    }
  } else {
    B.prop('floor', 0, 0.006, 2, 0, { name: 'Adro', collider: 'none', surface: 'stone', params: { w: big, d: big + 4, thickness: 0.05, material: 'cobblestone' } });
    // pequeno cemitério ao lado (lápides)
    const sx = -r.towerSide;
    for (let k = 0; k < 6; k++) B.item(R.pick(['tombstone', 'tombstone-cross', 'cross-wood']), sx * (W / 2 + 3 + (k % 2) * 1.6), 0.006, -D / 2 + 3 + Math.floor(k / 2) * 2.4, 0, {});
    if (o.lights !== false) for (const s of [-1, 1]) { B.item('torch-wall', s * 1.8, 0, D / 2 + 0.25, 0, {}); /* V6 (16): origem no chão */ B.light(s * 1.8, 2.0, D / 2 + 0.7, { kelvin: 1900, intensity: 3.5, distance: 8, animation: 'flicker', name: 'Tocha do portal' }); }
  }
  B.note(0, D / 2 + 2, { name: 'Entrada', title: r.title, text: `${r.title} — gerada com a semente ${o.seed}.`, icon: '⛪' });
  return {
    entities: B.ents,
    scene: {
      name: r.title,
      environment: { sky: true, skyPreset: 'day', timeOfDay: style === 'modern' ? 10 : 17, ambient: 1, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5 },
      background: { color: style === 'modern' ? '#3a3d42' : '#4a5a3a' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: boundsOf(B.ents, 8),
    },
  };
}
registerMapType({ id: 'church', label: 'Igreja', icon: '⛪', desc: 'Nave com bancos, altar, púlpito, vitrais, confessionário, sacristia e torre do sino', cat: 'estab', styles: [['modern', 'Moderno'], ['medieval', 'Medieval']] }, genChurch);
