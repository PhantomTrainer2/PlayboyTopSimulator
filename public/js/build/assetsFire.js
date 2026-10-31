// V5 (93) — pacote F: fogueiras e lareiras que acendem e apagam. Registrados como "pack:<id>" (categoria "Fogo"):
// lareira de pedra (rústica/medieval), lareira moderna, fogueira grande, fogueira de quintal (braseiro de metal).
// A fogueira e o braseiro antigos (engine/assetPack.js) também ganharam interact 'fire'.
//   - interact: { type: 'fire', state: 'on'|'off' } → server/mods/fires.js liga/desliga a luz e as chamas
//     companheiras (companionOf); o modelo troca brasas acesas ↔ carvão apagado pelo estado (só visibilidade:
//     nenhum material troca de variante).
//   - luz e partículas de fogo são entidades companheiras (light/emitter) — orçamento de luzes da cena; o
//     crepitar sai de mods/fires.js (FireSounds de destruction/sounds.js).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { PI, mat, std, glow, M, grp, CM, colored, part, liveEntity, cyl, box } from './kit3d.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
/** Pedra/tijolo/madeira com textura procedural tingida pela cor do vértice. */
const texV = id => mat('firev:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const SM = (parent, key, fill, tex = 'stone') => M(parent, colored(key, fill), texV(tex));
const EMBER = () => glow('#ff5a10', 2.4, '#2a0a02');
const EMBER_HOT = () => glow('#ffb347', 3.2, '#5a1a04');
const COAL = () => std('#1d1916', 0.95, 0);
const ASH = () => std('#5b5853', 1, 0);

/** Aceso? (sem interact = aceso: objetos antigos e prévias do catálogo) */
export const isLit = e => (e?.interact?.state ?? 'on') !== 'off';
/**
 * Brasas acesas ↔ carvão apagado conforme interact.state (peças fora da junção estática; só visibilidade).
 * lit/out: listas de malhas OU função make(litGroup, outGroup). Retorna tick(dt) para o PropView.
 */
export function fireToggle(root, ctx, lit, out = null) {
  const a = part(grp()), b = part(grp());
  if (typeof lit === 'function') lit(a, b);
  else { for (const o of lit) a.add(o); for (const o of out || []) b.add(o); }
  root.add(a, b);
  root.userData.animated = true;
  let cur = null;
  return () => {
    const on = isLit(liveEntity(ctx));
    if (on === cur) return;
    cur = on; a.visible = on; b.visible = !on;
  };
}
const fireBed = (root, ctx, make) => fireToggle(root, ctx, make);

/** Tora deitada (centro em yc) girada no plano (yaw) — dentro de um fill de colored(). */
function hlog(add, r, len, color, x, yc, z, yaw = 0) {
  const g = new THREE.CylinderGeometry(r, r * 1.06, len, 8);
  g.userData.temp = true;
  add(g, color, x, yc, z, 0, yaw, PI / 2);
}

// ======================== LAREIRA DE PEDRA (rústica / medieval)
def('fireplace', {
  label: 'Lareira de pedra', category: 'Fogo', icon: '🔥', collider: 'box', surface: 'stone',
  interact: { type: 'fire', state: 'on', cook: true },
  light: { color: '#ff8a3d', intensity: 6, distance: 11, offset: [0, 0.6, 0.5], animation: 'flicker', kelvin: 1900 },
  emitter: { effect: 'fire', offset: [0, 0.16, -0.03], size: [0.5, 0.75, 0.5], intensity: 0.75, color: '#ff8a3d' },
  build: (p, ctx) => {
    // origem no centro da área ocupada (1,0 m de fundo com a soleira): o corpo recua 11 cm até encostar na parede
    const root = grp(), g = grp();
    g.position.z = -0.11;
    root.add(g);
    // alvenaria: lareira encostada na parede (costas em −Z), boca virada para +Z
    SM(g, 'fp-stone', (add, k) => {
      k.box(2.0, 0.14, 1.0, '#9d978d', 0, 0, 0.12);               // soleira (base que avança)
      for (const s of [-1, 1]) k.box(0.42, 1.12, 0.78, '#b5ada1', s * 0.72, 0.14, 0);   // ombreiras
      k.box(1.9, 0.18, 0.86, '#8f877c', 0, 1.26, 0.03);             // padieira
      k.box(1.56, 1.56, 0.62, '#aaa296', 0, 1.44, -0.08);           // chaminé até o teto
      k.box(1.02, 1.12, 0.12, '#3a332d', 0, 0.14, -0.33);           // fundo da boca (fuligem)
      k.box(1.02, 0.04, 0.6, '#2a2420', 0, 0.14, -0.03);            // chão da boca
      // pedras irregulares nas bordas (relevo)
      for (let i = 0; i < 7; i++) k.box(0.3 + (i % 3) * 0.06, 0.16, 0.08, i % 2 ? '#c2baae' : '#9a9286', -0.75 + i * 0.25, 1.62 + (i % 2) * 0.2, 0.25);
    }, 'stone');
    // cornija de madeira (prateleira) e grelha de ferro
    CM(g, 'fp-wood', (add, k) => {
      k.box(2.1, 0.08, 0.38, '#5d3d24', 0, 1.44, 0.3);
      for (const x of [-0.6, 0.6]) k.box(0.08, 0.16, 0.3, '#4a2f1b', x, 1.3, 0.3);
      // utensílios: pá e atiçador encostados
      k.rod([0.92, 0.14, 0.42], [0.98, 0.95, 0.4], 0.012, '#2d2f33');
      k.rod([1.0, 0.14, 0.45], [1.04, 0.9, 0.42], 0.012, '#2d2f33');
      k.box(0.12, 0.02, 0.16, '#2d2f33', 0.92, 0.14, 0.46);
    }, 0.8);
    CM(g, 'fp-grate', (add, k) => {
      for (let i = 0; i < 5; i++) k.box(0.02, 0.02, 0.36, '#26282b', -0.24 + i * 0.12, 0.2, 0.0);
      for (const z of [-0.15, 0.15]) k.box(0.6, 0.02, 0.02, '#26282b', 0, 0.2, z);
      for (const x of [-0.3, 0.3]) for (const z of [-0.15, 0.15]) k.box(0.025, 0.08, 0.025, '#26282b', x, 0.14, z);
    }, 0.55, 0.8);
    const tick = fireBed(g, ctx, (lit, out) => {
      CM(lit, 'fp-logs', add => { hlog(add, 0.055, 0.62, '#4a2f1b', 0, 0.27, -0.07, 0.05); hlog(add, 0.055, 0.62, '#5a3a22', 0, 0.27, 0.07, -0.05); hlog(add, 0.05, 0.56, '#3a2416', 0, 0.37, 0, 0.18); }, 0.9);
      M(lit, colored('fp-ember', (add, k) => { for (let i = 0; i < 9; i++) k.sph(0.05, '#ffffff', -0.24 + (i % 5) * 0.12, 0.2, (i < 5 ? -0.06 : 0.07), 1.2, 0.45, 1); }), EMBER_HOT());
      M(lit, box(0.62, 0.02, 0.32), EMBER(), 0, 0.16, 0);
      CM(out, 'fp-logs-out', add => { hlog(add, 0.05, 0.6, '#1f1a16', 0, 0.26, -0.07, 0.05); hlog(add, 0.05, 0.6, '#262019', 0, 0.26, 0.07, -0.05); }, 0.95);
      M(out, box(0.62, 0.02, 0.32), ASH(), 0, 0.16, 0);
    });
    root.userData.animated = true;
    return { object: root, tick };
  },
});

// ======================== LAREIRA MODERNA
def('fireplace-modern', {
  label: 'Lareira moderna', category: 'Fogo', icon: '🔥', collider: 'box', surface: 'stone',
  interact: { type: 'fire', state: 'on' },
  light: { color: '#ffa25a', intensity: 4.5, distance: 9, offset: [0, 0.65, 0.47], animation: 'flicker', kelvin: 2100 },
  emitter: { effect: 'fire', offset: [0, 0.5, -0.01], size: [0.4, 0.36, 0.4], intensity: 0.6, color: '#ff9a4a' },
  build: (p, ctx) => {
    const root = grp(), g = grp();
    g.position.z = -0.03;
    root.add(g);
    const body = p.color || '#d9d4cc';
    CM(g, 'fpm-body:' + body, (add, k) => {
      k.box(1.7, 0.42, 0.56, body, 0, 0, 0);                 // base
      for (const s of [-1, 1]) k.box(0.4, 0.5, 0.56, body, s * 0.65, 0.42, 0);
      k.box(1.7, 1.78, 0.56, body, 0, 0.92, 0);              // painel até o teto
      k.box(0.92, 0.5, 0.06, '#121212', 0, 0.42, -0.22);     // fundo preto da boca
      k.box(0.92, 0.04, 0.44, '#191919', 0, 0.42, 0.0);      // piso da boca
      k.box(1.04, 0.04, 0.05, '#2a2b2e', 0, 0.92, 0.27);     // moldura metálica
      k.box(1.04, 0.04, 0.05, '#2a2b2e', 0, 0.38, 0.27);
      for (const s of [-1, 1]) k.box(0.04, 0.58, 0.05, '#2a2b2e', s * 0.5, 0.38, 0.27);
      k.box(1.9, 0.05, 0.62, '#3d3f43', 0, 0, 0.02);          // soleira escura
    }, 0.55, 0.1);
    const tick = fireBed(g, ctx, (lit, out) => {
      CM(lit, 'fpm-stones', (add, k) => { for (let i = 0; i < 10; i++) k.sph(0.045, i % 3 ? '#4a4c50' : '#6a6c70', -0.36 + (i % 5) * 0.18, 0.47, (i < 5 ? -0.08 : 0.06), 1, 0.6, 1); }, 0.6);
      M(lit, box(0.8, 0.012, 0.06), EMBER_HOT(), 0, 0.47, 0.0);
      CM(out, 'fpm-stones-out', (add, k) => { for (let i = 0; i < 10; i++) k.sph(0.045, '#3a3c40', -0.36 + (i % 5) * 0.18, 0.47, (i < 5 ? -0.08 : 0.06), 1, 0.6, 1); }, 0.7);
    });
    root.userData.animated = true;
    return { object: root, tick };
  },
});

// ======================== FOGUEIRA GRANDE (toras em pirâmide)
def('bonfire', {
  label: 'Fogueira grande', category: 'Fogo', icon: '🔥', collider: 'box', surface: 'dirt',
  interact: { type: 'fire', state: 'on', cook: true },
  light: { color: '#ff8a3d', intensity: 9, distance: 16, offset: [0, 1.1, 0], animation: 'flicker', kelvin: 1800 },
  emitter: { effect: 'fire', offset: [0, 0.1, 0], size: [1.2, 1.9, 1.2], intensity: 0.9, color: '#ff7a2a' },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'bf-stones', (add, k) => { for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; k.sph(0.16, i % 2 ? '#8d877f' : '#a39c92', Math.cos(a) * 0.95, 0.06, Math.sin(a) * 0.95, 1.2, 0.7, 1); } }, 'rock');
    // toras em pirâmide (as de dentro ficam carbonizadas quando apaga)
    CM(g, 'bf-logs', (add, k) => {
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * PI * 2;
        k.rod([Math.cos(a) * 0.62, 0.04, Math.sin(a) * 0.62], [Math.cos(a) * 0.08, 1.35, Math.sin(a) * 0.08], 0.07, i % 2 ? '#5a3a22' : '#4a2f1b', 7);
      }
    }, 0.9);
    const tick = fireBed(g, ctx, (lit, out) => {
      M(lit, cyl(0.55, 0.62, 0.05, 16), EMBER(), 0, 0.03, 0);
      M(lit, colored('bf-ember', (add, k) => { for (let i = 0; i < 12; i++) { const a = i * 2.1; k.sph(0.07, '#ffffff', Math.cos(a) * 0.35 * (i % 3 + 1) / 3, 0.07, Math.sin(a) * 0.35 * (i % 3 + 1) / 3, 1.3, 0.5, 1); } }), EMBER_HOT());
      M(out, cyl(0.55, 0.62, 0.05, 16), ASH(), 0, 0.03, 0);
      M(out, colored('bf-coal', (add, k) => { for (let i = 0; i < 12; i++) { const a = i * 2.1; k.sph(0.07, '#ffffff', Math.cos(a) * 0.35 * (i % 3 + 1) / 3, 0.07, Math.sin(a) * 0.35 * (i % 3 + 1) / 3, 1.3, 0.5, 1); } }), COAL());
    });
    return { object: g, tick };
  },
});

