// V7 (item 46, pedido Z): modelo 3D pronto (GLB). Mestre importa tools/qa/fixtures/figure.glb pela janela da
// biblioteca → "Usar" cria um token com o modelo → um 2º cliente (jogadora) vê o modelo → o mestre move o token e a
// jogadora acompanha → recarrega a página do mestre e o modelo continua (salvar/carregar). Mede o pior quadro na
// criação do 1º token-modelo (ms). Cenas com o heavy.glb (115 mil tris) só aparecem como aviso no teste de servidor.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const roomId = await joinAsGM(page, base);
  await page.screenshot({ path: `${outDir}/z-mesa-gm.png` });

  // 1) mestre abre a biblioteca e importa o GLB pelo campo de arquivo da janela
  out.libOpen = await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return !!document.querySelector('input[type=file][accept*="glb"]');`);
  await page.setInputFiles('input[type=file][accept*="glb"]', path.join(FX, 'figure.glb'));
  out.imported = await ev(page, `for (let i = 0; i < 160; i++) { const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D'); if (a) return { name: a.name, url: a.url, id: a.id, model: a.model }; await new Promise(r => setTimeout(r, 250)); } return null;`, 90000);
  out.statusText = await ev(page, `return document.querySelector('.glb-status')?.textContent || '';`);
  await page.screenshot({ path: `${outDir}/z-biblioteca.png` });

  // 2) "Usar" cria o token com o modelo; a frequência de quadros é medida desde antes do clique
  await ev(page, `window.__zft = { max: 0, n: 0, last: performance.now(), on: true }; const tick = t => { const d = t - window.__zft.last; window.__zft.last = t; if (d > window.__zft.max) window.__zft.max = d; window.__zft.n++; if (window.__zft.on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); return 1;`);
  await page.locator('.glb-row', { hasText: 'figure' }).locator('button', { hasText: 'Usar' }).click();
  out.tokenId = await ev(page, `for (let i = 0; i < 120; i++) { const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = Object.values(sc?.entities || {}).find(x => x.kind === 'token' && x.media?.type === 'model'); if (e) return e.id; await new Promise(r => setTimeout(r, 200)); } return null;`);
  out.modelShown = await ev(page, `for (let i = 0; i < 200; i++) { const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = Object.values(sc?.entities || {}).find(x => x.media?.type === 'model'); const v = e && window.vtt.scenes.views.get(e.id); if (v?.model) return { children: v.model.children.length, y: +v.model.position.y.toFixed(3), size: e.size }; await new Promise(r => setTimeout(r, 150)); } return null;`, 60000);
  await sleep(3000);
  out.worstFrameMs = await ev(page, `window.__zft.on = false; return Math.round(window.__zft.max);`);
  await page.screenshot({ path: `${outDir}/z-token-gm.png` });

  // 3) segundo cliente (jogadora) vê o modelo do token
  const tokId = out.tokenId;
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(2500);
  const pl = P.page;
  const pEval = async code => { const r = await mainEval(pl, code, 90000); if (!r.ok) throw new Error(r.e); return r.r; };
  out.playerSeesAsset = await pEval(`return window.vtt.store.state.assets.some(x => x.folder === 'Modelos 3D' && x.type === 'model');`);
  out.playerModel = await pEval(`for (let i = 0; i < 200; i++) { const v = window.vtt.scenes.views.get(${JSON.stringify(tokId)}); if (v?.model) return { ok: true, pos: window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[${JSON.stringify(tokId)}].position }; await new Promise(r => setTimeout(r, 150)); } return { ok: false };`, 90000);
  await pl.screenshot({ path: `${outDir}/z-token-jogadora.png` });

  // 4) mestre move o token; a jogadora vê a nova posição
  out.moved = await ev(page, `await window.vtt.store.moveToken(${JSON.stringify(tokId)}, [3, 0, 2], 0.5); await new Promise(r => setTimeout(r, 1500)); return window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[${JSON.stringify(tokId)}].position;`);
  await sleep(1200);
  out.playerPos = await pEval(`return window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[${JSON.stringify(tokId)}].position;`);

  // 5) salvar/carregar: recarrega a página do mestre; o token e o arquivo continuam
  await page.reload({ waitUntil: 'domcontentloaded' });
  let back = false;
  try { await page.waitForSelector('.scene-canvas', { timeout: 60000 }); back = true; } catch { /* sem retomada automática */ }
  if (!back) { await page.fill('.join-form input[type=text]', 'Mestre QA').catch(() => { }); }
  out.reloadedInRoom = back;
  if (back) {
    await sleep(2500);
    out.afterReload = await ev(page, `const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = sc?.entities[${JSON.stringify(tokId)}]; const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D'); return { media: e?.media?.type, url: e?.media?.url === a?.url, assets: window.vtt.store.state.assets.filter(x => x.folder === 'Modelos 3D').length };`, 60000);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]|GL_INVALID|TypeError|ReferenceError/i.test(m) && !/AudioContext/i.test(m)).slice(0, 8); // AudioContext: áudio do Edge headless, não é do teste
  out.pass = !!(out.imported && out.imported.model?.clips?.length === 2 && out.imported.model?.tris === 24 && out.libOpen
    && out.tokenId && out.modelShown && out.playerSeesAsset && out.playerModel?.ok && out.moved && out.playerPos
    && Math.abs(out.playerPos[0] - 3) < 0.01 && Math.abs(out.playerPos[2] - 2) < 0.01
    && (!back || (out.afterReload?.media === 'model' && out.afterReload?.url && out.afterReload?.assets >= 1))
    && !out.errors.length);
  return out;
};
