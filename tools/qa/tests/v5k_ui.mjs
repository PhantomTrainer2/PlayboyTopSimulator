// V5-K: menus do botão direito (itens do pacote no token, submenu "Dançar…" clicado de verdade), "Sair da ação" (U),
// "Destravar", morto não dança (cliente e servidor), caído de bêbado também não; o mestre pode pôr NPCs para dançar.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, setup, sleep } from './v5k_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await setup(page, { tree: [5, 0, 0], wallZ: -2, tokens: [
    { name: 'Eu', kind: 'doll', at: [0, 0, -0.9] }, { name: 'Outro', kind: 'doll', at: [1.5, 0, -0.5] }, { name: 'Morto', kind: 'doll', at: [-2, 0, 1] },
  ] });
  const ids = S.ids;
  // itens do menu do próprio token (mestre controla todos)
  out.menu = await ev(page, `const app = window.vtt; app.interaction.select([${JSON.stringify(ids.Eu)}]);
    const items = []; app._extraMenuItems(items, { entity: app.store.entity(${JSON.stringify(ids.Eu)}), point: null });
    return items.filter(i => i && i.label).map(i => i.label);`);
  // clica "Dançar…" e depois "Samba" no submenu (DOM real)
  const box = await page.locator('canvas').first().boundingBox();
  await page.mouse.move(box.x + 300, box.y + 300); await page.mouse.up();
  await ev(page, `const app = window.vtt, dom = await import('/js/ui/dom.js');
    const items = []; app._extraMenuItems(items, { entity: app.store.entity(${JSON.stringify(ids.Eu)}), point: null });
    dom.contextMenu(300, 300, items); return 1;`);
  await page.click('.ctx-menu .ctx-item:has-text("Dançar…")');
  await sleep(300);
  await page.click('.ctx-menu .ctx-item:has-text("Samba")');
  await sleep(1500);
  out.afterClick = await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.Eu)}).social?.s || null;`);
  await page.screenshot({ path: `${outDir}/ui-dance.png` });
  // saída da ação: aparece em exitsFor e U para
  out.exits = await ev(page, `return window.vtt.actions.exits(${JSON.stringify(ids.Eu)}).map(x => x.label);`);
  await ev(page, `window.vtt.actions.exit(); return 1;`);
  await sleep(1500);
  out.afterU = await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.Eu)}).social || null;`);
  // encostar na parede e "Destravar" volta ao normal
  out.lean = await ev(page, `return await window.vtt.social.lean(${JSON.stringify(ids.Eu)}, 'wall');`);
  await sleep(800);
  await ev(page, `await window.vtt.actions.unstuck(${JSON.stringify(ids.Eu)}); return 1;`);
  await sleep(1200);
  out.afterUnstuck = await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.Eu)}).social || null;`);
  // menu de outro token: conversar
  out.otherMenu = await ev(page, `const app = window.vtt; app.interaction.select([${JSON.stringify(ids.Eu)}]);
    const items = []; app._extraMenuItems(items, { entity: app.store.entity(${JSON.stringify(ids.Outro)}), point: null });
    return items.filter(i => i && i.label).map(i => i.label);`);
  // menu da árvore
  out.treeMenu = await ev(page, `const app = window.vtt, THREE = await import('three'); app.interaction.select([${JSON.stringify(ids.Eu)}]);
    const items = []; app._extraMenuItems(items, { entity: app.store.entity(${JSON.stringify(S.tree)}), point: new THREE.Vector3(5, 0.5, 0.5) });
    return items.filter(i => i && i.label).map(i => i.label);`);
  // morto: o cliente recusa e o servidor também (jogadora dona tentando gravar direto)
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  const uid = await ev(J.page, `return window.vtt.store.user.id;`);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(ids.Morto)}, { ownerIds: [${JSON.stringify(uid)}], pose: 'dead' }); await window.vtt.store.updateEntity(${JSON.stringify(ids.Outro)}, { ownerIds: [${JSON.stringify(uid)}], drunk: 1 }); return 1;`);
  await sleep(1500);
  out.deadClient = await ev(J.page, `return await window.vtt.social.dance([${JSON.stringify(ids.Morto)}], 'disco');`);
  const req = (m) => ev(J.page, `try { return { ok: true, r: await window.vtt.socket.request('entity.update', { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(m)} }) }; } catch (e) { return { ok: false, e: e.message }; }`);
  out.deadServer = await req({ id: ids.Morto, changes: { social: { k: 'dance', s: 'disco' } } });
  out.drunkServer = await req({ id: ids.Outro, changes: { social: { k: 'dance', s: 'disco' } } });
  out.deadTalk = await ev(J.page, `try { await window.vtt.socket.request('social.talk', { sceneId: window.vtt.store.viewSceneId, ids: [${JSON.stringify(ids.Morto)}, ${JSON.stringify(ids.Eu)}], mood: 'pleasant' }); return 'aceitou'; } catch (e) { return e.message; }`);
  out.deadState = await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.Morto)}).social || null;`);
  await J.ctx.close();
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  const has = (list, rx) => list.some(l => rx.test(l));
  out.pass = has(out.menu, /^Dançar/) && has(out.menu, /^Estilo de andar/) && has(out.menu, /^Jeito de sentar no chão/) && has(out.menu, /^Postura nos assentos/)
    && has(out.menu, /^Encostar na parede/) && has(out.menu, /^Conversar com quem está perto/)
    && out.afterClick === 'samba' && has(out.exits, /Parar de dançar/) && !out.afterU && out.lean === true && !out.afterUnstuck
    && has(out.otherMenu, /^Conversar com Outro/) && has(out.treeMenu, /Sentado descansando/)
    && out.deadClient === 0 && !out.deadServer.ok && !out.drunkServer.ok && /morto/i.test(out.deadTalk) && !out.deadState
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
