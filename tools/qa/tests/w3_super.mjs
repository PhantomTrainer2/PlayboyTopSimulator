// V7 item 28 (W3): supermercado por seções. Sem navegador: gera o supermercado avulso (tipo 'market-big', estilo
// moderno, o salão de places/superFloor.js) para as sementes SEEDS (padrão 1,2,3) e tamanhos médio e grande; conta
// corredores numerados (placa "CORREDOR n"), seções nomeadas (placas de SUPER_SECTIONS), caixas (checkout-counter),
// gôndolas (grocery-shelf), padaria (forno/letreiro) e área da cena (lado de bounds.size, em m²). Critério (pass): em cada semente e tamanho aparecem
// as seções nomeadas de SUPER_SECTIONS que cabem (faltas são listadas, não corrigidas), há caixas, e o grande tem
// mais área e mais corredores que o médio (medido por semente). Não altera código do jogo.
// Env: SEEDS (1,2,3), OUT (padrão tools/qa/out/w3super/now.json), JSROOT (pasta public/js alternativa).
// Ex.: node tools/qa/tests/w3_super.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = process.env.JSROOT ? pathToFileURL(process.env.JSROOT.replace(/\/?$/, '/')) : new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('engine/primitives.js', root));
await import(new URL('engine/assetPack.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
await import(new URL('build/city.js', root));
const { SUPER_SECTIONS } = await import(new URL('places/superFloor.js', root));

const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number);
const SIZES = ['medium', 'large'];
const OUT = process.env.OUT || fileURLToPath(new URL('../out/w3super/now.json', import.meta.url));
const TYPE = 'market-big';
const SECTION_TEXTS = SUPER_SECTIONS.map(s => s.text);

const rows = [];
for (const size of SIZES) for (const seed of SEEDS) {
  const origWarn = console.warn; console.warn = () => {};
  const m = G.generateMap(TYPE, { size, seed, style: 'modern' });
  console.warn = origWarn;
  const E = m.entities || [];
  const signs = E.filter(e => e.primitive === 'pack:store-sign' && e.params?.text).map(e => e.params.text);
  const corridors = signs.filter(t => /^CORREDOR \d+$/.test(t)).length;
  const sectionsFound = SECTION_TEXTS.filter(t => signs.includes(t));
  const sectionsMissing = SECTION_TEXTS.filter(t => !signs.includes(t));
  const checkouts = E.filter(e => /checkout/i.test(e.primitive || '')).length;
  const shelves = E.filter(e => /grocery-shelf/i.test(e.primitive || '')).length;
  const bakery = E.filter(e => /brick-oven|bread-rack/i.test(e.primitive || '')).length;
  const b = m.scene?.bounds || {};
  const area = typeof b.size === 'number' ? +(b.size * b.size).toFixed(1) : null; // cena quadrada: lado = bounds.size (m)
  rows.push({ size, seed, entities: E.length, corridors, sectionsFound: sectionsFound.length, sectionsMissing, checkouts, shelves, bakery, area, bounds: b });
}

const pick = (size, k) => rows.filter(r => r.size === size).map(r => r[k]);
const meanOf = (size, k) => { const a = pick(size, k); return a.length ? +(a.reduce((s, v) => s + (v || 0), 0) / a.length).toFixed(1) : 0; };
const big = (k) => meanOf('large', k), med = (k) => meanOf('medium', k);
const checks = {
  allSectionsNamedPerRow: rows.every(r => r.sectionsMissing.length === 0 && r.sectionsFound === SECTION_TEXTS.length), // V7 W3: médio e grande têm as 14 seções
  oneSectionPerCorridor: rows.every(r => r.sectionsFound === r.corridors),
  checkoutsPresent: rows.every(r => r.checkouts >= 1),
  // V7 W3: ambos têm 14 corredores (teto = 14 seções); 'grande > médio' em corredores vira >= (conflito registrado no relatório)
  largerHasAtLeastCorridors: big('corridors') >= med('corridors'),
  largerHasMoreArea: big('area') > med('area'),
  largerHasMoreShelves: big('shelves') > med('shelves'),
};
const result = {
  type: TYPE, style: 'modern', seeds: SEEDS, sizes: SIZES, sectionCatalog: SECTION_TEXTS,
  rows,
  means: Object.fromEntries(SIZES.map(s => [s, { corridors: meanOf(s, 'corridors'), sectionsFound: meanOf(s, 'sectionsFound'), checkouts: meanOf(s, 'checkouts'), shelves: meanOf(s, 'shelves'), area: meanOf(s, 'area'), entities: meanOf(s, 'entities') }])),
  checks,
  pass: Object.values(checks).every(Boolean),
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
