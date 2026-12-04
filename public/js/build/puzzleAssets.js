// V5 (62) — pacote T2: objetos dos ENIGMAS das masmorras (categoria "Enigmas"): alavanca com símbolo, placa de
// pressão, estátua giratória, pedra de runa, balança + pesos + pedestal, espelho giratório, fonte do feixe de luz e
// cristal receptor, painel de fios (armadilha) e a placa com a inscrição (pista).
// Cada peça anima pelo estado gravado pelo servidor (interact.state/dir/val/cut/beam…), lido no tick com
// liveEntity — sem trocar material (só visibilidade/transformação: nenhum shader novo no meio do jogo). Geometrias
// e materiais em cache (kit3d), símbolos num atlas de canvas compartilhado.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { registerFootprints } from '../engine/generators.js';
import { PI, geo, mat, std, glow, M, grp, colored, vcol, part, liveEntity, ctex, box } from './kit3d.js';
import { SYMBOLS, WIRES, dirYaw } from './puzzleDefs.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const texV = id => mat('puzv:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const SM = (parent, key, fill, tex = 'stone') => M(parent, colored(key, fill), texV(tex));
const CMv = (parent, key, fill, rough = 0.6, metal = 0) => M(parent, colored(key, fill), vcol(rough, metal));
const STONE = ['#8d8a84', '#7b7872', '#9a968e', '#6e6b66'];
const ease = (cur, target, dt, k = 6) => cur + (target - cur) * Math.min(1, dt * k);

