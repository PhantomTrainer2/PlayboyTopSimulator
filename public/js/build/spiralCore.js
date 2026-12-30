// V9 (5.1) — núcleo da escada em caracol usado pelas peças entráveis novas (torre da muralha, sino, campanário, moinho).
// A escada inteira é UMA entidade `stairs` (térreo → andar n) e UMA malha: os mesmos degraus dos lances da torre redonda (roundTower.js), 270° por
// andar, um atrás do outro. A malha é o chão (o token anda por ela); o menu Subir/Descer segue a hélice (engine/levels.js, stairPath).
// ringSegments: parede poligonal de uma casca redonda, com vão de porta e verga (para `segments(e, root)` de uma primitiva).
import * as THREE from 'three';
import { FLOOR_H, r3 } from '../engine/generators.js';
import { registerPrimitive } from '../engine/primitives.js';
import { towerDims, flightStart, fillFlight } from './roundTower.js';
import { PBR } from './pbrKit.js';
import { PI, grp } from './kit3d.js';

const DEG = PI / 180, TAU = PI * 2, ARC = 270 * DEG, Y0 = 0.08;
// mesmo limite na primitiva e na entidade: senão a hélice (helix.rm) sai de cima da malha
const clampR = R => Math.max(2.6, Math.min(7, +R || 4));
const clampN = n => Math.max(1, Math.min(8, n | 0 || 2));
const hex = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);

registerPrimitive('pack:spiral-stairs', {
  label: 'Escada em caracol (vários andares)', category: 'Torres', icon: '🪜', hidden: true, collider: 'none', surface: 'stone',
  defaults: { R: 4, n: 2, seed: 1, tone: null },
  build(p) {
    const R = clampR(p.R), n = clampN(p.n), seed = (p.seed | 0) || 1, tone = hex(p.tone), D = towerDims(R, n), g = grp();
    const T = tone && new THREE.Color(tone);
    PBR(g, `spiral:${R}:${n}:${seed}:${tone || ''}`, add => {
      const paint = T ? (geo, color) => add(geo, '#' + new THREE.Color(color).lerp(T, 0.5).getHexString()) : add;   // tom: meio a meio com a pedra
      for (let f = 0; f < n; f++) fillFlight(paint, D, f, seed);
    }, 'stone');
    return g;
  },
});

/**
 * A escada inteira como UMA entidade, na origem do Builder (o centro da torre). R = raio externo da casca, n = andares (1..8).
 * Devolve a entidade criada.
 */
export function spiralEntity(B, { R = 4, n = 2, seed = 1, tone = null, name = 'Escada em caracol' } = {}) {
  R = clampR(R); n = clampN(n);
  const D = towerDims(R, n), rm = r3((D.rs0 + D.rIn) / 2), a0 = flightStart(0), sweep = n * ARC, y1 = n * FLOOR_H;
  const at = (a, y) => B.V(rm * Math.sin(a), y, rm * Math.cos(a));
  return B.prop('pack:spiral-stairs', 0, 0, 0, 0, {
    name, collider: 'none', level: 0, surface: 'stone', params: { R, n, seed, tone, w: 1.2, length: 4.5, height: r3(y1 - Y0) },
    extra: { noCompanions: true, stairs: { fromLevel: 0, toLevel: n, bottom: at(a0, Y0), top: at(a0 + sweep, y1), helix: { rm, a0: r3(a0), sweep: r3(sweep), y0: Y0, y1 } } },
  });
}

/**
 * Parede poligonal de raio r com N lados, em coordenadas locais da peça; a porta fica no +Z. `door` = { w, h }: os vértices das ombreiras ficam
 * exatamente a ±w/2 (o vão tem w para qualquer N) e o lado da porta vira só a verga (de bottom+h até top). `bottom`/`top` são alturas LOCAIS.
 * Padrões = parede de pedra (barra passo, visão, luz e som); um peitoril passa vision/light: false.
 */
export function ringSegments(e, root, { r, N = 16, bottom = 0, top, door = null, thickness = 0.5, vision = true, light = true, sound = true }) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, y0 = m[13];
  const P = th => { const x = r * Math.sin(th), z = r * Math.cos(th); return [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]]; };
  const out = [], seg = (a, b, lo, hi) => out.push({ id: e.id, a: P(a), b: P(b), bottom: y0 + lo, top: y0 + hi, thickness, move: true, vision, light, sound });
  if (!door) { for (let j = 0; j < N; j++) seg(-PI / N + j * TAU / N, -PI / N + (j + 1) * TAU / N, bottom, top); return out; }
  const half = Math.asin(Math.min(0.99, door.w / 2 / r)), rest = Math.max(3, N - 1), step = (TAU - 2 * half) / rest;
  if (top > bottom + door.h) seg(-half, half, bottom + door.h, top);
  for (let j = 0; j < rest; j++) seg(half + j * step, half + (j + 1) * step, bottom, top);
  return out;
}
