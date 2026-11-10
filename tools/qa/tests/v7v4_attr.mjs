// V7 pacote V4 (Tóquio, desempenho) — atribuição de chamadas de desenho por grupo, nas MESMAS câmeras do
// v7v4_draws (topo e meia altura). Mede a linha de base e, para cada grupo, esconde as views dele (root.visible)
// e mede de novo; o delta é o custo do grupo (passada principal + sombra). Restaura antes de seguir.
// TYPE=japan-modern|japan-feudal|city SIZE=medium SEED=4 Q=alta TAG=x N=10 (quadros por medição)
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TYPE = process.env.TYPE || 'japan-modern', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4);
  const Q = process.env.Q || 'alta', TAG = process.env.TAG || 'x', N = +(process.env.N || 10);
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const made = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    window.__t.bounds = m.scene.bounds;
    return { n: E.length, kinds: t.count(E), bounds: m.scene.bounds.size };`, 900000));
  if (!made.r) return { TYPE, SIZE, SEED, TAG, error: String(made.e || '').slice(0, 300) };
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  // V7 (V4, 1): LOTS=1 liga o lote de paredes (o preset de qualidade o desliga: staticLots:false)
  if (process.env.LOTS === '1') await mainEval(page, `window.vtt.engine.settings.staticLots = true; await window.__t.sleep(2500); return 1;`, 60000);
  // grupos: [nome, predicado sobre a entidade]; luz/token/neon etc. entram por kind ou primitivo
  const GROUPS = {
    'jp-sign': e => e.primitive === 'pack:jp-sign',
    'chochin': e => e.primitive === 'pack:chochin',
    'neon-anim': e => e.primitive === 'pack:neon-anim',
    'power-wires': e => e.primitive === 'pack:power-wires',
    'utility-pole': e => e.primitive === 'pack:utility-pole',
    'vending-jp': e => e.primitive === 'pack:vending-jp',
    'cat/tanuki/kitsune': e => /cat-jp|tanuki|kitsune/.test(e.primitive || ''),
    'crosswalk': e => e.primitive === 'pack:crosswalk',
    'stone-lantern/torii': e => /stone-lantern|torii/.test(e.primitive || ''),
    'puddle/traffic-light': e => /puddle|traffic-light/.test(e.primitive || ''),
    'veh:*': e => /^veh:/.test(e.primitive || ''),
    'light (kind)': e => e.kind === 'light',
    'token (kind)': e => e.kind === 'token',
    'door (kind)': e => e.kind === 'door',
    'window (kind)': e => e.kind === 'window',
    'wall (kind)': e => e.kind === 'wall',
    'terrain+floor+roof': e => e.kind === 'terrain' || e.primitive === 'floor' || e.primitive === 'roof',
  };
  const out = { TYPE, SIZE, SEED, Q, TAG, N, gen: made.r, views: {} };
  const TOP = 'top', MID = 'mid';
  for (const view of [TOP, MID]) {
    const cam = (await mainEval(page, `return window.__t.bounds;`)).r;
    const S = cam.size, cx = cam.minX + S / 2, cz = cam.minZ + S / 2;
    const c = view === TOP ? [cx, S * 0.8, cz + S * 0.6, cx, 0, cz] : [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6];
    await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return 1;`, 180000);
    const base = (await mainEval(page, `return await window.__t.measure(${N});`, 180000)).r;
    const res = { base: { calls: base.calls, tris: base.tris, frame: base.frame, cpu: base.cpu, gpu: base.gpu, programs: base.programs }, groups: {} };
    for (const [name, pred] of Object.entries(GROUPS)) {
      const r = (await mainEval(page, `
        const app = window.vtt, sm = app.scenes, t = window.__t;
        const pred = (${pred.toString()});
        const hid = [];
        for (const v of sm.views.values()) {
          if (!v.e || !v.root || !pred(v.e)) continue;
          if (v.root.visible) { v.root.visible = false; hid.push(v); }
        }
        await t.sleep(300);
        const m = await t.measure(${N});
        for (const v of hid) v.root.visible = true;
        await t.sleep(300);
        return { hid: hid.length, calls: m.calls, tris: m.tris, frame: m.frame, gpu: m.gpu };`, 240000)).r;
      res.groups[name] = r;
    }
    out.views[view] = res;
    await page.screenshot({ path: `${outDir}/attr_${TAG}_${TYPE}_${view}.png` });
  }
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  out.pass = !out.errors.length && !!out.views.top?.base?.calls;
  return out;
};
