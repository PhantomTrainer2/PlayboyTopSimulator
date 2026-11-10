// V7 pacote C3 (item 46, bloco 3) — folha de armas longas na pose de ataque, parado, andando e nas costas.
// Sem mesa: pinta direto com characters/index.js. Saída: <out>/c3-weap-<TAG>.png e JSON com pass.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 300);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const W = ${H} * 0.72, H = ${H};
    const weps = ['naginata', 'spear', 'staff', 'halberd', 'longbow'];
    const poses = [['idle', 0, 0, 'hand'], ['attack_slash', 0, 0, 'hand'], ['attack_thrust', 1, 0, 'hand'], ['attack_overhead', 0, 0, 'hand'], ['walk', 0, 3, 'hand'], ['idle', 0, 0, 'back']];
    const rows = [];
    for (const w of weps) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      r.weapons = [{ type: w, color: '#c9ced6', mount: 'hand' }];
      const cells = poses.map(([anim, dir, frame, m]) => {
        const rr = JSON.parse(JSON.stringify(r)); rr.weapons[0].mount = m;
        return I.renderFrame(rr, { dir, anim, frame, height: H });
      });
      rows.push({ w, cells });
    }
    const cw = W * poses.length, chh = H + 18;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = rows.length * chh;
    const g = cv.getContext('2d');
    rows.forEach((row, j) => {
      const y = j * chh; g.fillStyle = '#5d6f55'; g.fillRect(0, y, cw, chh);
      row.cells.forEach((c, i) => g.drawImage(c, i * W, y + 16));
      g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.w + ' | ataque: parado, slash, thrust, overhead, andar, costas', 6, y + 12);
    });
    window.__c3 = cv.toDataURL('image/png');
    return { ok: true, w: cv.width, h: cv.height };`);
  if (!r.ok) throw new Error(r.e);
  const url = (await mainEval(page, 'return window.__c3;')).r.split(',')[1];
  const f = `${outDir}/c3-weap-${TAG}.png`;
  writeFileSync(f, Buffer.from(url, 'base64'));
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { file: f, errors, pass: !errors.length };
};
