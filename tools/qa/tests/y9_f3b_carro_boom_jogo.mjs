// V9 (3.2c) no jogo — caso central: com o carro prestes a explodir, a jogadora corre em 3ª pessoa para fora do raio e não
// toma dano; o token parado ao lado toma.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';
import { connect, sleep } from './y9_f3b_p1_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const port = +new URL(base).port;
  const room = await joinAsGM(page, base);
  const PL = await joinAsPlayer(browser, base, room, 'Corredora', msgs);
  const pp = PL.page;
  const W = await connect(port, room, { gm: true, name: 'Motor QA' });
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const uid = Object.values(st.state.users).find(u => u.name === 'Corredora')?.id;
    const stats = { hp: { value: 100, max: 100 } };
    await st.createEntities([
      createEntity('prop', { name: 'CarroBomba', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0] }),
      createEntity('token', { name: 'Corre', position: [2.6, 0, 0], ownerIds: [uid], size: [0.8, 1.7], stats }),
      createEntity('token', { name: 'Fica', position: [-2.6, 0, 0], size: [0.8, 1.7], stats }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    for (let i = 0; i < 160 && !app.vehicles.manager.metaOf(E('CarroBomba')); i++) await new Promise(r => setTimeout(r, 250));
    return { car: E('CarroBomba'), run: E('Corre'), stay: E('Fica'), sid: st.viewSceneId };`, 90000);
  await sleep(5000);
  await look(page, [4, 0, 0], { yaw: 0, dist: 22, height: 10 });
  await ev(pp, `const app = window.vtt; for (let i = 0; i < 100 && !app.scenes.view('${ids.run}'); i++) await new Promise(r => setTimeout(r, 200)); app.cameras.setMode('follow', { view: app.scenes.view('${ids.run}') }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  await ev(page, `const st = window.vtt.store;
    const hp = t => { const a = t.actorId ? st.actor(t.actorId) : null; if (!a) return t.stats.hp.value; const k = st.system(a.systemId)?.damageResource || 'pv', v = a.data?.[k]; return v ? v.value : null; };
    window.__hp0 = { run: hp(st.entity('${ids.run}')), stay: hp(st.entity('${ids.stay}')) }; return 1;`);
  await W.req('destr.damage', { sceneId: ids.sid, id: ids.car, amount: 100000 });
  out.flight = await ev(pp, `
    const app = window.vtt, THREE = await import('three');
    app.cameras.followMoveInput = () => new THREE.Vector3(1, 0, 0);
    await new Promise(r => setTimeout(r, 1500));
    const audit = app.interaction.auditMs ?? null;
    await new Promise(r => setTimeout(r, 7500));
    delete app.cameras.followMoveInput;
    return { audit, pos: app.scenes.view('${ids.run}').displayPos.toArray() };`, 40000);
  await sleep(3000);
  out.after = await ev(page, `
    const st = window.vtt.store, c = st.entity('${ids.car}'), r = st.entity('${ids.run}'), s = st.entity('${ids.stay}');
    const hp = t => { const a = t.actorId ? st.actor(t.actorId) : null; if (!a) return t.stats.hp.value; const k = st.system(a.systemId)?.damageResource || 'pv', v = a.data?.[k]; return v ? v.value : null; };
    const h0 = window.__hp0 || {};
    return { boom: !!c.wreck?.boom, run: { hp: hp(r), hp0: h0.run, pose: r.pose || null, wounds: (r.wounds || []).length, x: window.vtt.scenes.view('${ids.run}').displayPos.x }, stay: { hp: hp(s), hp0: h0.stay, pose: s.pose || null, wounds: (s.wounds || []).length } };`);
  ck('o carro explodiu', out.after.boom, out.after);
  ck('quem correu para fora do raio (> 6,5 m) não tomou dano', out.flight.pos[0] > 9 && out.after.run.hp === out.after.run.hp0 && !out.after.run.wounds, { ...out.flight, ...out.after.run });
  ck('quem ficou tomou dano', out.after.stay.hp < out.after.stay.hp0, out.after.stay);
  await page.screenshot({ path: outDir + '/depois-da-explosao.png' });
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error|\[update\]|\[veículos\]/.test(m)).slice(0, 10);
  ck('sem erros de página', !out.errors.length, out.errors);
  await W.close();
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
