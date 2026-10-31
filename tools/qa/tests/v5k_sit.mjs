// V5-K (97 e 98): sentar no chão do jeito da classe (estilo Ragnarok) e do jeito escolhido pela jogadora (salvo no
// token, sincronizado para o mestre); posturas nos assentos (escolha × automático do pacote D). Prints de frente e
// de lado. Servidor recusa: jogadora mudando o jeito/estilo de um token que não é dela e valores inválidos.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, setup, look, anims, sleep } from './v5k_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await setup(page, { tree: null, wallZ: -6, chair: [7, 0, 0], sofa: [9.2, 0, 0], tokens: [
    { name: 'Monge', kind: 'doll', at: [-4, 0, 0], cls: 'monge' }, { name: 'Samurai', kind: 'doll', at: [-2.4, 0, 0], cls: 'samurai' },
    { name: 'SemClasse', kind: 'doll', at: [-0.8, 0, 0] }, { name: 'Barbaro', kind: 'png', at: [0.8, 0, 0], cls: 'barbaro' },
    { name: 'Ninja', kind: 'image', at: [2.4, 0, 0], cls: 'ninja' }, { name: 'Guerreira', kind: 'doll', at: [4, 0, 0], cls: 'guerreiro' },
    { name: 'Cadeira1', kind: 'doll', at: [7, 0, 1.4] }, { name: 'Sofa1', kind: 'doll', at: [8.6, 0, 1.4] }, { name: 'Sofa2', kind: 'doll', at: [9.8, 0, 1.4] },
  ] });
  const ids = S.ids;
  const floor = ['Monge', 'Samurai', 'SemClasse', 'Barbaro', 'Ninja', 'Guerreira'].map(n => ids[n]);
  await ev(page, `for (const id of ${JSON.stringify(floor)}) await window.vtt.actions.setPose(id, 'sit_floor'); return 1;`);
  await sleep(2500);
  out.byClass = await anims(page, { Monge: ids.Monge, Samurai: ids.Samurai, SemClasse: ids.SemClasse, Barbaro: ids.Barbaro, Guerreira: ids.Guerreira });
  // quadril no chão: o ponto mais baixo do desenho (pés/joelhos) fica perto do chão (offset do quadro × altura do assento da pose)
  out.seatY = await ev(page, `const o = {}; for (const [k, id] of Object.entries(${JSON.stringify({ Monge: ids.Monge, Samurai: ids.Samurai, Guerreira: ids.Guerreira })})) { const v = window.vtt.scenes.view(id); o[k] = +v.mesh.position.y.toFixed(3); } return o;`);
  await look(page, [0, 0, 0], { yaw: 0, dist: 9, height: 1.2, wait: 3500 });
  await page.screenshot({ path: `${outDir}/sit-floor-front.png` });
  await look(page, [0, 0, 0], { yaw: 70, dist: 8, height: 1.0, wait: 3000 });
  await page.screenshot({ path: `${outDir}/sit-floor-side.png` });

  // jogadora escolhe o jeito do próprio token
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  const uid = await ev(J.page, `return window.vtt.store.user.id;`);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(ids.Guerreira)}, { ownerIds: [${JSON.stringify(uid)}] }); return 1;`);
  await sleep(1200);
  out.playerSet = await ev(J.page, `return await window.vtt.social.setSitStyle([${JSON.stringify(ids.Guerreira)}], 'hug');`);
  await sleep(1800);
  out.gmSees = { style: await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.Guerreira)}).sitStyle;`), anim: (await anims(page, { g: ids.Guerreira })).g };
  out.playerSees = (await anims(J.page, { g: ids.Guerreira })).g;
  const req = (t, m) => ev(J.page, `try { return { ok: true, r: await window.vtt.socket.request(${JSON.stringify(t)}, { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(m)} }) }; } catch (e) { return { ok: false, e: e.message }; }`);
  out.refuse = {
    sitOnNpc: await req('entity.update', { id: ids.Monge, changes: { sitStyle: 'hug' } }),
    walkOnNpc: await req('entity.update', { id: ids.Monge, changes: { walkStyle: 'brute' } }),
    seatOnNpc: await req('entity.update', { id: ids.Monge, changes: { seatStyle: 'slouch' } }),
    invalid: await req('entity.update', { id: ids.Guerreira, changes: { sitStyle: 'voando' } }),
    invalidWalk: await req('entity.update', { id: ids.Guerreira, changes: { walkStyle: 'moonwalk' } }),
  };
  out.monge = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(ids.Monge)}); return { sitStyle: e.sitStyle || null, walkStyle: e.walkStyle || null };`);
  await J.ctx.close();

  // assentos: cadeira com "pernas cruzadas", sofá automático (pacote D: braços abertos) e sofá "esparramado"
  await ev(page, `const a = window.vtt.actions, so = window.vtt.social, I = ${JSON.stringify(ids)};
    await so.setSeatStyle([I.Cadeira1], 'cross'); await so.setSeatStyle([I.Sofa2], 'slouch');
    await a.sit(I.Cadeira1, ${JSON.stringify(S.chair)}); await a.sit(I.Sofa1, ${JSON.stringify(S.sofa)}, [8.6, 0, 0.4]); await a.sit(I.Sofa2, ${JSON.stringify(S.sofa)}, [9.8, 0, 0.4]); return 1;`);
  await sleep(3500);
  out.seats = await anims(page, { Cadeira1: ids.Cadeira1, Sofa1: ids.Sofa1, Sofa2: ids.Sofa2 });
  await look(page, [8.2, 0, 0], { yaw: 0, dist: 5, height: 0.9, wait: 3500 });
  await page.screenshot({ path: `${outDir}/seats-front.png` });
  await look(page, [8.2, 0, 0], { yaw: 60, dist: 5, height: 0.9, wait: 3000 });
  await page.screenshot({ path: `${outDir}/seats-side.png` });
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  out.pass = out.byClass.Monge === 'sitf_lotus' && out.byClass.Samurai === 'sitf_seiza' && out.byClass.SemClasse === 'sit_floor'
    && (!S.puppetOk || out.byClass.Barbaro === 'sitf_sprawl') && out.byClass.Guerreira === 'sitf_knee'
    && out.playerSet === 1 && out.gmSees.style === 'hug' && out.gmSees.anim === 'sitf_hug' && out.playerSees === 'sitf_hug'
    && Object.values(out.refuse).every(r => !r.ok) && !out.monge.sitStyle && !out.monge.walkStyle
    && out.seats.Cadeira1 === 'sit_cross' && out.seats.Sofa1 === 'sit_arms' && out.seats.Sofa2 === 'sit_slouch'
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
