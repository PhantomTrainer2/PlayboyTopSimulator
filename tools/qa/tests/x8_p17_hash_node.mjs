// V8 (P17) — guarda dos 100% em Node: hash canônico de generateMap para todos os tipos de MAP_TYPES.
//   node tests/x8_p17_hash_node.mjs save      → grava out/x8_p17/hash_base.json (rode ANTES de editar)
//   node tests/x8_p17_hash_node.mjs compare   → compara com a linha de base e lista o que mudou
// Os ids (uid/Date.now) mudam a cada execução: o hash ignora ids e usa só tipo, primitiva, nome, posição/extremos arredondados e parâmetros.
// Só pode mudar o que contém um hospital moderno (tem 'pack:hosp-helipad'): o tipo hospital moderno e as cidades que o trazem.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
const mode = process.argv[2] || 'compare';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
for (const f of ['establishments', 'monsterCamp', 'dungeonPuzzles', 'dungeonModular', 'dungeonShell', 'city', 'church', 'tavern', 'medieval', 'medievalVillage', 'horror', 'horrorPsycho', 'horrorVillageV8', 'ghostCity', 'themes', 'themeCity', 'themeFeudal', 'themeWar', 'warFortress', 'warMaps', 'school', 'hospital']) {
  try { await import(new URL(`build/${f}.js`, root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('import', f, String(err).slice(0, 120)); }
}
try { await import(new URL('places/onsenMap.js', root)); } catch { /* opcional */ }
const r1 = v => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
const sig = m => m.entities.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || []).map(r1).join(','), (e.a || []).map(r1).join(','), (e.b || []).map(r1).join(','), e.params ? JSON.stringify(e.params).slice(0, 160) : ''].join('|')).sort().join('\n') + '\n' + JSON.stringify(m.scene);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const gen = (type, size, seed, extra = {}) => { const w = console.warn; console.warn = () => {}; try { return G.generateMap(type, { size, seed, ...extra }); } finally { console.warn = w; } };
const CASES = [];
for (const t of G.MAP_TYPES) for (const size of ['small', 'medium']) for (const seed of [1, 2]) CASES.push([t.id, size, seed, {}, t.id]);
for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2]) {
  CASES.push(['hospital', size, seed, { style: 'medieval' }, 'hospital:medieval']);
  CASES.push(['hospital', size, seed, { style: 'modern' }, 'hospital:modern']);
}
mkdirSync(new URL('../out/x8_p17/', import.meta.url), { recursive: true });
const file = new URL('../out/x8_p17/hash_base.json', import.meta.url);
const out = {}, hasHosp = {};
for (const [type, size, seed, extra, tag] of CASES) {
  const key = `${tag}|${size}|${seed}`;
  try { const m = gen(type, size, seed, extra); out[key] = { n: m.entities.length, h: hash(sig(m)) }; hasHosp[key] = m.entities.some(e => e.primitive === 'pack:hosp-helipad'); if (mode === 'save' && hash(sig(gen(type, size, seed, extra))) !== out[key].h) out[key] = { n: m.entities.length, unstable: true }; } catch (err) { out[key] = { err: String(err.message || err).slice(0, 80) }; }
}
if (mode === 'save') { writeFileSync(file, JSON.stringify(out, null, 1)); console.log('baseline gravada:', Object.keys(out).length, 'casos'); process.exit(0); }
if (!existsSync(file)) { console.log('sem baseline'); process.exit(2); }
const base = JSON.parse(readFileSync(file, 'utf8'));
const changed = [], same = [];
for (const k of Object.keys(out)) { if (base[k]?.unstable) same.push(k); else (JSON.stringify(out[k]) === JSON.stringify(base[k]) ? same : changed).push(k); }
console.log(`iguais: ${same.length}  mudaram: ${changed.length}`);
for (const k of changed) console.log('  MUDOU', k, JSON.stringify(base[k]), '->', JSON.stringify(out[k]));
// só pode mudar o que contém um hospital moderno (tem heliponto 'pack:hosp-helipad'): o tipo hospital moderno e as cidades que o trazem
const allowed = k => hasHosp[k] === true;
const bad = changed.filter(k => !allowed(k));
console.log(bad.length ? `FALHA: mudaram fora do permitido: ${bad.join(', ')}` : 'PASS (só hospital moderno e/ou cidades modernas mudaram)');
process.exit(bad.length ? 1 : 0);
