// V7-X2 bloco 3 — visão do motor: a mestre abre o motor pelo menu (capô sobe), o painel lista as peças, passar o
// mouse numa linha destaca a peça, a ação de manutenção muda o estado, Esc sai. A jogadora não consegue trocar peça
// nem inspecionar sem estar perto (recusas do servidor). Prints: v7x2-view-panel.png, v7x2-view-broken.png.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { errors: [] };
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  await P.page.waitForTimeout(800);
  out.id = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('prop', { name: 'Motor V', primitive: 'veh:sports', position: [0, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 } })]);
    const id = Object.values(st.scene.entities).find(e => e.name === 'Motor V')?.id;
    for (let i = 0; i < 240 && !app.vehicles.manager.metaOf(id); i++) await new Promise(r => setTimeout(r, 250));
    return id;`, 180000);
  const id = out.id;
  // jogadora: recusas (manutenção só mestre; inspeção só perto de um token dela)
  out.playerReplace = await ev(P.page, `let e = null; try { await window.vtt.socket.request('veh.part.action', { sceneId: window.vtt.store.viewSceneId, vehicleId: ${JSON.stringify(id)}, partId: 'block', action: 'replace' }); } catch (x) { e = String(x.message || x); } return e;`, 30000);
  out.playerInspectFar = await ev(P.page, `let e = null; try { await window.vtt.socket.request('veh.part.action', { sceneId: window.vtt.store.viewSceneId, vehicleId: ${JSON.stringify(id)}, partId: 'block', action: 'inspect' }); } catch (x) { e = String(x.message || x); } return e;`, 30000);
  // mestre: abre o motor pelo menu-equivalente (capô sobe e entra na visão)
  out.opened = await ev(page, `const app = window.vtt; const ok = await app.vehicles.inspectEngine(${JSON.stringify(id)}); await new Promise(r => setTimeout(r, 1200)); return { ok, panel: !!document.querySelector('.eng-panel'), rows: document.querySelectorAll('.eng-row').length, mode: app.cameras.mode, current: app.vehicles.engineView.current }; `, 120000);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}/v7x2-view-panel.png` });
  // destaque: passar o mouse sobre a linha do bloco
  out.hover = await ev(page, `const r = document.querySelector('.eng-row[data-kind="block"]'); if (!r) return null; r.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await new Promise(r => setTimeout(r, 200)); return document.querySelectorAll('.eng-row.on').length;`, 30000);
  // mestre troca o bloco (estado 100) pelo painel
  out.replaced = await ev(page, `const app = window.vtt; await app.vehicles.partAction(${JSON.stringify(id)}, 'block', 'replace'); await new Promise(r => setTimeout(r, 900)); return (app.store.entity(${JSON.stringify(id)}).vehicle.parts || []).find(p => p.id === 'block')?.state ?? null;`, 60000);
  // motor quebrado para comparar no print
  await ev(page, `const app = window.vtt, sid = app.store.viewSceneId, id = ${JSON.stringify(id)}; await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'block', state: 20 }); await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'heads', state: 30 }); await new Promise(r => setTimeout(r, 1200)); return true;`, 60000);
  await page.screenshot({ path: `${outDir}/v7x2-view-broken.png` });
  // Esc sai: painel some, câmera volta ao modo anterior
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  out.afterEsc = await ev(page, `return { panel: !!document.querySelector('.eng-panel'), current: window.vtt.vehicles.engineView.current };`, 30000);
  out.pass = out.playerReplace && /mestre/i.test(out.playerReplace)
    && out.playerInspectFar && /perto|token/i.test(out.playerInspectFar)
    && out.opened.ok === true && out.opened.panel === true && out.opened.rows > 10 && out.opened.current === id && out.opened.mode === 'orbit'
    && out.hover === 1 && out.replaced === 100
    && out.afterEsc.panel === false && out.afterEsc.current === null;
  await P.ctx?.close?.().catch(() => {});
  return out;
};
