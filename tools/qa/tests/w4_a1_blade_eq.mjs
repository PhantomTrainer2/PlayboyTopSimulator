// W4 A1 (item 44) — critério 3: bladeOf() do kit (w4_diag_anim_kit) e solve().armR.blade coincidem (< 0,5°) em todos os
// quadros das receitas de w4_diag_anim_recipes.mjs, mais uma grade de alvos (az × el) sobre poses de braço variadas.
//   node tools/qa/tests/w4_a1_blade_eq.mjs [pastaTemporaria]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = new URL('./', import.meta.url);
const tmp = process.argv[2] || join(tmpdir(), 'w4_a1_blade');
mkdirSync(tmp, { recursive: true });
let src = readFileSync(new URL('w4_diag_anim_recipes.mjs', dir), 'utf8');
src = src.replace("from './w4_diag_anim_kit.mjs'", `from '${new URL('w4_diag_anim_kit.mjs', dir).href}'`);
src = src.slice(0, src.indexOf('const only = process.argv[2];')) + 'export { RECIPES };\n';
writeFileSync(join(tmp, 'recipesLib.mjs'), src);
const { RECIPES } = await import(pathToFileURL(join(tmp, 'recipesLib.mjs')).href);
const K = await import(new URL('w4_diag_anim_kit.mjs', dir).href);
const { D, R, bladeOf, deg } = K;
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const strip = pose => { const p = JSON.parse(JSON.stringify(pose)); delete p.armR.bladeAz; delete p.armR.bladeEl; delete p.armR.bladeK; return p; };
let worst = 0, n = 0, where = '', nullBad = 0;
const check = (pose, tag) => {
  const J = R.solve(D, pose), a = J.armR;
  const Jl = R.solve(D, strip(pose)).armR; // sem as chaves: Rf pré-pronação (o kit parte dele)
  const bo = bladeOf({ Rf: Jl.Rf, Rw: Jl.Rw }, pose.armR, -1, 0);
  if (!bo.ik) { if (a.blade !== null) nullBad++; return; }
  if (!a.blade) { nullBad++; return; }
  const e = angle(bo.dir, a.blade); n++;
  if (e > worst) { worst = e; where = tag; }
};
for (const [name, [def]] of Object.entries(RECIPES)) for (let f = 0; f < def.frames; f++) check(def.pose(def.frames <= 1 ? 1 : f / (def.frames - 1)), name + ' q' + f);
const base = K.keysIK(0, [[0, { armR: { pitch: 0.9, roll: 0.1, elbow: 0.8, twist: -0.3, hand: 'grip' } }]]);
for (let az = -180; az <= 180; az += 30) for (let el = -80; el <= 170; el += 25) for (const pitch of [0.4, 1.2, 2.4]) {
  const p = JSON.parse(JSON.stringify(base)); Object.assign(p.armR, { pitch, bladeAz: K.R2(az), bladeEl: K.R2(el) });
  check(p, `grade az${az} el${el} pitch${pitch}`);
}
console.log(`quadros comparados: ${n}; erro máximo ${(worst * 180 / Math.PI).toExponential(2)}° em ${where}; blade nulo/inesperado: ${nullBad}`);
process.exit(worst * 180 / Math.PI < 0.5 && !nullBad ? 0 : 1);
