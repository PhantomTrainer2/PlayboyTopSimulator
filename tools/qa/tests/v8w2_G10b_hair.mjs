import { writeFileSync } from 'node:fs';
// V8 G10b: copia de v7face11_hair forçando fv 3 (e chapeu opcional).
// V7 face11 (Rostos 11c): folha de TODOS os estilos de cabelo do catálogo (HAIRSTYLES) × 6 cores × 4 vistas
// (d0 frente, d1 ¾, d2 perfil, d4 costas), em fv 3 (cabeca anime G10b; env HAT=id opcional com chapeu), sem chapéu/máscara/capa, cabeça ×2.
// Cada folha tem STYLES_PER_SHEET estilos (cada estilo = 1 bloco de 6 linhas × 4 colunas).
// Saídas: <out>/hair11-<TAG>-s<k>.png e <out>/hair11-<TAG>-index.json (ordem dos estilos por folha).
// Env: TAG=antes|depois (padrão x), H=448, SPS=4 (estilos por folha), ONLY=id1,id2 (subconjunto), SEED_BASE=8100.
// node run.mjs http://localhost:3506 tests/v7face11_hair.mjs out/v7face11
import { mainEval } from '../lib.mjs';

const TAG = process.env.TAG || 'x';
const H = +(process.env.H || 448);
const SPS = +(process.env.SPS || 4);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const SEED_BASE = +(process.env.SEED_BASE || 8100);
const HAT = process.env.HAT || '';
const COLS_HAIR = ['#0f0c0b', '#6e4a2a', '#c79e5f', '#efe0b8', '#c2521f', '#2b47a6'];
const DIRS = [0, 1, 2, 4];
const DIR_LABEL = { 0: 'frente', 1: '3/4', 2: 'perfil', 4: 'costas' };

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const H = ${H}, SPS = ${SPS}, ONLY = ${JSON.stringify(ONLY)}, SEED_BASE = ${SEED_BASE}, DIRS = ${JSON.stringify(DIRS)}, DIR_LABEL = ${JSON.stringify(DIR_LABEL)}, COLS_HAIR = ${JSON.stringify(COLS_HAIR)};
    const TAG = ${JSON.stringify(TAG)}; const HAT_OBJ = ${JSON.stringify(HAT ? { id: HAT, color: '#2e3038' } : { id: 'none', color: '#1e1f24' })};
    const styles = C.HAIRSTYLES.map(h => h.id).filter(id => !ONLY || ONLY.includes(id));
    const noHat = r => { r.weapons = []; r.acc.hat = HAT_OBJ; r.acc.mask = { id: 'none', color: '#14161c' }; r.acc.glasses = { id: 'none', color: '#14161c' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; return r; };
    const crop = (cv) => { // cabeça: terço de cima do boneco (mesma moldura de v7z_face_grid), ×2
      const w = cv.width, h = cv.height;
      const x0 = Math.round(w * 0.28), x1 = Math.round(w * 0.72), y0 = Math.round(h * 0.02), y1 = Math.round(h * 0.38);
      const c = document.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
      c.getContext('2d').drawImage(cv, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
      return c;
    };
    const Z = 2, pad = 4, lab = 16;
    const sheets = [];
    const index = [];
    for (let s0 = 0; s0 < styles.length; s0 += SPS) {
      const group = styles.slice(s0, s0 + SPS);
      // células: cada estilo ocupa 6 linhas (cores) × 4 colunas (vistas)
      const cells = []; // {row, col, cv}
      group.forEach((sid, gi) => {
        COLS_HAIR.forEach((hc, ci) => {
          DIRS.forEach((d, di) => {
            const seed = SEED_BASE + (s0 + gi) * 13;
            const rr = noHat(C.normalize(C.randomRecipe(seed, { era: 'moderno' })));
            rr.hair.style = sid; rr.hair.color = hc; rr.hair.highlight = ''; rr.hair.neon = false;
            C.faceV2(rr, seed, null); rr.face.fv = 3; // faceV2 grava fv 2: o fv 3 tem que vir depois (w3)
            // o rosto e o corpo são iguais em todas as células de um mesmo estilo (só a cor muda)
            const rec = C.normalize(rr);
            const cv = I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H });
            cells.push({ col: gi * 4 + di, row: ci, cv, label: sid + ' ' + DIR_LABEL[d] });
          });
        });
      });
      const cw = Math.round(cells[0].cv.width * 0.44 * Z), ch = Math.round(cells[0].cv.height * 0.36 * Z);
      const COLS = SPS * 4;
      const sheet = document.createElement('canvas');
      sheet.width = COLS * (cw + pad); sheet.height = 6 * (ch + pad + lab);
      const g = sheet.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sheet.width, sheet.height); g.font = '12px sans-serif'; g.fillStyle = '#fff';
      g.imageSmoothingEnabled = true;
      for (const c of cells) {
        const x = c.col * (cw + pad), y = c.row * (ch + pad + lab);
        g.fillText(c.label + ' ' + COLS_HAIR[c.row], x + 2, y + 12);
        const k = crop(c.cv);
        g.drawImage(k, x, y + lab, cw, ch);
      }
      sheets.push(sheet.toDataURL('image/png').split(',')[1]);
      index.push(group);
    }
    return { sheets, index, n: styles.length };
  `, 900000);
  if (!r.ok) throw new Error(r.e);
  const files = [];
  r.r.sheets.forEach((v, k) => {
    const p = `${outDir}/hair11-${TAG}-s${k}.png`;
    writeFileSync(p, Buffer.from(v, 'base64'));
    files.push(p);
  });
  writeFileSync(`${outDir}/hair11-${TAG}-index.json`, JSON.stringify(r.r.index, null, 1));
  return { pass: r.r.n > 0, n: r.r.n, sheets: r.r.sheets.length, files };
};
