// W4 validação visual — fotos de perto de peças específicas de um estabelecimento.
// GEN=tipo[:sub] TARGETS=prim1,prim2:2,... (primitiva sem "pack:"; :n = quantas ocorrências) DIST=4.5 SEED=1 SIZE=medium
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium';
  const [type, sub] = (process.env.GEN || 'school').split(':');
  const TARGETS = (process.env.TARGETS || '').split(',').filter(Boolean).map(s => { const [p, n] = s.split(':'); return { p, n: +(n || 1) }; });
  const DIST = +(process.env.DIST || 4.5);
  const tag = (type + (sub ? '_' + sub : '')).replace(/[^a-z0-9_-]/gi, '');
  const extra = {}; if (sub) { if (type === 'shop') extra.shopKind = sub; else if (type === 'restaurant') extra.culture = sub; else extra.layout = sub; }
  const res = { type, shots: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); try { await import('/js/places/foodTypes.js'); } catch (e) {} try { await import('/js/build/garage.js'); await import('/js/build/cyberGarage.js'); await import('/js/build/towers.js'); await import('/js/build/monsterCamp.js'); } catch (e) {} const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`, 120000);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: ${JSON.stringify(process.env.STYLE || 'modern')} }, ${JSON.stringify(extra)}));
    const m = g.map; globalThis.__w4 = m;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
    await st.updateScene(st.viewSceneId, flat);
    await t.sleep(3500);
    const roofs = Object.values(st.scene.entities).filter(e => e.roof);
    if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
    for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
    await t.sleep(1500);
    const pr = e => (e.primitive || '').replace(/^pack:/, '');
    const byP = {}; for (const e of m.entities) if (e.primitive) (byP[pr(e)] ||= []).push({ n: e.name, pos: e.position, rot: e.rotation, level: e.level || 0 });
    const toks = m.entities.filter(e => e.kind === 'token').map(e => ({ n: e.name, p: e.position, pose: e.pose, lvl: e.level || 0 }));
    return { byP, toks };`, 900000);
  res.positions = {}; for (const T of TARGETS) res.positions[T.p] = (r.byP[T.p] || []).slice(0, 6);
  res.toks = r.toks.slice(0, 40);
  const put = async (name, cam, tgt) => {
    await ev(page, `const f = window.__t; f.cam(${cam.join(',')}, ${tgt.join(',')}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
    res.shots[name] = await shot(page, `${outDir}/w4_vis_est_${tag}_${name}.png`, { frames: 3 });
  };
  for (const T of TARGETS) {
    const list = r.byP[T.p] || [];
    for (const [i, e] of list.slice(0, T.n).entries()) {
      const p = e.pos, rot = e.rot?.[1] || 0, fx = Math.sin(rot), fz = Math.cos(rot), sx = Math.cos(rot), sz = -Math.sin(rot);
      const y0 = (p[1] || 0) + (e.level || 0) * 0;
      await put(T.p + i + '_f', [p[0] + fx * DIST, y0 + 1.7, p[2] + fz * DIST + 0.001], [p[0], y0 + 1.0, p[2]]);
      await put(T.p + i + '_o', [p[0] + fx * DIST * 0.6 + sx * DIST * 0.7, y0 + 2.8, p[2] + fz * DIST * 0.6 + sz * DIST * 0.7], [p[0], y0 + 0.9, p[2]]);
    }
  }
  for (const [nm, c, t] of JSON.parse(process.env.CAMS || '[]')) await put(nm, c, t);
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0;
  return res;
};
