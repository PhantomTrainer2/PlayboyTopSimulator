// V6-F: estatísticas das malhas das montarias SEM navegador (node): triângulos/vértices perto e longe, tempo de
// construção (cache frio), NaN e caixa. Uso direto: node tools/qa/tests/v6f_geo.mjs [orig]
// (ou ORIG=1 para a versão de referência em tools/qa/v6/f_orig). Não usa navegador: o run.mjs só chama o default.
// Formato do runner: export default devolve { rows, pass } (pass = sem NaN, pesos de osso somando 1, caixa finita).
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..');
const LIST = [['horse', { coat: 'baio', tack: 'medieval' }], ['horse', { coat: 'preto', tack: 'guerra' }], ['horse', { coat: 'tordilho', tack: 'moderna' }], ['donkey', { coat: 'cinza', tack: 'moderna' }], ['camel', { coat: 'areia', tack: 'moderna' }], ['wolf', { coat: 'lobo', tack: 'moderna' }], ['bear', { coat: 'urso', tack: 'guerra' }], ['elephant', { coat: 'elefante' }], ['mammoth', { coat: 'mamute', tack: 'nenhum' }], ['horse', { coat: 'baio', tack: 'nenhum' }]];

export async function measure(orig = process.env.ORIG === '1' || process.argv[2] === 'orig') {
  const file = orig ? path.join(root, 'tools/qa/v6/f_orig/mounts_node.mjs') : path.join(root, 'public/js/vehicles/mounts.js');
  const M = await import(pathToFileURL(file).href);
  const out = [];
  for (const [sp, p] of LIST) {
    const t0 = performance.now();
    const rig = M.buildAnimal(sp, { ...p, withLod: true });
    const ms = performance.now() - t0;
    const g = rig.mesh.geometry, L = rig.lod?.geometry;
    const tri = g => (g.index ? g.index.count / 3 : 0);
    const pos = g.attributes.position.array; let nan = 0; for (const v of pos) if (!Number.isFinite(v)) nan++;
    const sw = g.attributes.skinWeight.array; let badW = 0; for (let i = 0; i < sw.length; i += 4) { const s = sw[i] + sw[i + 1] + sw[i + 2] + sw[i + 3]; if (Math.abs(s - 1) > 1e-3) badW++; }
    g.computeBoundingBox(); const b = g.boundingBox;
    const finite = [...b.min.toArray(), ...b.max.toArray()].every(Number.isFinite);
    out.push({ sp, tack: p.tack || '-', tris: tri(g), verts: g.attributes.position.count, lod: L ? tri(L) : null, ms: +ms.toFixed(1), nan, badW, finite, box: [b.min.toArray().map(n => +n.toFixed(2)), b.max.toArray().map(n => +n.toFixed(2))] });
  }
  return { file: path.relative(root, file), rows: out, pass: out.every(o => o.nan === 0 && o.badW === 0 && o.finite && o.tris > 0) };
}

export default async () => measure();

// execução direta (node): imprime a tabela
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await measure();
  console.table(r.rows.map(o => ({ ...o, box: JSON.stringify(o.box) })));
  console.log('pass', r.pass);
}
