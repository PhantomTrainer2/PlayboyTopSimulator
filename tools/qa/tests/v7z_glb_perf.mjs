// V7 (item 46, pedido Z): desempenho do 1º token com modelo 3D. Critério: no máximo 3 programas de shader novos e
// pior quadro < 100 ms durante a criação do 1º token-modelo (mesma sessão, após a base de um token de imagem).
// A/B: cada repetição é uma execução separada (página nova = cache de programas vazio). V7Z_NOWARM=1 desliga só o
// aquecimento do token-modelo (scenes.warmObject) para o controle; o resto é igual.
// Ambiente de teste: SwiftShader (sem GPU real): os números são de CPU, não representam o PC do jogador.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));
const METER_START = `window.__zm = { max: 0, last: performance.now(), on: true }; const t_ = t => { const d = t - window.__zm.last; window.__zm.last = t; if (d > window.__zm.max) window.__zm.max = d; if (window.__zm.on) requestAnimationFrame(t_); }; requestAnimationFrame(t_); return 1;`;
const METER_END = `window.__zm.on = false; return Math.round(window.__zm.max);`;
// nomes dos programas ativos (cacheKey distingue variantes: sombra, transparência, lados...)
const PROGS = `return window.vtt.engine.renderer.info.programs.map(p => (p.name || '?') + ' | ' + (p.cacheKey || '').slice(0, 160));`;

export default async ({ page, base, outDir, msgs }) => {
  const out = { warm: process.env.V7Z_NOWARM === '1' ? 'off' : 'on' };
  await joinAsGM(page, base);
  await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return 1;`);
  await page.setInputFiles('input[type=file][accept*="glb"]', path.join(FX, 'figure.glb'));
  await ev(page, `for (let i = 0; i < 160; i++) { if (window.vtt.store.state.assets.some(x => x.folder === 'Modelos 3D')) return 1; await new Promise(r => setTimeout(r, 250)); } return 0;`, 90000);
  await sleep(9000); // assentamento: aquecimento de fundo da cena e do token-modelo de referência
  // base: token comum de imagem (o 1º token da sessão paga a compilação dele, não a do modelo)
  const img = await ev(page, `const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#c03030'; g.fillRect(20, 20, 88, 220);
    const b = await new Promise(r => cv.toBlob(r, 'image/png')); return (await window.vtt.uploadFile(new File([b], 'base-z.png', { type: 'image/png' }))).url;`);
  await ev(page, METER_START);
  await ev(page, `const { createEntity } = await import('/js/shared/entities.js'); await window.vtt.store.createEntity(createEntity('token', { name: 'Base', media: { type: 'image', url: ${JSON.stringify(img)} }, size: [0.6, 1.2], position: [-4, 0, -4] })); await new Promise(r => setTimeout(r, 4000)); return 1;`);
  out.baseWorstMs = await ev(page, METER_END);
  await sleep(6000);
  // A/B: controle sem aquecimento do token-modelo
  if (out.warm === 'off') await ev(page, `window.vtt.scenes.warmObject = async () => {}; return 1;`);
  const before = await ev(page, PROGS);
  out.progs0 = before.length;
  // 1º token com modelo: pelo botão "Usar" da biblioteca (o caminho do mestre)
  await ev(page, METER_START);
  const t0 = Date.now();
  await page.locator('.glb-row', { hasText: 'figure' }).locator('button', { hasText: 'Usar' }).click();
  out.shownOk = await ev(page, `for (let i = 0; i < 200; i++) { const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = Object.values(sc?.entities || {}).find(x => x.media?.type === 'model'); const v = e && window.vtt.scenes.views.get(e.id); if (v?.model) return true; await new Promise(r => setTimeout(r, 100)); } return false;`, 90000);
  out.shownMs = Date.now() - t0;
  await sleep(4000);
  out.model1WorstMs = await ev(page, METER_END);
  const after = await ev(page, PROGS);
  out.progsNew = after.filter(x => !before.includes(x));
  out.model1Progs = out.progsNew.length;
  // 2º token com o mesmo modelo: os programas já existem
  await sleep(4000);
  await ev(page, METER_START);
  await ev(page, `const st = window.vtt.store; const a = st.state.assets.find(x => x.folder === 'Modelos 3D'); const { applyModel } = await import('/js/characters/import/glbImport.js'); await applyModel(window.vtt, a, { position: [2, 0, 3] }); await new Promise(r => setTimeout(r, 4000)); return 1;`);
  out.model2WorstMs = await ev(page, METER_END);
  out.model2Progs = (await ev(page, PROGS)).filter(x => !after.includes(x)).length;
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  await page.screenshot({ path: `${outDir}/z-perf-${out.warm}.png` }).catch(() => { });
  out.pass = !!out.shownOk && out.model1Progs <= 3 && out.model1WorstMs < 100 && !out.errors.length;
  out.note = 'SwiftShader (sem GPU real). progsNew = programas que apareceram ao criar o 1º token-modelo.';
  return out;
};
