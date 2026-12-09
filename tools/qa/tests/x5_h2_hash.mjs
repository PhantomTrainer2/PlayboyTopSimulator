// V8 H2 — hash canônico dos mapas legados (Node): garante que o que o H2 não deve mudar não mudou.
//   node tests/x5_h2_hash.mjs save      → grava out/h2/baseline.json (rode ANTES de editar; sem os módulos novos)
//   node tests/x5_h2_hash.mjs compare   → importa os módulos novos do H2 e compara: horror-village legada (__legacyHorrorVillage),
//                                         horror-city no estilo 'silent' (layout 'silent'), village (D3a) e city têm que bater com o baseline.
// Os ids (uid/Date.now) mudam a cada execução: o hash ignora ids e usa só tipo, primitiva, nome, posição arredondada, extremos (paredes/portas) e a cena.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
const mode = process.argv[2] || 'compare';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/city.js', root));
await import(new URL('build/medievalVillage.js', root));
if (mode === 'compare') { await import(new URL('mods/horrorV8.js', root)); }
const r1 = v => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
const sig = m => m.entities.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || []).map(r1).join(','), (e.a || []).map(r1).join(','), (e.b || []).map(r1).join(','), e.params ? JSON.stringify(e.params).slice(0, 160) : ''].join('|')).sort().join('\n') + '\n' + JSON.stringify(m.scene);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const gen = (type, size, seed, extra = {}) => { const w = console.warn; console.warn = () => {}; try { return G.generateMap(type, { size, seed, relief: 'hills', ...extra }); } finally { console.warn = w; } };
const CASES = [];
for (const size of ['small', 'medium']) for (const seed of [1, 2]) {
  CASES.push(['horror-village', size, seed, {}, 'horror-village']);
  CASES.push(['horror-city', size, seed, {}, 'horror-city']);
  CASES.push(['horror-city', size, seed, { layout: 'grid' }, 'horror-city:grid']);
  CASES.push(['horror-city', size, seed, { layout: 'avenue' }, 'horror-city:avenue']);
  CASES.push(['village', size, seed, {}, 'village']);
  CASES.push(['city', size, seed, {}, 'city']);
}
mkdirSync(new URL('../out/h2/', import.meta.url), { recursive: true });
const file = new URL('../out/h2/baseline.json', import.meta.url);
const out = {};
for (const [type, size, seed, extra, tag] of CASES) {
  let extra2 = extra;
  if (mode === 'compare') {
    if (type === 'horror-village') globalThis.__legacyHorrorVillage = true;
    if (type === 'horror-city') extra2 = { ...extra, layout: extra.layout ? `silent:${extra.layout}` : 'silent' };
  }
  const t0 = performance.now();
  const m = gen(type, size, seed, extra2);
  globalThis.__legacyHorrorVillage = false;
  out[`${tag}|${size}|${seed}`] = hash(sig(m));
  console.log(tag, size, seed, out[`${tag}|${size}|${seed}`], Math.round(performance.now() - t0) + 'ms', m.entities.length);
}
if (mode === 'save') { writeFileSync(file, JSON.stringify(out, null, 1)); console.log('baseline gravado'); process.exit(0); }
if (!existsSync(file)) { console.log('sem baseline'); process.exit(2); }
const base = JSON.parse(readFileSync(file, 'utf8'));
let ok = true; for (const k of Object.keys(base)) if (base[k] !== out[k]) { ok = false; console.log('DIFERE', k, base[k], out[k]); }
console.log('PASS=' + ok); process.exit(ok ? 0 : 1);
