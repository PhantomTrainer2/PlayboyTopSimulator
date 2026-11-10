// Ajudantes dos testes do pacote B (V6): folha de contato (várias capturas numa imagem só) e câmera por token.
import { ev, sleep } from './v5k_lib.mjs';
export { ev, sleep };

/** Câmera orbital em volta de um ponto (yaw em graus, 0 = +Z). */
export async function cam(page, T, { yaw = 0, dist = 3.4, height = 1.0, tY = 0.85, wait = 1200, pitchUp = 0 } = {}) {
  return ev(page, `const app = window.vtt, T = ${JSON.stringify(T)};
    app.cameras.setMode('orbit'); app.cameras.flight = null;
    const a = ${yaw} * Math.PI / 180;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + ${tY}, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

/** Captura o centro da tela (área 3D) como base64. */
export async function grab(page, { w = 360, h = 520, cx = 615, cy = 450 } = {}) {
  const b = await page.screenshot({ clip: { x: cx - w / 2, y: cy - h / 2, width: w, height: h } });
  return b.toString('base64');
}

/** Monta uma folha de contato: rows = [{ label, cells: [{ label, b64 }] }] → PNG em path. */
export async function sheet(browser, path, rows, { cw = 180, ch = 260 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  const html = `<html><body style="margin:0;background:#222;color:#eee;font:12px sans-serif">` + rows.map(r =>
    `<div style="display:flex;align-items:flex-start;gap:2px;margin:2px"><div style="width:90px;padding:4px">${r.label}</div>` +
    r.cells.map(c => `<div style="text-align:center"><img src="data:image/png;base64,${c.b64}" style="width:${cw}px;height:${ch}px;object-fit:contain;display:block"><div>${c.label}</div></div>`).join('') + `</div>`).join('') + `</body></html>`;
  await p.setContent(html);
  await p.waitForTimeout(300);
  await p.screenshot({ path, fullPage: true });
  await ctx.close();
}
