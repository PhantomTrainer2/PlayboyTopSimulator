// V7 (item 46, pedido Z): diagnóstico do 1º token com modelo. Cronometra loadModel e warmObject (ms) e lista as
// tarefas longas do thread principal (PerformanceObserver 'longtask') no intervalo da criação. Serve para separar
// o custo do modelo (carga, aquecimento) do ruído do ambiente sem GPU.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));

export default async ({ page, base, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return 1;`);
  await page.setInputFiles('input[type=file][accept*="glb"]', path.join(FX, 'figure.glb'));
  await ev(page, `for (let i = 0; i < 160; i++) { if (window.vtt.store.state.assets.some(x => x.folder === 'Modelos 3D')) return 1; await new Promise(r => setTimeout(r, 250)); } return 0;`, 90000);
  await sleep(15000); // assentamento longo: aquecimento de fundo da cena terminado
  out.instrument = await ev(page, `
    const S = window.vtt.scenes, A = window.vtt.assets; window.__zd = { load: [], warm: [], long: [], marks: [] }; window.__zd.progs0 = window.vtt.engine.renderer.info.programs.map(p => (p.name || '?') + ' | ' + (p.cacheKey || '').slice(0, 120));
    const lm = A.loadModel.bind(A); A.loadModel = async (...a) => { const t0 = performance.now(); window.__zd.marks.push(['load0', Math.round(t0)]); try { return await lm(...a); } finally { window.__zd.load.push([Math.round(t0), Math.round(performance.now() - t0)]); } };
    const wo = S.warmObject.bind(S); S.warmObject = async (...a) => { const t0 = performance.now(); window.__zd.marks.push(['warm0', Math.round(t0)]); try { return await wo(...a); } finally { window.__zd.warm.push([Math.round(t0), Math.round(performance.now() - t0)]); } };
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__zd.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: false }); } catch (e) { window.__zd.noLT = String(e); }
    return 1;`);
  if (process.env.V7Z_IMAGE === '1') {
    // controle: token comum de imagem na mesma situação (sem modelo)
    const img = await ev(page, `const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#c03030'; g.fillRect(20, 20, 88, 220);
      const b = await new Promise(r => cv.toBlob(r, 'image/png')); return (await window.vtt.uploadFile(new File([b], 'ctrl-z.png', { type: 'image/png' }))).url;`);
    await ev(page, `const { createEntity } = await import('/js/shared/entities.js'); await window.vtt.store.createEntity(createEntity('token', { name: 'Controle', media: { type: 'image', url: ${JSON.stringify(img)} }, size: [0.6, 1.2], position: [-4, 0, -4] })); await new Promise(r => setTimeout(r, 3000)); return 1;`);
  } else {
    await ev(page, `window.__zd.marks.push(['click', Math.round(performance.now())]); return 1;`);
    await page.locator('.glb-row', { hasText: 'figure' }).locator('button', { hasText: 'Usar' }).click();
  }
  await ev(page, `for (let i = 0; i < 200; i++) { const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = Object.values(sc?.entities || {}).find(x => x.media?.type === 'model'); const v = e && window.vtt.scenes.views.get(e.id); if (v?.model) return 1; await new Promise(r => setTimeout(r, 150)); } return 0;`, 90000);
  await sleep(3000);
  out.mode = process.env.V7Z_IMAGE === '1' ? 'imagem (controle)' : 'modelo';
  out.diag = await ev(page, `window.__zd.progs1 = window.vtt.engine.renderer.info.programs.map(p => (p.name || '?') + ' | ' + (p.cacheKey || '').slice(0, 120)); window.__zd.newProgs = window.__zd.progs1.filter(x => !window.__zd.progs0.includes(x)); window.__zd.marks.push(['now', Math.round(performance.now())]); return window.__zd;`);
  out.scene = await ev(page, `return { entities: Object.keys(window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities).length, progs: window.vtt.engine.renderer.info.programs.length };`);
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  out.pass = !out.errors.length;
  return out;
};
