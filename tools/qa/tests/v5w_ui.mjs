// Pacote W (V5, pedido 115): criador de monstros de terror no app de verdade (mestre + jogadora).
// 3 monstros montados com CLIQUES no criador (gigante de elmo com cutelo e correntes; aracnídeo de olhos demais;
// fantasma), prints de frente/lado/andando, os 15 presets no mapa, 🎲 aleatório, ficha D&D de monstro, menu do monstro
// (grito), jogadora sem a aba e recusada pelo servidor (horror.save, entity.create, entity.update).
import { joinGMdnd, joinAsPlayer, ev, look } from './v5w_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const checks = [];
  const ok = (name, pass, info) => checks.push({ name, pass: !!pass, info });
  const roomId = await joinGMdnd(page, base);
  await ev(page, `const st = window.vtt.store; await st.updateScene?.(st.viewSceneId, { environment: { ...st.scene.environment, timeOfDay: 13 } }).catch(() => {}); return true;`);

  // ---------------------------------------------------------------- aba 🧟 Terror
  const tabBtn = await page.$('.sidebar .tabs button[title="Terror"]');
  ok('aba 🧟 Terror para o mestre', !!tabBtn);
  await tabBtn?.click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${outDir}/w_panel.png` });
  const cards = await page.$$eval('.hxp-card', els => els.length);
  ok('aba lista as 15 criaturas prontas', cards >= 15, cards);

  // ---------------------------------------------------------------- monstro 1 pelo criador (cliques)
  const openCreator = async () => { await page.click('.hxp-top button.primary'); await page.waitForSelector('.hx-stage canvas', { timeout: 15000 }); await page.waitForTimeout(1500); };
  const tab = t => page.click(`.hx .tabs-head button[title="${t}"]`);
  const chip = (v, nth = 0) => page.evaluate(([v, nth]) => { const b = [...document.querySelectorAll(`.hx .tab-pane.active button.chip[data-v="${v}"]`)][nth]; b?.click(); return !!b; }, [v, nth]);
  const setRange = (k, v) => page.evaluate(([k, v]) => { const i = document.querySelector(`.hx input[data-k="${k}"]`); if (!i) return false; i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); return true; }, [k, v]);
  const setName = async n => { await page.fill('.hx-left input[placeholder="Nome do monstro"]', n); };
  const createNow = async () => { const before = await ev(page, `return Object.keys(window.vtt.store.scene.entities).length;`); await page.click('.hx-actions button.primary'); await page.waitForTimeout(4000); const after = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.media?.recipe?.horror).map(e => e.id);`); return { before, after }; };
  const lastHorror = () => ev(page, `const l = Object.values(window.vtt.store.scene.entities).filter(e => e.media?.recipe?.horror); const e = l[l.length - 1]; return e ? { id: e.id, name: e.name, h: e.media.recipe.horror, height: e.media.recipe.body.height, size: e.size, actorId: e.actorId, sfx: !!e.horror?.sfx } : null;`);

  await openCreator();
  await tab('Corpo'); await chip('gigante');
  await tab('Partes'); await chip(4); await chip('elmo_cunha'); await chip(true, 1); // costelas
  await tab('Arma'); await chip('cutelo'); await setRange('chains', 2);
  await tab('Pele'); await chip('queimada');
  await setName('Algoz W1');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${outDir}/w_creator_1.png` });
  await page.click('.hx-left button.chip[data-anim="walk"]'); await page.waitForTimeout(2200);
  await page.screenshot({ path: `${outDir}/w_creator_1_walk.png` });
  const c1 = await createNow();
  const m1 = await lastHorror();
  ok('monstro 1 criado pelo criador (gigante, elmo de cunha, 4 braços, cutelo, 2 correntes, queimado)', m1 && m1.name === 'Algoz W1' && m1.h.body === 'gigante' && m1.h.head === 'elmo_cunha' && m1.h.arms === 4 && m1.h.weapon === 'cutelo' && m1.h.chains === 2 && m1.h.material === 'queimada' && m1.h.ribs, m1);

  // ---------------------------------------------------------------- monstro 2: aracnídeo
  await page.click('.sidebar .tabs button[title="Terror"]').catch(() => { });
  await openCreator();
  await tab('Corpo'); await chip('aranha');
  await tab('Partes'); await chip('muitos'); await chip('presas'); await setRange('tentacles', 3);
  await tab('Pele'); await chip('mofo');
  await tab('Movimento'); await chip('raiva');
  await setName('Tecelã W2');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${outDir}/w_creator_2.png` });
  await createNow();
  const m2 = await lastHorror();
  ok('monstro 2 (aracnídeo, olhos demais, presas, 3 tentáculos)', m2 && m2.h.body === 'aranha' && m2.h.eyes === 'muitos' && m2.h.mouth === 'presas' && m2.h.tentacles === 3, m2);

  // ---------------------------------------------------------------- monstro 3: fantasma
  await openCreator();
  await tab('Corpo'); await chip('fantasma');
  await tab('Partes'); await chip('vazios'); await chip('mandibula'); await chip('longo');
  await tab('Movimento'); await chip('grito');
  await setName('Lamento W3');
  await page.click('.hx-left button.chip[data-anim="scream"]'); await page.waitForTimeout(1200);
  await page.screenshot({ path: `${outDir}/w_creator_3_scream.png` });
  await createNow();
  const m3 = await lastHorror();
  ok('monstro 3 (fantasma, órbitas vazias, mandíbula deslocada, cabelo no rosto, translúcido)', m3 && m3.h.body === 'fantasma' && m3.h.eyes === 'vazios' && m3.h.mouth === 'mandibula' && m3.h.ghost > 0.3, m3);

  // ---------------------------------------------------------------- arruma os 3 e fotografa (frente / lado / andando)
  const ids = [m1?.id, m2?.id, m3?.id];
  await ev(page, `const st = window.vtt.store; const ids = ${JSON.stringify(ids)};
    await st.updateEntities?.(ids.map((id, i) => ({ id, changes: { position: [i * 3 - 3, 0, 0], facing: Math.PI / 2 } }))).catch(async () => { for (const [i, id] of ids.entries()) await st.updateEntity(id, { position: [i * 3 - 3, 0, 0], facing: Math.PI / 2 }); });
    await new Promise(r => setTimeout(r, 2500)); return true;`);
  // facing = π/2 → o token olha para +Z (câmera em +Z vê a frente)
  await look(page, [0, 0, 0], { yaw: 0, dist: 8.5, height: 1.8, ty: 1.3, wait: 4000 });
  await page.screenshot({ path: `${outDir}/w_three_front.png` });
  await look(page, [0, 0, 0], { yaw: 90, dist: 8.5, height: 1.8, ty: 1.3, wait: 3500 });
  await page.screenshot({ path: `${outDir}/w_three_side.png` });
  // andando: move os 3 em direção à câmera
  await look(page, [0, 0, 2], { yaw: 35, dist: 9, height: 2.2, ty: 1.2, wait: 500 });
  const walk = await ev(page, `const app = window.vtt, st = app.store; const ids = ${JSON.stringify(ids)};
    const anims = new Set();
    for (let k = 1; k <= 10; k++) {
      for (const [i, id] of ids.entries()) st.updateEntity(id, { position: [i * 3 - 3, 0, k * 0.45], facing: Math.PI / 2 }).catch(() => {});
      await new Promise(r => setTimeout(r, 330));
      for (const id of ids) { const a = app.scenes.view(id)?.custom?.controller?.curAnim; if (a) anims.add(a); }
    }
    return [...anims];`);
  await page.screenshot({ path: `${outDir}/w_three_walking.png` });
  ok('andando usa as animações do monstro (pesado/aranha/flutuar)', Array.isArray(walk) && walk.some(a => /hx_heavy|hx_charge/.test(a)) && walk.some(a => /hx_spider/.test(a)) && walk.some(a => /hx_float/.test(a)), walk);

  // ---------------------------------------------------------------- ficha D&D do monstro
  const sheet = await ev(page, `const st = window.vtt.store; const e = st.scene.entities[${JSON.stringify(m1?.id)}]; const a = e?.actorId && st.actor(e.actorId);
    return a ? { type: a.type, nd: a.data?.nd, ca: a.data?.ca, pv: a.data?.pv, ataques: (a.data?.ataques || []).map(x => x.name).slice(0, 6), mid: a.data?.monstroId, acoes: (a.data?.acoes || []).map(x => x.name) } : null;`);
  ok('ficha D&D de monstro (ND, CA, PV, cutelo, Presença Aterrorizante)', sheet && sheet.type === 'monstro' && sheet.nd > 0 && sheet.ca > 10 && sheet.pv?.max > 20 && sheet.ataques.some(n => /Cutelo/.test(n)) && sheet.acoes.some(n => /Presença/.test(n)) && /^terror:/.test(sheet.mid), sheet);

  // ---------------------------------------------------------------- grito pelo menu (anim sincronizada)
  const scream = await ev(page, `const app = window.vtt; await app.horror.scream(${JSON.stringify(m3?.id)}); await new Promise(r => setTimeout(r, 700)); return app.scenes.view(${JSON.stringify(m3?.id)})?.custom?.controller?.curAnim;`);
  ok('😱 Gritar toca hx_scream no token', scream === 'hx_scream', scream);
  await look(page, [3, 0, 4.5], { yaw: 0, dist: 4, height: 1.2, ty: 1.2, wait: 250 });
  await page.screenshot({ path: `${outDir}/w_ghost_scream.png` });

  // ---------------------------------------------------------------- desmembrar como qualquer token (braço e cabeça)
  const dism = await ev(page, `const app = window.vtt, st = app.store, id = ${JSON.stringify(m1?.id)};
    await st.updateEntity(id, { limbs: { armL: true, head: true } });
    await new Promise(r => setTimeout(r, 2500));
    const c = app.scenes.view(id)?.custom?.controller; return { limbs: c?.limbs, drawn: !!c?.everDrawn, anim: c?.curAnim };`);
  await look(page, [-3, 0, 4.5], { yaw: 20, dist: 5, height: 1.6, ty: 1.4, wait: 2500 });
  await page.screenshot({ path: `${outDir}/w_dismembered.png` });
  ok('monstro desmembrado (braço e cabeça) continua pintado', dism?.limbs === 'aL,h' && dism.drawn, dism);

  // ---------------------------------------------------------------- 15 presets no mapa + aleatório
  const pres = await ev(page, `const app = window.vtt; const out = []; const t0 = performance.now();
    for (const [i, p] of app.horror.PRESETS.entries()) { const ids = await app.horror.spawn(p.design, { position: [(i % 5) * 2.6 - 5.2, 0, -8 - Math.floor(i / 5) * 3.2], select: false }); out.push(ids[0]); }
    await new Promise(r => setTimeout(r, 6000));
    const painted = out.filter(id => app.scenes.view(id)?.custom?.controller?.everDrawn).length;
    return { n: out.length, painted, ms: Math.round(performance.now() - t0) };`, 240000);
  ok('15 presets criados e pintados', pres?.n === 15 && pres.painted === 15, pres);
  await look(page, [0, 0, -11.2], { yaw: 0, dist: 14, height: 5, ty: 0.8, wait: 5000 });
  await page.screenshot({ path: `${outDir}/w_presets.png` });
  const randBefore = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.media?.recipe?.horror).length;`);
  await page.click('.sidebar .tabs button[title="Terror"]').catch(() => { });
  await page.waitForTimeout(500);
  await page.evaluate(() => [...document.querySelectorAll('.hxp-top button')].find(b => /Aleatório/.test(b.textContent))?.click());
  await page.waitForTimeout(5000);
  const randAfter = await ev(page, `const l = Object.values(window.vtt.store.scene.entities).filter(e => e.media?.recipe?.horror); return { n: l.length, last: l[l.length - 1]?.name };`);
  ok('🎲 aleatório no mapa', randAfter?.n === randBefore + 1, { randBefore, randAfter });

  // ---------------------------------------------------------------- jogadora
  const pmsgs = [];
  const { ctx: pctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Jogadora W', pmsgs);
  await pp.waitForTimeout(2000);
  const pr = await ev(pp, `const app = window.vtt, st = app.store;
    const tabs = [...document.querySelectorAll('.sidebar .tabs button')].map(b => b.title);
    const out = { tabs, hasTerror: tabs.includes('Terror') };
    try { await app.socket.request('horror.save', { design: { name: 'X' } }); out.save = 'aceito'; } catch (e) { out.save = e.message; }
    try { await app.socket.request('horror.list', {}); out.list = 'aceito'; } catch (e) { out.list = e.message; }
    // ficha própria → token próprio de monstro (o servidor recusa)
    let a = st.myActor?.();
    if (!a) { await app.socket.request('actor.create', { actor: { name: 'Lia W', type: 'personagem', systemId: 'dnd5e', data: {} } }); await new Promise(r => setTimeout(r, 600)); a = st.myActor?.(); }
    const { createEntity } = await import('/js/shared/entities.js');
    const { designToRecipe, PRESETS } = await import('/js/horror/spec.js');
    try { await st.createEntities([createEntity('token', { name: 'Monstro da jogadora', actorId: a?.id, position: [0, 0, 6], media: { type: 'doll', recipe: designToRecipe(PRESETS[0].design) }, horror: { id: 'carrasco' } })]); out.create = 'aceito'; } catch (e) { out.create = e.message; }
    try { const r = await st.createEntities([createEntity('token', { name: 'Lia', actorId: a?.id, position: [1, 0, 6] })]); out.ownToken = r?.ids?.[0] || null; } catch (e) { out.ownToken = 'erro ' + e.message; }
    if (out.ownToken && !String(out.ownToken).startsWith('erro')) { try { await st.updateEntity(out.ownToken, { media: { type: 'doll', recipe: designToRecipe(PRESETS[2].design) } }); out.update = 'aceito'; } catch (e) { out.update = e.message; } }
    out.horrorApi = typeof app.horror?.open;
    return out;`);
  ok('jogadora: sem a aba 🧟 Terror', pr && !pr.hasTerror, pr?.tabs);
  ok('jogadora: servidor recusa horror.save/horror.list', /mestre/.test(pr?.save || '') && /mestre/.test(pr?.list || ''), pr);
  ok('jogadora: servidor recusa criar token de monstro e transformar o próprio token', /mestre/.test(pr?.create || '') && /mestre/.test(pr?.update || ''), pr);
  await pp.screenshot({ path: `${outDir}/w_player.png` });
  await pctx.close();

  const pageErrors = msgs.filter(m => m.startsWith('[pageerror]')).concat(pmsgs.filter(m => m.includes('pageerror')));
  ok('sem erro de página', !pageErrors.length, pageErrors.slice(0, 5));
  return { pass: checks.every(c => c.pass), checks };
};
