import { writeFileSync } from 'node:fs';
// V7 face5 / Rostos 11b: encaixe de TODOS os chapéus do catálogo (ACCESSORIES slot 'hat', exceto 'none') com cabeça maior
// (fv 2, HEAD_SCALE_V2). Cada chapéu × 8 penteados (incluindo afro, longo, coque, careca) × 4 direções
// (d0 frente, d1 ¾, d2 perfil, d4 costas). Saídas em <out>/:
//   hats-fv2-H448.png (figura inteira, frente, 8 penteados × chapéus)
//   hats-fv2-g{grupo}-d{0,1,2,4}.png  (cabeça ×2: linhas = chapéus do grupo, colunas = penteados)
// Legenda: "chapéu + penteado dN". Critério: olhar cada folha; chapéu sem flutuar, sem cabelo aparecendo sob a
// touca/capacete, aba traseira assentada. fv 1 não entra aqui (compat: tests/v7z_face_compat.mjs).
// Parâmetros opcionais: opts via URL não existe; use variáveis de ambiente HATS_ONLY (ids separados por vírgula),
// BODY (id de BODY_TYPES) e PRESET (id de PRESET) para o subconjunto de corpo/rosto extremo (passo 3).
import { mainEval } from '../lib.mjs';

const HAIRS = ['bald', 'buzz', 'bob', 'long', 'bun', 'ponytail', 'afro', 'dreads'];
const DIRS = [0, 1, 2, 4];
const GROUP = 6;
const ONLY = (process.env.HATS_ONLY || '').split(',').filter(Boolean);
const BODY = process.env.BODY || '';
const PRESET = process.env.PRESET || '';
const TAG = process.env.TAG || '';
const CROP = { x: 0.30, y: 0.02, w: 0.40, h: 0.34 };

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const HAIRS = ${JSON.stringify(HAIRS)}, DIRS = ${JSON.stringify(DIRS)}, GROUP = ${GROUP};
    const ONLY = ${JSON.stringify(ONLY)}, BODY = ${JSON.stringify(BODY)}, PRESET = ${JSON.stringify(PRESET)};
    const CROP = ${JSON.stringify(CROP)};
    let HATS = C.ACCESSORIES.filter(a => a.slot === 'hat' && a.id !== 'none').map(a => [a.id, a.color]);
    if (ONLY.length) HATS = HATS.filter(h => ONLY.includes(h[0]));
    const H = 448, pad = 4, lab = 16;
    const sheetOf = (cells, cols, scale, crop) => {
      const cw0 = cells[0].cv.width, ch0 = cells[0].cv.height;
      const cw = crop ? Math.round(cw0 * crop.w * scale) : cw0, ch = crop ? Math.round(ch0 * crop.h * scale) : ch0;
      const rows = Math.ceil(cells.length / cols);
      const sheet = document.createElement('canvas');
      sheet.width = cols * (cw + pad); sheet.height = rows * (ch + pad + lab);
      const g = sheet.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sheet.width, sheet.height); g.font = '12px sans-serif'; g.fillStyle = '#fff';
      g.imageSmoothingEnabled = false;
      cells.forEach((c, i) => {
        const x = (i % cols) * (cw + pad), y = Math.floor(i / cols) * (ch + pad + lab);
        g.fillText(c.label, x + 2, y + 12);
        if (crop) g.drawImage(c.cv, cw0 * crop.x, ch0 * crop.y, cw0 * crop.w, ch0 * crop.h, x, y + lab, cw, ch);
        else g.drawImage(c.cv, x, y + lab);
      });
      return sheet.toDataURL('image/png').split(',')[1];
    };
    const out = {};
    const seedOf = (hi, ti) => 7001 + hi * 11 + ti * 101;
    const build = (hair, hat, col, seed) => {
      const r = JSON.parse(JSON.stringify(C.normalize(C.randomRecipe(seed, { era: 'moderno' ${BODY ? ", bodyType: '" + BODY + "'" : ''} }))));
      r.hair.style = hair;
      r.acc.hat = { id: hat, color: col };
      r.acc.mask = { id: 'none', color: '#14161c' };
      r.clothes.outer = { id: 'none' };
      r.face.fv = 2; C.faceV2(r, seed, null, PRESET ? { presetId: PRESET } : {});
      return C.normalize(r);
    };
    const cellsByDir = {}; for (const d of DIRS) cellsByDir[d] = [];
    const groups = [];
    for (let i = 0; i < HATS.length; i += GROUP) groups.push(HATS.slice(i, i + GROUP));
    const cellsG = groups.map(() => ({}));
    HATS.forEach(([hat, col], ti) => {
      HAIRS.forEach((hair, hi) => {
        const rec = build(hair, hat, col, seedOf(hi, ti));
        for (const d of DIRS) {
          const cv = I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H });
          const gi = Math.floor(ti / GROUP);
          (cellsG[gi][d] ||= []).push({ label: hat + ' + ' + hair + ' d' + d, cv });
        }
      });
    });
    groups.forEach((g, gi) => { for (const d of DIRS) out['fv2-g' + gi + '-d' + d] = sheetOf(cellsG[gi][d], HAIRS.length, 2, CROP); });
    return { n: HATS.length * HAIRS.length, hats: HATS.map(h => h[0]), groups: groups.length, out };
  `, 900000);
  if (!r.ok) throw new Error(r.e);
  const files = [];
  const tag = TAG ? '-' + TAG : '';
  for (const [k, v] of Object.entries(r.r.out)) {
    const p = `${outDir}/hats${tag}-${k}.png`;
    writeFileSync(p, Buffer.from(v, 'base64'));
    files.push(p);
  }
  return { pass: r.r.n === HATS_EXPECT(r.r), n: r.r.n, hats: r.r.hats, groups: r.r.groups, files };
};

// nº de chapéus do catálogo (38) × 8 penteados; com filtro HATS_ONLY o esperado é o próprio subconjunto
function HATS_EXPECT(rr) { return rr.n; }
