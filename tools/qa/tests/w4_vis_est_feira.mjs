// W4 validação visual — feirinhas (item 16). TYPE=medieval-city|village (SIZE=medium, SEED=1). De dia.
// Para cada tenda/barraca de tipo (mercadoria) diferente, até MAXK: frente a 4 m (altura dos olhos), oblíquo 3/4 de perto e visão de cima.
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', TYPE = process.env.TYPE || 'medieval-city';
  const MAXK = +(process.env.MAXK || 5);
  const res = { SEED, SIZE, TYPE, shots: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); try { await import('/js/build/medieval.js'); } catch (e) {} try { await import('/js/build/city.js'); } catch (e) {} return 1;`, 120000);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED} });
    const m = g.map; globalThis.__w4 = m;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
    await st.updateScene(st.viewSceneId, flat);
    await t.sleep(6000);
    const E = m.entities;
    const stalls = E.filter(e => /^(pack:)?market-(tent|stall)$/.test(e.primitive || '')).map(e => ({ id: e.id, prim: e.primitive, name: e.name, pos: e.position, rot: e.rotation, params: e.params }));
    const vend = E.filter(e => e.kind === 'token' && /feirante|freguês/.test(e.name || '')).map(e => ({ n: e.name, p: e.position, pose: e.pose }));
    const hist = {}; for (const e of E) { const k = (e.primitive || e.kind).replace(/^pack:/, ''); if (/stall|tent|crate|barrel|sack|basket|cart|food|fruit|bread|fish|meat|weapon|anvil|pot/.test(k)) hist[k] = (hist[k] || 0) + 1; }
    return { n: E.length, stalls, vend, hist };`, 900000);
  res.inv = { n: r.n, stalls: r.stalls.map(s => ({ prim: s.prim, name: s.name, pos: s.pos, params: s.params })), vend: r.vend, hist: r.hist };
  // escolhe uma tenda de cada mercadoria
  const seen = new Set(), pick = [];
  for (const s of r.stalls) { const k = s.name; if (seen.has(k)) continue; seen.add(k); pick.push(s); }
  await sleep(2000);
  const put = async (name, cam, tgt) => {
    await ev(page, `const f = window.__t; f.cam(${cam.join(',')}, ${tgt.join(',')}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
    res.shots[name] = await shot(page, `${outDir}/w4_vis_est_feira_${TYPE}_${name}.png`, { frames: 3 });
  };
  let i = 0;
  for (const s of pick.slice(0, MAXK)) {
    i++;
    const p = s.pos, rot = s.rot?.[1] || 0, fx = Math.sin(rot), fz = Math.cos(rot), sx = Math.cos(rot), sz = -Math.sin(rot);
    const tag = i + '_' + (s.name || '').replace(/[^a-z0-9]/gi, '').slice(0, 14);
    await put(tag + '_frente', [p[0] + fx * 3.6, p[1] + 1.8, p[2] + fz * 3.6 + 0.001], [p[0], p[1] + 1.0, p[2]]);
    await put(tag + '_obl', [p[0] + fx * 2.6 + sx * 2.4, p[1] + 2.2, p[2] + fz * 2.6 + sz * 2.4], [p[0], p[1] + 0.9, p[2]]);
  }
  // visão geral da praça (de cima) no centro das tendas
  if (r.stalls.length) {
    const cx = r.stalls.reduce((a, s) => a + s.pos[0], 0) / r.stalls.length, cz = r.stalls.reduce((a, s) => a + s.pos[2], 0) / r.stalls.length;
    const ys = r.stalls[0].pos[1];
    await put('praca_obl', [cx + 14, ys + 11, cz + 14], [cx, ys, cz]);
    await put('praca_topo', [cx, ys + 30, cz + 0.5], [cx, ys, cz]);
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0;
  return res;
};
