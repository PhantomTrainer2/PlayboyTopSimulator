// V8 W2 pacote H (item 45) — personagens de guerra genérica: 6 ordens × 4 papéis base, 6 variantes de armadura,
// 5 criaturas alienígenas (monstros de terror) e as 5 armas novas. Pinta direto com characters/index.js (mesmo caminho do
// v7z_war_chars). Saída: <out>/v8w2-units-<TAG>.png (folha) + ...-cost.txt (ms por quadro).
// H=<altura do quadro> TAG=<rótulo>. pass = sem erro de página, todas as células pintadas (pixels não transparentes),
// fichas de todas as criaturas com ataques, e token de cada criatura criado.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'x', H = +(process.env.H || 240);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const I = await import('/js/characters/index.js');
    const TW = await import('/js/build/themeWar.js');
    const O = await import('/js/characters/warOrders.js');
    const WC = await import('/js/build/warCreatures.js');
    const C = await import('/js/characters/catalog.js');
    const W = Math.round(${H} * 0.72), H = ${H};
    const rows = [];
    const roles = ['soldier', 'sergeant', 'heavy', 'officer'];
    const cell = (rec) => I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H });
    // 1) ordens: uma linha por ordem, colunas = papéis base
    for (const o of O.WAR_ORDERS) rows.push({ label: o.label, cells: roles.map(r => cell(TW.warRoleRecipe(r, false, 0, o.id))) });
    // 2) variantes de armadura (paleta neutra), uma linha com 6 colunas
    const vars = Object.keys(O.ROLE_KIT).length ? Object.keys(O.VARIANT_KIT) : [];
    rows.push({ label: 'variantes: ' + vars.join(', '), cells: vars.map(v => cell(C.applyOutfit(TW.warRoleRecipe('soldier', false, 0), 'war_var_' + v, { extras: true }))) });
    // 3) criaturas alienígenas (receita do monstro de terror com luz fria)
    const creatures = WC.WAR_CREATURE_PRESETS.map(p => p.id);
    rows.push({ label: 'criaturas', cells: creatures.map(id => cell(WC.warCreatureRecipe(WC.warCreaturePreset(id).design))) });
    // 4) armas novas: soldado com cada arma (encaixe das costas ou do quadril)
    const weapons = ['fuzil_projeteis', 'plasma_pesado', 'lanca_chamas', 'rifle_longo', 'lanca_energia'];
    rows.push({ label: 'armas', cells: weapons.map(w => { const rec = JSON.parse(JSON.stringify(TW.warRoleRecipe('soldier', false, 0))); const mount = w === 'lanca_energia' ? 'back' : 'back'; rec.weapons = [{ type: w, mount, color: w === 'lanca_energia' ? '#7fd0ff' : '#c9ced6' }]; return cell(rec); }) });
    // pintura: pixels não transparentes por célula (tem que haver figura em cada uma)
    const maxCols = Math.max(...rows.map(r => r.cells.length));
    const cw = W * maxCols, chh = H + 18;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = rows.length * chh;
    const g = cv.getContext('2d');
    const filled = [];
    const t0 = performance.now();
    rows.forEach((row, j) => {
      const y = j * chh; g.fillStyle = '#4a4640'; g.fillRect(0, y, cw, chh);
      row.cells.forEach((c, i) => {
        g.drawImage(c, i * W, y + 16, W, H);
        const d = g.getImageData(i * W, y + 16, W, H).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 8) n++;
        filled.push({ row: row.label, col: i, px: n });
      });
      g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.fillText(row.label, 6, y + 12);
    });
    const paintMs = Math.round(performance.now() - t0);
    // fichas e tokens das criaturas
    const sheets = creatures.map(id => { const s = WC.warCreatureSheet(id); const tok = WC.warCreatureToken(id, { x: 0, z: 0 }); return { id, nd: s.nd, hp: s.hp, size: s.size, attacks: s.attacks.length, traits: s.traits.length, actions: s.actions.length, kind: tok.kind, name: tok.name, disposition: tok.disposition, tokSize: tok.size }; });
    window.__v8u = cv.toDataURL('image/png');
    return { ok: true, rows: rows.length, cols: maxCols, paintMs, filled, sheets, orders: O.WAR_ORDERS.length, sets: O.WAR_ORDER_SETS.length, outfitSets: C.OUTFIT_SETS.filter(s => s.id.startsWith('war_')).length };`, 180000);
  if (!r.ok) throw new Error(r.e);
  const url = (await mainEval(page, 'return window.__v8u;')).r.split(',')[1];
  const f = `${outDir}/v8w2-units-${TAG}.png`;
  writeFileSync(f, Buffer.from(url, 'base64'));
  const blank = r.r.filled.filter(c => c.px < 200);
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  const sheetsOk = r.r.sheets.every(s => s.attacks > 0 && s.kind === 'token' && s.nd > 0);
  return { file: f, orders: r.r.orders, sets: r.r.sets, outfitSets: r.r.outfitSets, rows: r.r.rows, cols: r.r.cols, paintMs: r.r.paintMs, blank, sheets: r.r.sheets, errors, pass: !errors.length && !blank.length && sheetsOk };
};
