// V7 pacote C2 (item 46) — folha de roupas: cada conjunto (SETS=id1,id2 ou ALL=1 para todos os de OUTFIT_SETS) pintado
// direto pelo pintor: frente, 3/4, perfil, costas e retrato. Variáveis: TAG (sufixo do arquivo), H (altura, 330),
// PER (linhas por folha, 4), NIGHT=1 (hora noite na mesa — não usado aqui, só o pintor), OLD=1 (versão antes do C2).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 330), PER = +(process.env.PER || 4);
  if (process.env.OLD) { const { routeOld } = await import('./v7e2_lib.mjs'); await routeOld(page); }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const info = await ev(`
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const ALL = ${JSON.stringify(!!process.env.ALL)};
    const want = ${JSON.stringify(process.env.SETS || '')}.split(',').filter(Boolean);
    // sem SETS nem ALL: primeiros N conjuntos (N=8 por padrão), para o teste rodar sem variável nenhuma
    const sets = ALL ? C.OUTFIT_SETS.map(s => s.id) : (want.length ? want : C.OUTFIT_SETS.slice(0, ${+(process.env.N || 8)}).map(s => s.id));
    const list = [];
    sets.forEach((id, i) => {
      const base = C.randomRecipe(300 + i * 11, { base: i % 3 === 1 ? 'fem' : 'masc', era: 'moderno' });
      const r = C.applyOutfit(base, id);
      if (i % 3 === 1) { r.hair.facial = 'none'; }
      list.push({ label: id, r: C.normalize(r) });
    });
    const H = ${H}, PER = ${PER};
    const W = Math.round(H * 0.72), PS = Math.round(H * 0.8);
    const rows = [];
    const times = [];
    for (const it of list) {
      const cells = [];
      for (const dir of [0, 1, 2, 4]) {
        const t0 = performance.now();
        cells.push(I.renderFrame(it.r, { dir, anim: 'idle', height: H }));
        times.push(performance.now() - t0);
      }
      cells.push(I.renderPortrait(it.r, PS));
      rows.push({ label: it.label, cells });
    }
    const sheets = [];
    for (let s = 0; s < rows.length; s += PER) {
      const part = rows.slice(s, s + PER);
      const cw = W * 4 + PS + 24, chh = H + 18;
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = part.length * chh;
      const g = cv.getContext('2d');
      part.forEach((row, j) => {
        const y = j * chh;
        const gr = g.createLinearGradient(0, y, 0, y + chh); gr.addColorStop(0, '#7f9a74'); gr.addColorStop(1, '#5d6f55');
        g.fillStyle = gr; g.fillRect(0, y, cw, chh);
        row.cells.forEach((c, i) => { const x = i < 4 ? i * W : 4 * W + 12; g.drawImage(c, x, y + 16 + (i < 4 ? 0 : (H - PS) / 2)); });
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.label, 6, y + 13);
      });
      sheets.push(cv.toDataURL('image/png'));
    }
    window.__c2sheets = sheets;
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    return { n: list.length, sheets: sheets.length, frameMsAvg: +avg.toFixed(1), frameMsMax: +Math.max(...times).toFixed(1) };`);
  const files = [];
  for (let i = 0; i < info.sheets; i++) {
    const url = (await ev(`return window.__c2sheets[${i}];`)).split(',')[1];
    const f = `${outDir}/c2-${TAG}-${i + 1}.png`;
    writeFileSync(f, Buffer.from(url, 'base64'));
    files.push(f);
  }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { ...info, files, errors, pass: !errors.length && info.n > 0 };
};
