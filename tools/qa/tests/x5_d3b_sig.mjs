// V8 (D3b) — assinatura determinística da cidade medieval (posição/primitiva/nome, sem ids) para comparar o modo legado
// com o estado ANTES da edição. Uso: node x5_d3b_sig.mjs <saida.json>
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch { /* opcional */ }
await import(new URL('build/medieval.js', root));
if (process.env.LEGACY) globalThis.__legacyMedCity = true;
const out = {};
for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3]) {
  const m = G.generateMap('medieval-city', { size, seed, relief: 'hills' });
  const h = createHash('sha1');
  const rows = m.entities.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(','), (e.rotation || []).join(',')].join('|'));
  for (const r of rows.sort()) h.update(r + '\n');
  const terr = m.entities.find(e => e.kind === 'terrain');
  out[`${size}-${seed}`] = { n: m.entities.length, hash: h.digest('hex').slice(0, 16), th: createHash('sha1').update(JSON.stringify(terr.tiles)).digest('hex').slice(0, 12) };
}
writeFileSync(process.argv[2] || 'sig.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