// ---------------------------------------------------------------- atlas de símbolos (4×2 células de 128 px)
function drawGlyph(g, id, cx, cy, s) {
  g.save(); g.translate(cx, cy); g.scale(s / 100, s / 100);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
  const P = pts => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); };
  switch (id) {
    case 'sun': g.beginPath(); g.arc(0, 0, 18, 0, PI * 2); g.stroke(); for (let i = 0; i < 8; i++) { const a = i * PI / 4; P([[Math.cos(a) * 27, Math.sin(a) * 27], [Math.cos(a) * 40, Math.sin(a) * 40]]); g.stroke(); } break;
    case 'moon': g.beginPath(); g.arc(0, 0, 34, PI * 0.35, PI * 1.65); g.arc(14, 0, 26, PI * 1.45, PI * 0.55, true); g.closePath(); g.fill(); break;
    case 'star': { const pts = []; for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, r = i % 2 ? 15 : 38; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } P(pts); g.closePath(); g.stroke(); break; }
    case 'fire': g.beginPath(); g.moveTo(0, 38); g.bezierCurveTo(-34, 30, -26, -6, -6, -38); g.bezierCurveTo(-4, -14, 10, -10, 12, -22); g.bezierCurveTo(30, 0, 30, 30, 0, 38); g.stroke(); g.beginPath(); g.moveTo(0, 30); g.bezierCurveTo(-12, 24, -10, 8, 0, -2); g.bezierCurveTo(8, 10, 12, 22, 0, 30); g.stroke(); break;
    case 'water': g.beginPath(); g.moveTo(0, -38); g.bezierCurveTo(10, -14, 28, 4, 22, 20); g.bezierCurveTo(16, 38, -16, 38, -22, 20); g.bezierCurveTo(-28, 4, -10, -14, 0, -38); g.stroke(); P([[-8, 16], [-2, 24]]); g.stroke(); break;
    case 'leaf': g.beginPath(); g.moveTo(-30, 30); g.bezierCurveTo(-34, -20, 10, -38, 34, -34); g.bezierCurveTo(30, -6, 10, 30, -30, 30); g.stroke(); P([[-30, 30], [18, -18]]); g.stroke(); break;
    case 'eye': g.beginPath(); g.moveTo(-40, 0); g.quadraticCurveTo(0, -36, 40, 0); g.quadraticCurveTo(0, 36, -40, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 11, 0, PI * 2); g.fill(); break;
    case 'skull': g.beginPath(); g.arc(0, -8, 28, PI * 0.85, PI * 2.15); g.lineTo(16, 30); g.lineTo(-16, 30); g.closePath(); g.stroke(); g.beginPath(); g.arc(-11, -6, 7, 0, PI * 2); g.arc(11, -6, 7, 0, PI * 2); g.fill(); P([[-6, 30], [-6, 20]]); g.stroke(); P([[6, 30], [6, 20]]); g.stroke(); break;
    default: break;
  }
  g.restore();
}
const atlas = () => ctex('puzzle-glyphs', 512, 256, (g) => {
  g.clearRect(0, 0, 512, 256);
  SYMBOLS.forEach(([id], i) => drawGlyph(g, id, (i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 64, 100));
}, { srgb: true });
/** Plano do símbolo i (UV na célula do atlas), em cache. */
const glyphGeo = (i, s = 1) => geo(`pglyph${i}:${s}`, () => {
  const g = new THREE.PlaneGeometry(s, s);
  const u0 = (i % 4) / 4, v1 = 1 - Math.floor(i / 4) / 2, u1 = u0 + 0.25, v0 = v1 - 0.5;
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? v1 : v0);
  return g;
});
/** Símbolo apagado (gravado) e aceso (brilhando): dois materiais compartilhados. */
const glyphMat = lit => mat('pglyphm' + (lit ? 1 : 0), () => {
  const t = atlas();
  return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, transparent: false, color: lit ? '#fff2c0' : '#c8b07a', emissive: new THREE.Color(lit ? '#ffc040' : '#6a5020'), emissiveMap: t, emissiveIntensity: lit ? 2.4 : 0.35, roughness: 0.8 });
});
/** Par de símbolos (apagado/aceso) num grupo; set(lit) troca só a visibilidade. */
function glyphPair(parent, sym, size, x, y, z, rx = 0, ry = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.set(rx, ry, 0);
  const dim = new THREE.Mesh(glyphGeo(sym % SYMBOLS.length, size), glyphMat(false));
  const lit = new THREE.Mesh(glyphGeo(sym % SYMBOLS.length, size), glyphMat(true));
  lit.visible = false;
  g.add(dim, lit);
  parent.add(g);
  return { set(on) { if (lit.visible !== on) { lit.visible = on; dim.visible = !on; } } };
}
/** Texto num canvas (números dos pesos/balança), em cache. */
const numTex = txt => ctex('pnum:' + txt, 128, 128, g => { g.fillStyle = '#2a2622'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#e8d8a8'; g.font = 'bold 70px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 70); });
const numMat = txt => mat('pnumm:' + txt, () => new THREE.MeshStandardMaterial({ map: numTex(txt), roughness: 0.7 }));

// ======================== ALAVANCA COM SÍMBOLO
def('puzzle-lever', {
  label: 'Alavanca de enigma', category: 'Enigmas', icon: '🕹️', collider: 'box', surface: 'stone',
  defaults: { sym: 0 }, interact: { type: 'puzzle', role: 'lever', state: 'off' },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'plever-base', (add, k) => {
      k.box(0.62, 0.7, 0.42, STONE[0], 0, 0, 0); k.box(0.7, 0.08, 0.5, STONE[2], 0, 0.7, 0);
      k.box(0.12, 0.08, 0.3, '#3a3632', 0, 0.78, 0); // fenda
    });
    CMv(g, 'plever-plate', (add, k) => k.box(0.36, 0.36, 0.02, '#4a4038', 0, 0.2, 0.21), 0.7, 0.3);
    const gl = glyphPair(g, p.sym | 0, 0.3, 0, 0.38, 0.225);
    const arm = part(grp()); arm.position.set(0, 0.8, 0);
    CMv(arm, 'plever-arm', (add, k) => { k.cyl(0.03, 0.03, 0.62, '#5a5650', 0, 0, 0, 8); k.sph(0.07, '#8a2a1a', 0, 0.66, 0); k.box(0.16, 0.06, 0.1, '#3a3632', 0, -0.03, 0); }, 0.4, 0.7);
    g.add(arm);
    g.userData.animated = true;
    let a = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const on = e?.interact?.state === 'on';
      const t = on ? 0.65 : -0.65;
      a = a === null ? t : ease(a, t, dt, 8);
      arm.rotation.x = a;
      gl.set(on);
    };
    return { object: g, tick };
  },
});

