// V7 Z (rostos): fuzz de pintura. Receitas aleatórias x todas as expressões x 2 direções x 3 LODs do token,
// mais os extremos (0 e 1) de cada traço novo, formato, sobrancelha, boca e nariz. Cada render em try/catch.
// Passa se nenhum render lançar erro (inclui "non-finite") e se todo canvas tiver pixels.
// node run.mjs http://localhost:3473 tests/v7z_face_fuzz.mjs out/v7face
import { mainEval } from '../lib.mjs';

export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const EXPRS = C.EXPRESSIONS.map(e => e[0]);
    const errs = []; let renders = 0, blank = 0;
    const run = (label, rec, opts) => {
      try {
        const cv = I.renderFrame(rec, opts); renders++;
        if (cv.width < 4 || cv.height < 4) blank++;
      } catch (e) { errs.push(label + ' :: ' + String(e && e.message || e).slice(0, 160)); }
    };
    // 1) receitas aleatórias (fv 2) x expressões x direções x LODs
    for (let s = 0; s < 10; s++) {
      const rec = C.randomRecipe(9000 + s * 131);
      for (const ex of EXPRS) for (const dir of [0, 3]) for (const H of [128, 256, 448])
        run('rand' + s + ' ' + ex + ' d' + dir + ' H' + H, rec, { dir, anim: 'idle', frame: 0, height: H, expr: ex });
    }
    // 2) extremos dos traços numéricos (fv 2)
    const base = C.normalize(C.randomRecipe(77));
    for (const k of ['eyeSize', 'eyeSpacing', 'browThick', 'noseSize', 'noseWidth', 'mouthWidth', 'jaw', 'chin', 'cheekbones', 'lips', 'freckles']) for (const v of [0, 1]) {
      const rec = JSON.parse(JSON.stringify(base)); rec.face.fv = 2; rec.face[k] = v;
      for (const H of [128, 256]) run('ext ' + k + '=' + v + ' H' + H, rec, { dir: 0, anim: 'idle', frame: 0, height: H });
    }
    // 3) cada formato, sobrancelha, boca, nariz e olho (fv 2 e fv 1)
    const sets = { shape: C.OPTIONS.faceShape.map(x => x[0]), brows: C.OPTIONS.brows.map(x => x[0]), mouth: C.OPTIONS.mouth.map(x => x[0]), nose: C.OPTIONS.nose.map(x => x[0]), eyes: C.OPTIONS.eyes.map(x => x[0]) };
    const KEY = { shape: 'shape', brows: 'brows', mouth: 'mouth', nose: 'nose', eyes: 'eyes' };
    for (const [grp, list] of Object.entries(sets)) for (const id of list) for (const fv of [1, 2]) {
      const rec = JSON.parse(JSON.stringify(base)); rec.face.fv = fv; rec.face[KEY[grp]] = id;
      run(grp + '=' + id + ' fv' + fv, rec, { dir: 0, anim: 'idle', frame: 0, height: 256, expr: 'surprised' });
    }
    // 4) rostos com traços combinados pelo sorteio por raça
    for (const race of ['elfo', 'anao', 'halfling', 'draconato', 'tiferino', 'humano']) {
      const rec = C.randomRecipe(4321, { race }); rec.race = { id: race, sub: null };
      for (const ex of ['smirk', 'dead', 'pain', 'angry']) run('race ' + race + ' ' + ex, rec, { dir: 0, anim: 'idle', frame: 0, height: 256, expr: ex });
    }
    return { renders, blank, errorCount: errs.length, errors: errs.slice(0, 20) };
  `, 290000);
  if (!r.ok) throw new Error(r.e);
  const v = r.r;
  return { pass: v.errorCount === 0 && v.blank === 0 && v.renders > 300, ...v };
};
