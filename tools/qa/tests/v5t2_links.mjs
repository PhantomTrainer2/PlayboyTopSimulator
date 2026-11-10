// Pacote T2 (V5, pedido 62): enigma resolvido → alavanca da V4 com vínculos (circuito) → a corrente dela também roda
// (a alavanca abre uma porta). E o reset desfaz.
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';

export default async ({ page, base, msgs }) => {
  const out = { checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const D = await st.createEntities([{ kind: 'wall', a: [-3, 6], b: [3, 6], height: 3 }, { kind: 'door', a: [-0.6, 6], b: [0.6, 6], state: 'closed', name: 'Porta do circuito' }]);
    const door = D.ids[1];
    const L = await st.createEntities([{ kind: 'prop', name: 'Alavanca V4', primitive: 'lever', position: [2, 0, 4], interact: { type: 'lever', state: 'off', links: [{ targetId: door, action: 'open', when: 'on' }] } }]);
    const lever = L.ids[0];
    const p = await app.puzzles.create('runes', [0, 0, 0], { rotation: 0, seed: 3 });
    await __t2.sleep(800);
    await app.puzzles.edit(p.ctrl.id, { effects: [{ targetId: lever, action: 'on' }] });
    await __t2.sleep(300);
    await app.socket.request('puzzle.solve', { sceneId: st.viewSceneId, id: p.ctrl.id });
    await __t2.sleep(800);
    const a = { lever: st.entity(lever).interact.state, door: st.entity(door).state };
    await app.socket.request('puzzle.reset', { sceneId: st.viewSceneId, id: p.ctrl.id });
    await __t2.sleep(800);
    return { solved: a, reset: { lever: st.entity(lever).interact.state, solved: st.entity(p.ctrl.id).puzzle.solved } };`, 60000);
  out.r = r.ok ? r.r : r.e;
  out.checks.chain = r.ok && r.r.solved.lever === 'on' && r.r.solved.door === 'open';
  out.checks.reset = r.ok && r.r.reset.lever === 'off' && r.r.reset.solved === false;
  out.pass = Object.values(out.checks).every(Boolean) && !msgs.some(m => /pageerror/.test(m));
  return out;
};