// ======================== PLACA DE PRESSÃO
def('pressure-plate', {
  label: 'Placa de pressão', category: 'Enigmas', icon: '⬛', collider: 'none', surface: 'stone',
  defaults: { sym: 0 }, interact: { type: 'puzzle', role: 'plate', state: 'up' },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'pplate-frame', (add, k) => { for (const [w, d, x, z] of [[1.3, 0.1, 0, -0.6], [1.3, 0.1, 0, 0.6], [0.1, 1.1, -0.6, 0], [0.1, 1.1, 0.6, 0]]) k.box(w, 0.07, d, STONE[3], x, 0, z); });
    const top = part(grp());
    SM(top, 'pplate-top', (add, k) => k.box(1.08, 0.08, 1.08, STONE[1], 0, 0, 0));
    const gl = glyphPair(top, p.sym | 0, 0.7, 0, 0.083, 0, -PI / 2);
    g.add(top);
    g.userData.animated = true;
    let y = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const down = e?.interact?.state === 'down';
      const t = down ? -0.045 : 0;
      y = y === null ? t : ease(y, t, dt, 10);
      top.position.y = y;
      gl.set(down);
    };
    return { object: g, tick };
  },
});

// ======================== ESTÁTUA GIRATÓRIA (guardião com lança)
def('puzzle-statue', {
  label: 'Estátua giratória', category: 'Enigmas', icon: '🗿', collider: 'box', surface: 'stone',
  defaults: {}, interact: { type: 'puzzle', role: 'statue', state: '0', dir: 0 },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'pstat-base', (add, k) => { k.cyl(0.62, 0.7, 0.3, STONE[3], 0, 0, 0, 16); for (let i = 0; i < 8; i++) { const a = i * PI / 4; k.box(0.06, 0.02, 0.18, i === 0 ? '#c8a050' : '#4a4642', Math.sin(a) * 0.55, 0.3, -Math.cos(a) * 0.55, a); } });
    const rot = part(grp()); rot.position.y = 0.3;
    SM(rot, 'pstat-fig', (add, k) => {
      k.cyl(0.42, 0.45, 0.25, STONE[0], 0, 0, 0, 14);
      k.cyl(0.2, 0.28, 0.85, STONE[2], 0, 0.25, 0, 10);       // pernas/saia
      k.cyl(0.24, 0.2, 0.6, STONE[2], 0, 1.1, 0, 10);         // tronco
      k.sph(0.16, STONE[0], 0, 1.86, 0.02);                  // cabeça
      k.cone(0.18, 0.18, STONE[1], 0, 1.98, 0.02, 10);        // elmo
      k.box(0.12, 0.12, 0.62, STONE[2], 0.22, 1.5, 0.3);      // braço apontando (+Z)
      k.box(0.12, 0.5, 0.12, STONE[2], -0.27, 1.12, 0);      // braço junto ao corpo
      k.cyl(0.025, 0.025, 1.9, '#6e6b66', 0.24, 0.6, 0.62, 6); // lança em pé na mão da frente
      k.cone(0.06, 0.22, '#c8c4bc', 0.24, 2.5, 0.62, 6);
      k.box(0.3, 0.42, 0.06, '#7a766e', -0.33, 0.9, 0.12);    // escudo
    });
    g.add(rot);
    g.userData.animated = true;
    let a = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const t = dirYaw(Number(e?.interact?.dir) || 0);
      if (a === null) a = t;
      let d = Math.atan2(Math.sin(t - a), Math.cos(t - a));
      if (Math.abs(d) < 1e-3) { a = t; rot.rotation.y = a; return; }
      a += d * Math.min(1, dt * 4);
      rot.rotation.y = a;
    };
    return { object: g, tick };
  },
});

