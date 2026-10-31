// Pacote U (V5): ajudantes dos testes de raças, equipamento e monstros de D&D.
export { mainEval, joinAsPlayer } from '../lib.mjs';

/** Cria uma mesa D&D 5e e entra como mestre. Devolve o id. */
export async function joinGMdnd(page, base, name = 'Mestre U') {
  const r = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Teste U', gmPassword: 'gm123', system: 'dnd5e' }) });
  const { id } = await r.json();
  await page.goto(base + '/?room=' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 15000 });
  await page.fill('.join-form input[type=text]', name);
  await page.check('.join-form input[type=checkbox]');
  await page.fill('.join-form input[type=password]:visible', 'gm123');
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  return id;
}

/** Pinta receitas (quadro parado, 3/4) lado a lado num canvas e devolve um dataURL (PNG). */
export const PAINT_GRID = `
  const { paintFrame, prepare } = await import('/js/characters/painter.js');
  const { normalize } = await import('/js/characters/catalog.js');
  window.__paintGrid = (recipes, { W = 260, H = 360, theta = -0.55, anim = 'idle', cols = 6 } = {}) => {
    const rows = Math.ceil(recipes.length / cols);
    const c = document.createElement('canvas'); c.width = W * Math.min(cols, recipes.length); c.height = H * rows;
    const g = c.getContext('2d'); g.fillStyle = '#3a3646'; g.fillRect(0, 0, c.width, c.height);
    recipes.forEach((r, i) => {
      const l = document.createElement('canvas'); l.width = W; l.height = H;
      const th = Array.isArray(theta) ? theta[i % theta.length] : theta;
      paintFrame(l.getContext('2d'), prepare(normalize(r)), { theta: th, anim, frame: 0, W, H });
      g.drawImage(l, (i % cols) * W, Math.floor(i / cols) * H);
      g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(r.name || '', (i % cols) * W + 6, Math.floor(i / cols) * H + 16);
    });
    return c.toDataURL('image/png');
  };
  return true;
`;
