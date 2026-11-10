// V5 pacote X — interface da prancheta com o mouse/teclado: selecionar zona e trocar o tipo pelo painel, arrastar um
// ponto, R gira, Del apaga, borracha arrastando por cima de uma estrada, cômodo arrastado move a construção na grade,
// cômodo por cima de outro é recusado, Esc cancela o polígono, roda = zoom, botão do meio = arrastar a vista,
// atalhos não vazam para a mesa (F4 não liga o modo criativo). Print: x_ui_select.png.
import { mainEval, joinAsGM } from '../lib.mjs';
import { sampleDrawing } from './v5x_node.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { steps: {} };
  const ok = (k, v, info) => { out.steps[k] = v ? true : (info ?? false); return v; };
  await joinAsGM(page, base);
  await mainEval(page, `for (let i = 0; i < 100 && !window.vtt.mapDraw; i++) await new Promise(r => setTimeout(r, 100)); await window.vtt.mapDraw.open({}); return 1;`);
  await page.waitForSelector('.md-overlay canvas', { timeout: 20000 });
  await mainEval(page, `window.vtt.mapDraw.api().setDrawing(${JSON.stringify(sampleDrawing('medieval', 2))}); return 1;`);
  await page.waitForTimeout(300);
  const view = async () => (await mainEval(page, `const s = window.vtt.mapDraw.api().state(); const r = document.querySelector('.md-wrap canvas').getBoundingClientRect(); return { ...s.view, left: r.left, top: r.top, w: r.width, h: r.height };`)).r;
  let V = await view();
  const P = (x, z) => ({ x: V.left + (x - V.cx) * V.k + V.w / 2, y: V.top + (z - V.cz) * V.k + V.h / 2 });
  const S = async () => (await mainEval(page, 'return window.vtt.mapDraw.api().state()')).r;
  const m = page.mouse;
  // selecionar a praça (zona) e trocar para floresta pelo painel
  await page.click('[data-tool=select]');
  { const p = P(2, 16); await m.click(p.x, p.y); }
  await page.waitForTimeout(150);
  let s = await S();
  ok('seleciona_zona', s.sel?.kind === 'zones' && s.d.zones.find(z => z.id === s.sel.id)?.type === 'plaza', s.sel);
  await page.screenshot({ path: `${outDir}/x_ui_select.png` });
  await page.selectOption('.md-side h4 + .md-grid select', 'forest');
  s = await S();
  ok('troca_tipo', s.d.zones.find(z => z.id === s.sel?.id)?.type === 'forest');
  // arrastar a fogueira 6 m para a direita, R gira 45°, Del apaga
  { const a = P(-14, 40), b = P(-8, 40); await m.move(a.x, a.y); await m.down(); await m.move(b.x, b.y, { steps: 6 }); await m.up(); }
  s = await S();
  const fire = s.d.points.find(p => p.type === 'campfire');
  ok('arrasta_ponto', fire && Math.abs(fire.x + 8) < 0.6 && Math.abs(fire.z - 40) < 0.6, fire);
  await page.keyboard.press('r');
  s = await S();
  ok('gira_ponto', s.d.points.find(p => p.type === 'campfire')?.rot === 45);
  await page.keyboard.press('Delete');
  s = await S();
  ok('apaga_del', !s.d.points.some(p => p.type === 'campfire'));
  // construção: arrastar um cômodo move a construção inteira na grade de 0,75 m
  const b0 = s.d.buildings[0].rooms.map(r => [r.x0, r.z0]);
  { const a = P(43, 23), b = P(43, 23 - 3.1); await m.move(a.x, a.y); await m.down(); await m.move(b.x, b.y, { steps: 6 }); await m.up(); }
  s = await S();
  const b1 = s.d.buildings[0].rooms.map(r => [r.x0, r.z0]);
  const dz = b1[0][1] - b0[0][1];
  ok('move_construcao', b1.every((p, i) => Math.abs(p[0] - b0[i][0]) < 0.01 && Math.abs(p[1] - b0[i][1] - dz) < 0.01) && Math.abs(dz + 3) < 0.01, { b0, b1 });
  // cômodo por cima de outro: recusado
  await page.click('[data-tool=room]');
  const nb = s.d.buildings.reduce((a, b) => a + b.rooms.length, 0);
  { const a = P(42, 18), b = P(46, 22); await m.move(a.x, a.y); await m.down(); await m.move(b.x, b.y, { steps: 5 }); await m.up(); }
  s = await S();
  ok('recusa_sobreposto', s.d.buildings.reduce((a, b) => a + b.rooms.length, 0) === nb);
  // borracha: arrastar atravessando a estrada apaga a estrada
  await page.click('[data-tool=erase]');
  const roads0 = s.d.roads.length;
  { const a = P(-40, -25), b = P(-40, 0); await m.move(a.x, a.y); await m.down(); await m.move(b.x, b.y, { steps: 10 }); await m.up(); }
  s = await S();
  ok('borracha', s.d.roads.length === roads0 - 1, { roads0, now: s.d.roads.length });
  await page.keyboard.press('Control+z');
  s = await S();
  ok('desfaz_borracha', s.d.roads.length === roads0);
  // polígono: Esc cancela
  await page.click('[data-tool=zone]'); await page.selectOption('[data-opt=zoneShape]', 'poly');
  const nz = s.d.zones.length;
  for (const p of [[-50, -50], [-40, -52], [-38, -40]]) { const q = P(...p); await m.click(q.x, q.y); }
  await page.keyboard.press('Escape');
  s = await S();
  ok('esc_cancela', s.d.zones.length === nz && !s.draft);
  // zoom (roda) e arrastar a vista (botão do meio)
  const k0 = s.view.k;
  { const c = P(0, 0); await m.move(c.x, c.y); await m.wheel(0, -400); }
  await page.waitForTimeout(150);
  s = await S();
  const k1 = s.view.k;
  { const c = P(0, 0); await m.move(c.x, c.y); await m.down({ button: 'middle' }); await m.move(c.x + 120, c.y + 40, { steps: 5 }); await m.up({ button: 'middle' }); }
  s = await S();
  ok('zoom_pan', k1 > k0 * 1.3 && Math.abs(s.view.cx - V.cx) > 3, { k0, k1, cx: s.view.cx });
  // atalhos não vazam para a mesa
  await page.keyboard.press('F4');
  await page.waitForTimeout(300);
  const creative = (await mainEval(page, 'return !!window.vtt.creative?.active || window.vtt.interaction.tool === "creative"')).r;
  ok('atalho_nao_vaza', creative === false, creative);
  await page.click('[data-act=close]');
  out.errors = msgs.filter(t => /pageerror|\[error\]/i.test(t)).slice(0, 20);
  out.pass = Object.values(out.steps).every(v => v === true) && !out.errors.length;
  return out;
};