// ======================== PEDRA DE RUNA (tambor que gira e mostra um símbolo)
def('rune-stone', {
  label: 'Pedra de runa', category: 'Enigmas', icon: '🔣', collider: 'box', surface: 'stone',
  defaults: {}, interact: { type: 'puzzle', role: 'rune', state: '0', val: 0 },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'prune-ped', (add, k) => { k.box(0.6, 0.12, 0.6, STONE[3], 0, 0, 0); k.box(0.42, 0.85, 0.42, STONE[1], 0, 0.12, 0); k.box(0.56, 0.08, 0.56, STONE[2], 0, 0.97, 0); });
    const drum = part(grp()); drum.position.y = 1.32;
    SM(drum, 'prune-drum', (add, k) => k.box(0.5, 0.5, 0.5, STONE[0], 0, -0.25, 0));
    const faces = SYMBOLS.map((_, i) => { const f = glyphPair(drum, i, 0.4, 0, 0, 0.255); return f; });
    const holders = drum.children.slice(1);
    g.add(drum);
    g.userData.animated = true;
    let cur = -1, spin = 0;
    const tick = dt => {
      const e = liveEntity(ctx);
      const v = Number(e?.interact?.val) || 0;
      if (v !== cur) {
        if (cur >= 0) spin = 1;
        cur = v;
        holders.forEach((h, i) => { h.visible = i === v; });
        faces[v]?.set(!!e?.interact?.lit);
      }
      faces[cur]?.set(!!e?.interact?.lit);
      if (spin > 0) { spin = Math.max(0, spin - dt * 3); drum.rotation.y = spin * PI / 2; }
    };
    return { object: g, tick };
  },
});

// ======================== BALANÇA (prato da esquerda recebe os pesos; o da direita tem o contrapeso)
def('puzzle-scale', {
  label: 'Balança de pratos', category: 'Enigmas', icon: '⚖️', collider: 'box', surface: 'metal',
  defaults: { target: 9 }, interact: { type: 'puzzle', role: 'scale', state: '0', load: 0, target: 9 },
  build: (p, ctx) => {
    const g = grp();
    const T = Math.max(1, p.target | 0);
    SM(g, 'pscale-base', (add, k) => { k.box(2.0, 0.14, 0.7, STONE[3], 0, 0, 0); for (const s of [-1, 1]) k.cyl(0.12, 0.14, 0.75, STONE[1], s * 0.75, 0.14, 0, 10); k.cyl(0.08, 0.12, 1.55, STONE[0], 0, 0.14, 0, 10); });
    CMv(g, 'pscale-pans', (add, k) => { for (const s of [-1, 1]) { k.cyl(0.42, 0.36, 0.06, '#9a7a3a', s * 0.75, 0.89, 0, 18); k.torus(0.42, 0.02, '#c8a050', s * 0.75, 0.95, 0); } }, 0.35, 0.8);
    // contrapeso com o número no prato da direita
    CMv(g, 'pscale-cw', (add, k) => k.box(0.34, 0.3, 0.34, '#3a3632', 0.75, 0.95, 0), 0.5, 0.6);
    M(g, box(0.26, 0.26, 0.01), numMat(String(T)), 0.75, 1.1, 0.176);
    const beam = part(grp()); beam.position.y = 1.72;
    CMv(beam, 'pscale-beam', (add, k) => { k.box(1.7, 0.07, 0.07, '#8a6a2a', 0, -0.035, 0); for (const s of [-1, 1]) { k.rod([s * 0.82, 0, 0], [s * 0.75, -0.75, 0.18], 0.008, '#555'); k.rod([s * 0.82, 0, 0], [s * 0.75, -0.75, -0.18], 0.008, '#555'); } k.cone(0.05, 0.3, '#c8a050', 0, 0, 0, 8); }, 0.35, 0.8);
    g.add(beam);
    g.userData.animated = true;
    let a = 0;
    const tick = dt => {
      const e = liveEntity(ctx);
      const load = Number(e?.interact?.load) || 0, tgt = Number(e?.interact?.target ?? T) || T;
      const t = Math.max(-1, Math.min(1, (load - tgt) / Math.max(1, tgt))) * 0.14; // + = esquerda mais pesada
      a = ease(a, t, dt, 3);
      beam.rotation.z = a;
    };
    return { object: g, tick };
  },
});

