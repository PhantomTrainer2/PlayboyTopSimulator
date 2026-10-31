// Pacote L (30): triângulos/vértices/malhas de cada montaria (Node, sem navegador). node tools/qa/v5/l_tris.mjs [arquivo]
import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const file = process.argv[2] || 'public/js/vehicles/mounts.js';
// cópia "antes" fora de public/: reescreve o import do kit para o arquivo real
let src = path.resolve(file);
if (!src.includes(path.join('public', 'js', 'vehicles'))) {
  const kit = pathToFileURL(path.resolve('public/js/vehicles/kit.js')).href;
  mkdirSync('tools/qa/out', { recursive: true });
  const tmp = path.resolve('tools/qa/out/_mounts_orig.mjs');
  writeFileSync(tmp, readFileSync(src, 'utf8').replace("from './kit.js'", `from '${kit}'`));
  src = tmp;
}
const M = await import(pathToFileURL(src).href);
const rows = {};
const sets = [['horse', { coat: 'baio', tack: 'medieval' }], ['horse', { coat: 'preto', tack: 'guerra' }], ['donkey', { tack: 'medieval' }], ['camel', { tack: 'moderna' }], ['wolf', { tack: 'moderna' }], ['elephant', {}], ['mammoth', { coat: 'mamute', tack: 'nenhum' }], ['bear', { tack: 'guerra' }]];
for (const [sp, p] of sets) {
  if (!M.SPECIES[sp]) continue;
  const { root, parts } = M.buildMount(sp, p);
  let tris = 0, verts = 0, meshes = 0, far = 0;
  root.traverse(o => { if (!o.isMesh) return; const g = o.geometry; const t = (g.index ? g.index.count : g.attributes.position.count) / 3; if (o === parts.rig.lod) { far = t; return; } meshes++; tris += t; verts += g.attributes.position.count; });
  rows[sp + (p.tack ? '/' + p.tack : '')] = { tris: Math.round(tris), verts, meshes, far: Math.round(far) };
}
console.log(JSON.stringify(rows, null, 1));
