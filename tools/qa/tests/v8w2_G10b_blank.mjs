// V8 G10b: checagem por PIXEL de células vazias do cabelo fv 3. Para cada estilo × 6 cores × 4 vistas × chapéus
// (none, fedora, helmet_tactical) conta pixels opacos na região da cabeça; célula com pouquíssimo desenho = vazia.
// Env: HATS=none,fedora,helmet_tactical (padrão). Saída: lista de células vazias e total.
import { mainEval } from '../lib.mjs';
const HATS = (process.env.HATS || 'none,fedora,helmet_tactical').split(',');
const COLS_HAIR = ['#0f0c0b', '#6e4a2a', '#c79e5f', '#efe0b8', '#c2521f', '#2b47a6'];
const DIRS = [0, 1, 2, 4];
const DIR_LABEL = { 0: 'frente', 1: '3/4', 2: 'perfil', 4: 'costas' };
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const HATS = ${JSON.stringify(HATS)}, COLS = ${JSON.stringify(COLS_HAIR)}, DIRS = ${JSON.stringify(DIRS)}, LBL = ${JSON.stringify(DIR_LABEL)};
    const styles = C.HAIRSTYLES.map(h => h.id);
    const blank = [], stats = {};
    let total = 0;
    for (const hat of HATS) for (const sid of styles) for (const hc of COLS) for (const d of DIRS) {
      const seed = 8100 + styles.indexOf(sid) * 13;
      const rr = C.normalize(C.randomRecipe(seed, { era: 'moderno' }));
      rr.weapons = []; rr.acc.hat = hat === 'none' ? { id: 'none', color: '#1e1f24' } : { id: hat, color: '#2e3038' };
      rr.acc.mask = { id: 'none', color: '#14161c' }; rr.acc.glasses = { id: 'none', color: '#14161c' }; rr.clothes.outer = { id: 'none' };
      rr.hair.style = sid; rr.hair.color = hc; rr.hair.highlight = ''; rr.hair.neon = false;
      rr.face.fv = 3; C.faceV2(rr, seed, null);
      const rec = C.normalize(rr); rec.face.fv = 3;
      const cv = I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: 448 });
      const w = cv.width, h = cv.height;
      const x0 = Math.round(w * 0.28), x1 = Math.round(w * 0.72), y0 = Math.round(h * 0.02), y1 = Math.round(h * 0.38);
      const data = cv.getContext('2d').getImageData(x0, y0, x1 - x0, y1 - y0).data;
      let op = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 0) op++;
      const key = hat + '|' + sid;
      total++;
      if (op < 400) blank.push(hat + ' ' + sid + ' ' + hc + ' ' + LBL[d] + ' opacos=' + op);
      stats[hat] = (stats[hat] || 0) + 1;
    }
    return { total, blank, stats };
  `, 1500000);
  if (!r.ok) throw new Error(r.e);
  return { pass: r.r.blank.length === 0, total: r.r.total, blankCount: r.r.blank.length, blank: r.r.blank.slice(0, 200) };
};