// ======================== PESO DE FERRO (número em kg) e pedestal
def('puzzle-weight', {
  label: 'Peso de ferro', category: 'Enigmas', icon: '🏋️', collider: 'none', surface: 'metal',
  defaults: { kg: 1 }, interact: { type: 'puzzle', role: 'weight', state: 'shelf', kg: 1 },
  build: p => {
    const kg = Math.max(1, Math.min(20, p.kg | 0));
    const s = 0.7 + Math.cbrt(kg) * 0.22;
    const g = grp();
    CMv(g, 'pweight:' + kg, (add, k) => { k.cyl(0.1 * s, 0.13 * s, 0.16 * s, '#3c3a38', 0, 0, 0, 8); k.torus(0.05 * s, 0.014 * s, '#2a2826', 0, 0.2 * s, 0, 0); }, 0.55, 0.7);
    M(g, geo('pweightlbl' + kg, () => { const q = new THREE.PlaneGeometry(0.15 * s, 0.15 * s); q.rotateX(-PI / 2); return q; }), numMat(String(kg)), 0, 0.162 * s, 0);
    return g;
  },
});
def('weight-plinth', {
  label: 'Pedestal de peso', category: 'Enigmas', icon: '🧱', collider: 'box', surface: 'stone', defaults: {},
  build: () => { const g = grp(); SM(g, 'pplinth', (add, k) => { k.box(0.42, 0.3, 0.42, STONE[2], 0, 0, 0); k.box(0.46, 0.04, 0.46, STONE[0], 0, 0.3, 0); }); return g; },
});

// ======================== ESPELHO GIRATÓRIO
def('light-mirror', {
  label: 'Espelho giratório', category: 'Enigmas', icon: '🪞', collider: 'box', surface: 'metal',
  defaults: {}, interact: { type: 'puzzle', role: 'mirror', state: '0', dir: 0 },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'pmirror-base', (add, k) => { k.cyl(0.32, 0.38, 0.22, STONE[3], 0, 0, 0, 12); k.cyl(0.05, 0.05, 0.6, '#5a5650', 0, 0.22, 0, 8); });
    const rot = part(grp()); rot.position.y = 0.82;
    CMv(rot, 'pmirror-frame', (add, k) => { k.box(1.0, 0.07, 0.08, '#8a6a2a', 0, 0.62, 0); k.box(1.0, 0.07, 0.08, '#8a6a2a', 0, -0.07, 0); for (const s of [-1, 1]) k.box(0.07, 0.76, 0.08, '#8a6a2a', s * 0.5, -0.07, 0); }, 0.35, 0.8);
    M(rot, box(0.92, 0.62, 0.02), std('#e8eef5', 0.12, 0.55, { emissive: new THREE.Color('#5a6878'), emissiveIntensity: 0.6 }), 0, 0.28, 0.02);
    M(rot, box(0.92, 0.62, 0.02), std('#3a3632', 0.8, 0.2), 0, 0.28, -0.02);
    g.add(rot);
    g.userData.animated = true;
    let a = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const t = (Number(e?.interact?.dir) || 0) ? -PI / 4 : PI / 4; // 0 = '/', 1 = '\' (no referencial da grade)
      a = a === null ? t : ease(a, t, dt, 6);
      rot.rotation.y = a;
    };
    return { object: g, tick };
  },
});