// ======================== FOGUEIRA DE QUINTAL (braseiro de metal, moderno)
def('fire-pit', {
  label: 'Fogueira de quintal (fire pit)', category: 'Fogo', icon: '🔥', collider: 'box', surface: 'metal',
  interact: { type: 'fire', state: 'on', cook: true },
  light: { color: '#ff9a4a', intensity: 5, distance: 10, offset: [0, 0.9, 0], animation: 'flicker', kelvin: 1900 },
  emitter: { effect: 'fire', offset: [0, 0.4, 0], size: [0.6, 0.8, 0.6], intensity: 0.7, color: '#ff8a3d' },
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'fpit-body', (add, k) => {
      k.lathe([[0.0, 0.0], [0.42, 0.02], [0.5, 0.18], [0.52, 0.36], [0.5, 0.38], [0.46, 0.2], [0.0, 0.14]], '#2c2d30', 0, 0.06, 0, 24);
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.rod([Math.cos(a) * 0.3, 0.14, Math.sin(a) * 0.3], [Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42], 0.02, '#2c2d30'); }
      k.torus(0.51, 0.018, '#3c3d40', 0, 0.44, 0);
    }, 0.6, 0.7);
    const tick = fireBed(g, ctx, (lit, out) => {
      CM(lit, 'fpit-logs', add => { for (let i = 0; i < 3; i++) hlog(add, 0.05, 0.6, i % 2 ? '#4a2f1b' : '#5a3a22', 0, 0.3 + i * 0.05, 0, i / 3 * PI); }, 0.9);
      M(lit, cyl(0.4, 0.4, 0.03, 18), EMBER(), 0, 0.25, 0);
      CM(out, 'fpit-logs-out', add => { for (let i = 0; i < 3; i++) hlog(add, 0.05, 0.6, '#1f1a16', 0, 0.3 + i * 0.05, 0, i / 3 * PI); }, 0.95);
      M(out, cyl(0.4, 0.4, 0.03, 18), ASH(), 0, 0.25, 0);
    });
    return { object: g, tick };
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
export const FIRE_IDS = Object.keys(DEFS);
