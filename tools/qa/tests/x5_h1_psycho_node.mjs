// V8 (H1, 8.2.1) — verificador em Node do layout 'psycho' do mapa 'horror': 3 tamanhos x 2 sementes, determinismo, validateMap/checkReach,
// contagens (luzes, portas por tipo, monstros marcados <= 2 m do meio da porta, nota oculta do mestre, água/escada) e, ANTES de importar o
// layout novo, a assinatura de 'horror' (mansion/house/linear/sem layout) para provar que fica idêntica depois.
// Uso: node x5_h1_psycho_node.mjs [saida.json]   Env: SEEDS=1,2  SIZES=small,medium,large
import { writeFileSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/horror.js', root));
const SEEDS = (process.env.SEEDS || '1,2').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const quiet = fn => { const w = console.warn; console.warn = () => { }; try { return fn(); } finally { console.warn = w; } };
const hash = ents => ents.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(','), (e.rotation || []).join(','), JSON.stringify(e.params || null), e.npc?.role || ''].join('|')).sort().join('\n');
const sig = (layout, size, seed) => { const m = quiet(() => G.generateMap('horror', { size, seed, ...(layout ? { layout } : {}) })); return { n: m.entities.length, h: hash(m.entities), env: JSON.stringify(m.scene.environment) }; };

const OLD = ['mansion', 'house', 'linear', null];
const before = {};
for (const l of OLD) for (const size of ['small', 'medium']) for (const seed of [1, 2, 3]) before[`${l}|${size}|${seed}`] = sig(l, size, seed);
const metaBefore = JSON.stringify(G.MAP_TYPES.find(t => t.id === 'horror').layouts);

await import(new URL('build/horrorPsycho.js', root));
const { validateMap } = await import(new URL('build/validate.js', root));
const out = { rows: [], unchanged: {}, pass: true };
for (const [k, v] of Object.entries(before)) { const [l, size, seed] = k.split('|'); const a = sig(l === 'null' ? null : l, size, +seed); out.unchanged[k] = a.h === v.h && a.n === v.n && a.env === v.env; if (!out.unchanged[k]) out.pass = false; }
const metaAfter = G.MAP_TYPES.find(t => t.id === 'horror').layouts;
out.layoutsBefore = JSON.parse(metaBefore); out.layoutsAfter = metaAfter;
out.layoutMeta = metaAfter.length === out.layoutsBefore.length + 1 && metaAfter.some(l => l[0] === 'psycho');
if (!out.layoutMeta) out.pass = false;

