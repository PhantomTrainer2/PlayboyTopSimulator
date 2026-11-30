// W4 validação visual — estabelecimentos. TYPES=a,b,c (ids de tipo de mapa), SEED=1, SIZE=medium. De dia.
// Para cada tipo: cena nova, gera como o diálogo (T_HELPERS.gen), esconde telhados, 1 print de cima + 3 oblíquos na altura dos olhos.
// Opções por tipo: "id:culture" (restaurant) ou "id:kind" (shop) ou "id:layout" via sufixo "=" ex.: restaurant:japanese, shop:weapons
import { look, shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium';
  const TYPES = (process.env.TYPES || 'market-small').split(',').filter(Boolean);
  const STYLE = process.env.STYLE || 'modern';
  const res = { SEED, SIZE, types: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); try { await import('/js/places/foodTypes.js'); } catch (e) {} try { await import('/js/build/garage.js'); await import('/js/build/cyberGarage.js'); await import('/js/build/towers.js'); await import('/js/build/monsterCamp.js'); } catch (e) {} return 1;`, 120000);
  await ev(page, `const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`);
  for (const spec of TYPES) {
    const [type, sub] = spec.split(':');
    const tag = (type + (sub ? '_' + sub : '')).replace(/[^a-z0-9_-]/gi, '');
    const extra = {};
    if (sub) { if (type === 'shop') extra.shopKind = sub; else if (type === 'restaurant') extra.culture = sub; else extra.layout = sub; }
    const out = res.types[tag] = { shots: {} };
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
        const E = m.entities;
        const hist = {}; for (const e of E) { const k = (e.primitive || e.kind).replace(/^pack:/, ''); hist[k] = (hist[k] || 0) + 1; }
        const ws = E.filter(e => e.kind === 'wall' && /externa/i.test(e.name || ''));
        const fl = E.filter(e => e.primitive === 'floor' && (e.level || 0) === 0).sort((a, b) => (b.params.w * b.params.d) - (a.params.w * a.params.d));
        let ext;
        if (ws.length) { const xs = ws.flatMap(w => [w.a[0], w.b[0]]), zs = ws.flatMap(w => [w.a[1], w.b[1]]); ext = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; }
        else { const pts = E.filter(e => e.position && e.kind === 'prop' && e.primitive !== 'floor' && e.primitive !== 'terrain'); const xs = pts.map(e => e.position[0]).sort((a, b) => a - b), zs = pts.map(e => e.position[2]).sort((a, b) => a - b); const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * p)))]; ext = { x0: q(xs, 0.03), x1: q(xs, 0.97), z0: q(zs, 0.03), z1: q(zs, 0.97) }; }
        const inE = f => !ws.length || (f.position[0] >= ext.x0 && f.position[0] <= ext.x1 && f.position[2] >= ext.z0 && f.position[2] <= ext.z1); const hf = fl.filter(inE)[0] || fl[0]; const hall = hf ? { cx: hf.position[0], cz: hf.position[2], w: hf.params.w, d: hf.params.d } : null;
        const toks = E.filter(e => e.kind === 'token').map(e => ({ n: e.name, p: e.position, pose: e.pose }));
        const names = [...new Set(E.map(e => e.name).filter(Boolean))].slice(0, 60);
        const floors = [...new Set(E.map(e => e.level ?? 0))];
        return { n: E.length, ext, hall, hist, toks: toks.slice(0, 40), ntok: toks.length, names, floors, bounds: m.scene.bounds || null, tod: m.scene.environment?.timeOfDay, genMs: g.genMs };`, 900000);
      out.inv = { n: r.n, ext: r.ext, hall: r.hall, ntok: r.ntok, floors: r.floors, bounds: r.bounds, hist: r.hist, toks: r.toks, names: r.names, genMs: r.genMs };
      const X = r.ext, cx = (X.x0 + X.x1) / 2, cz = (X.z0 + X.z1) / 2, W = X.x1 - X.x0, D = X.z1 - X.z0;
      const H = process.env.FIXH ? { cx, cz: X.z1 - D * 0.33, w: W * 0.8, d: D * 0.55 } : (r.hall || { cx, cz, w: W, d: D });
      await sleep(3000);
      await ev(page, `const st = window.vtt.store; const roofs = Object.values(st.scene.entities).filter(e => e.roof);
        if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
        const app = window.vtt; for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
        await new Promise(r => setTimeout(r, 1500)); return roofs.length;`, 60000);
      const put = async (name, cam, tgt) => {
        await ev(page, `const f = window.__t; f.cam(${cam.join(',')}, ${tgt.join(',')}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
        out.shots[name] = await shot(page, `${outDir}/w4_vis_est_${tag}_${name}.png`, { frames: 3 });
      };
      const big = Math.max(W, D);
      await put('topo', [cx, big * 1.05 + 3, cz + 0.8], [cx, 0, cz]);
      // oblíquos dentro do salão principal, 1,7 m, de cantos diferentes olhando para o centro
      const hx = H.w * 0.42, hz = H.d * 0.42;
      await put('obl_a', [H.cx - hx, 1.7, H.cz + hz], [H.cx + H.w * 0.15, 1.1, H.cz - H.d * 0.15]);
      await put('obl_b', [H.cx + hx, 1.7, H.cz + hz], [H.cx - H.w * 0.15, 1.1, H.cz - H.d * 0.15]);
      await put('obl_c', [H.cx + hx, 1.7, H.cz - hz], [H.cx - H.w * 0.15, 1.1, H.cz + H.d * 0.15]);
      await put('obl_d', [H.cx - hx, 1.7, H.cz - hz], [H.cx + H.w * 0.15, 1.1, H.cz + H.d * 0.15]);
    } catch (e) { out.err = String(e).slice(0, 400); }
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = Object.values(res.types).every(t => !t.err && Object.keys(t.shots).length > 0);
  return res;
};
