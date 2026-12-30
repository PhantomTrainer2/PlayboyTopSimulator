// V9 (4.3, F4-P7) — geradores de fazenda (Node, sem navegador): campo em (quase) todo mapa rural, culturas variadas,
// milharal nas vilas, nada sobre estrada/casa/água, milharais secos na vila assombrada, áreas "plantação" do desenho do
// mestre e, com BASE=<pasta com o public/js antigo>, o resto do mapa idêntico ao do código antigo.
// Uso: node tools/qa/tests/y9_f4_geradores_node.mjs      variáveis: SEEDS=1,2  SIZES=small  TYPES=village,drawing  BASE=dir  ROOT=dir
//   BASE: pasta onde o código antigo foi extraído (contém public/js e acha o node_modules). ROOT: idem, para o código testado.
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const urlOf = dir => pathToFileURL(join(resolve(dir), 'public', 'js') + '/');
const HERE = new URL('../../../public/js/', import.meta.url);
const SEEDS = (process.env.SEEDS || Array.from({ length: 20 }, (_, i) => i + 1).join(',')).split(',').map(Number);
const SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const TYPES = (process.env.TYPES || 'village,medieval-city,japan-feudal,horror-village,drawing').split(',');

async function load(root) {
  const imp = p => import(new URL(p, root));
  const G = await imp('engine/generators.js');
  for (const p of ['build/establishments.js', 'build/monsterCamp.js']) await imp(p);
  try { await imp('build/dungeonPuzzles.js'); } catch { /* opcional */ }
  for (const p of ['build/city.js', 'build/themeFeudal.js', 'build/medievalVillage.js', 'build/medieval.js', 'build/horrorVillageV8.js']) await imp(p);
  const D = await imp('build/fromDrawing.js');
  return { G, D };
}
const quiet = fn => { const w = console.warn, l = console.log; console.warn = console.log = () => { }; try { return fn(); } finally { console.warn = w; console.log = l; } };
const gen = (M, type, size, seed) => quiet(() => M.G.generateMap(type, { size, seed, relief: 'hills' }));

// ---------------------------------------------------------------- geometria
const obb = (x, z, hx, hz, a = 0) => ({ x, z, hx, hz, ux: Math.cos(a), uz: -Math.sin(a), vx: Math.sin(a), vz: Math.cos(a) });
const seg = (a, b, r) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), ux = l ? dx / l : 1, uz = l ? dz / l : 0; return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, hx: l / 2 + r, hz: r, ux, uz, vx: -uz, vz: ux }; };
const segs = (pts, r) => pts.slice(1).map((p, i) => seg(pts[i], p, r));
function hit(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const ax of [[a.ux, a.uz], [a.vx, a.vz], [b.ux, b.uz], [b.vx, b.vz]]) {
    const ra = a.hx * Math.abs(ax[0] * a.ux + ax[1] * a.uz) + a.hz * Math.abs(ax[0] * a.vx + ax[1] * a.vz);
    const rb = b.hx * Math.abs(ax[0] * b.ux + ax[1] * b.uz) + b.hz * Math.abs(ax[0] * b.vx + ax[1] * b.vz);
    if (Math.abs(dx * ax[0] + dz * ax[1]) > ra + rb - 0.02) return false;
  }
  return true;
}
const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
const isField = e => e.primitive === 'pack:crop-field' || e.primitive === 'pack:rice-paddy';
const fieldBox = e => obb(e.position[0], e.position[2], e.params.w / 2, e.params.d / 2, e.rotation?.[1] || 0);