for (const size of SIZES) for (const seed of SEEDS) {
  const t0 = Date.now(); const m = quiet(() => G.generateMap('horror', { size, seed, layout: 'psycho' })), ms = Date.now() - t0;
  const m2 = quiet(() => G.generateMap('horror', { size, seed, layout: 'psycho' })), E = m.entities, row = { size, seed, ms, n: E.length, shape: m.psycho.shape };
  row.deterministic = hash(E) === hash(m2.entities);
  const cnt = {}; for (const e of E) { const k = e.kind === 'prop' ? e.primitive : e.kind; cnt[k] = (cnt[k] || 0) + 1; }
  row.counts = cnt;
  const lights = E.filter(e => e.kind === 'light');
  row.lights = lights.length; row.shadowLights = lights.filter(e => e.castShadow).length;
  const doors = E.filter(e => e.kind === 'door'); const dt = {}; for (const d of doors) dt[d.doorType] = (dt[d.doorType] || 0) + 1;
  row.doorTypes = dt;
  const v = validateMap(E); row.validate = { errors: v.errors, warnings: v.warnings.length };
  // monstros marcados: dentro de 2 m do meio de uma porta fechada tipo old/metal
  const mid = d => [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
  const marked = doors.filter(d => d.gmNote);
  row.markedDoors = marked.length;
  const hostiles = E.filter(e => e.kind === 'token' && e.disposition === 'hostile');
  row.hostile = hostiles.length;
  row.monsterNearDoor = marked.every(d => hostiles.some(t => Math.hypot(t.position[0] - mid(d)[0], t.position[2] - mid(d)[1]) <= 2.0));
  row.markedClosed = marked.every(d => d.state === 'closed' || d.state === 'locked');
  row.peepTypes = marked.every(d => ['old', 'metal', 'wood'].includes(d.doorType));
  row.hiddenGmNote = E.some(e => e.kind === 'note' && e.hidden && /Segredo do mestre/.test(e.name || ''));
  const stairs = E.find(e => e.kind === 'prop' && e.primitive === 'stairs');
  row.stairs = !!stairs?.stairs && stairs.stairs.fromLevel === 0 && stairs.stairs.toLevel === 1;
  row.water = E.filter(e => e.kind === 'water').length;
  row.badNums = E.filter(e => (e.position || []).some(x => !Number.isFinite(x))).length;
  // geometria: corredores
  const P = m.psycho;
  const corr = [...P.upper, ...P.base].filter(r => r.kind === 'corr' && r.name !== 'BL');
  row.corridorMinWidth = +Math.min(...corr.map(r => Math.min(r.x1 - r.x0, r.z1 - r.z0))).toFixed(2);
  row.ceilingUpper = P.ceilingUpper;
  // todos os tokens ficam dentro de algum retângulo do andar correto
  const inRect = (t, rs) => rs.some(r => t.position[0] >= r.x0 - 0.01 && t.position[0] <= r.x1 + 0.01 && t.position[2] >= r.z0 - 0.01 && t.position[2] <= r.z1 + 0.01);
  row.tokensInside = E.filter(e => e.kind === 'token').every(t => inRect(t, t.level === 1 ? P.upper : P.base));
  const ids = new Set(E.filter(e => e.kind === 'prop' && e.primitive?.startsWith('pack:psy-')).map(e => e.primitive.slice(5)));
  row.psyKinds = [...ids].sort();
  row.checks = {
    deterministic: row.deterministic, validate: v.errors.length === 0, unreachable: !P.unreachable.upper.length && !P.unreachable.base.length,
    lights: row.lights >= 10, shadowCap: row.shadowLights <= 6, noNaN: row.badNums === 0, water: row.water === 1, stairs: row.stairs,
    markedCount: row.markedDoors >= 1 && row.markedDoors <= 3, markedMonsters: row.monsterNearDoor, markedClosed: row.markedClosed, peep: row.peepTypes, gmNote: row.hiddenGmNote,
    corridors: row.corridorMinWidth >= 2.19, ceiling: row.ceilingUpper === 3.5, tokensInside: row.tokensInside,
    kinds: ['psy-tv', 'psy-mirror', 'psy-boarded', 'psy-bulb', 'psy-puddle', 'psy-wheelchair'].every(k => ids.has(k)), fast: ms < 2500,
  };
  row.pass = Object.values(row.checks).every(Boolean); if (!row.pass) out.pass = false;
  out.rows.push(row);
}
for (const r of out.rows) console.log(r.pass ? 'OK  ' : 'FAIL', r.size, r.seed, r.shape, `n=${r.n} ms=${r.ms} lights=${r.lights} doors=${JSON.stringify(r.doorTypes)} marked=${r.markedDoors} errs=${r.validate.errors.length} warn=${r.validate.warnings}`, r.pass ? '' : JSON.stringify(Object.entries(r.checks).filter(([, x]) => !x).map(([k]) => k)));
for (const r of out.rows) if (r.validate.errors.length) console.log(r.size, r.seed, r.validate.errors.slice(0, 8));
console.log('unchanged:', Object.entries(out.unchanged).filter(([, v]) => !v).map(([k]) => k).join(',') || 'all identical', '| layout meta', out.layoutMeta);
console.log(out.pass ? 'PASS' : 'FAIL');
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
process.exit(out.pass ? 0 : 1);
