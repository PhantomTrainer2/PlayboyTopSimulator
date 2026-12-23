// V9 (3.3, pacote 8): depois da limpeza, TODO monstro do bestiário resolve para criatura pintada ou boneco — nenhum depende
// dos pintores 2D antigos (dnd/monsterArt.js) nem do billboard de textura única (mods/bestiary.js).
// Node puro: node tools/qa/tests/y9_f3c_limpeza_node.mjs (o resolvedor abaixo aponta 'three' para o do projeto).
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url);
const three = new URL('node_modules/three/build/three.module.js', root).href;
const addons = new URL('node_modules/three/examples/jsm/', root).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(three)}, shortCircuit: true }; if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(addons)} + s.slice(13), shortCircuit: true }; return n(s, c); }`));
const load = p => import(new URL('public/js/' + p, root).href);
const { MONSTERS } = await load('dnd/monsters.js');
const { creatureFor, creatureRecipe, CREATURE_DATA } = await load('characters/creatures/spec.js');
const { PAINTERS } = await load('characters/creatures/index.js');
const { dollRecipe } = await load('dnd/look.js');
const { normalize } = await load('characters/catalog.js');
const { artAspect, artFrame } = await load('dnd/monsterArt.js');

const fails = [], count = { criatura: 0, boneco: 0 };
for (const [fam, d] of Object.entries(CREATURE_DATA)) {
  if (typeof PAINTERS[fam] !== 'function' && typeof PAINTERS[fam]?.paint !== 'function') fails.push(`família sem pintor: ${fam}`);
  for (const [id, x] of Object.entries(d.ids)) {
    if (!x.ready) fails.push(`${id}: criatura não está ready`);
    if (!MONSTERS.some(m => m.id === id)) fails.push(`${id}: criatura fora do bestiário`);
  }
}
for (const m of MONSTERS) {
  const cr = creatureFor(m), doll = !cr && m.art?.doll;
  if (cr) { count.criatura++; const r = creatureRecipe(m); if (r.creature !== cr.family || r.id !== m.id) fails.push(`${m.id}: receita de criatura errada (${r.creature}/${r.id})`); }
  else if (doll) { count.boneco++; try { if (!normalize(dollRecipe(doll, m.name))) fails.push(`${m.id}: receita de boneco vazia`); } catch (e) { fails.push(`${m.id}: ${e.message}`); } }
  else { fails.push(`${m.id}: nem criatura nem boneco (art.kind=${m.art?.kind})`); continue; }
  const a = artAspect(m), f = artFrame(m);
  if (!f || !(a > 0.2 && a < 4) || Math.abs(a - f.aspect) > 1e-9) fails.push(`${m.id}: quadro inválido (${a}, ${JSON.stringify(f)})`);
}
// código antigo apagado
const src = p => readFileSync(new URL('public/js/' + p, root), 'utf8');
for (const [file, re] of [['dnd/monsterArt.js', /PAINTERS|function quadruped|function dragonHead/], ['mods/bestiary.js', /legacyMonster/]])
  if (re.test(src(file))) fails.push(`${file}: ainda tem o código antigo (${re.source})`);
console.log(JSON.stringify({ pass: !fails.length, total: MONSTERS.length, ...count, fails }));
process.exit(fails.length ? 1 : 0);
