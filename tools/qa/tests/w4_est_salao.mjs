// W4 (estabelecimentos): mede salões (mesas, clientes, entidades, draw calls de cima) e posições de peças.
// TYPES=cafe,restaurant:italian (id[:culture|kind]), SEED=1, SIZE=medium, STYLE=modern, PRIMS=regex das primitivas a listar (ex.: church-altar|wine-rack).
// Saída: por tipo { n (entidades), tables, chairs, tokens, seated, calls, tris, xs/zs das mesas (espalhamento), pos das PRIMS } + 1 print de cima.
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', STYLE = process.env.STYLE || 'modern';
  const TYPES = (process.env.TYPES || 'cafe').split(',').filter(Boolean), PRIMS = process.env.PRIMS || '';
  const res = { SEED, SIZE, types: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); try { await import('/js/places/foodTypes.js'); } catch (e) {} return 1;`, 120000);
  await ev(page, `const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`);
  for (const spec of TYPES) {
    const [type, sub] = spec.split(':');
    const tag = (type + (sub ? '_' + sub : '')).replace(/[^a-z0-9_-]/gi, '');
    const extra = {};
    if (sub) { if (type === 'shop') extra.shopKind = sub; else if (type === 'restaurant') extra.culture = sub; else extra.layout = sub; }
    const out = res.types[tag] = {};
    try {
      const r = await ev(page, `
        const t = window.__t, app = t.app, st = app.store;
        const { createScene } = await import('/js/shared/entities.js');
        const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
        st.viewScene(sc.id); await t.sleep(1200);
        await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
        const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: ${JSON.stringify(STYLE)} }, ${JSON.stringify(extra)}));
        const m = g.map; globalThis.__w4 = m;
        const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
        flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
        await st.updateScene(st.viewSceneId, flat);
        await t.sleep(3500);
        const E = m.entities, pr = e => (e.primitive || e.kind).replace(/^pack:/, '');
        const tabP = /^(bistro-table|restaurant-table|round-table|low-table|table-long)$/, chP = /^(bistro-chair|chair-wood|chair-modern|floor-cushion|bench-wood)$/;
        const tabs = E.filter(e => e.kind === 'prop' && tabP.test(pr(e)));
        const toks = E.filter(e => e.kind === 'token');
        const seated = toks.filter(e => e.pose === 'sit' || e.pose === 'sit_floor').length;
        const sp = a => a.length ? [Math.min(...a), Math.max(...a)].map(v => +v.toFixed(2)) : null;
        const re = new RegExp(${JSON.stringify(PRIMS)} || '^$');
        const pos = E.filter(e => e.kind === 'prop' && re.test(pr(e))).map(e => [pr(e), +e.position[0].toFixed(2), +e.position[1].toFixed(2), +e.position[2].toFixed(2), +(e.rotation?.[1] || 0).toFixed(2)]);
        const ws = E.filter(e => e.kind === 'wall' && /externa/i.test(e.name || ''));
        const xs = ws.flatMap(w => [w.a[0], w.b[0]]), zs = ws.flatMap(w => [w.a[1], w.b[1]]);
        const ext = ws.length ? { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) } : null;
        return { n: E.length, tables: tabs.length, chairs: E.filter(e => e.kind === 'prop' && chP.test(pr(e))).length, tokens: toks.length, seated, tabX: sp(tabs.map(e => e.position[0])), tabZ: sp(tabs.map(e => e.position[2])), ext, pos };`, 900000);
      Object.assign(out, r);
      const X = r.ext, cx = (X.x0 + X.x1) / 2, cz = (X.z0 + X.z1) / 2, big = Math.max(X.x1 - X.x0, X.z1 - X.z0);
      await sleep(2500);
      await ev(page, `const st = window.vtt.store; const roofs = Object.values(st.scene.entities).filter(e => e.roof);
        if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
        const app = window.vtt; for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
        await new Promise(r => setTimeout(r, 1500)); return roofs.length;`, 60000);
      await ev(page, `const f = window.__t; f.cam(${cx}, ${big * 1.05 + 3}, ${cz + 0.8}, ${cx}, 0, ${cz}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
      out.shot = await shot(page, `${outDir}/w4_est_salao_${tag}_topo.png`, { frames: 3 });
      const i = await ev(page, `const rr = window.vtt.engine.renderer; await window.__t.frames(5); rr.info.autoReset = false; rr.info.reset(); let fr = 0; const t0 = performance.now(); await new Promise(res => { const f = () => { fr++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); const o = { calls: Math.round(rr.info.render.calls / fr), tris: Math.round(rr.info.render.triangles / fr), frames: fr }; rr.info.autoReset = true; return o;`, 30000);
      Object.assign(out, i);
    } catch (e) { out.err = String(e).slice(0, 400); }
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = Object.values(res.types).every(t => !t.err && t.shot);
  return res;
};
