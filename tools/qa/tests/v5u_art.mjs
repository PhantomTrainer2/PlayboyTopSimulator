// Pacote U: pinta TODOS os monstros do bestiário (arte dos billboards) numa grade PNG para olhar.
import { writeFileSync } from 'node:fs';
import { joinGMdnd, mainEval } from './v5u_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinGMdnd(page, base);
  const r = await mainEval(page, `
    const { MONSTERS } = await import('/js/dnd/monsters.js');
    const { paintMonster, artAspect } = await import('/js/dnd/monsterArt.js');
    const H = 220, cols = 9, cellW = 300;
    const rows = Math.ceil(MONSTERS.length / cols);
    const c = document.createElement('canvas'); c.width = cellW * cols; c.height = (H + 20) * rows;
    const g = c.getContext('2d'); g.fillStyle = '#5a6a5a'; g.fillRect(0, 0, c.width, c.height);
    const times = {};
    MONSTERS.forEach((m, i) => {
      const W = Math.round(H * artAspect(m));
      const l = document.createElement('canvas'); l.width = W; l.height = H;
      const t0 = performance.now();
      paintMonster(l.getContext('2d'), m, W, H);
      times[m.id] = Math.round(performance.now() - t0);
      const x = (i % cols) * cellW, y = Math.floor(i / cols) * (H + 20);
      g.drawImage(l, x + (cellW - Math.min(cellW, W)) / 2, y + 18, Math.min(cellW, W), Math.min(cellW, W) / W * H);
      g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(m.name.slice(0, 40), x + 4, y + 13);
    });
    return { url: c.toDataURL('image/png'), times };
  `, 180000);
  if (!r.ok) return { pass: false, err: r.e };
  writeFileSync(outDir + '/bestiary.png', Buffer.from(r.r.url.split(',')[1], 'base64'));
  const errors = msgs.filter(m => /error|warn/i.test(m)).slice(0, 10);
  return { pass: !errors.length, errors, times: r.r.times };
};
