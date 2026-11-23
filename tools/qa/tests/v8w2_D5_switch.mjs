// V8 W2 D5 (teste de circuito de verdade): cria um restaurante na cena, aciona cada interruptor (toggle pelo
// store.interact, o mesmo caminho do jogo) e confere que TODOS os membros do circuito respondem: luzes (off) e
// aparelhos (powered). Desliga, confere; liga, confere. Conta pack:dining-set na cena para registrar a fusão.
// Env: CULTURE (padrão japanese), SEED (padrão 1), SIZE (padrão medium). Ex.: node run.mjs http://localhost:3750 tests/v8w2_D5_switch.mjs out/d5s
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const CUL = process.env.CULTURE || 'japanese', SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium';
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('restaurant', { size: '${SIZE}', seed: ${SEED}, style: 'modern', culture: '${CUL}' });
    await t.sleep(2500);
    const all = () => Object.values(st.scene.entities);
    const members = cid => all().filter(e => e.circuit === cid && e.interact?.type !== 'switch');
    const check = (cid, on) => {
      const bad = [];
      for (const e of members(cid)) {
        if (e.kind === 'light' || e.kind === 'emitter') { if (!!e.off === on) bad.push(e.id + ':' + e.kind + ':off=' + e.off); }
        else if (e.kind === 'prop' && (e.powered ?? true) !== on) bad.push(e.id + ':' + (e.primitive || e.name) + ':powered=' + e.powered);
      }
      return bad;
    };
    const switches = all().filter(e => e.kind === 'prop' && e.interact?.type === 'switch');
    const cids = [...new Set(switches.map(s => s.interact.circuit).filter(Boolean))];
    const out = [];
    for (const cid of cids) {
      const sws = switches.filter(s => s.interact.circuit === cid);
      const n = members(cid).length;
      await st.interact(sws[0].id, 'toggle'); await t.sleep(1200);
      const offBad = check(cid, false);
      await st.interact(sws[0].id, 'toggle'); await t.sleep(1200);
      const onBad = check(cid, true);
      out.push({ circuit: cid.replace(/^[^:]*-[^:]*:/, ''), switches: sws.length, members: n, offBad: offBad.length, onBad: onBad.length, sample: offBad.concat(onBad).slice(0, 3) });
    }
    return { n: g.n, sets: all().filter(e => e.primitive === 'pack:dining-set').length, circuits: out };
  `, 900000);
  const res = r.r || {};
  if (!res.circuits) return { pass: false, e: String(r.e || '').slice(0, 400) };
  const pass = res.circuits.length > 0 && res.circuits.every(c => c.members > 0 && c.offBad === 0 && c.onBad === 0);
  return { pass, culture: CUL, seed: SEED, entities: res.n, diningSets: res.sets, circuits: res.circuits };
};
