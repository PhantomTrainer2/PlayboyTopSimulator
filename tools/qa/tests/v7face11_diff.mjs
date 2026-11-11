// V7 face11 (cabelo 2): hash por célula de TODOS os estilos × 6 cores × 4 vistas, fv 2, sem chapéu, cabeça ×2 (H=448).
// Env: TAG=nome (grava out/v7face11/hashes-<TAG>.json); SNAPSHOT=caminho de um hair.js congelado (servido no lugar do atual).
// Depois: node tools/qa/tests/diffHashes.mjs (compara dois TAGs e lista os estilos que mudaram).
// node run.mjs http://localhost:3507 tests/v7face11_diff.mjs out/v7face11
import { readFileSync, writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const TAG = process.env.TAG || 'x';
const SNAPSHOT = process.env.SNAPSHOT || '';
const H = 448;
const COLS_HAIR = ['#0f0c0b', '#6e4a2a', '#c79e5f', '#efe0b8', '#c2521f', '#2b47a6'];
const DIRS = [0, 1, 2, 4];
const SEED_BASE = 8100;

const PAGE = `
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const H = ${H}, SEED_BASE = ${SEED_BASE}, DIRS = ${JSON.stringify(DIRS)}, COLS_HAIR = ${JSON.stringify(COLS_HAIR)};
  const noHat = r => { r.weapons = []; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.acc.mask = { id: 'none', color: '#14161c' }; r.acc.glasses = { id: 'none', color: '#14161c' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; return r; };
  const fnv = (data) => { let h = 2166136261 >>> 0; for (let i = 0; i < data.length; i += 3) { h ^= data[i]; h = Math.imul(h, 16777619) >>> 0; } return h; };
  const out = {};
  const styles = C.HAIRSTYLES.map(h => h.id);
  styles.forEach((sid, gi) => {
    COLS_HAIR.forEach((hc) => {
      DIRS.forEach((d) => {
        const seed = SEED_BASE + gi * 13;
        const rr = noHat(C.normalize(C.randomRecipe(seed, { era: 'moderno' })));
        rr.hair.style = sid; rr.hair.color = hc; rr.hair.highlight = ''; rr.hair.neon = false;
        rr.face.fv = 2; C.faceV2(rr, seed, null);
        const rec = C.normalize(rr);
        const cv = I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H });
        out[sid + '|' + hc + '|' + d] = fnv(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data);
      });
    });
  });
  return out;
`;

export default async ({ page, base, ctx, outDir }) => {
  if (SNAPSHOT) {
    const body = readFileSync(SNAPSHOT, 'utf8');
    await ctx.route('**/js/characters/paint/hair.js', rt => rt.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, PAGE, 900000);
  if (SNAPSHOT) await ctx.unroute('**/js/characters/paint/hair.js');
  if (!r.ok) throw new Error(r.e);
  writeFileSync(`${outDir}/hashes-${TAG}.json`, JSON.stringify(r.r, null, 0));
  return { pass: Object.keys(r.r).length > 0, cells: Object.keys(r.r).length, snapshot: !!SNAPSHOT };
};
