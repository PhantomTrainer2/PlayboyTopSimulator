// V8 P-FACE (A2a): olho/íris/sobrancelha/cílios nos DOIS perfis e nos 3/4, fv 2 e fv 3, várias expressões, SEM espelhamento
// (renderFrame pinta cada direção crua). Mede por diferença de pixels entre duas pinturas da mesma receita com cor de olho,
// cor de sobrancelha e cor dos cílios trocadas (cabelo calvo): só íris, sobrancelha e cílios mudam. Pass: toda direção/expressão > 0
// e perfil esquerdo (dir 2) ~ perfil direito (dir 6), 3/4 (dir 1) ~ (dir 7). Env: H (448|256).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const HEADFILES = ['characters/catalog.js','characters/rig.js','characters/paint/head.js','characters/paint/toonFace.js','characters/paint/headV3.js','characters/paint/hair.js'];
export default async ({ page, base, outDir }) => {
  if (process.env.ANTES) await routeSwap(page, {}, HEADFILES); // V8 P-FACE: versão do último commit dos 6 arquivos do pacote = o "antes"
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const Hs = (process.env.H || '448,256').split(',').map(Number);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const mk = (kind, sex, preset, ea, ba) => {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.base = sex; r.name = kind + sex;
      r.hair.style = 'bald'; r.hair.facial = 'none'; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
      r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; r.body.skin = '#d9a77b';
      if (kind === 'v3') C.faceV3(r, 4242, null, { presetId: preset }); else C.faceV2(r, 4242, null, { presetId: preset });
      r.face.eyeColor = ea; r.hair.color = ba; r.hair.browColor = ba;
      return C.normalize(r);
    };
    const diff = (a, b) => { const A = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, B = b.getContext('2d').getImageData(0, 0, b.width, b.height).data; let n = 0;
      for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i]-B[i]) + Math.abs(A[i+1]-B[i+1]) + Math.abs(A[i+2]-B[i+2]) > 24) n++; return n; };
    const cases = [['v2','masc','oval_comum'],['v2','fem','doce'],['v3','masc','oval_comum'],['v3','fem','doce'],['v3','fem','olhar_vivo']];
    const out = [];
    for (const H of ${JSON.stringify(Hs)}) for (const [kind, sex, pre] of cases) {
      const A = mk(kind, sex, pre, '#00c800', '#ff2020'), B = mk(kind, sex, pre, '#c800c8', '#2020ff'), B2 = mk(kind, sex, pre, '#c800c8', '#ff2020'); // B2: só a cor da íris muda
      for (const expr of [...C.EXPRESSIONS.map(e => e[0]), 'blink']) {
        const row = { H, kind, sex, pre, expr, n: [], iris: [] };
        for (const d of [0,1,2,6,7]) { const o = expr === 'blink' ? { frame: 20, expr: 'neutral' } : { frame: 0, expr }; /* blink = quadro 20 do idle (pálpebra fechada) */ const a = I.renderFrame(A, { dir: d, anim: 'idle', height: H, ...o }), b = I.renderFrame(B, { dir: d, anim: 'idle', height: H, ...o }), b2 = I.renderFrame(B2, { dir: d, anim: 'idle', height: H, ...o }); row.n.push(diff(a, b)); row.iris.push(diff(a, b2)); }
        out.push(row);
      }
    }
    return out;
  `, 600000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(outDir + '/eyes' + (process.env.ANTES ? '-antes' : '') + '.json', JSON.stringify(r.r, null, 1));
  let fails = [];
  for (const x of r.r) {
    const [d0, d1, d2, d6, d7] = x.n; const [i0, i1, i2, i6, i7] = x.iris;
    const openEye = i0 >= 8; // íris visível de frente (olho aberto nessa expressão/tamanho): tem que aparecer também nos dois perfis e nos 3/4
    const ratio = (a, b) => Math.max(a, b) / Math.max(1, Math.min(a, b));
    const bad = !(d2 > 0 && d6 > 0 && d1 > 0 && d7 > 0 && d0 > 0) || Math.min(d2, d6) < 0.25 * Math.min(d1, d7) /* perfil com pelo menos 1/4 do que o 3/4 mostra */ || ratio(d2, d6) > 1.8 || ratio(d1, d7) > 1.8 || (openEye && !(i2 > 0 && i6 > 0 && i1 > 0 && i7 > 0));
    if (bad) fails.push(x);
    console.log((bad ? 'FALHA ' : 'ok    ') + [x.H, x.kind, x.sex, x.pre, x.expr.padEnd(10)].join(' ') + '  dir0/1/2/6/7: ' + x.n.join('\t'));
  }
  return { pass: fails.length === 0, fails: fails.length, total: r.r.length };
};
