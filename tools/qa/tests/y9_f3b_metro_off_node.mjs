// V9 (3.2g) — com o metrô DESLIGADO (padrão) o mapa gerado é idêntico, entidade por entidade, ao do commit anterior ao
// pacote, em todos os tipos de cidade, tamanhos, formatos e várias sementes. Node puro.
// A árvore antiga sai de `git archive <commit> public/js` para tools/qa/out/ (ignorada). Relógio e sorteio são
// travados, então ids e vínculos (groupId, vehicleId, circuit…) também têm de sair iguais.
// Uso: node tests/y9_f3b_metro_off_node.mjs [commit=6f62a47] [sementes=3]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const REF = process.argv[2] || '6f62a47', SEEDS = +(process.argv[3] || 3);
const BASE = path.join(REPO, 'tools/qa/out/y9_f3b_metro_base');

rmSync(BASE, { recursive: true, force: true });
mkdirSync(BASE, { recursive: true });
const files = execFileSync('git', ['ls-tree', '-r', '--name-only', REF, 'public/js'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.js'));
for (const f of files) {
  const to = path.join(BASE, f);
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, execFileSync('git', ['show', `${REF}:${f}`], { cwd: REPO, maxBuffer: 1 << 26 }));
}

async function load(root) {
  const url = p => pathToFileURL(path.join(root, p)).href;
  const G = await import(url('engine/generators.js'));
  for (const f of ['establishments', 'city', 'themes', 'themeCity', 'ghostCity']) await import(url(`build/${f}.js`));
  return G;
}
const OLD = await load(path.join(BASE, 'public/js'));
const NEW = await load(path.join(REPO, 'public/js'));

// Os ids dos geradores saem de Date.now/Math.random (e de contadores de módulo, que começam iguais nas duas árvores):
// com o relógio parado e o sorteio semeado antes de cada geração, a comparação é exata, ids e vínculos incluídos.
const realNow = Date.now, realRandom = Math.random;
function generate(G, type, o) {
  let x = 123456789;
  Date.now = () => 1766448000000;
  Math.random = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  try {
    const map = G.generateMap(type, structuredClone(o));
    return { entities: map.entities.map(e => JSON.stringify(e)), scene: JSON.stringify(map.scene), city: JSON.stringify(map.city || null) };
  } finally { Date.now = realNow; Math.random = realRandom; }
}

const TYPES = [['city', {}], ['japan-modern', {}], ['cyberpunk', {}], ['horror-city', {}], ['horror-city', { layout: 'silent' }]];
const LAYOUTS = { city: ['river', 'organic'], 'japan-modern': ['river', 'avenue'], cyberpunk: ['cross', 'organic'] };
const cases = [];
for (const [type, opts] of TYPES) for (const size of ['small', 'medium', 'large']) for (let seed = 1; seed <= SEEDS; seed++) cases.push([type, { ...opts, size, seed }]);
for (const [type, list] of Object.entries(LAYOUTS)) for (const layout of list) cases.push([type, { size: 'medium', seed: 5, layout }]);

const { METRO } = await import(pathToFileURL(path.join(REPO, 'public/js/build/metroPlan.js')).href);
METRO.on = false;   // ligado por padrão desde 23/12: aqui se prova que desligar devolve o mapa de antes
const fails = [];
let ents = 0, warn = console.warn;
console.warn = () => { };
for (const [type, o] of cases) {
  const a = generate(OLD, type, o), b = generate(NEW, type, o);
  ents += a.entities.length;
  const k = `${type} ${JSON.stringify(o)}`;
  if (a.entities.length !== b.entities.length) fails.push(`${k}: ${a.entities.length} → ${b.entities.length} entidades`);
  const i = a.entities.findIndex((x, j) => x !== b.entities[j]);
  if (i >= 0) { const x = a.entities[i], y = b.entities[i] || ''; let c = 0; while (c < x.length && x[c] === y[c]) c++; fails.push(`${k}: entidade ${i} difere (caractere ${c})\n  antes …${x.slice(Math.max(0, c - 100), c + 100)}\n  agora …${y.slice(Math.max(0, c - 100), c + 100)}`); }
  if (a.scene !== b.scene) fails.push(`${k}: cena difere`);
  if (a.city !== b.city) fails.push(`${k}: resumo da cidade difere`);
}
// a própria comparação é conferida: com o metrô ligado o mapa TEM de sair diferente
METRO.on = true;
for (const type of ['city', 'cyberpunk']) if (generate(NEW, type, { size: 'small', seed: 1 }).entities.join() === generate(OLD, type, { size: 'small', seed: 1 }).entities.join()) fails.push(`${type}: ligado saiu igual (o teste não mede nada)`);
console.warn = warn;
rmSync(BASE, { recursive: true, force: true });
for (const f of fails.slice(0, 12)) console.log('FAIL', f);
console.log(`metrô desligado x ${REF}: ${cases.length} mapas, ${ents} entidades comparadas, ${fails.length} diferenças`);
console.log(fails.length ? 'FALHOU' : 'PASSOU');
process.exit(fails.length ? 1 : 0);
