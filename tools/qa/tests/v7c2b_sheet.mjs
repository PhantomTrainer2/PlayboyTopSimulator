// V7 pacote C2b (item 46) — folha de acessórios e de estampas escolhidas no criador.
// ACC=slot:id,slot:id… cada figura usa um acessório (ex.: hat:panama,bag:shoulder); PAT=id,id… cada figura usa uma
// estampa escolhida (ex.: check,tiedye) na parte de cima. Mesmo molde de folha do v7c2_sheet (4 vistas + retrato).
// Variáveis: TAG (sufixo do arquivo), H (altura, 330), PER (linhas por folha, 4).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 330), PER = +(process.env.PER || 4);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const info = await ev(`
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    // sem ACC nem PAT: um chapéu e uma bolsa reais do catálogo + uma estampa (padrão da folha)
    const noneGiven = ${JSON.stringify(!process.env.ACC && !process.env.PAT)};
    const accs = (noneGiven ? ['hat:cap', 'bag:shoulder'] : ${JSON.stringify(process.env.ACC || '')}.split(',')).filter(Boolean);
    const pats = (noneGiven ? ['check'] : ${JSON.stringify(process.env.PAT || '')}.split(',')).filter(Boolean);
    const list = [];
    if (accs.length) accs.forEach((a, i) => {
      const [slot, id] = a.split(':');
      const r = C.applyOutfit(C.randomRecipe(500 + i * 13, { base: i % 2 ? 'fem' : 'masc', era: 'moderno' }), 'casual');
      r.acc[slot] = { id, color: C.accById(slot, id)?.color || '#1e1f24' };
      list.push({ label: a, r: C.normalize(r) });
    });
    if (pats.length) pats.forEach((p, i) => {
      const r = C.applyOutfit(C.randomRecipe(700 + i * 17, { base: 'masc', era: 'moderno' }), 'casual');
      r.clothes.top = { id: 'shirt', color: '#f1efe9', pat: p, color2: '#1e3a5f' };
      list.push({ label: 'pat:' + p, r: C.normalize(r) });
    });
    const H = ${H}, PER = ${PER};
    const W = Math.round(H * 0.72), PS = Math.round(H * 0.8);
    const rows = [];
    for (const it of list) {
      const cells = [];
      for (const dir of [0, 1, 2, 4]) cells.push(I.renderFrame(it.r, { dir, anim: 'idle', height: H }));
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
    window.__c2bsheets = sheets;
    return { n: list.length, sheets: sheets.length };`);
  const files = [];
  for (let i = 0; i < info.sheets; i++) {
    const url = (await ev(`return window.__c2bsheets[${i}];`)).split(',')[1];
    const f = `${outDir}/c2b-${TAG}-${i + 1}.png`;
    writeFileSync(f, Buffer.from(url, 'base64'));
    files.push(f);
  }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { ...info, files, errors, pass: !errors.length && info.n > 0 };
};
