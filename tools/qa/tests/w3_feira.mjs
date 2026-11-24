// V7 item 16 (W3): feirinhas. Sem navegador: gera com G.generateMap os mapas MAPS (padrão: a cidade medieval
// 'medieval-city' e a cidade e a vila no estilo medieval, que usam a praça de build/city.js) para as sementes SEEDS
// (padrão 1,2,3) e conta barracas (pack:market-stall), tendas (pack:market-tent), feirantes, freguês, balcões de loja
// (interact.type 'shop') e entidades totais. Confere que cada tenda da praça tem um feirante a até 0,5 m. Proxy de
// desenho (sem navegador): meshes, materiais e programas (tipo de material + vertexColors + transparência) por barraca e
// por tenda, para as mesmas mercadorias. Com BASELINE=<arquivo.json> compara com uma contagem feita antes da edição;
// pass = entidades ≤ +4%, nenhuma loja, feirante ou barraca/tenda perdida, feirante de tenda a ≤ 0,5 m.
// Env: SEEDS (1,2,3), SIZE (medium), MAPS (medieval-city;city:medieval;village:medieval), NOMED=1 (não importa
// build/medieval.js: prova que a vila e a cidade medieval funcionam sem o mod), JSROOT (pasta public/js alternativa, para
// contar a versão anterior), BASELINE, OUT.
// Ex.: NOMED=1 MAPS=village:medieval;city:medieval node tools/qa/tests/w3_feira.mjs
//      JSROOT=<cópia do public/js antes da edição> OUT=tools/qa/out/w3feira/before.json node tools/qa/tests/w3_feira.mjs
//      BASELINE=tools/qa/out/w3feira/before.json node tools/qa/tests/w3_feira.mjs
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = process.env.JSROOT ? pathToFileURL(process.env.JSROOT.replace(/\/?$/, '/')) : new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
const P = await import(new URL('engine/primitives.js', root));
await import(new URL('engine/assetPack.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/city.js', root));
if (!process.env.NOMED) await import(new URL('build/medieval.js', root)); // registra o tipo medieval-city

const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number);
const SIZE = process.env.SIZE || 'medium';
const MAPS = (process.env.MAPS || 'medieval-city;city:medieval;village:medieval').split(';').map(s => { const [type, style] = s.split(':'); return { type, opts: style ? { style } : {} }; });
const BASELINE = process.env.BASELINE || '';
const OUT = process.env.OUT || fileURLToPath(new URL('../out/w3feira/now.json', import.meta.url));
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

const rows = [];
let tentVendorMax = 0, tentVendorBad = 0;
for (const { type, opts } of MAPS) for (const seed of SEEDS) {
  const origWarn = console.warn; console.warn = () => {};
  const m = G.generateMap(type, { size: SIZE, seed, ...opts });
  console.warn = origWarn;
  const E = m.entities || [];
  const vendors = E.filter(e => /\(feirante\)/.test(e.name || ''));
  const tents = E.filter(e => e.primitive === 'pack:market-tent');
  for (const t of tents) {
    const near = vendors.length ? Math.min(...vendors.map(v => d2(v.position, t.position))) : Infinity;
    if (near > tentVendorMax && Number.isFinite(near)) tentVendorMax = near;
    if (!(near <= 0.5)) tentVendorBad++;
  }
  const shops = E.filter(e => e.interact?.type === 'shop');
  rows.push({
    map: type + (opts.style ? ':' + opts.style : ''), seed, entities: E.length,
    stalls: E.filter(e => e.primitive === 'pack:market-stall').length,
    tents: tents.length,
    vendors: vendors.length,
    customers: E.filter(e => /\(freguês\)/.test(e.name || '')).length,
    shops: shops.length,
    shopTents: shops.filter(e => e.primitive === 'pack:market-tent').length,
  });
}
const total = k => rows.reduce((s, r) => s + r[k], 0);
const KEYS = ['entities', 'stalls', 'tents', 'vendors', 'customers', 'shops', 'shopTents'];
const result = { size: SIZE, seeds: SEEDS, maps: MAPS.map(m => m.type + (m.opts.style ? ':' + m.opts.style : '')), rows, totals: Object.fromEntries(KEYS.map(k => [k, total(k)])), tentVendorMaxM: +tentVendorMax.toFixed(3), tentVendorBad };

// proxy de desenho: meshes, materiais e programas por primitiva (mesma mercadoria da feira)
function proxy(obj) {
  const meshes = []; obj.traverse(o => { if (o.isMesh) meshes.push(o); });
  const mats = new Set(), progs = new Set();
  for (const me of meshes) for (const x of (Array.isArray(me.material) ? me.material : [me.material])) { mats.add(x.uuid); progs.add(`${x.type}|${!!x.vertexColors}|${!!x.transparent}`); }
  return { meshes: meshes.length, mats: mats.size, progs: progs.size };
}
const KINDS = ['fruit', 'bread', 'cloth', 'smith', 'apoth', 'fish'];
const GOODS = ['fruit', 'bread', 'cloth', 'smith', 'apoth', 'fish'];
const proxyRows = KINDS.map((kind, i) => {
  const s = P.buildPrimitive('pack:market-stall', { kind, style: 'medieval' }, {});
  const t = P.buildPrimitive('pack:market-tent', { goods: GOODS[i], color: '#b3201f' }, {});
  return { kind, stall: proxy(s?.object ?? s), tent: proxy(t?.object ?? t) };
});
result.proxy = proxyRows;
result.proxyMean = { stallMeshes: +(proxyRows.reduce((a, r) => a + r.stall.meshes, 0) / proxyRows.length).toFixed(2), tentMeshes: +(proxyRows.reduce((a, r) => a + r.tent.meshes, 0) / proxyRows.length).toFixed(2), stallProgs: Math.max(...proxyRows.map(r => r.stall.progs)), tentProgs: Math.max(...proxyRows.map(r => r.tent.progs)) };

if (BASELINE && existsSync(BASELINE)) {
  const b = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const bt = b.totals, at = result.totals;
  const pct = (a, c) => (a ? +(((c - a) / a) * 100).toFixed(2) : 0);
  result.delta = Object.fromEntries(KEYS.map(k => [k, [bt[k], at[k]]]));
  result.entitiesPct = pct(bt.entities, at.entities);
  result.byRow = rows.map((r, i) => ({ map: r.map, seed: r.seed, entities: [b.rows[i]?.entities, r.entities], stalls: [b.rows[i]?.stalls, r.stalls], tents: [b.rows[i]?.tents, r.tents], shops: [b.rows[i]?.shops, r.shops], vendors: [b.rows[i]?.vendors, r.vendors] }));
  result.pass = result.entitiesPct <= 4 && at.shops >= bt.shops && at.vendors >= bt.vendors && at.stalls + at.tents >= bt.stalls + bt.tents && tentVendorBad === 0;
} else result.pass = tentVendorBad === 0;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
