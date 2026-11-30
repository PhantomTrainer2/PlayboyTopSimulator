// W4 (estabelecimentos): fachada da igreja com o telhado visível (rosácea encostada no oitão). STYLE=modern|medieval, SEED=1, SIZE=medium.
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', STYLE = process.env.STYLE || 'modern';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); return 1;`, 120000);
  await ev(page, `const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen('church', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: ${JSON.stringify(STYLE)} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
    await st.updateScene(st.viewSceneId, flat);
    await t.sleep(3500);
    const rw = m.entities.find(e => e.primitive === 'pack:rose-window');
    const walls = m.entities.filter(e => e.kind === 'wall' && /externa/i.test(e.name || ''));
    const zmax = Math.max(...walls.flatMap(w => [w.a[1], w.b[1]]));
    const alt = m.entities.filter(e => e.primitive === 'pack:church-altar').map(e => [+e.position[0].toFixed(2), +e.position[2].toFixed(2)]);
    return { rose: rw ? [+rw.position[0].toFixed(2), +rw.position[1].toFixed(2), +rw.position[2].toFixed(2)] : null, zmax, alt };`, 600000);
  const [rx, ry, rz] = r.rose;
  await ev(page, `const f = window.__t; f.cam(${rx + 5}, ${ry + 1.0}, ${rz + 9}, ${rx}, ${ry - 0.5}, ${rz}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
  const s1 = await shot(page, `${outDir}/w4_est_rosacea_${STYLE}_a.png`, { frames: 3 });
  await ev(page, `const f = window.__t; f.cam(${rx + 9}, ${ry + 0.5}, ${rz + 0.5}, ${rx}, ${ry - 0.5}, ${rz}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
  const s2 = await shot(page, `${outDir}/w4_est_rosacea_${STYLE}_b.png`, { frames: 3 });
  return { pass: true, ...r, s1, s2 };
};