/** Campos sobre estrada, casa, água ou outro campo. → ['estrada@x,z', …]; `who` junta a posição dos campos culpados. */
function violations(m, type, who = null) {
  const E = m.entities, terr = E.find(e => e.kind === 'terrain'), roads = [], water = [], house = [];
  if (m.city?.roads) for (const rd of m.city.roads) roads.push(...segs(rd.pts, rd.half));
  else for (const op of terr.ops) if (op.op === 'stroke' && op.mode === 'paint' && (op.layer === 'dirt' || op.layer === 'stone') && (op.strength ?? 1) >= 0.9 && op.points.length > 1) roads.push(...segs(op.points, op.radius));
  for (const e of E) {
    if (e.kind === 'water') { if (e.path?.length > 1) water.push(...segs(e.path, (e.width || 2) / 2)); else if (e.size?.[0]) water.push(obb(e.position[0], e.position[2], e.size[0] / 2, e.size[1] / 2)); }
    if (e.kind === 'wall' && e.a && e.b) house.push(seg(e.a, e.b, 0.1));
    if (e.footprint) { const f = e.footprint; house.push(obb((f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2, (f.maxX - f.minX) / 2, (f.maxZ - f.minZ) / 2)); }
  }
  const out = [], fields = E.filter(isField);
  fields.forEach((e, i) => {
    const b = fieldBox(e), at = `${e.params.kind || 'rice'}@${e.position[0].toFixed(1)},${e.position[2].toFixed(1)}`;
    // caminhos pintados (porta→estrada, moinho…): só para as plantações novas em folha; o arrozal pinta a própria terra
    const paths = e.primitive === 'pack:crop-field' ? terr.ops.filter(o => o.op === 'stroke' && o.mode === 'paint' && (o.layer === 'dirt' || o.layer === 'stone') && o.points.length > 1).flatMap(o => segs(o.points, o.radius)) : [];
    for (const [name, list] of [['estrada', roads], ['caminho', paths], ['água', water], ['casa', house]]) if (list.some(o => hit(b, o))) { out.push(`${name} ${at}`); who?.add(e.position.join()); }
    if (e.primitive === 'pack:crop-field') for (let j = 0; j < fields.length; j++) if (j !== i && (fields[j].primitive !== 'pack:crop-field' || j > i) && hit(b, fieldBox(fields[j]))) out.push(`campo-sobre-campo ${at}`);
  });
  return out;
}

// ---------------------------------------------------------------- comparação com o código antigo
const clean = v => {
  if (typeof v === 'string') return v.replace(/[0-9a-z]{16,}/g, '#');
  if (Array.isArray(v)) return v.map(clean);
  if (!v || typeof v !== 'object') return v;
  const o = {};
  for (const k of Object.keys(v).sort()) if (k !== 'id' && v[k] !== undefined) o[k] = clean(v[k]);
  return o;
};
/** Entidades em forma comparável (sem ids); os objetinhos fundidos viram peças no lugar do mundo; mudanças pedidas saem. */
function canon(m, { oldSide = false } = {}) {
  const list = [], scare = m.entities.filter(e => e.primitive === 'pack:scarecrow').map(e => e.position);
  for (const e of m.entities) {
    if (e.kind === 'terrain') continue;
    if (e.primitive === 'pack:tower-decor') {
      for (const it of e.params.items) {
        const x = e.position[0] + it.x, y = e.position[1] + it.y, z = e.position[2] + it.z;
        if (oldSide && it.id === 'pack:h3-crow' && scare.some(p => Math.hypot(p[0] - x, p[2] - z) < 0.02)) continue; // corvo do espantalho antigo
        list.push({ key: JSON.stringify(clean({ decor: it.id, p: it.p, r: it.r, name: e.name })), pos: [x, y, z] });
      }
      continue;
    }
    const c = clean(e);
    if (e.primitive === 'pack:crop-field') { delete c.name; delete c.params.kind; delete c.params.look; }
    if (e.primitive === 'pack:scarecrow' && c.params) delete c.params.seed;
    list.push({ key: JSON.stringify(c), pos: null, prim: e.primitive, e });
  }
  return list;
}
function diff(a, b) {
  const pool = new Map();
  for (const x of b) { if (!pool.has(x.key)) pool.set(x.key, []); pool.get(x.key).push(x); }
  const missing = [];
  for (const x of a) {
    const l = pool.get(x.key);
    const i = l ? (x.pos ? l.findIndex(y => Math.max(...x.pos.map((v, k) => Math.abs(v - y.pos[k]))) < 0.006) : 0) : -1;
    if (i < 0 || !l.length) missing.push(x); else l.splice(i, 1);
  }
  return { missing, extra: [...pool.values()].flat() };
}
/** O campo novo é o antigo que encostava em algo, só encolhido e/ou deslocado (até 2 m além do contorno antigo)? */
function reduced(o, n) {
  if (o.primitive !== n.primitive || (o.rotation?.[1] || 0) !== (n.rotation?.[1] || 0)) return false;
  const a = o.rotation?.[1] || 0, dx = n.position[0] - o.position[0], dz = n.position[2] - o.position[2];
  const u = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)), v = Math.abs(dx * Math.sin(a) + dz * Math.cos(a));
  return n.params.w <= o.params.w && n.params.d <= o.params.d && u <= (o.params.w - n.params.w) / 2 + 2.01 && v <= (o.params.d - n.params.d) / 2 + 2.01;
}
/** Ponto dentro do campo f, com folga m? */
function inField(f, p, m = 0) {
  const a = f.rotation?.[1] || 0, dx = p[0] - f.position[0], dz = p[2] - f.position[2];
  return Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= f.params.w / 2 - m && Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= f.params.d / 2 - m;
}
/** Diferenças entre o mapa antigo e o novo que NÃO são culturas, nomes, objetos novos ou campo culpado reduzido. */
function compare(a, b, { drawing = false, guilty = new Set(), cut = [] } = {}) {
  const bad = [], moved = [], d = diff(canon(a, { oldSide: true }), canon(b));
  d.missing = d.missing.filter(x => {
    if (!x.e || !isField(x.e) || !guilty.has(x.e.position.join())) return true;
    const i = d.extra.findIndex(y => y.e && reduced(x.e, y.e));
    if (i < 0) return true;
    const n = d.extra[i].e;
    cut.push({ de: `${x.e.params.w}x${x.e.params.d}`, para: `${n.params.w}x${n.params.d}`, anda: Math.hypot(n.position[0] - x.e.position[0], n.position[2] - x.e.position[2]), area: n.params.w * n.params.d / (x.e.params.w * x.e.params.d) });
    d.extra.splice(i, 1);
    moved.push([x.e, n]);
    return false;
  });
  // o espantalho acompanha o campo ajustado: estava no antigo e agora está dentro do novo (0,5 m da borda)
  d.missing = d.missing.filter(x => {
    const par = x.prim === 'pack:scarecrow' && moved.find(([o]) => inField(o, x.e.position));
    const i = par ? d.extra.findIndex(y => y.prim === 'pack:scarecrow' && inField(par[1], y.e.position, 0.5)) : -1;
    if (i >= 0) d.extra.splice(i, 1);
    return i < 0;
  });
  if (d.missing.length) bad.push(`${d.missing.length} entidades do antigo sumiram/mudaram: ${d.missing[0].key.slice(0, 220)}`);
  const other = d.extra.filter(x => !/^pack:(crop-field|scarecrow)$/.test(x.prim || ''));
  if (other.length) bad.push(`${other.length} entidades novas inesperadas: ${other[0].key.slice(0, 220)}`);
  const ta = a.entities.find(e => e.kind === 'terrain'), tb = b.entities.find(e => e.kind === 'terrain');
  const rest = t => { const c = clean(t); delete c.ops; return JSON.stringify(c); };
  if (rest(ta) !== rest(tb)) bad.push('terreno mudou (tiles/tamanho/grama)');
  const oa = ta.ops.filter(o => !(drawing && o.mode === 'tall' && o.radius === 0.5)).map(o => JSON.stringify(o)), added = [];
  let i = 0;
  for (const o of tb.ops) { if (i < oa.length && JSON.stringify(o) === oa[i]) i++; else added.push(o); }
  if (i < oa.length) bad.push(`ops do terreno antigas faltando (${oa.length - i})`);
  if (added.some(o => !(o.mode === 'cut' && o.layer === 'grass'))) bad.push('ops novas que não são corte de grama');
  return bad;
}

