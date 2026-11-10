// V6-F: estatísticas das malhas das montarias SEM navegador (node): triângulos/vértices perto e longe, tempo de
// construção (cache frio), NaN e caixa. node tools/qa/tests/v6f_geo.mjs [orig]
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..');
const orig = process.argv[2] === 'orig';
const file = orig ? path.join(root, 'tools/qa/v6/f_orig/mounts_node.mjs') : path.join(root, 'public/js/vehicles/mounts.js');
const M = await import(pathToFileURL(file).href);
const list = [['horse', { coat: 'baio', tack: 'medieval' }], ['horse', { coat: 'preto', tack: 'guerra' }], ['horse', { coat: 'tordilho', tack: 'moderna' }], ['donkey', { coat: 'cinza', tack: 'moderna' }], ['camel', { coat: 'areia', tack: 'moderna' }], ['wolf', { coat: 'lobo', tack: 'moderna' }], ['bear', { coat: 'urso', tack: 'guerra' }], ['elephant', { coat: 'elefante' }], ['mammoth', { coat: 'mamute', tack: 'nenhum' }], ['horse', { coat: 'baio', tack: 'nenhum' }]];
const out = [];
for (const [sp, p] of list) {
  const t0 = performance.now();
  const rig = M.buildAnimal(sp, { ...p, withLod: true });
  const ms = performance.now() - t0;
  const g = rig.mesh.geometry, L = rig.lod?.geometry;
  const tri = g => (g.index ? g.index.count / 3 : 0);
  const pos = g.attributes.position.array; let nan = 0; for (const v of pos) if (!Number.isFinite(v)) nan++;
  const sw = g.attributes.skinWeight.array; let badW = 0; for (let i = 0; i < sw.length; i += 4) { const s = sw[i] + sw[i + 1] + sw[i + 2] + sw[i + 3]; if (Math.abs(s - 1) > 1e-3) badW++; }
  g.computeBoundingBox(); const b = g.boundingBox;
  out.push({ sp, tack: p.tack || '-', tris: tri(g), verts: g.attributes.position.count, lod: L ? tri(L) : null, ms: +ms.toFixed(1), nan, badW, box: [b.min.toArray().map(n => +n.toFixed(2)), b.max.toArray().map(n => +n.toFixed(2))] });
}
console.table(out.map(o => ({ ...o, box: JSON.stringify(o.box) })));
