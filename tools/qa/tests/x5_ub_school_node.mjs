// V8 U-B: varredura da escola — nenhuma arma em nenhum campo das entidades (3 sementes x estilos x tamanhos).
// Chaves vazias (ex.: doll.weapons = []) nao contam; vale qualquer valor/chave nao-vazio que case.
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
const RX = /weapon|\bgun|rifle|pistol|\bfaca\b|knife|sword|espada|\barmas?\b/i;
let bad = 0, total = 0, lockers = 0;
function walk(v, path, hits) {
  if (v == null) return;
  if (typeof v === 'string') { if (RX.test(v)) hits.push(path + '=' + v.slice(0, 60)); return; }
  if (typeof v !== 'object') return;
  if (Array.isArray(v)) { v.forEach((x, i) => walk(x, path + '[' + i + ']', hits)); return; }
  for (const k of Object.keys(v)) {
    const x = v[k], empty = x == null || x === '' || x === 0 || x === false || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length);
    if (RX.test(k) && !empty) hits.push(path + '.' + k + ' (chave nao vazia)');
    walk(x, path + '.' + k, hits);
  }
}
for (const style of ['modern', 'medieval', 'cyber'])
  for (const size of ['small', 'medium', 'large'])
    for (const seed of [1, 2, 3]) {
      let m; try { m = G.generateMap('school', { size, seed, style }); } catch (e) { console.log('erro', style, size, seed, e.message); bad++; continue; }
      for (const e of m.entities) {
        total++; if (e.primitive === 'pack:locker') lockers++;
        const hits = []; walk(e, e.name || e.primitive || e.kind, hits);
        if (hits.length) { bad++; console.log(style, size, seed, e.kind, hits.slice(0, 3).join(' | ')); }
      }
    }
console.log(`escola: ${total} entidades, ${lockers} armarios, ${bad} ocorrencias de arma`);
process.exit(bad ? 1 : 0);
