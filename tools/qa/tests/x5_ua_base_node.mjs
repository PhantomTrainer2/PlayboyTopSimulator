// V8 (U-A) — baseline/comparação em Node: gera cidades (vários tamanhos/sementes), grava ou compara o multiconjunto de entidades.
// Uso: node tests/x5_ua_base_node.mjs save|cmp   (grava/compara em tools/qa/out/ua_base.json). Entidades novas do U-A (urbanismo) são listadas à parte.
import fs from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/city.js', root));
const mode = process.argv[2] || 'cmp';
const out = new URL('../out/ua_base.json', import.meta.url);
const key = e => `${e.kind}|${e.primitive || ''}|${(e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(',')}|${e.name || ''}`;
const res = {};
for (const type of ['city', 'horror-city']) for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3]) {
  const m = G.generateMap(type, { size, seed, style: 'modern' });
  const map = {};
  for (const e of m.entities) { const k = key(e); map[k] = (map[k] || 0) + 1; }
  res[`${type}|${size}|${seed}`] = { n: m.entities.length, map, counts: m.city?.counts, types: m.city?.types };
}
if (mode === 'save') { fs.writeFileSync(out, JSON.stringify(res)); console.log('gravado', Object.keys(res).length); process.exit(0); }
const base = JSON.parse(fs.readFileSync(out, 'utf8'));
let same = 0, diff = 0;
for (const [k, v] of Object.entries(res)) {
  const b = base[k]; if (!b) continue;
  let missing = 0, added = 0; const addedKinds = {}, missKinds = {};
  for (const [kk, n] of Object.entries(b.map)) if ((v.map[kk] || 0) < n) { missing += n - (v.map[kk] || 0); const p = kk.split('|')[1] || kk.split('|')[0]; missKinds[p] = (missKinds[p] || 0) + 1; }
  for (const [kk, n] of Object.entries(v.map)) if ((b.map[kk] || 0) < n) { added += n - (b.map[kk] || 0); const p = kk.split('|')[1] || kk.split('|')[0]; addedKinds[p] = (addedKinds[p] || 0) + 1; }
  if (!missing && !added) same++; else diff++;
  console.log(k.padEnd(22), 'antes', String(b.n).padStart(6), 'agora', String(v.n).padStart(6), 'sumiram', missing, 'novas', added, missing ? JSON.stringify(missKinds).slice(0, 160) : '');
}
console.log('iguais', same, 'diferentes', diff);
