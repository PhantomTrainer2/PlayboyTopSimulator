// V7 pacote C1 (cabelo) — folha de cortes: cada corte do catálogo em frente (dir 0), 3/4 (dir 1), perfil (dir 2), costas (dir 4; DIR_THETA em frames.js) e retrato.
// Variáveis:
//   IDS=a,b,c   (cortes; padrão: todos do HAIRSTYLES)   COLOR=#hex (cor fixa, opcional)   BASE=masc|fem (padrão masc)
//   TAG=nome (sufixo dos arquivos)   H=altura do quadro (padrão 260)   PER=linhas por folha (padrão 6)
//   OLD=1 serve characters/** da cópia do início do pacote E2 (comparação na mesma rodada)
// Saída: out/<pasta>/c1-hairs-<TAG>-<n>.png e JSON com ms por quadro.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 260), PER = +(process.env.PER || 6);
  if (process.env.OLD) { const { routeOld } = await import('./v7e2_lib.mjs'); await routeOld(page); }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const info = await ev(`
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const ids = ${JSON.stringify(process.env.IDS || '')} ? ${JSON.stringify(process.env.IDS || '')}.split(',') : C.HAIRSTYLES.map(h => h.id);
    const BASE = ${JSON.stringify(process.env.BASE || 'masc')}, COLOR = ${JSON.stringify(process.env.COLOR || '')}, SALT = ${+(process.env.SALT || 0)};
    const rows = [];
    for (const id of ids) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      if (BASE === 'fem') { r.base = 'fem'; Object.assign(r.body, C.BASE_PRESETS.fem.body); Object.assign(r.face, C.BASE_PRESETS.fem.face); r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'blouse', color: '#c0352d' }; r.hair.facial = 'none'; }
      r.hair.style = id; if (COLOR) r.hair.color = COLOR; if (SALT) r.hair.salt = SALT;
      rows.push({ label: id, r: C.normalize(r) });
    }
    const W = Math.round(${H} * 0.72), PS = Math.round(${H} * 0.8);
    const sheets = [], times = [];
    for (let s = 0; s < rows.length; s += ${PER}) {
      const part = rows.slice(s, s + ${PER});
      const cw = W * 4 + PS + 24, chh = ${H} + 18;
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = part.length * chh;
      const g = cv.getContext('2d');
      part.forEach((row, j) => {
        const y = j * chh;
        const gr = g.createLinearGradient(0, y, 0, y + chh); gr.addColorStop(0, '#7f9a74'); gr.addColorStop(1, '#5d6f55');
        g.fillStyle = gr; g.fillRect(0, y, cw, chh);
        [0, 1, 2, 4].forEach((dir, i) => {
          const t0 = performance.now();
          const c = I.renderFrame(row.r, { dir, anim: 'idle', height: ${H} });
          times.push(performance.now() - t0);
          g.drawImage(c, i * W, y + 16);
        });
        const t1 = performance.now();
        g.drawImage(I.renderPortrait(row.r, PS), 4 * W + 12, y + 16 + (${H} - PS) / 2);
        times.push(performance.now() - t1);
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.label, 6, y + 13);
      });
      sheets.push(cv.toDataURL('image/png'));
    }
    window.__c1sheets = sheets;
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    return { n: rows.length, sheets: sheets.length, frameMsAvg: +avg.toFixed(1), frameMsMax: +Math.max(...times).toFixed(1) };`);
  const files = [];
  for (let i = 0; i < info.sheets; i++) {
    const url = (await ev(`return window.__c1sheets[${i}];`)).split(',')[1];
    const f = `${outDir}/c1-hairs-${TAG}-${i + 1}.png`;
    writeFileSync(f, Buffer.from(url, 'base64'));
    files.push(f);
  }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { ...info, files, errors, pass: !errors.length && info.n > 0 };
};
