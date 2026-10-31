// V5-O (itens 107, 109): calor de 34 °C. Ar-condicionado split num cômodo fechado esfria SÓ ali (o token do lado de
// fora da porta e o do outro lado da parede não); porta aberta → vaza para quem está logo fora; controle remoto
// (linha de visão, 15 m) pela jogadora com clique real; sons ligar/desligar/bipe/loop pelos ids do registro; mestre
// muda o raio; alcance desenhado no chão; sorvete dá resistência ao calor por N minutos (HUD), chocolate quente ao
// frio; servidor recusa o que a jogadora tenta pelo console.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, build, temps, info, tryReq } from './v5o_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, weather: { type: 'none', intensity: 0.5, wind: [0.2, 0] }, temperature: { mode: 'fixed', base: 38, day: 0 } });
    await window.vtt.socket.request('temp.cfg', { changes: { tau: 6 } }); return true;`);
  await sleep(3000);
  const id = await build(page, [
    { t: 'wall', name: 'P-fundo', a: [0, 0], b: [6, 0] }, { t: 'wall', name: 'P-dir', a: [6, 0], b: [6, 5] },
    { t: 'wall', name: 'P-esq', a: [0, 5], b: [0, 0] }, { t: 'wall', name: 'P-frente1', a: [0, 5], b: [2.55, 5] }, { t: 'wall', name: 'P-frente2', a: [3.45, 5], b: [6, 5] },
    { t: 'door', name: 'Porta QA', a: [2.55, 5], b: [3.45, 5], state: 'closed' },
    { t: 'catalog', name: 'Ar QA', prim: 'pack:ac-split', at: [3, 0, 0.13], data: { interact: { type: 'climate', device: 'ac', state: 'on', mode: 'cool', set: 18, remote: true, radius: 8, power: 14 } } },
    { t: 'doll', name: 'Dentro', noCoat: true, at: [3, 0, 3], owner: uid },
    { t: 'doll', name: 'Porta', noCoat: true, at: [3, 0, 5.7], owner: uid },
    { t: 'doll', name: 'Lado', noCoat: true, at: [7.2, 0, 2.5], owner: uid },
    { t: 'doll', name: 'Longe', noCoat: true, at: [3, 0, 10], owner: uid },
  ]);
  out.ids = id;
  const AC = id['Ar QA'], DOOR = id['Porta QA'];
  // sons: registra os ids tocados no mestre
  await ev(page, `const a = window.vtt.audio; a.unlock?.(); window.__sids = []; const o = a.playOneShot.bind(a); a.playOneShot = (u, opts = {}) => { if (opts.sid) window.__sids.push(opts.sid); return o(u, opts); }; return true;`);
  await sleep(16000);
  const src = I => (I.sources || []).filter(s => s.kind === 'ac').map(s => s.eff);
  let I = { Dentro: await info(page, id.Dentro), Porta: await info(page, id.Porta), Lado: await info(page, id.Lado) };
  let T = await temps(page, { Dentro: id.Dentro, Porta: id.Porta, Lado: id.Lado });
  S.closed = {
    T, ac: { Dentro: src(I.Dentro), Porta: src(I.Porta), Lado: src(I.Lado) }, local: { Dentro: I.Dentro.local, Porta: I.Porta.local, Lado: I.Lado.local },
    ok: src(I.Dentro)[0] < -8 && !src(I.Porta).length && !src(I.Lado).length && T.Dentro.heat < 5 && T.Porta.heat > 25 && T.Lado.heat > 25 && /a$/.test(String(T.Porta.calor)) && !T.Dentro.calor,
  };
  // som em loop do aparelho ligado (id do registro)
  S.loop = await ev(page, `const a = window.vtt.audio; return { running: a.ctx?.state, spot: !!a._spotStates?.has('tmploop-${AC}'), sid: a._spotStates?.get('tmploop-${AC}')?.sid || null };`);
  S.loop.ok = S.loop.running !== 'running' || (S.loop.spot && S.loop.sid === 'aparelho.ar.funcionando');
  // porta aberta: o ar vaza para quem está logo fora; do outro lado da parede, nada
  await ev(page, `await window.vtt.store.updateEntity('${DOOR}', { state: 'open' }); return true;`);
  await sleep(9000);
  const Io = { Dentro: await info(page, id.Dentro), Porta: await info(page, id.Porta), Lado: await info(page, id.Lado) };
  const To = await temps(page, { Porta: id.Porta });
  S.open = { ac: { Dentro: src(Io.Dentro), Porta: src(Io.Porta), Lado: src(Io.Lado) }, heat: To.Porta.heat, ok: src(Io.Porta)[0] < -3 && !src(Io.Lado).length && Io.Porta.target.heat < I.Porta.target.heat - 10 && To.Porta.heat < T.Porta.heat - 10 && src(Io.Dentro)[0] < -8 };
  // alcance no chão (mestre), porta fechada × aberta — vista de cima
  await ev(page, `await window.vtt.store.updateEntity('${DOOR}', { state: 'closed' }); await new Promise(r => setTimeout(r, 600)); await window.vtt.temperature.showRange(window.vtt.store.entity('${AC}')); return true;`);
  await look(page, [3, 0, 3.5], { yaw: 0, dist: 3, height: 13, wait: 2200 });
  await page.screenshot({ path: `${outDir}/o-ac-range-closed.png` });
  await ev(page, `await window.vtt.store.updateEntity('${DOOR}', { state: 'open' }); await new Promise(r => setTimeout(r, 600)); await window.vtt.temperature.showRange(window.vtt.store.entity('${AC}')); return true;`);
  await sleep(1500);
  await page.screenshot({ path: `${outDir}/o-ac-range-open.png` });
  await ev(page, `window.vtt.temperature.hideRange(); return true;`);
  // controle remoto: mestre dá (universal) a Dentro e a Porta
  const giveRemote = tid => ev(page, `await window.vtt.inventory.add('${tid}', { kind: 'remote', name: 'Controle remoto (ar-condicionado)', icon: '🎛️', qty: 1, data: { deviceIds: [] } }); await new Promise(r => setTimeout(r, 400)); return window.vtt.inventory.get('${tid}').items.find(i => i.kind === 'remote')?.id;`);
  const remD = await giveRemote(id.Dentro), remP = await giveRemote(id.Porta);
  await ev(page, `await window.vtt.store.updateEntity('${DOOR}', { state: 'closed' }); return true;`);
  await sleep(600);
  const R = {};
  R.inside = await tryReq(P, 'temp.device', { id: AC, tokenId: id.Dentro, set: 17 });
  R.throughDoor = await tryReq(P, 'temp.device', { id: AC, tokenId: id.Porta, set: 21 });
  R.noRemote = await tryReq(P, 'temp.device', { id: AC, tokenId: id.Longe, on: false });
  await ev(page, `await window.vtt.store.updateEntity('${DOOR}', { state: 'open' }); return true;`);
  await sleep(600);
  R.doorOpen = await tryReq(P, 'temp.device', { id: AC, tokenId: id.Porta, set: 19 });
  S.remote = { R, set: await ev(page, `return window.vtt.store.entity('${AC}').interact.set;`) };
  S.remote.ok = R.inside.ok && R.inside.r.how === 'remote' && !R.throughDoor.ok && !R.noRemote.ok && R.doorOpen.ok && S.remote.set === 19;
  // jogadora: usa o controle pelo inventário e clica nos botões de verdade
  await ev(P, `window.vtt.inventory.use('${id.Dentro}', '${remD}'); return true;`);
  await P.waitForSelector('.tp-remote', { timeout: 8000 });
  await P.locator('.tp-remote button', { hasText: '+' }).first().click();
  await sleep(900);
  const set2 = await ev(page, `return window.vtt.store.entity('${AC}').interact.set;`);
  await P.screenshot({ path: `${outDir}/o-ac-player-remote.png` });
  await P.locator('.tp-remote button', { hasText: 'Desligar' }).first().click();
  await sleep(1200);
  const off = await ev(page, `return window.vtt.store.entity('${AC}').interact.state;`);
  // E / duplo clique (interact) com controle a 2,9 m: liga de novo
  await ev(P, `window.vtt.interaction.select(['${id.Dentro}']); window.vtt.interaction.interactWith(window.vtt.store.entity('${AC}')); return true;`);
  await sleep(1200);
  const on2 = await ev(page, `return window.vtt.store.entity('${AC}').interact.state;`);
  const sids = await ev(page, `return window.__sids;`);
  S.playerUI = { set2, off, on2, sids, ok: set2 === 20 && off === 'off' && on2 === 'on' && (S.loop.running !== 'running' || (sids.includes('aparelho.bipe') && sids.includes('aparelho.ar.desligar') && sids.includes('aparelho.ar.ligar'))) };
  // mestre: raio 3 m → quem está fora da porta (aberta) deixa de receber
  await ev(page, `await window.vtt.socket.request('temp.device', { sceneId: window.vtt.store.viewSceneId, id: '${AC}', cfg: { radius: 3 } }); return true;`);
  const Ir = await info(page, id.Porta);
  await ev(page, `await window.vtt.socket.request('temp.device', { sceneId: window.vtt.store.viewSceneId, id: '${AC}', cfg: { radius: null } }); return true;`);
  S.gmRadius = { ac: src(Ir), radius: await ev(page, `return window.vtt.store.entity('${AC}').interact.radius ?? null;`), ok: !src(Ir).length };
  // sorvete (gelado) → resistência ao calor por 6 min; o mestre muda outro para 14 °C / 2 min; chocolate quente → frio
  const give = (tid, item) => ev(page, `await window.vtt.inventory.add('${tid}', ${JSON.stringify(item)}); await new Promise(r => setTimeout(r, 400)); return window.vtt.inventory.get('${tid}').items.find(i => i.name === ${JSON.stringify(item.name)})?.id;`);
  const ice = await give(id.Porta, { kind: 'food', name: 'Sorvete de casquinha', icon: '🍦', qty: 1, data: { nutri: { temp: 'cold' } } });
  const beforeHeat = (await temps(page, { Porta: id.Porta })).Porta.heat;
  const t0 = Date.now();
  await ev(P, `await window.vtt.inventory.use('${id.Porta}', '${ice}'); return true;`);
  await sleep(1500);
  const B1 = (await temps(page, { Porta: id.Porta })).Porta;
  const Ib = await info(page, id.Porta);
  await ev(P, `window.vtt.interaction.select(['${id.Porta}']); window.vtt.needs.drawHud(); return true;`);
  await sleep(900);
  const hud = await ev(P, `return document.querySelector('.needs-hud')?.innerText || '';`);
  await P.screenshot({ path: `${outDir}/o-ac-player-buff-hud.png` });
  const ice2 = await give(id.Porta, { kind: 'food', name: 'Picolé do mestre', icon: '🍡', qty: 1, data: { nutri: { temp: 'cold' }, thermal: { res: 14, min: 2 } } });
  await ev(P, `await window.vtt.inventory.use('${id.Porta}', '${ice2}'); return true;`);
  await sleep(1200);
  const B2 = (await temps(page, { Porta: id.Porta })).Porta;
  const choc = await give(id.Dentro, { kind: 'drink', name: 'Chocolate quente', icon: '☕', qty: 1 });
  await ev(P, `await window.vtt.inventory.use('${id.Dentro}', '${choc}'); return true;`);
  await sleep(1200);
  const B3 = (await temps(page, { Dentro: id.Dentro })).Dentro;
  const mins = b => (b ? Math.round((b.u - t0) / 6000) / 10 : null);
  S.buff = {
    heat1: B1.tbuff?.heat, min1: mins(B1.tbuff?.heat), heat2: B2.tbuff?.heat?.v, min2: mins(B2.tbuff?.heat), choc: B3.tbuff?.cold, bar: [beforeHeat, B1.heat], hud: hud.slice(0, 200), infoBuff: Ib.buff,
    ok: B1.tbuff?.heat?.v === 8 && mins(B1.tbuff.heat) > 5.6 && mins(B1.tbuff.heat) < 6.4 && Ib.buff.heat === 8 && /Resist\. ao calor \+8 °C · 6 min/.test(hud) && B2.tbuff?.heat?.v === 14 && mins(B2.tbuff.heat) >= mins(B1.tbuff.heat) - 0.1 && B3.tbuff?.cold?.v === 7 && B1.heat <= beforeHeat,
  };
  // recusas pelo console da jogadora
  const X = [];
  const refuse = async (t, p) => { const r = await tryReq(P, t, p); X.push({ t, ok: r.ok, e: r.e }); };
  await refuse('temp.device', { id: AC, tokenId: id.Dentro, cfg: { radius: 30 } });
  await refuse('entity.update', { id: AC, changes: { 'interact.set': 10 } });
  await refuse('entity.update', { id: AC, changes: { 'interact.radius': 30 } });
  await refuse('interact', { entityId: AC, action: 'on' });
  await refuse('entity.update', { id: id.Porta, changes: { tbuff: { heat: { v: 40, u: Date.now() + 9e8 } } } });
  await refuse('temp.token', { tokenIds: [id.Porta], buff: { heat: { v: 40, min: 600 } } });
  await refuse('temp.device', { id: AC, tokenId: id.Longe, set: 16 });
  S.refused = { X, ok: X.every(x => !x.ok) };
  out.pass = Object.values(S).every(v => v.ok);
  out.errors = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 12);
  await J.ctx.close();
  return out;
};