// ======================== FONTE DO FEIXE (tocha eterna) — desenha o feixe pelos pontos do servidor
const _bz = new THREE.Vector3(0, 0, 1), _bd = new THREE.Vector3();
const beamMat = () => mat('pbeam', () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe6a0').multiplyScalar(2.2), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
const beamGeo = () => geo('pbeamgeo', () => { const c = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true); c.rotateX(PI / 2); c.translate(0, 0, 0.5); return c; });
def('beam-source', {
  label: 'Fonte do feixe de luz', category: 'Enigmas', icon: '🔦', collider: 'box', surface: 'stone',
  defaults: {}, interact: { type: 'puzzle', role: 'source', state: 'on' },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'psrc', (add, k) => { k.box(0.6, 0.9, 0.6, STONE[1], 0, 0, 0); k.box(0.7, 0.08, 0.7, STONE[0], 0, 0.9, 0); k.cyl(0.18, 0.22, 0.12, '#3a3632', 0, 0.98, 0, 10); });
    M(g, geo('psrc-orb', () => new THREE.SphereGeometry(0.12, 14, 10)), glow('#ffd070', 4, '#ffb030'), 0, 1.12, 0);
    const segs = part(grp());
    g.add(segs);
    const pool = [];
    for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(beamGeo(), beamMat()); m.visible = false; m.castShadow = false; m.receiveShadow = false; m.renderOrder = 5; segs.add(m); pool.push(m); }
    g.userData.animated = true;
    let key = null;
    const tick = () => {
      const e = liveEntity(ctx);
      const pts = e?.interact?.beam;
      if (pts === key) return;
      key = pts;
      const n = Array.isArray(pts) ? pts.length - 1 : 0;
      const [px, py, pz] = e.position || [0, 0, 0], ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
      const loc = q => { const dx = q[0] - px, dz = q[2] - pz; return [dx * c - dz * s, q[1] - py, dx * s + dz * c]; };
      for (let i = 0; i < pool.length; i++) {
        const m = pool[i];
        if (i >= n) { m.visible = false; continue; }
        const a = loc(pts[i]), b = loc(pts[i + 1]);
        const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (L < 0.01) { m.visible = false; continue; }
        m.position.set(a[0], a[1], a[2]);
        m.scale.set(1, 1, L);
        _bd.set((b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L);
        m.quaternion.setFromUnitVectors(_bz, _bd);
        m.visible = true;
      }
    };
    return { object: g, tick };
  },
});

// ======================== CRISTAL RECEPTOR
def('beam-receiver', {
  label: 'Cristal receptor', category: 'Enigmas', icon: '💎', collider: 'box', surface: 'stone',
  defaults: {}, interact: { type: 'puzzle', role: 'receiver', state: 'dark' },
  build: (p, ctx) => {
    const g = grp();
    SM(g, 'prcv', (add, k) => { k.box(0.6, 0.8, 0.6, STONE[2], 0, 0, 0); k.box(0.7, 0.08, 0.7, STONE[0], 0, 0.8, 0); });
    const cg = geo('prcv-crystal', () => { const c = new THREE.OctahedronGeometry(0.22, 0); c.scale(1, 1.8, 1); return c; });
    const dark = M(g, cg, std('#4a6a8a', 0.2, 0.3), 0, 1.25, 0);
    const lit = M(g, cg, glow('#9ad8ff', 5, '#6ab8ff'), 0, 1.25, 0);
    lit.visible = false;
    g.userData.animated = true;
    let t = 0;
    const tick = dt => {
      const e = liveEntity(ctx);
      const on = e?.interact?.state === 'lit';
      if (lit.visible !== on) { lit.visible = on; dark.visible = !on; }
      if (on) { t += dt; lit.rotation.y = t * 0.8; }
    };
    return { object: g, tick };
  },
});

