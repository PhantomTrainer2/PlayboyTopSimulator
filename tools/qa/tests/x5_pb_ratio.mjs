// V8 P-BODY (4.1c): proporções medidas (Node puro). Cabeças (1/headH e altura da cabeça desenhada), largura de ombros/cintura/quadril
// pela silhueta frontal (níveis do tronco, braços fora), por sexo e tipo de corpo. Pass: toon padrão ~5,5 cabeças (5,2-5,8 a 1,76 m),
// V masculino (ombros/cintura >= 1,5 e ombros >= 1,15 x quadril), ampulheta feminina (cintura/quadril <= 0,76 e ombros/quadril 0,85-1,25).
// Env: BODYDIR (cópia antiga de public/js para o "antes").
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../..');
const base = process.env.BODYDIR || path.join(ROOT, 'public/js');
const R = await import(pathToFileURL(path.join(base, 'characters/rig.js')).href);
const C = await import(pathToFileURL(path.join(ROOT, 'public/js/characters/catalog.js')).href);
const out = [];
const mk = (sex, bt, h) => { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.base = sex; Object.assign(r.body, C.BASE_PRESETS[sex].body); r.body.height = h || (sex === 'fem' ? 1.64 : 1.76); if (bt) C.applyBodyType(r, bt); return C.normalize(r); };
let pass = true;
const chk = (ok, msg) => { if (!ok) { pass = false; out.push('FALHA ' + msg); } };
for (const h of [1.2, 1.5, 1.64, 1.76, 1.9, 2.1, 2.2]) { const D = R.measure(mk('masc', null, h)); out.push(`altura ${h}: ${(1 / D.headH).toFixed(2)} cabeças`); }
chk(Math.abs(1 / R.measure(mk('masc', null, 1.76)).headH - 5.5) < 0.3, 'masc 1,76 m fora de 5,2-5,8 cabeças');
for (const sex of ['masc', 'fem']) for (const bt of [null, 'medio', 'atletico', 'curvilineo', 'robusto', 'magro']) {
  const D = R.measure(mk(sex, bt));
  const L = Object.fromEntries(D.levels.map(l => [l.t, l]));
  const sh = L.shoulder.hw * 2, wa = L.waist.hw * 2, hi = Math.max(L.hips.hw, D.hipJX + D.thighW * 0.3) * 2, bu = L.bust.hw * 2;
  out.push(`${sex}/${bt || 'padrao'}: cabeças ${(1 / D.headH).toFixed(2)} ombros ${sh.toFixed(3)} cintura ${wa.toFixed(3)} quadril ${hi.toFixed(3)} | ombro/cintura ${(sh / wa).toFixed(2)} cintura/quadril ${(wa / hi).toFixed(2)} ombro/quadril ${(sh / hi).toFixed(2)}`);
  if (bt === null || bt === 'medio') {
    if (sex === 'masc') { chk(sh / wa >= 1.5, `masc ${bt} ombro/cintura ${(sh / wa).toFixed(2)} < 1,5`); chk(sh / hi >= 1.15, `masc ${bt} ombro/quadril < 1,15`); }
    else { chk(wa / hi <= 0.76, `fem ${bt} cintura/quadril ${(wa / hi).toFixed(2)} > 0,76`); chk(sh / hi >= 0.85 && sh / hi <= 1.25, `fem ${bt} ombro/quadril fora de 0,85-1,25`); }
  }
}
console.log(out.join('\n')); console.log(JSON.stringify({ pass }));
process.exit(pass ? 0 : 1);