// ---------------------------------------------------------------- execução
const NEW = await load(process.env.ROOT ? urlOf(process.env.ROOT) : HERE);
const OLD = process.env.BASE ? await load(urlOf(process.env.BASE)) : null;
let ok = true;
const fail = msg => { ok = false; console.log('FALHOU ' + msg); };
const pct = (a, b) => (b ? `${a}/${b} (${(100 * a / b).toFixed(1)}%)` : '0/0');
const kindsInVillages = new Set();
if (!OLD) console.log('(sem BASE: comparação com o código antigo NÃO executada)');

for (const type of TYPES.filter(t => t !== 'drawing')) {
  let maps = 0, withField = 0, oldWith = 0, two = 0, twoCorn = 0, oldTwoCorn = 0, oldTwo = 0, same = 0, horrorWant = 0, horrorGot = 0, crowOnScare = 0, oldCrow = 0;
  const bad = [], diffs = [], oldBad = [], kinds = {}, cut = [], empty = [], t0 = performance.now();
  for (const size of SIZES) for (const seed of SEEDS) {
    let m; try { m = gen(NEW, type, size, seed); } catch (e) { fail(`${type} ${size} ${seed}: ${e.stack}`); continue; }
    const a = OLD ? gen(OLD, type, size, seed) : null;
    maps++;
    const F = m.entities.filter(isField), crops = F.filter(e => e.primitive === 'pack:crop-field');
    if (F.length) withField++; else empty.push(`${size}:${seed}`);
    for (const e of crops) kinds[e.params.kind] = (kinds[e.params.kind] || 0) + 1;
    if (type === 'village') {
      for (const e of crops) kindsInVillages.add(e.params.kind);
      if (F.length >= 2) { two++; if (crops.some(e => e.params.kind === 'corn')) twoCorn++; }
    }
    const scare = m.entities.filter(e => e.primitive === 'pack:scarecrow');
    if (scare.some(e => e.params?.kind === 'fazenda')) fail(`${type} ${size} ${seed}: espantalho 'fazenda'`);
    if (type === 'japan-feudal' && scare.some(e => e.params?.kind !== 'kakashi')) fail(`${type} ${size} ${seed}: espantalho que não é kakashi`);
    for (const v of violations(m, type)) bad.push(`${size}:${seed} ${v}`);
    const crows = x => { const S = x.entities.filter(e => e.primitive === 'pack:scarecrow'); let n = 0; for (const e of x.entities) if (e.primitive === 'pack:tower-decor') for (const it of e.params.items) if (it.id === 'pack:h3-crow' && S.some(s => Math.hypot(s.position[0] - e.position[0] - it.x, s.position[2] - e.position[2] - it.z) < 0.7 && e.position[1] + it.y - s.position[1] > 1)) n++; return n; };
    if (type === 'horror-village') {
      crowOnScare += crows(m); if (a) oldCrow += crows(a);
      const si = SIZES.indexOf(size) >= 0 ? { small: 0, medium: 1, large: 2 }[size] : 1;
      horrorWant += [1, 2, 2][si]; horrorGot += crops.filter(e => e.params.look === 'seco' && e.params.kind === 'corn' && e.params.w === 14 && e.params.d === 10).length;
      if (scare.some(e => !Number.isFinite(e.params?.seed))) fail(`${type} ${size} ${seed}: espantalho sem seed`);
    }
    if (a) {
      const AF = a.entities.filter(isField);
      if (AF.length) oldWith++;
      if (type === 'village' && AF.length >= 2) { oldTwo++; if (AF.some(e => e.params.kind === 'corn')) oldTwoCorn++; }
      const guilty = new Set(), mine = [];
      for (const v of violations(a, type, guilty)) oldBad.push(`${size}:${seed} ${v}`);
      const d = compare(a, m, { guilty, cut: mine });
      cut.push(...mine.map(c => ({ ...c, map: `${size}:${seed}` })));
      if (!d.length) same++; else diffs.push(`${size}:${seed} ${d.join(' | ')}`);
    }
  }
  console.log(`\n== ${type}: ${maps} mapas em ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`  com campo: ${pct(withField, maps)}${OLD ? `   antes: ${pct(oldWith, maps)}` : ''}`);
  console.log('  culturas:', JSON.stringify(kinds));
  if (empty.length) console.log(`  sem campo: ${empty.join(' ')}`);
  if (cut.length) console.log(`  campos antigos ajustados: ${cut.length} —`, cut.map(c => `${c.map} ${c.de}→${c.para} anda ${c.anda.toFixed(1)} m (área ${(100 * c.area).toFixed(0)}%)`).join('; '));
  if (type === 'village') console.log(`  milharal nas vilas com 2+ campos: ${pct(twoCorn, two)}${OLD ? `   antes: ${pct(oldTwoCorn, oldTwo)}` : ''}`);
  if (type === 'horror-village') console.log(`  milharais secos 14×10: ${pct(horrorGot, horrorWant)}; corvos soltos na cabeça de espantalho: ${crowOnScare}${OLD ? ` (antes: ${oldCrow})` : ''}`);
  console.log(`  campos sobre estrada/casa/água/campo: ${bad.length}${OLD ? ` (antes: ${oldBad.length})` : ''}`, bad.slice(0, 6));
  if (OLD) { console.log(`  resto idêntico ao antigo: ${pct(same, maps)}`); for (const d of diffs.slice(0, 5)) console.log('   ', d); if (diffs.length) fail(`${type}: mapas diferentes do antigo`); }
  if (type !== 'horror-village' && withField < 0.95 * maps) fail(`${type}: campo em menos de 95%`);
  if (type === 'village' && two && twoCorn < 0.95 * two) fail('village: milharal em menos de 95% das vilas com 2+ campos');
  if (type === 'horror-village' && (crowOnScare || horrorGot < 0.95 * horrorWant)) fail('horror-village: corvo solto ou milharais faltando');
  // aceite: nenhum campo sobre estrada, casa ou água (o que o código antigo tinha também conta)
  if (bad.length) fail(`${type}: ${bad.length} sobreposições, ex.: ${bad[0]}`);
}
if (TYPES.includes('village') && SEEDS.length * SIZES.length >= 20) {
  console.log(`\nculturas diferentes nas vilas: ${kindsInVillages.size} (${[...kindsInVillages].join(', ')})`);
  if (kindsInVillages.size < 5) fail('menos de 5 culturas nas vilas');
}

// ---------------------------------------------------------------- desenho do mestre (área "plantação")
if (TYPES.includes('drawing')) {
  const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const cases = {
    retangulo: { zones: [rect(-20, -14, 12, 12)] },
    emPe: { zones: [rect(-8, -28, 8, 28)] },
    emL: { zones: [[[-28, -28], [24, -28], [24, -8], [-6, -8], [-6, 26], [-28, 26]]] },
    estradaNoMeio: { zones: [rect(-26, -20, 26, 20)], roads: [{ kind: 'dirt', width: 4, pts: [[-55, 3], [55, -5]] }] },
    rioECasa: { zones: [rect(-30, -22, 22, 20)], waters: [{ kind: 'river', width: 5, pts: [[-6, -55], [-2, 55]] }], buildings: [{ rooms: [{ x0: 6, z0: -10, x1: 15, z1: -1, type: 'bedroom' }] }] },
    duasETerror: { horror: true, zones: [rect(-34, -20, -6, 8), rect(6, -6, 34, 22)] },
    pequena: { zones: [rect(-5, -5, 5, 5)] },
  };
  let areas = 0, withCrop = 0, same = 0, maps = 0, maxFields = 0, minSide = 99;
  const kinds = new Set();
  console.log('\n== desenho do mestre');
  for (const [name, c] of Object.entries(cases)) for (const seed of SEEDS.slice(0, 5)) for (const fill of [false, true]) {
    const drawing = { size: 120, center: [0, 0], style: 'medieval', horror: !!c.horror, seed, roads: (c.roads || []).map((r, i) => ({ id: 'r' + i, ...r })), waters: (c.waters || []).map((r, i) => ({ id: 'w' + i, ...r })), buildings: (c.buildings || []).map((b, i) => ({ id: 'b' + i, ...b })), zones: c.zones.map((pts, i) => ({ id: 'z' + i, type: 'farm', pts })), auto: { fill, trees: 'few', npcs: true } };
    const m = quiet(() => NEW.D.generateFromDrawing(drawing));
    const tag = `${name} seed ${seed}${fill ? ' +auto' : ''}`;
    maps++;
    const F = m.entities.filter(e => e.primitive === 'pack:crop-field');
    const ops = m.entities.find(e => e.kind === 'terrain').ops;
    if (ops.some(o => o.mode === 'tall' && o.radius === 0.5)) fail(`${tag}: grama alta da lavoura antiga`);
    if (!ops.some(o => o.mode === 'cut' && o.layer === 'grass')) fail(`${tag}: sem corte de grama`);
    const bad = [];
    for (const e of F) {
      const { w, d, poly } = e.params, a = e.rotation?.[1] || 0, cs = Math.cos(a), sn = Math.sin(a);
      if (w > 24 || d > 24 || !Number.isInteger(w) || !Number.isInteger(d) || !poly) { bad.push('ladrilho fora do contrato'); continue; }
      const world = poly.map(([x, z]) => [e.position[0] + x * cs + z * sn, e.position[2] - x * sn + z * cs]);
      if (!c.zones.some(pts => world.every(([x, z]) => inPoly(pts, x, z) || pts.some((p, i) => segDist(x, z, p, pts[(i + 1) % pts.length]) < 0.05)))) bad.push('contorno fora da área');
      if (poly.some(([x, z]) => Math.abs(x) > w / 2 + 0.01 || Math.abs(z) > d / 2 + 0.01)) bad.push('contorno maior que o ladrilho');
      for (let lx = -w / 2; lx <= w / 2; lx += 0.4) for (let lz = -d / 2; lz <= d / 2; lz += 0.4) {
        if (!inPoly(poly, lx, lz)) continue;
        const x = e.position[0] + lx * cs + lz * sn, z = e.position[2] - lx * sn + lz * cs;
        if ((c.roads || []).some(r => segDist(x, z, r.pts[0], r.pts[1]) < r.width / 2 - 0.05)) bad.push('estrada');
        if ((c.waters || []).some(r => segDist(x, z, r.pts[0], r.pts[1]) < r.width / 2 - 0.05)) bad.push('água');
        if ((c.buildings || []).some(b => b.rooms.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1))) bad.push('casa');
      }
    }
    if (bad.length) fail(`${tag}: ${[...new Set(bad)].join(', ')}`);
    c.zones.forEach((pts, i) => {
      areas++;
      const own = F.filter(e => e.params.poly.some(([x, z]) => { const a = e.rotation?.[1] || 0; return inPoly(pts, e.position[0] + x * Math.cos(a) * 0.98 + z * Math.sin(a) * 0.98, e.position[2] - x * Math.sin(a) * 0.98 + z * Math.cos(a) * 0.98); }));
      // teto de campos por área (cada um custa 2 a 4 desenhos): 4 por quadro de 24 m; nenhum lado menor que 4 m
      const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), cap = 4 * Math.ceil((Math.max(...xs) - Math.min(...xs)) / 24) * Math.ceil((Math.max(...zs) - Math.min(...zs)) / 24);
      maxFields = Math.max(maxFields, own.length);
      for (const e of own) minSide = Math.min(minSide, e.params.w, e.params.d);
      if (own.length > cap) fail(`${tag}: ${own.length} campos na área ${i} (teto ${cap})`);
      if (own.some(e => Math.min(e.params.w, e.params.d) < 4)) fail(`${tag}: ladrilho com lado menor que 4 m`);
      if (own.length) withCrop++; else fail(`${tag}: área ${i} sem plantação`);
      if (new Set(own.map(e => e.params.kind)).size > 1) fail(`${tag}: mais de 1 cultura na área ${i}`);
      for (const e of own) { kinds.add(e.params.kind); if (c.horror && !['corn', 'pumpkin'].includes(e.params.kind)) fail(`${tag}: cultura ${e.params.kind} no terror`); if (c.horror && e.params.kind === 'corn' && e.params.look !== 'seco') fail(`${tag}: milho de terror sem look seco`); }
      const area = Math.abs(pts.reduce((s, p, k) => { const q = pts[(k + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      const sc = m.entities.filter(e => e.primitive === 'pack:scarecrow' && inPoly(pts, e.position[0], e.position[2]));
      if (sc.length !== (area >= 120 ? 1 : 0)) fail(`${tag}: ${sc.length} espantalho(s) numa área de ${area.toFixed(0)} m²`);
    });
    if (!m.entities.some(e => /lavrador/.test(e.name || ''))) fail(`${tag}: sem lavrador`);
    if (OLD) { const a = quiet(() => OLD.D.generateFromDrawing(drawing)); const d = compare(a, m, { drawing: true }); if (!d.length) same++; else fail(`${tag}: ${d.join(' | ')}`); }
  }
  console.log(`  áreas com plantação: ${pct(withCrop, areas)}; campos por área (máx.): ${maxFields}; menor lado: ${minSide} m; culturas: ${[...kinds].join(', ')}${OLD ? `; resto idêntico ao antigo: ${pct(same, maps)}` : ''}`);
}

// determinismo (mesma semente → mesmas entidades)
for (const type of TYPES.filter(t => t !== 'drawing')) {
  const key = m => { const l = canon(m).map(x => x.key + (x.pos ? x.pos.map(v => v.toFixed(2)).join() : '')).sort().join('\n'); return l + m.entities.filter(isField).map(e => e.params.kind).join(); };
  if (key(gen(NEW, type, SIZES[0], SEEDS[0])) !== key(gen(NEW, type, SIZES[0], SEEDS[0]))) fail(`${type}: não determinístico`);
}
console.log('\nPASS=' + ok);
process.exit(ok ? 0 : 1);
