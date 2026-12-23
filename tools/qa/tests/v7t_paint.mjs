// V7 pacote T — grade dos quadros pintados das animações novas (hn_*, hs_*, hc_*) num NPC comum e num monstro.
// ANIMS = lista (vazio = todas as novas), VIEWS (graus), FR = quadros por animação (3). Saída: t_grid_<n>.png — OLHE.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const views = (process.env.VIEWS || '0,-60,90').split(',').map(Number);
  const FR = +(process.env.FR || 3);
  const H = +(process.env.H || 220);
  const out = { grids: [] };
  const r = await mainEval(page, `
    const { paintFrame, prepare } = await import('/js/characters/painter.js');
    const { normalize, randomRecipe } = await import('/js/characters/catalog.js');
    const { ANIMS, ANIM_NAMES } = await import('/js/characters/anims.js');
    const want = ${JSON.stringify((process.env.ANIMS || '').split(',').filter(Boolean))};
    const names = want.length ? want : ANIM_NAMES.filter(n => /^h[nsc]_/.test(n));
    const rec = normalize({ ...randomRecipe(12345, { era: 'moderno', base: 'masc' }), weapons: ${process.env.HELD ? '[]' : "[{ type: 'knife', mount: 'hand' }]"} });
    const P = prepare(rec);
    const views = ${JSON.stringify(views)}, FR = ${FR};
    const H = ${H}, W = Math.round(H * 0.72);
    const cols = views.length * FR;
    const per = 8; const pages = [];
    for (let p0 = 0; p0 < names.length; p0 += per) {
      const list = names.slice(p0, p0 + per);
      const c = document.createElement('canvas'); c.width = W * cols; c.height = H * list.length;
      const g = c.getContext('2d'); g.fillStyle = '#3a3646'; g.fillRect(0, 0, c.width, c.height);
      list.forEach((an, row) => {
        const d = ANIMS[an];
        for (let f = 0; f < FR; f++) {
          const frame = Math.floor(f * d.frames / FR);
          views.forEach((deg, vi) => {
            const col = f * views.length + vi;
            const l = document.createElement('canvas'); l.width = W; l.height = H;
            paintFrame(l.getContext('2d'), P, { theta: deg * Math.PI / 180, anim: an, frame, W, H, armed: /stab/.test(an) ? 'blade' : null, held: ${JSON.stringify(process.env.HELD || '')} });
            g.fillStyle = (row + col) % 2 ? '#2e2a38' : '#36323f'; g.fillRect(col * W, row * H, W, H);
            g.drawImage(l, col * W, row * H);
          });
        }
        g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(an, 4, row * H + 14);
      });
      pages.push(c.toDataURL('image/png'));
    }
    return pages;
  `, 180000);
  if (!r.ok) { out.error = r.e; out.pass = false; return out; }
  r.r.forEach((u, i) => { const f = `${outDir}/t_grid_${i}.png`; writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); out.grids.push(f); });
  out.pass = true;
  return out;
};
