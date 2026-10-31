// V5-O (itens 108, 92, 94, 95): neve à noite. Token sem agasalho esfria (barra sobe, estado automático "com frio",
// treme, pele azulada), com casaco (inventário vestido pela jogadora / roupa do boneco) esfria menos, perto da fogueira
// aquece (e derrete o frio rápido); mestre muda o raio da fogueira e a regra de roupa quente; prints.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, look, build, temps, info, tryReq } from './v5o_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { steps: {} };
  const S = out.steps;
  const roomId = await joinAsGM(page, base);
  const J = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const P = J.page;
  const uid = await ev(P, `return window.vtt.store.user.id;`);
  S.loaded = { gm: await ev(page, `return !!window.vtt.temperature && window.vtt.needs.list().some(d => d.id === 'cold');`), player: await ev(P, `return !!window.vtt.temperature;`) };
  // cena: frio, inverno, 22 h, nevando com vento; barras rápidas para o teste
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22, 'environment.timeSpeed': 0, weather: { type: 'snow', intensity: 0.7, wind: [0.8, 0.3] }, temperature: { mode: 'auto', climate: 'cold', season: 'winter' } });
    await window.vtt.socket.request('temp.cfg', { changes: { tau: 6 } }); return true;`);
  await sleep(3000); // o salto de 14 h → 22 h passa pelo relógio de jogo do N antes dos tokens existirem
  const id = await build(page, [
    { t: 'doll', name: 'Ref', noCoat: true, at: [-4.4, 0, 0], extra: { needsOff: true } },
    { t: 'doll', name: 'Sem', noCoat: true, at: [-3.4, 0, 0], owner: uid },
    { t: 'doll', name: 'Casaco', noCoat: true, at: [-1.6, 0, 0], owner: uid },
    { t: 'doll', name: 'Boneco', outer: 'coat', at: [0, 0, 0], owner: uid },
    { t: 'doll', name: 'Fogo', noCoat: true, at: [5.2, 0, 0], owner: uid },
    { t: 'catalog', name: 'Fogueira QA', prim: 'pack:bonfire', at: [6.5, 0, 0] },
    { t: 'light', name: 'Luz QA', at: [-3, 2.4, 2.2], intensity: 9, distance: 10 },
  ]);
  out.ids = id;
  // casaco de inverno no inventário (mestre dá) e a jogadora veste
  const coat = await ev(page, `const r = await window.vtt.inventory.add('${id.Casaco}', { kind: 'generic', name: 'Casaco de inverno', icon: '🧥', qty: 1, data: { warm: { cold: 12, heat: -5 } } }); await new Promise(r => setTimeout(r, 400)); return window.vtt.inventory.get('${id.Casaco}').items.find(i => i.name === 'Casaco de inverno')?.id;`);
  S.wear = await tryReq(P, 'temp.wear', { tokenId: id.Casaco, itemId: coat, on: true });
  await sleep(22000);
  const T = await temps(page, id);
  const Tp = await temps(P, id);
  const I = { Sem: await info(page, id.Sem), Casaco: await info(page, id.Casaco), Boneco: await info(page, id.Boneco), Fogo: await info(page, id.Fogo) };
  out.info = Object.fromEntries(Object.entries(I).map(([k, v]) => [k, { out: v.out, ambient: v.ambient, local: v.local, felt: v.felt, Fc: v.Fc, cloth: v.cloth, fire: v.fire, target: v.target, clothes: v.clothes.map(c => c.name) }]));
  S.cold = {
    T, ok: T.Sem.cold >= 60 && /a$/.test(String(T.Sem.frio)) && T.Casaco.cold < T.Sem.cold - 15 && T.Casaco.cold > T.Fogo.cold && T.Fogo.cold < 25 && T.Boneco.cold < T.Sem.cold - 10
      && T.Ref.cold == null && T.Sem.thermo?.f <= -10 && Tp.Sem.cold === T.Sem.cold && I.Casaco.cloth.cold >= 11 && I.Boneco.clothes.some(c => /coat/.test(c.name)) && I.Fogo.fire > 20,
  };
  // animação (treme + abraça o corpo) e pele azulada — no mestre e na jogadora
  const look1 = code => ev(code, `const app = window.vtt; const o = {}; for (const [k, id] of Object.entries(${JSON.stringify({ Sem: id.Sem, Ref: id.Ref, Fogo: id.Fogo })})) { const v = app.scenes.view(id); o[k] = { anim: v?.custom?.controller?.curAnim || null, tint: v?._tp ? +v._tp.U.value.x.toFixed(2) : null, mods: app.needs.mods(id)?.list?.map(x => x.icon).join('') || '' }; } return o;`);
  const A = { gm: await look1(page), player: await look1(P) };
  S.anim = { A, ok: /~.*C/.test(A.gm.Sem.anim || '') && /~.*S$/.test(A.gm.Sem.anim || '') && A.gm.Sem.tint > 0.5 && A.player.Sem.tint > 0.5 && (A.gm.Ref.tint || 0) < 0.05 && (A.gm.Fogo.tint || 0) < 0.1 && A.player.Sem.anim === A.gm.Sem.anim };
  // prints: lado a lado Ref (normal) × Sem (frio), de perto; e a fogueira
  await ev(page, `const pf = window.vtt.engine.postfx; if (pf?.settings) { pf.settings.dof = false; pf.applyExtras?.(); } return true;`);
  await look(page, [-3.9, 0, 0], { yaw: 0, dist: 3.2, height: 0.5, wait: 2500 });
  await page.screenshot({ path: `${outDir}/o-cold-ref-vs-cold.png` });
  await look(page, [-1.2, 0, 0], { yaw: 0, dist: 7.5, height: 1.4, wait: 1500 });
  await page.screenshot({ path: `${outDir}/o-cold-row.png` });
  await look(page, [5.8, 0, 0], { yaw: 20, dist: 5, height: 1.2, wait: 1500 });
  await page.screenshot({ path: `${outDir}/o-cold-fire.png` });
  // HUD da jogadora (token Sem selecionado)
  await ev(P, `window.vtt.interaction.select(['${id.Sem}']); window.vtt.needs.drawHud(); return true;`);
  await sleep(900);
  S.hud = await ev(P, `const el = document.querySelector('.needs-hud'); return { shown: !!el && el.style.display !== 'none', text: el?.innerText?.slice(0, 300) || '' };`);
  S.hud.ok = S.hud.shown && /🥶/.test(S.hud.text) && /🌡️/.test(S.hud.text) && /°C/.test(S.hud.text);
  await P.screenshot({ path: `${outDir}/o-cold-player-hud.png` });
  // perto da fogueira o frio derrete rápido (fonte com "derrete" 4×)
  await ev(page, `window.vtt.store.moveToken('${id.Sem}', [5.4, 0, 1.3], Math.PI / 2); return true;`);
  await sleep(9000);
  const T2 = await temps(page, { Sem: id.Sem });
  S.warmup = { before: T.Sem.cold, after: T2.Sem.cold, frio: T2.Sem.frio, ok: T2.Sem.cold < T.Sem.cold - 30 };
  // tirar o casaco: o alvo sobe
  S.unwear = await tryReq(P, 'temp.wear', { tokenId: id.Casaco, itemId: coat, on: false });
  const Iu = await info(page, id.Casaco);
  S.unwear.target = Iu.target.cold; S.unwear.ok = S.unwear.ok && Iu.target.cold > I.Casaco.target.cold + 20;
  // mestre: raio da fogueira 1 m → o token a 1,3 m deixa de receber calor; volta ao padrão
  await ev(page, `await window.vtt.store.updateEntity('${id['Fogueira QA']}', { heat: { radius: 1 } }); return true;`);
  const If = await info(page, id.Fogo);
  await ev(page, `await window.vtt.store.updateEntity('${id['Fogueira QA']}', { heat: null }); return true;`);
  const If2 = await info(page, id.Fogo);
  S.fireRadius = { small: If.fire, back: If2.fire, ok: If.fire === 0 && If2.fire > 20 };
  // mestre: regra de roupa ("jaqueta" aquece 5 → 12)
  const jac = await ev(page, `await window.vtt.inventory.add('${id.Casaco}', { kind: 'generic', name: 'Jaqueta velha', icon: '🧥', qty: 1 }); await new Promise(r => setTimeout(r, 300)); return window.vtt.inventory.get('${id.Casaco}').items.find(i => i.name === 'Jaqueta velha')?.id;`);
  await tryReq(P, 'temp.wear', { tokenId: id.Casaco, itemId: jac, on: true });
  const Ij1 = await info(page, id.Casaco);
  await ev(page, `const rules = window.vtt.temperature.cfg.clothes.map(r => /jaqueta/.test(r.match) ? { ...r, cold: 12 } : r); await window.vtt.socket.request('temp.cfg', { changes: { clothes: rules } }); return true;`);
  const Ij2 = await info(page, id.Casaco);
  await ev(page, `await window.vtt.socket.request('temp.cfg', { changes: { clothes: null } }); return true;`);
  S.clothRule = { before: Ij1.cloth.cold, after: Ij2.cloth.cold, ok: Ij1.cloth.cold >= 4 && Ij1.cloth.cold <= 6 && Ij2.cloth.cold >= 11 };
  // jogadora não muda temperatura pelo console
  const R = [];
  const refuse = async (t, p) => { const r = await tryReq(P, t, p); R.push({ t, ok: r.ok, e: r.e }); };
  await refuse('entity.update', { id: id.Sem, changes: { thermo: { a: 20, f: 20 } } });
  await refuse('entity.update', { id: id.Sem, changes: { 'needs.cold': 0 } });
  await refuse('entity.update', { id: id.Sem, changes: { tbuff: { cold: { v: 30, u: Date.now() + 9e8 } } } });
  await refuse('entity.update', { id: id.Sem, changes: { worn: ['x'] } });
  await refuse('entity.update', { id: id.Sem, changes: { thermal: { immune: true } } });
  await refuse('temp.cfg', { changes: { on: false } });
  await refuse('temp.token', { tokenIds: [id.Sem], thermal: { immune: true } });
  await refuse('temp.token', { tokenIds: [id.Sem], buff: { cold: { v: 40, min: 600 } } });
  await refuse('scene.update', { id: await ev(P, `return window.vtt.store.viewSceneId;`), changes: { temperature: { mode: 'fixed', base: 25 } } });
  await refuse('temp.wear', { tokenId: id.Ref, itemId: coat, on: true });
  S.refused = { R, ok: R.every(x => !x.ok) };
  out.pass = S.loaded.gm && S.loaded.player && S.wear.ok && Object.entries(S).filter(([k]) => k !== 'loaded' && k !== 'wear').every(([, v]) => v.ok);
  out.errors = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 12);
  await J.ctx.close();
  return out;
};
