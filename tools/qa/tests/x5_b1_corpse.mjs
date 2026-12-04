// V8 B1 (2.2a): menu de cadáver. Jogador vê só Revistar/Examinar/Carregar/Decapitar-Mutilar; mestre vê o completo.
// Rota gore.corpse: permissão da mesa (gore.players / 'mutilate'), distância ≤ 2,5 m, corpo morto, sem repetir membro.
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { ev } from './v5d_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const room = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, room, 'Jogadora QA', msgs);
  const pp = P.page;
  // tokens: o herói da jogadora a 1,5 m do cadáver; um segundo cadáver longe; um cadáver de horror (sem ficha, pose 'dead')
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const uid = Object.values(st.state.users).find(u => u.role === 'player')?.id;
    await st.createEntities([
      createEntity('token', { name: 'Heroi', position: [1.5, 0, 0], ownerIds: [uid], size: [0.8, 1.7] }),
      createEntity('token', { name: 'Cadaver Perto', position: [3, 0, 0], pose: 'dead', stats: { hp: { value: 0, max: 10 } }, size: [0.8, 1.7] }),
      createEntity('token', { name: 'Cadaver Longe', position: [14, 0, 0], pose: 'dead', stats: { hp: { value: 0, max: 10 } }, size: [0.8, 1.7] }),
      createEntity('token', { name: 'Vivo', position: [1.5, 0, 2], size: [0.8, 1.7] }),
    ]);
    await new Promise(r => setTimeout(r, 1500));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { uid, hero: E('Heroi'), near: E('Cadaver Perto'), far: E('Cadaver Longe'), alive: E('Vivo') };`);
  await new Promise(r => setTimeout(r, 2500));
  // o jogador abre o menu do cadáver
  const menuOf = async (p, id) => ev(p, `
    const app = window.vtt, e = app.store.entity(${JSON.stringify(id)});
    document.querySelectorAll('.ctx-menu').forEach(m => m.remove());
    app._contextMenu({ entity: e, x: 420, y: 300, point: null });
    await new Promise(r => setTimeout(r, 500));
    const labels = [...document.querySelectorAll('.ctx-menu .ctx-item')].map(b => b.textContent.trim());
    return labels;`);
  const pl = await menuOf(pp, ids.near);
  await pp.screenshot({ path: outDir + '/menu-jogador.png' });
  out.playerMenu = pl;
  const has = (arr, re) => arr.some(s => re.test(s));
  ck('jogador: Examinar', has(pl, /Examinar/));
  ck('jogador: Carregar o corpo', has(pl, /Carregar o corpo/));
  ck('jogador: Decapitar', has(pl, /Decapitar/));
  ck('jogador: Mutilar', has(pl, /Mutilar/));
  const banned = /Marcar|alvo|Câmera|combate|Abrir ficha|Configurar|Conversar|Vender|furtar|Socar|tapa|Agarrar|Animação/i;
  ck('jogador: nada de vivo no menu', !pl.some(s => banned.test(s)), pl.filter(s => banned.test(s)));
  // vivo: menu normal (tem marcar alvo)
  const alive = await menuOf(pp, ids.alive);
  out.aliveMenu = alive;
  ck('vivo continua com o menu completo', has(alive, /alvo/i));
  // mestre vê o completo no cadáver
  const gm = await menuOf(page, ids.near);
  await page.screenshot({ path: outDir + '/menu-mestre.png' });
  out.gmMenu = gm;
  ck('mestre: menu completo (alvo + câmera)', has(gm, /alvo/i) || gm.length > pl.length, gm.length);
  // examinar abre o painel de leitura
  await ev(pp, `
    const app = window.vtt; document.querySelectorAll('.ctx-menu').forEach(m => m.remove());
    app.corpseMenu.examine(app.store.entity(${JSON.stringify(ids.near)}));
    await new Promise(r => setTimeout(r, 400));`);
  await pp.screenshot({ path: outDir + '/examinar.png' });
  const win = await ev(pp, `return document.querySelector('.corpse-view')?.textContent || null`);
  out.examine = win;
  ck('Examinar mostra o corpo', /Cadaver Perto/.test(win || '') && /Morto/.test(win || ''));
  // servidor: gore.corpse
  const call = (p, payload) => ev(p, `
    const app = window.vtt;
    try { const r = await app.socket.request('gore.corpse', { sceneId: app.store.viewSceneId, ...${JSON.stringify(payload)} }); return { ok: true, r }; }
    catch (e) { return { ok: false, e: String(e.message || e) }; }`);
  const setGore = (changes) => ev(page, `await window.vtt.socket.request('room.settings', { changes: ${JSON.stringify(changes)} }); await new Promise(r => setTimeout(r, 300)); return true;`);
  // distância: cadáver longe
  const far = await call(pp, { id: ids.hero, tokenId: ids.far, part: 'head' });
  ck('longe demais é recusado', !far.ok && /Longe demais/.test(far.e), far);
  // vivo não é mutilado
  const liv = await call(pp, { id: ids.hero, tokenId: ids.alive, part: 'head' });
  ck('vivo é recusado', !liv.ok, liv);
  // token que não é do jogador
  const notMine = await call(pp, { id: ids.near, tokenId: ids.near, part: 'head' });
  ck('sem controlar o token é recusado', !notMine.ok, notMine);
  // permissão: jogadores desligados
  await setGore({ 'gore.players': false });
  const denied = await call(pp, { id: ids.hero, tokenId: ids.near, part: 'head' });
  ck('gore.players desligado recusa', !denied.ok && /não liberou|desligou/.test(denied.e), denied);
  const mm = await menuOf(pp, ids.near);
  ck('menu sem Decapitar quando desligado', !has(mm, /Decapitar|Mutilar/), mm);
  // liberação individual 'mutilate'
  await setGore({ 'playerTools.mutilate': true });
  const ok1 = await call(pp, { id: ids.hero, tokenId: ids.near, part: 'head' });
  ck('liberação mutilate permite decapitar', ok1.ok && ok1.r?.limb === 'head', ok1);
  await new Promise(r => setTimeout(r, 800));
  const limbs = await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.near)}).limbs || null`);
  ck('limbs.head gravado', limbs?.head === true, limbs);
  const again = await call(pp, { id: ids.hero, tokenId: ids.near, part: 'head' });
  ck('sem cabeça de novo é recusado', !again.ok && /já não tem/.test(again.e), again);
  const arm = await call(pp, { id: ids.hero, tokenId: ids.near, part: 'arm' });
  ck('arrancar braço', arm.ok && /^arm/.test(arm.r?.limb || ''), arm);
  const leg = await call(pp, { id: ids.hero, tokenId: ids.near, part: 'leg' });
  ck('arrancar perna', leg.ok && /^leg/.test(leg.r?.limb || ''), leg);
  // interruptor geral
  await setGore({ 'gore.master': false });
  const off = await call(pp, { id: ids.hero, tokenId: ids.near, part: 'arm' });
  ck('gore.master desligado recusa', !off.ok, off);
  await setGore({ 'gore.master': true, 'gore.players': true });
  // menu depois de mutilar mostra só o que resta
  const after = await menuOf(pp, ids.near);
  out.afterMenu = after;
  await pp.screenshot({ path: outDir + '/menu-depois.png' });
  // pontos de extensão
  const ext = await ev(pp, `const c = window.vtt.corpseMenu; return { allow: c.allow.length, extra: Array.isArray(c.extra) }`);
  ck('ponto de extensão corpseMenu', ext.extra === true && ext.allow > 3, ext);
  const errs = msgs.filter(m => /pageerror|\[P error\]|\[error\]/.test(m) && !/favicon|ERR_|Failed to load resource|WebGL|GPU/i.test(m));
  out.errors = errs.slice(0, 8);
  out.pass = Object.values(out.checks).every(Boolean) && errs.length === 0;
  await P.ctx.close();
  return out;
};