// ======================== PAINEL DE FIOS (armadilha)
def('trap-panel', {
  label: 'Painel da armadilha (fios)', category: 'Enigmas', icon: '💣', collider: 'box', surface: 'metal',
  defaults: { wires: 3 }, interact: { type: 'puzzle', role: 'panel', state: 'armed', cut: [] },
  build: (p, ctx) => {
    const n = Math.max(2, Math.min(WIRES.length, p.wires | 0 || 3));
    const g = grp();
    SM(g, 'ppanel', (add, k) => { k.box(0.5, 1.0, 0.5, STONE[1], 0, 0, 0); k.box(0.56, 0.06, 0.56, STONE[0], 0, 1.0, 0); });
    CMv(g, 'ppanel-box:' + n, (add, k) => {
      k.box(0.7, 0.5, 0.14, '#3a3632', 0, 1.06, 0.18); k.box(0.62, 0.42, 0.02, '#1a1816', 0, 1.1, 0.255);
      for (const x of [-0.24, 0.24]) k.box(0.06, 0.36, 0.05, '#8a8478', x, 1.12, 0.27);
      k.box(0.7, 0.05, 0.4, '#4a4642', 0, 1.56, 0.0, 0, -0.6); // tampa aberta
    }, 0.5, 0.5);
    const whole = [], cut = [];
    for (let i = 0; i < n; i++) {
      const y = 1.2 + i * (0.24 / Math.max(1, n - 1)) - 0.02;
      const col = WIRES[i][0];
      const w = M(g, geo('pwire', () => { const c = new THREE.CylinderGeometry(0.012, 0.012, 0.44, 6); c.rotateZ(PI / 2); return c; }), std(col, 0.5, 0.1), 0, y, 0.285);
      const halves = part(grp());
      for (const s of [-1, 1]) M(halves, geo('pwireh', () => { const c = new THREE.CylinderGeometry(0.012, 0.012, 0.17, 6); c.rotateZ(PI / 2); return c; }), std(col, 0.5, 0.1), s * 0.135, y - 0.03 + s * 0.01, 0.29, 0, 0, s * 0.35);
      halves.visible = false;
      g.add(halves);
      whole.push(w); cut.push(halves);
    }
    const lamp = M(g, geo('ppanel-lamp', () => new THREE.SphereGeometry(0.035, 10, 8)), glow('#ff3020', 4, '#300'), 0, 1.36, 0.27);
    const lampOff = M(g, geo('ppanel-lamp', () => new THREE.SphereGeometry(0.035, 10, 8)), std('#2a3a2a', 0.5, 0), 0, 1.36, 0.27);
    lampOff.visible = false;
    g.userData.animated = true;
    let key = '';
    const tick = () => {
      const e = liveEntity(ctx);
      const c = Array.isArray(e?.interact?.cut) ? e.interact.cut : [];
      const k = c.join(',') + '|' + e?.interact?.state;
      if (k === key) return;
      key = k;
      for (let i = 0; i < whole.length; i++) { const isCut = c.includes(i); whole[i].visible = !isCut; cut[i].visible = isCut; }
      const armed = e?.interact?.state !== 'disarmed';
      lamp.visible = armed; lampOff.visible = !armed;
    };
    return { object: g, tick };
  },
});

// ======================== PLACA COM A INSCRIÇÃO (pista)
def('puzzle-plaque', {
  label: 'Placa com inscrição', category: 'Enigmas', icon: '📜', collider: 'box', surface: 'stone',
  defaults: {}, interact: { type: 'puzzle', role: 'plaque', state: 'idle' },
  build: () => {
    const g = grp();
    SM(g, 'pplaque', (add, k) => { k.box(0.5, 0.75, 0.3, STONE[3], 0, 0, 0); k.box(0.9, 0.62, 0.12, STONE[2], 0, 0.75, 0.02, 0, -0.25); });
    const t = ctex('pplaque-lines', 256, 160, gg => { gg.fillStyle = '#6e6a62'; gg.fillRect(0, 0, 256, 160); gg.strokeStyle = '#3a3630'; gg.lineWidth = 5; for (let i = 0; i < 6; i++) { gg.beginPath(); gg.moveTo(24, 24 + i * 22); gg.lineTo(232 - (i % 3) * 30, 24 + i * 22); gg.stroke(); } });
    M(g, plane(0.78, 0.48), mat('pplaque-m', () => new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })), 0, 1.08, 0.095, -0.25);
    return g;
  },
});
function plane(w, h) { return geo(`pplane${w},${h}`, () => new THREE.PlaneGeometry(w, h)); }

