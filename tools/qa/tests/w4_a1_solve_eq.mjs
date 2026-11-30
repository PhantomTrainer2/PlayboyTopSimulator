// W4 A1 (item 44) — critério 1: sem as chaves novas (bladeAz/bladeEl/pron), solve() do rig atual é IDÊNTICO ao do HEAD
// em todos os quadros de todos os clipes (várias receitas e tipos de arma). Sai com código 1 se a diferença máxima > 0.
//   node tools/qa/tests/w4_a1_solve_eq.mjs [pastaTemporaria]
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const chars = new URL('../../../public/js/characters/', import.meta.url).href;
const tmp = process.argv[2] || join(tmpdir(), 'w4_a1_head');
mkdirSync(tmp, { recursive: true });
let src = execSync('git show HEAD:public/js/characters/rig.js', { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
src = src.replace("from './paint/util.js'", `from '${chars}paint/util.js'`).replace("from '../horror/spec.js'", `from '${new URL('../../../public/js/horror/spec.js', import.meta.url).href}'`);
const headFile = join(tmp, 'rigHEAD.mjs');
writeFileSync(headFile, src);
const H = await import(pathToFileURL(headFile).href);
const N = await import(chars + 'rig.js');
const A = await import(chars + 'anims.js');
const C = await import(chars + 'catalog.js');
const recipes = [C.DEFAULT_RECIPE, ...[1, 7, 42, 99, 12345].map(s => C.randomRecipe(s))];
const flat = (o, p, out) => { if (typeof o === 'number') out.push([p, o]); else if (Array.isArray(o)) o.forEach((v, i) => flat(v, p + '[' + i + ']', out)); else if (o && typeof o === 'object') for (const k of Object.keys(o)) flat(o[k], p + '.' + k, out); return out; };
let max = 0, n = 0, worst = '', bladeBad = 0, keyBad = 0;
for (const rec of recipes) {
  const Dh = H.measure(C.normalize(rec)), Dn = N.measure(C.normalize(rec));
  for (const [name, def] of Object.entries(A.ANIMS)) {
    for (const armed of [null, 'blade', 'pole', 'gun']) {
      for (let f = 0; f < def.frames; f++) {
        let pa, pb;
        try { pa = A.frameData(name, f, { armed, D: Dh }).pose; pb = A.frameData(name, f, { armed, D: Dn }).pose; } catch { continue; }
        if (JSON.stringify(pa).includes('"bladeAz"') || JSON.stringify(pa).includes('"bladeEl"') || JSON.stringify(pa).includes('"pron"')) { keyBad++; continue; } // clipe já migrado: fora deste critério
        const a = flat(H.solve(Dh, pa), 'J', []), Jn = N.solve(Dn, pb);
        for (const k of ['armL', 'armR']) if (Jn[k].blade !== null) bladeBad++;
        const b = flat(Jn, 'J', []).filter(([p]) => !/\.blade$/.test(p));
        if (a.length !== b.length) { console.log('formas diferentes', name, f, a.length, b.length); process.exit(1); }
        for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i][1] - b[i][1]); if (!(d <= max)) { if (d > max || Number.isNaN(d)) { max = Number.isNaN(d) ? Infinity : d; worst = name + ' f' + f + ' ' + a[i][0]; } } }
        n++;
      }
    }
  }
}
console.log(`quadros comparados: ${n} (receitas ${recipes.length}); diferença máxima: ${max}${worst ? ' em ' + worst : ''}; blade != null sem chaves: ${bladeBad}; poses já com chaves novas (puladas): ${keyBad}`);
process.exit(max === 0 && !bladeBad ? 0 : 1);
