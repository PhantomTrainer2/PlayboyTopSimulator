// Pacote W (V5, pedido 115): grades de quadros pintados dos monstros de terror (presets × vistas × animações).
// Variáveis: ANIMS (lista "idle:0,walk:4,run:3"), VIEWS (graus "0,-45,90,180"), IDS (presets; vazio = todos), H (altura do quadro).
// Saída: w_grid_<anim>.png em outDir — OLHE as imagens.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const anims = (process.env.ANIMS || 'idle:0,walk:5,run:3').split(',').map(s => { const [a, f] = s.split(':'); return [a, +f || 0]; });
  const views = (process.env.VIEWS || '0,-45,90,180').split(',').map(Number);
  const ids = (process.env.IDS || '').split(',').filter(Boolean);
  const H = +(process.env.H || 300);
  const out = { grids: [] };
  for (const [anim, frame] of anims) {
    const r = await mainEval(page, `
      const { paintFrame, prepare } = await import('/js/characters/painter.js');
      const { normalize } = await import('/js/characters/catalog.js');
      const { PRESETS, designToRecipe } = await import('/js/horror/spec.js');
      const { horrorAnimFor } = await import('/js/characters/horrorAnims.js');
      const ids = ${JSON.stringify(ids)};
      const list = PRESETS.filter(p => !ids.length || ids.includes(p.id));
      const views = ${JSON.stringify(views)};
      const H = ${H}, W = Math.round(H * 0.72);
      const c = document.createElement('canvas'); c.width = W * views.length; c.height = H * list.length;
      const g = c.getContext('2d'); g.fillStyle = '#3a3646'; g.fillRect(0, 0, c.width, c.height);
      const errs = []; const ms = [];
      list.forEach((p, row) => {
        const rec = normalize(designToRecipe(p.design));
        const P = prepare(rec);
        const an = horrorAnimFor(rec.horror, ${JSON.stringify(anim)});
        views.forEach((deg, col) => {
          const l = document.createElement('canvas'); l.width = W; l.height = H;
          const t0 = performance.now();
          try { paintFrame(l.getContext('2d'), P, { theta: deg * Math.PI / 180, anim: an, frame: ${frame}, W, H }); } catch (e) { errs.push(p.id + ' ' + deg + ': ' + (e.stack || e).toString().slice(0, 300)); }
          ms.push(performance.now() - t0);
          g.fillStyle = (row + col) % 2 ? '#2e2a38' : '#36323f'; g.fillRect(col * W, row * H, W, H);
          g.drawImage(l, col * W, row * H);
        });
        g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(p.name + ' — ' + an, 4, row * H + 13);
      });
      return { url: c.toDataURL('image/png'), errs, avgMs: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1), maxMs: +Math.max(...ms).toFixed(1) };
    `, 120000);
    if (!r.ok) { out.grids.push({ anim, error: r.e }); continue; }
    const file = `${outDir}/w_grid_${anim}_${frame}.png`;
    writeFileSync(file, Buffer.from(r.r.url.split(',')[1], 'base64'));
    out.grids.push({ anim, frame, file, errs: r.r.errs, avgMs: r.r.avgMs, maxMs: r.r.maxMs });
  }
  out.pass = out.grids.every(g => !g.error && !g.errs?.length);
  return out;
};