// ======================== V8 (D1, 5.1b) ALÇAPÃO do construtor de puzzles: duas folhas de madeira com argola de ferro; abre pelo
// estado gravado pelo servidor (interact.state 'open'); sob as folhas fica um poço escuro. Quem pisa aberto cai (servidor).
def('puzzle-trapdoor', {
  label: 'Alçapão', category: 'Enigmas', icon: '🕳️', collider: 'none', surface: 'wood',
  defaults: { w: 1.6, d: 1.6 },
  build: (p, ctx) => {
    const w = Number(p.w) || 1.6, d = Number(p.d) || 1.6, g = grp();
    SM(g, `ptd-frame${w},${d}`, (add, k) => { for (const [bw, bd, x, z] of [[w + 0.3, 0.16, 0, -d / 2 - 0.07], [w + 0.3, 0.16, 0, d / 2 + 0.07], [0.16, d, -w / 2 - 0.07, 0], [0.16, d, w / 2 + 0.07, 0]]) k.box(bw, 0.06, bd, STONE[3], x, 0.015, z); });
    M(g, geo(`ptd-pit${w},${d}`, () => new THREE.PlaneGeometry(w, d).rotateX(-PI / 2)), mat('ptd-pitm', () => new THREE.MeshBasicMaterial({ color: '#020304' })), 0, 0.015, 0);
    const leaves = [-1, 1].map(s => {
      const pv = part(grp());
      pv.position.set(s * w / 2, 0.05, 0);
      SM(pv, `ptd-leaf${w},${d}`, (add, k) => { k.box(w / 2 - 0.02, 0.06, d - 0.04, '#6b4a2e', -s * w / 4, 0, 0); for (let i = 0; i < 4; i++) k.box(0.05, 0.065, d - 0.02, '#4a3320', -s * (w / 4 + (i - 1.5) * w / 8), 0.003, 0); }, 'wood');
      CMv(pv, `ptd-ring`, (add, k) => { k.box(0.05, 0.03, 0.05, '#2c2e31', -s * 0.18, 0.05, 0); k.box(0.12, 0.02, 0.02, '#2c2e31', -s * 0.18, 0.07, 0); }, 0.5, 0.7);
      g.add(pv);
      return { pv, s };
    });
    g.userData.animated = true;
    let a = null;
    const tick = dt => {
      const e = liveEntity(ctx);
      const t = e?.interact?.state === 'open' ? 1.75 : 0;
      a = a === null ? t : ease(a, t, dt, 7);
      for (const { pv, s } of leaves) pv.rotation.z = -s * a;
    };
    return { object: g, tick };
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
registerFootprints({
  'puzzle-lever': [0.7, 0.5, 0, 'Alavanca de enigma'], 'pressure-plate': [1.3, 1.3, 0, 'Placa de pressão', 'none'], 'puzzle-statue': [1.4, 1.4, 1, 'Estátua giratória'],
  'rune-stone': [0.6, 0.6, 0, 'Pedra de runa'], 'puzzle-scale': [2.0, 0.8, 0, 'Balança de pratos'], 'puzzle-weight': [0.3, 0.3, 0, 'Peso de ferro', 'none'],
  'weight-plinth': [0.46, 0.46, 0, 'Pedestal de peso'], 'light-mirror': [0.8, 0.8, 0, 'Espelho giratório'], 'beam-source': [0.7, 0.7, 0, 'Fonte do feixe de luz'],
  'beam-receiver': [0.7, 0.7, 0, 'Cristal receptor'], 'trap-panel': [0.7, 0.6, 0, 'Painel da armadilha'], 'puzzle-plaque': [0.9, 0.5, 0, 'Placa com inscrição'],
  'puzzle-trapdoor': [1.9, 1.9, 0, 'Alçapão', 'none'],
});
export const PUZZLE_ASSET_IDS = Object.keys(DEFS);
