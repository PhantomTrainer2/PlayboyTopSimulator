// V7 (item 46, pedido Z): desempenho do modelo 3D. Mede o pior quadro (ms) e o número de programas de shader novos
// ao criar o 1º token com modelo, o 2º e um token comum de imagem (base de comparação) na MESMA sessão.
// Não é A/B de máquina: o ambiente de teste tem ruído de ±3–5 ms e nenhuma GPU real.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));
const METER_START = `window.__zm = { max: 0, last: performance.now(), on: true }; const t_ = t => { const d = t - window.__zm.last; window.__zm.last = t; if (d > window.__zm.max) window.__zm.max = d; if (window.__zm.on) requestAnimationFrame(t_); }; requestAnimationFrame(t_); return 1;`;
const METER_END = `window.__zm.on = false; return Math.round(window.__zm.max);`;

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return 1;`);
  await page.setInputFiles('input[type=file][accept*="glb"]', path.join(FX, 'figure.glb'));
  await ev(page, `for (let i = 0; i < 160; i++) { if (window.vtt.store.state.assets.some(x => x.folder === 'Modelos 3D')) return 1; await new Promise(r => setTimeout(r, 250)); } return 0;`, 90000);
  await sleep(9000); // assentamento: aquecimento do token-modelo de fundo e do modelo de teste
  // base: token comum de imagem (1º da sessão), antes do modelo
  const img = await ev(page, `const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#c03030'; g.fillRect(20, 20, 88, 220);
    const b = await new Promise(r => cv.toBlob(r, 'image/png')); const u = (await window.vtt.uploadFile(new File([b], 'base-z.png', { type: 'image/png' }))).url; return u;`);
  const progs = `window.vtt.engine.renderer.info.programs.length`;
  await ev(page, METER_START);
  out.baseProgs0 = await ev(page, `return ${progs};`);
  await ev(page, `const { createEntity } = await import('/js/shared/entities.js'); const st = window.vtt.store;
    await st.createEntity(createEntity('token', { name: 'Base', media: { type: 'image', url: ${JSON.stringify(img)} }, size: [0.6, 1.2], position: [-4, 0, -4] }));
    await new Promise(r => setTimeout(r, 4000)); return 1;`);
  out.baseWorstMs = await ev(page, METER_END);
  out.baseProgs1 = await ev(page, `return ${progs};`);
  await sleep(6000);
  // 1º token com modelo (pelo botão "Usar" da biblioteca)
  out.model1Progs0 = await ev(page, `return ${progs};`);
  // A/B: V7Z_NOWARM=1 desliga o aquecimento (warmObject) só para o 1º token com modelo
  out.warm = process.env.V7Z_NOWARM === '1' ? 'off' : 'on';
  if (out.warm === 'off') await ev(page, `window.vtt.scenes.warmObject = async () => {}; return 1;`);
  await ev(page, METER_START);
  await page.locator('.glb-row', { hasText: 'figure' }).locator('button', { hasText: 'Usar' }).click().catch(async () => {
    await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return 1;`);
    await page.locator('.glb-row', { hasText: 'figure' }).locator('button', { hasText: 'Usar' }).click();
  });
  out.model1Shown = await ev(page, `for (let i = 0; i < 200; i++) { const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = Object.values(sc?.entities || {}).find(x => x.media?.type === 'model'); const v = e && window.vtt.scenes.views.get(e.id); if (v?.model) return true; await new Promise(r => setTimeout(r, 150)); } return false;`, 90000);
  await sleep(4000);
  out.model1WorstMs = await ev(page, METER_END);
  out.model1Progs1 = await ev(page, `return ${progs};`);
  await sleep(6000);
  // 2º token com o mesmo modelo: os programas já existem
  await ev(page, METER_START);
  await ev(page, `const { createEntity } = await import('/js/shared/entities.js'); const st = window.vtt.store; const a = st.state.assets.find(x => x.folder === 'Modelos 3D');
    const { applyModel } = await import('/js/characters/import/glbImport.js'); await applyModel(window.vtt, a, { position: [2, 0, 3] }); await new Promise(r => setTimeout(r, 4000)); return 1;`);
  out.model2WorstMs = await ev(page, METER_END);
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  out.note = 'Pior quadro medido entre o início e o fim da criação; ambiente sem GPU real: ver readme/agents.';
  out.pass = !!out.model1Shown && out.model1WorstMs > 0 && out.model2WorstMs > 0 && !out.errors.length;
  return out;
};
