// V7 Z3 (rostos): sonda de ablação. Uma base fv 2 (mesmo corpo/cabelo da grade feat) e, para cada traço,
// variantes com o traço no mínimo e no máximo do seu intervalo. Mede shapeDist (mesma métrica da grade, recorte
// do rosto, luminância normalizada) contra a base. Também devolve a matriz 8×8 de expressões (MODE=expr) para
// achar o par que fixa o mínimo.
// H=448|128. node run.mjs http://localhost:3488 tests/v7z_face_probe.mjs out/v7face3
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const H = +(process.env.H || 448);
const TAG = process.env.TAG || 'probe';

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const H = ${H};
    const clone = o => JSON.parse(JSON.stringify(o));
    const noHat = r => { r.acc.hat = { id: 'none', color: '#1e1f24' }; r.acc.mask = { id: 'none', color: '#14161c' }; r.acc.glasses = { id: 'none', color: '#14161c' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; return r; };
    const faceCrop = cv => { const w = cv.width, h = cv.height; const k = document.createElement('canvas'); k.width = Math.round(w * 0.28); k.height = Math.round(h * 0.20); k.getContext('2d').drawImage(cv, Math.round(w * 0.36), Math.round(h * 0.10), k.width, k.height, 0, 0, k.width, k.height); return k; };
    const px = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const gray = c => { const d = px(c), g = []; for (let i = 0; i < d.length; i += 4) g.push(0.3 * d[i] + 0.59 * d[i+1] + 0.11 * d[i+2]); const m = g.reduce((a, b) => a + b, 0) / g.length; const sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) || 1; return g.map(v => (v - m) / sd); };
    const shapeDist = (a, b) => { const A = gray(a), B = gray(b); let s = 0; const n = Math.min(A.length, B.length); for (let i = 0; i < n; i++) s += Math.abs(A[i] - B[i]); return s / n; };
    const render = rec => faceCrop(I.renderFrame(C.normalize(clone(rec)), { dir: 0, anim: 'idle', frame: 0, height: H }));
    const base = noHat(C.normalize(C.randomRecipe(4242, { era: 'moderno' })));
    base.body.skin = '#d9a77b'; base.hair.style = 'bob'; base.hair.color = '#5a3a22'; base.hair.facial = 'none';
    base.face.eyeColor = '#3a7fb0';
    const B = C.faceV2(clone(base), 1000, null);
    const bc = render(B);
    const SHAPES = ['oval','heart','diamond','round','pear','vshape','square','long','triangle'];
    const EYES = ['almond','big','upturned','round','deep','downturned','narrow','hooded','tired','monolid'];
    const BROWS = ['thin','arched','natural','angled','worried','thick','straight','bushy','sharp','bold'];
    const MOUTHS = ['full','heart','pout','medium','small','thin','wide','grin'];
    const NOSES = ['straight','button','wide','aquiline','snub','broad','pointed','crooked'];
    const rows = [];
    const add = (name, mut) => { const r = clone(B); mut(r); const d = shapeDist(bc, render(r)); rows.push([name, +d.toFixed(3)]); };
    for (const v of SHAPES) add('shape=' + v, r => { r.face.shape = v; });
    for (const v of EYES) add('eyes=' + v, r => { r.face.eyes = v; });
    for (const v of BROWS) add('brows=' + v, r => { r.face.brows = v; });
    for (const v of MOUTHS) add('mouth=' + v, r => { r.face.mouth = v; });
    for (const v of NOSES) add('nose=' + v, r => { r.face.nose = v; });
    for (const [k, lo, hi] of [['eyeSize',0,1],['eyeSpacing',0,1],['browThick',0,1],['noseSize',0,1],['noseWidth',0,1],['mouthWidth',0,1],['lips',0,1],['jaw',0,1],['chin',0,1],['cheekbones',0,1]]) {
      add(k + '=min', r => { r.face[k] = lo; }); add(k + '=max', r => { r.face[k] = hi; });
    }
    add('freckles=on', r => { r.face.freckles = 0.9; });
    add('marks=scar_cheek', r => { r.marks = ['scar_cheek']; });
    add('marks=tat_face', r => { r.marks = ['tat_face']; });
    add('marks=wrinkles', r => { r.marks = ['wrinkles']; });
    // expressões: 8×8
    const EX = ['neutral','happy','sad','angry','surprised','scared','disgusted','smirk'];
    const ecv = EX.map(e => { const r = clone(B); r.face.expression = e; return render(r); });
    const mat = {};
    for (let i = 0; i < EX.length; i++) for (let j = i + 1; j < EX.length; j++) mat[EX[i] + '|' + EX[j]] = +shapeDist(ecv[i], ecv[j]).toFixed(3);
    const vals = Object.values(mat);
    const minPair = Object.entries(mat).sort((a, b) => a[1] - b[1])[0];
    rows.sort((a, b) => b[1] - a[1]);
    return { H, base: B.face, top: rows.slice(0, 40), all: rows.length, expr: { mean: +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(3), min: minPair }, mat };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(`${outDir}/probe-H${H}-${TAG}.json`, JSON.stringify(r.r, null, 2));
  return { pass: true, H, all: r.r.all, expr: r.r.expr, top: r.r.top.slice(0, 15) };
};
