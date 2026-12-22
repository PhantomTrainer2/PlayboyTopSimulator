// V9 (2.1h): cadeira encostada na parede → o assento avança até as costas saírem da parede. Uso: node tests/y9_f2_seat_node.mjs
import { readFileSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const JS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public/js');
const { distPointSegment } = await import(pathToFileURL(JS + '/shared/geometry.js'));
const src = readFileSync(JS + '/actions/furniture.js', 'utf8'), body = /function clearBack\(app, tok, seat, face, base\) \{([\s\S]*?)\r?\n\}/.exec(src)[1];
const clearBack = new Function('app', 'tok', 'seat', 'face', 'base', 'distPointSegment', body);
const run = (segs, seat = { x: 0, z: 0 }, face = { x: 0, z: 1 }, base = 0) => clearBack({ physics: { radiusOf: () => 0.25, near: () => segs }, store: { entity: id => ({ kind: id }) } }, {}, seat, face, base, distPointSegment);
const wall = (z, o = {}) => ({ id: 'wall', move: true, thickness: 0.2, bottom: 0, top: 3, a: [-2, z], b: [2, z], ...o });
const near = (a, b) => Math.abs(a - b) < 1e-6, out = {
  encostada: near(run([wall(-0.2)]), 0.18),           // face da parede a 0,10 m: avança até 0,28 m
  longe: run([wall(-0.6)]) === 0,                     // já tem espaço: não mexe
  limite: near(run([wall(-0.03)]), 0.3),              // nunca mais que 0,3 m
  aoLado: run([wall(0, { a: [0.2, -2], b: [0.2, 2] })]) === 0,
  aFrente: run([wall(0.2)]) === 0,
  outroAndar: run([wall(-0.2, { bottom: 3, top: 6 })]) === 0,
  mureta: run([wall(-0.2, { top: 0.5 })]) === 0,      // mais baixa que as costas
  semParede: run([]) === 0,
};
const PASS = Object.values(out).every(Boolean); console.log(JSON.stringify({ PASS, ...out })); process.exit(PASS ? 0 : 1);
