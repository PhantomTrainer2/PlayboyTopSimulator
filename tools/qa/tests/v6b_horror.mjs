// V6-B (22): monstros de terror translúcidos (fantasma e translucidez alta em outros corpos) de perto, em "alta" e
// "ultra", à noite com névoa (como o mestre joga) — procurar linhas pretas atravessando o corpo. Mede também quantas
// linhas inteiras de pixels ficam "furadas" (fundo aparecendo) no meio do corpo: o pontilhado antigo apagava a linha
// inteira de cada bloco 4×4 (listras horizontais).
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, cam, grab, sheet } from './v6b_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, H = app.horror;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': ${+(process.env.TOD || 16.5)}, 'environment.timeSpeed': 0 });
    const P = id => H.PRESETS.find(p => p.id === id).design;
    const list = [
      ['noiva', P('noiva'), [-4, 0, 0]],
      ['fantasma80', { ...P('noiva'), name: 'Fantasma 80', ghost: 0.85, seed: 7 }, [-1.3, 0, 0]],
      ['humano60', { ...P('sem_rosto'), name: 'Vulto 60', ghost: 0.6 }, [1.3, 0, 0]],
      ['aranha50', { ...P('mae_aranha'), name: 'Aranha 50', ghost: 0.5 }, [4.5, 0, 0]],
    ];
    const ids = {};
    for (const [k, d, p] of list) { const r = await H.spawn(d, { position: p, select: false }); ids[k] = Array.isArray(r) ? r[0] : (r?.ids?.[0] || r?.id || r); }
    await new Promise(r => setTimeout(r, 5000));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    window.__hx = { noiva: by('Noiva Afogada'), fantasma80: by('Fantasma 80'), humano60: by('Vulto 60'), aranha50: by('Aranha 50') };
    return window.__hx;`, 180000);
  const POS = { noiva: [-4, 0, 0], fantasma80: [-1.3, 0, 0], humano60: [1.3, 0, 0], aranha50: [4.5, 0, 0] };
  const rows = [];
  out.stripes = {};
  for (const Q of ['alta', 'ultra']) {
    await ev(page, `const app = window.vtt; const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} }); await new Promise(r => setTimeout(r, 2500)); return 1;`);
    const cells = [];
    for (const [k, P] of Object.entries(POS)) {
      await cam(page, P, { yaw: 0, dist: k === 'aranha50' ? 4.6 : 3.4, height: 0.4, tY: 1.0, wait: 1800 });
      const b64 = await grab(page, { w: 420, h: 640, cy: 430 });
      cells.push({ label: `${Q} ${k}`, b64 });
      (await import('node:fs')).writeFileSync(`${outDir}/${Q}_${k}.png`, Buffer.from(b64, 'base64'));
      // listras: no miolo da tela, linhas com brilho bem diferente das vizinhas (o fundo escuro aparecendo numa linha inteira)
      out.stripes[`${Q}_${k}`] = await page.evaluate(async b64 => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const W = c.width, x0 = Math.round(W * 0.42), x1 = Math.round(W * 0.58), d = g.getImageData(0, 0, W, c.height).data;
        const rowL = []; for (let y = 0; y < c.height; y++) { let s = 0; for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; s += d[i] + d[i + 1] + d[i + 2]; } rowL.push(s / (x1 - x0) / 3); }
        let dark = 0; for (let y = 1; y < rowL.length - 1; y++) if (rowL[y] < Math.min(rowL[y - 1], rowL[y + 1]) - 18) dark++;
        return dark;
      }, b64);
    }
    rows.push({ label: Q, cells });
  }
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 210, ch: 320 });
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = !out.pageErrors.length && Object.values(out.stripes).every(n => n < 12);
  return out;
};
