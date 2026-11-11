// V7 pacote Z (item 45) — folha dos personagens de guerra (papéis do campo de guerra) em estilo toon (padrão do E2):
// frente, 3/4 e costas, parado e em guarda, e a arma de cada papel. Pinta direto com characters/index.js.
// Saída: <out>/z-chars-<TAG>.png (+ z-chars-<TAG>-cost.txt com ms de pintura por quadro, média de 3 rodadas).
// H=<altura do quadro> TAG=<rótulo>. pass = sem erro de página e todos os papéis pintados.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 300);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const I = await import('/js/characters/index.js');
    const W = ${H} * 0.72, H = ${H};
    const TW = await import('/js/build/themeWar.js');
    const roles = ['soldier', 'sergeant', 'sniper', 'heavy', 'medic', 'officer', 'beast'];
    const poses = [['idle', 0, 0], ['idle', 1, 0], ['idle', 4, 0], ['walk', 0, 3]];
    const rows = [];
    for (const role of roles) {
      const rec = TW.warRoleRecipe(role, false, 0);
      const cells = poses.map(([anim, dir, frame]) => I.renderFrame(rec, { dir, anim, frame, height: H }));
      rows.push({ role, cells });
    }
    const cw = W * poses.length, chh = H + 18;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = rows.length * chh;
    const g = cv.getContext('2d');
    rows.forEach((row, j) => {
      const y = j * chh; g.fillStyle = '#4a4640'; g.fillRect(0, y, cw, chh);
      row.cells.forEach((c, i) => g.drawImage(c, i * W, y + 16));
      g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.role + ' | frente, 3/4, costas, andar', 6, y + 12);
    });
    // custo de pintura: 3 rodadas de 1 quadro frente (448 px) e 1 de cada papel
    const cost = [];
    for (let k = 0; k < 3; k++) { const t0 = performance.now(); I.renderFrame(TW.warRoleRecipe('sergeant', false, 0), { dir: 0, anim: 'idle', frame: 0, height: 448 }); cost.push(performance.now() - t0); }
    const per = {};
    for (const role of roles) { const t0 = performance.now(); I.renderFrame(TW.warRoleRecipe(role, false, 1), { dir: 0, anim: 'idle', frame: 0, height: 448 }); per[role] = +(performance.now() - t0).toFixed(1); }
    // referência E2 (roupa moderna comum, mesma rodada): 3 quadros de 448 px
    const C = await import('/js/characters/catalog.js');
    const e2 = [];
    for (let k = 0; k < 3; k++) { const rr = C.randomRecipe(4242 + k, { era: 'moderno' }); const t0 = performance.now(); I.renderFrame(rr, { dir: 0, anim: 'idle', frame: 0, height: 448 }); e2.push(performance.now() - t0); }
    window.__zc = cv.toDataURL('image/png');
    return { ok: true, w: cv.width, h: cv.height, cost448: cost.map(v => +v.toFixed(1)), e2_448: e2.map(v => +v.toFixed(1)), per };`, 120000);
  if (!r.ok) throw new Error(r.e);
  const url = (await mainEval(page, 'return window.__zc;')).r.split(',')[1];
  const f = `${outDir}/z-chars-${TAG}.png`;
  writeFileSync(f, Buffer.from(url, 'base64'));
  writeFileSync(`${outDir}/z-chars-${TAG}-cost.txt`, JSON.stringify(r.r, null, 1));
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { file: f, cost: r.r, errors, pass: !errors.length };
};
