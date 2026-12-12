// V8 (P17) — hospital moderno em L/H, verificador em Node (sem navegador). Para small, medium e large, sementes 1 a 4:
//  andares 4/5/6; soma das paredes externas do andar 0 = perímetro da união dos telhados (±0,1); nenhuma parede interna
//  colinear e sobreposta a uma externa; um 'roof' por retângulo de shape.roofs; heliponto dentro de um retângulo de telhado
//  (folga r + 0,5); nada (fora os itens lodKeep dos pátios) com centro dentro de um vazio; toda janela em trecho de parede externa;
//  validateMap sem erros (alcance das salas); elevador em todos os andares; hospital medieval sem 'shape' (retangular).
// Uso: node tests/x8_p17_hosp_node.mjs [saida.json]
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
const E = await import(new URL('build/establishments.js', root));
const { validateMap } = await import(new URL('build/validate.js', root));
const { hospitalPlan } = await import(new URL('build/hospital.js', root));
const EXPECT = { small: 4, medium: 5, large: 6 }, SHAPE = { small: 'L', medium: 'L', large: 'H' };
const out = { rows: [], pass: true };
const gen = (size, seed, style) => { const w = console.warn; console.warn = () => {}; try { return E.generateEstablishment('hospital', { seed, style, size }); } finally { console.warn = w; } };
const perimeter = rects => {
  // perímetro da união (retângulos alinhados aos eixos): soma dos lados sem vizinho do outro lado
  let p = 0;
  const inAny = (x, z) => rects.some(q => x > q.x0 + 1e-6 && x < q.x1 - 1e-6 && z > q.z0 + 1e-6 && z < q.z1 - 1e-6);
  for (const q of rects) {
    for (const [ax, c, lo, hi, nx, nz] of [['z', q.z0, q.x0, q.x1, 0, -1], ['z', q.z1, q.x0, q.x1, 0, 1], ['x', q.x0, q.z0, q.z1, -1, 0], ['x', q.x1, q.z0, q.z1, 1, 0]]) {
      const N = Math.round((hi - lo) / 0.05);
      let run = 0;
      for (let k = 0; k < N; k++) { const t = lo + (k + 0.5) * 0.05; const x = ax === 'z' ? t : c + nx * 0.1, z = ax === 'z' ? c + nz * 0.1 : t; if (!inAny(x, z)) run += 0.05; }
      p += run;
    }
  }
  return p;
};
for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3, 4]) {
  const row = { size, seed, errs: [] };
  const r = gen(size, seed, 'modern');
  const b = r.building, ents = r.entities, sh = hospitalPlan({ size, style: 'modern', seed }).shape;
  const err = m => row.errs.push(m);
  if (b.floors !== EXPECT[size]) err(`andares ${b.floors} != ${EXPECT[size]}`);
  if (sh.kind !== SHAPE[size]) err(`forma ${sh.kind}`);
  // paredes externas do andar 0 (as coordenadas do mapa são as locais: origem 0 e rotação 0)
  const ext = ents.filter(e => e.kind === 'wall' && e.name === 'Parede externa' && (e.level || 0) === 0);
  const len = w => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  const sumExt = ext.reduce((s, w) => s + len(w), 0), per = perimeter(sh.roofs);
  row.perimeter = +per.toFixed(2); row.sumExt = +sumExt.toFixed(2);
  if (Math.abs(sumExt - per) > 0.1) err(`paredes externas ${sumExt.toFixed(2)} != perímetro ${per.toFixed(2)}`);
  // interna colinear sobreposta a externa
  const inner = ents.filter(e => e.kind === 'wall' && e.name !== 'Parede externa' && (e.level || 0) === 0);
  const axisOf = w => (Math.abs(w.a[0] - w.b[0]) < 1e-6 ? 'x' : 'z'), cOf = w => (axisOf(w) === 'x' ? w.a[0] : w.a[1]), ivOf = w => (axisOf(w) === 'x' ? [Math.min(w.a[1], w.b[1]), Math.max(w.a[1], w.b[1])] : [Math.min(w.a[0], w.b[0]), Math.max(w.a[0], w.b[0])]);
  let ov = 0;
  for (const wi of inner) for (const we of ext) if (axisOf(wi) === axisOf(we) && Math.abs(cOf(wi) - cOf(we)) < 0.01) { const a = ivOf(wi), c = ivOf(we); if (Math.min(a[1], c[1]) - Math.max(a[0], c[0]) > 0.05) ov++; }
  if (ov) err(`${ov} paredes internas sobrepostas a externas`);
  // telhados
  const roofs = ents.filter(e => e.kind === 'prop' && e.primitive === 'roof');
  row.roofs = roofs.length;
  if (roofs.length !== sh.roofs.length) err(`telhados ${roofs.length} != ${sh.roofs.length}`);
  // heliponto
  const heli = ents.find(e => e.primitive === 'pack:hosp-helipad');
  if (!heli) err('sem heliponto');
  else if (!sh.roofs.some(q => heli.position[0] - 4.2 >= q.x0 && heli.position[0] + 4.2 <= q.x1 && heli.position[2] - 4.2 >= q.z0 && heli.position[2] + 4.2 <= q.z1)) err('heliponto fora de um retângulo de telhado (folga 4,2 m)');
  // nada com centro num vazio (exceto os itens do pátio, que são lodKeep)
  const inVoid = p => sh.voids.some(v => p[0] > v.x0 + 0.05 && p[0] < v.x1 - 0.05 && p[2] > v.z0 + 0.05 && p[2] < v.z1 - 0.05);
  const inV = ents.filter(e => e.position && !e.lodKeep && !e.roof && e.primitive !== 'pack:bld-rooftop' && e.primitive !== 'pack:bld-fakeint' && inVoid(e.position));
  row.inVoid = inV.length;
  if (inV.length) err(`${inV.length} entidades dentro do vazio: ${[...new Set(inV.map(e => e.primitive || e.kind))].slice(0, 5).join(',')}`);
  // equipamento do teto: itens do bld-rooftop fora dos vazios (+1 m)
  const rt = ents.find(e => e.primitive === 'pack:bld-rooftop');
  if (rt) for (const it of rt.params.items) if (sh.voids.some(v => it[1] > v.x0 - 1 && it[1] < v.x1 + 1 && it[2] > v.z0 - 1 && it[2] < v.z1 + 1)) { err(`equipamento do teto sobre o pátio (${it[0]} ${it[1]},${it[2]})`); break; }
  // janelas só em trecho externo
  let badWin = 0, nWin = 0;
  for (const w of ents.filter(e => e.kind === 'window' && (e.level || 0) === 0)) {
    nWin++;
    const ax = axisOf(w), c = cOf(w), iv = ivOf(w);
    if (!ext.some(e => axisOf(e) === ax && Math.abs(cOf(e) - c) < 0.01 && ivOf(e)[0] - 0.01 <= iv[0] && ivOf(e)[1] + 0.01 >= iv[1])) badWin++;
  }
  row.windows0 = nWin; row.badWin = badWin;
  if (badWin) err(`${badWin} janelas fora de parede externa`);
  // elevador e escada em todos os andares
  const lifts = ents.filter(e => e.primitive === 'pack:hosp-elevator').length, stairs = ents.filter(e => e.primitive === 'stairs').length;
  row.lifts = lifts; row.stairs = stairs;
  if (lifts !== EXPECT[size]) err(`elevadores ${lifts}`);
  if (stairs !== EXPECT[size] - 1) err(`lances de escada ${stairs}`);
  // validação do mapa (alcance, portas, sobreposição)
  const v = validateMap(ents);
  row.validate = { errors: v.errors.length, warnings: v.warnings.length };
  if (v.errors.length) err('validateMap: ' + v.errors.slice(0, 3).map(e => e.msg || e).join(' | '));
  // medieval: sem shape, retangular
  const med = hospitalPlan({ size, style: 'medieval', seed });
  if (med.shape) err('medieval com shape');
  row.n = ents.length;
  row.ok = !row.errs.length;
  if (!row.ok) out.pass = false;
  out.rows.push(row);
  console.log(`${size}-${seed} floors=${b.floors} ents=${row.n} perim=${row.sumExt}/${row.perimeter} roofs=${row.roofs} inVoid=${row.inVoid} win0=${nWin}/${badWin} validate=${v.errors.length}e/${v.warnings.length}w ${row.ok ? 'OK' : 'FALHA ' + row.errs.join('; ')}`);
}
const file = process.argv[2];
if (file) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(out, null, 1)); }
console.log(out.pass ? 'PASS' : 'FAIL');
process.exit(out.pass ? 0 : 1);
