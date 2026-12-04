// V8 P-WAR (4.2) — folhas de contato das 5 facções: cada papel × 8 direções (parado), as 5 Ordens da Vanguarda e as criaturas.
// Pinta direto com characters/index.js (sem sala). H=<altura do quadro> ONLY=<facção> (opcional). Saída: <out>/pw-<facção>.png
// pass = sem erro de página, todas as folhas pintadas e os pintores sem exceção. Veja as imagens (show.py não mostra imagem).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const H = +(process.env.H || 300), only = process.env.ONLY || '';
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const I = await import('/js/characters/index.js');
    const FR = await import('/js/characters/warFactionRecipe.js');
    const WC = await import('/js/build/warCreatures.js');
    const WF = await import('/js/characters/warFactions.js');
    const H = ${H}, W = Math.round(H * 0.72), only = ${JSON.stringify(only)};
    const sheets = {}, errs = [];
    const mk = (title, rows) => {
      const cw = W * 8, chh = H + 18, cv = document.createElement('canvas'); cv.width = cw; cv.height = rows.length * chh;
      const g = cv.getContext('2d');
      rows.forEach((row, j) => {
        const y = j * chh; g.fillStyle = '#4a4640'; g.fillRect(0, y, cw, chh);
        for (let d = 0; d < 8; d++) { try { g.drawImage(I.renderFrame(row.rec, { dir: d, anim: 'idle', frame: 0, height: H }), d * W, y + 16); } catch (e) { errs.push(row.label + ' dir' + d + ': ' + e.message); } }
        g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(title + ' | ' + row.label + (row.rec.body ? ' | ' + row.rec.body.height + ' m' : ''), 6, y + 12);
      });
      return cv.toDataURL('image/png');
    };
    const out = {};
    for (const F of WF.WAR_FACTIONS) {
      if (only && only !== F.id) continue;
      let rows = [];
      if (F.kind === 'humanoid') {
        const orders = F.id === 'vanguarda' ? [WF.VG_ORDERS[0].id] : [null];
        for (const role of F.roles) for (const o of orders) rows.push({ label: role, rec: FR.factionUnitRecipe(F.id, role, { order: o, k: 0, seed: 9100 }) });
        if (F.id === 'vanguarda') for (const o of WF.VG_ORDERS.slice(1)) rows.push({ label: 'assalto ' + o.id, rec: FR.factionUnitRecipe('vanguarda', 'assalto', { order: o.id, k: 0, seed: 9100 }) });
        rows.push({ label: 'variação k=1 fem', rec: FR.factionUnitRecipe(F.id, F.roles[0], { order: F.id === 'vanguarda' ? WF.VG_ORDERS[2].id : null, k: 1, fem: true, seed: 9100 }) });
      } else {
        for (const p of WC.FACTION_CREATURE_PRESETS.filter(p => p.faction === F.id)) for (const k of [0, 1]) rows.push({ label: p.id + ' k' + k, rec: WC.factionCreatureRecipe({ ...p.design, skin: p.skins[k] || p.design.skin, glow: p.glows[k] || p.design.glow, core: p.design.core ? (p.glows[k] || p.design.core) : '' }) });
      }
      const t0 = performance.now();
      out[F.id] = mk(F.label, rows); sheets[F.id] = { rows: rows.length, ms: Math.round(performance.now() - t0) };
    }
    window.__pw = out;
    return { ok: true, sheets, errs, programs: null };`, 240000);
  if (!r.ok) throw new Error(r.e);
  const urls = (await mainEval(page, 'return window.__pw;')).r;
  const files = [];
  for (const [id, u] of Object.entries(urls)) { const f = `${outDir}/pw-${id}.png`; writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); files.push(f); }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { files, sheets: r.r.sheets, painterErrors: r.r.errs.slice(0, 10), errors, pass: !errors.length && !r.r.errs.length };
};
