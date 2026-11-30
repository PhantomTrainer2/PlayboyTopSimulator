// W5 lojas — medidas e prints de topo: mesas do restaurante chinês (× italiano), objetos no centro da loja de armas
// (moderna e medieval), nomes de cliente repetidos no shopping, desenhos (draw calls) de cada caso.
// CASES='[["restaurant","chinese","modern",1], ...]' (tipo, sub, estilo, semente); SIZE=medium. Prints em outDir/w5_lojas_<caso>_topo.png
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const DEFAULT = [
  ['restaurant', 'chinese', 'modern', 1], ['restaurant', 'chinese', 'modern', 2], ['restaurant', 'chinese', 'modern', 3],
  ['restaurant', 'italian', 'modern', 1], ['restaurant', 'italian', 'modern', 2],
  ['shop', 'weapons', 'modern', 1], ['shop', 'weapons', 'medieval', 1], ['shop', 'weapons', 'medieval', 2], ['shop', 'weapons', 'modern', 2],
  ['mall', '', 'modern', 1], ['mall', '', 'modern', 2], ['mall', 'mapa90', 'modern', 1],
];
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium';
  const CASES = process.env.CASES ? JSON.parse(process.env.CASES) : DEFAULT;
  const res = { SIZE, cases: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); try { await import('/js/places/foodTypes.js'); } catch (e) {} const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`, 120000);
  for (const [type, sub, style, seed] of CASES) {
    const tag = `${type}${sub ? '_' + sub : ''}_${style}_s${seed}`;
    const extra = {};
    if (sub) { if (type === 'shop') extra.shopKind = sub; else if (type === 'restaurant') extra.culture = sub; else extra.layout = sub; }
    const out = res.cases[tag] = {};
    try {
      const r = await ev(page, `
        const t = window.__t, app = t.app, st = app.store;
        const { createScene } = await import('/js/shared/entities.js');
        const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
        st.viewScene(sc.id); await t.sleep(1200);
        await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
        const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(SIZE)}, seed: ${seed}, style: ${JSON.stringify(style)} }, ${JSON.stringify(extra)}));
        const m = g.map;
        const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
        flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
        await st.updateScene(st.viewSceneId, flat);
        await t.sleep(3500);
        const E = m.entities, pr = e => (e.primitive || '').replace(/^pack:/, '');
        const hist = {}; for (const e of E) if (e.primitive) hist[pr(e)] = (hist[pr(e)] || 0) + 1;
        const ws = E.filter(e => e.kind === 'wall' && /externa/i.test(e.name || ''));
        let ext;
        if (ws.length) { const xs = ws.flatMap(w => [w.a[0], w.b[0]]), zs = ws.flatMap(w => [w.a[1], w.b[1]]); ext = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; }
        else { const pts = E.filter(e => e.position && e.kind === 'prop' && e.primitive !== 'floor' && e.primitive !== 'terrain'); const xs = pts.map(e => e.position[0]).sort((a, b) => a - b), zs = pts.map(e => e.position[2]).sort((a, b) => a - b); ext = { x0: xs[0], x1: xs[xs.length - 1], z0: zs[0], z1: zs[zs.length - 1] }; }
        // objetos "do centro": props de mobília (sem piso/parede/terreno/letreiro/luz) a mais de 1,6 m das paredes externas
        const SKIP = new Set(['floor', 'terrain', 'wall', 'window', 'door', 'roof', 'ceiling-panel', 'store-sign', 'chandelier', 'paper-lantern', 'neon-sign', 'menu-board', 'painting', 'wall-panel']);
        const inner = E.filter(e => e.kind === 'prop' && e.position && !SKIP.has(pr(e)) && (e.level || 0) === 0 && e.position[0] > ext.x0 + 1.6 && e.position[0] < ext.x1 - 1.6 && e.position[2] > ext.z0 + 1.6 && e.position[2] < ext.z1 - 1.6);
        const centerHist = {}; for (const e of inner) centerHist[pr(e)] = (centerHist[pr(e)] || 0) + 1;
        const toks = E.filter(e => e.kind === 'token');
        const cnt = {}; for (const e of toks) cnt[e.name] = (cnt[e.name] || 0) + 1;
        const dups = Object.entries(cnt).filter(([, n]) => n > 1).map(([n, k]) => n + ' x' + k);
        const cliNames = toks.filter(e => /^Cliente /.test(e.name)).map(e => e.name);
        // câmera de topo, telhados escondidos, medição
        const roofs = Object.values(st.scene.entities).filter(e => e.roof);
        if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
        for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
        await t.sleep(1500);
        const cx = (ext.x0 + ext.x1) / 2, cz = (ext.z0 + ext.z1) / 2, big = Math.max(ext.x1 - ext.x0, ext.z1 - ext.z0);
        t.cam(cx, big * 1.05 + 3, cz + 0.8, cx, 0, cz); await t.frames(40); await t.sleep(1800);
        const meas = await t.measure(60);
        return { n: E.length, ext, ntok: toks.length, nTables: (hist['round-table'] || 0) + (hist['restaurant-table'] || 0) + (hist['low-table'] || 0) + (hist['table-long'] || 0), hist, nInner: inner.length, centerHist, dups, nDupNames: dups.length, cliNames, calls: meas.calls, tris: meas.tris, frame: meas.frame, genMs: g.genMs };`, 900000);
      Object.assign(out, r);
      out.shot = await shot(page, `${outDir}/w5_lojas_${tag}_topo${process.env.SUF || ""}.png`, { frames: 3 });
    } catch (e) { out.err = String(e).slice(0, 400); }
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = Object.values(res.cases).every(c => !c.err);
  return res;
};
