// V7 pacote V2 (bloco 1) — olhar o que foi gerado: cria o mapa (TYPE/SIZE/SEED) numa cena nova e tira prints de
// cima, meia altura e rua, e de perto: castelo (com fosso), acampamentos, escadaria de torii e (Tóquio) uma estátua
// de esquina. pass = sem erro de página e todos os prints com luminância > 0 (não saiu tela preta).
// TYPE=japan-feudal SIZE=small SEED=4 TAG=a
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { look, shot, genMap } from './v5l_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'japan-feudal', SIZE = process.env.SIZE || 'small', SEED = +(process.env.SEED || 4), TAG = process.env.TAG || 'v';
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (e) { console.warn('[t] themeCity', e.message); } return 1;`, 120000);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    ${genMap(TYPE, SEED, SIZE)}
    const m = globalThis.__qaMap; const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    await st.updateScene(st.viewSceneId, flat);
    return 1;`, 300000);
  await new Promise(r => setTimeout(r, 20000));
  const spots = await mainEval(page, `
    const E = (globalThis.__qaMap?.entities || []), P = E.filter(e => e.kind === 'prop');
    const pick = re => P.filter(p => re.test(String(p.primitive || ''))).map(p => [p.position[0], p.position[2]]);
    const B = globalThis.__qaMap.scene.bounds, c = [B.minX + B.size / 2, B.minZ + B.size / 2];
    const cross = P.filter(p => /crosswalk/.test(p.primitive)).map(p => [p.position[0], p.position[2]]);
    const statue = P.filter(p => /tanuki-stone|kitsune-stone|cat-jp/.test(p.primitive)).map(p => [p.position[0], p.position[2]]);
    const stu = E.filter(e => e.kind === 'token' && e.npc && e.npc.role === 'student').map(e => [e.position[0], e.position[2]]);
    return { student: stu[0] || null, castle: pick(/castle-jp/)[0] || null, camp: pick(/bandit-camp/)[0] || null, stair: pick(/torii-stair/)[0] || null, hill: pick(/hill-jp/)[0] || null, cross: cross[0] || null, statue: statue[0] || null, c, size: B.size };`, 60000);
  const r0 = spots.r || {}, r = {}; for (const k of ['castle', 'camp', 'stair', 'hill', 'cross', 'statue', 'student']) r[k] = r0[k] ? [r0[k][0], 0, r0[k][1]] : null;
  r.c = r0.c || [0, 0]; r.size = r0.size || 100;
  const c = r.c, S = r.size, res = { TYPE, SIZE, SEED, spots: { castle: r.castle, camp: r.camp, stair: r.stair, cross: r.cross, statue: r.statue, hill: r.hill }, shots: {} };
  const put = async (name, T, o) => { await look(page, T, o); const cam = await mainEval(page, `const cp = window.vtt.engine.camera.position, cv = window.vtt.engine.renderer.domElement; return [cp.x, cp.y, cp.z, cv.width, cv.height, window.vtt.engine.renderer.info.render.calls];`, 30000); res.shots[name] = await shot(page, `${outDir}/v7v2_${TAG}_${TYPE}_${SIZE}_${name}.png`); res['cam_' + name] = cam.r; };
  if (process.env.ONLY === 'castle' && r.castle) { await put('castle', r.castle, { yaw: 25, dist: 42, height: 14, aim: 4, wait: 2500 }); return { res, pass: true }; }
  // topo (de cima, oblíqua) e meia altura do centro
  await put('top', [c[0], 0, c[1]], { yaw: 0, dist: S * 0.75, height: S * 0.6, aim: 0, wait: 2500 });
  await put('mid', [c[0], 0, c[1]], { yaw: 35, dist: S * 0.35, height: 22, aim: 0, wait: 2500 });
  if (r.castle) { await put('castle', r.castle, { yaw: 25, dist: 42, height: 14, aim: 4, wait: 2500 }); await put('castle_close', r.castle, { yaw: 20, dist: 20, height: 6, aim: 3, wait: 2000 }); }
  if (r.camp) await put('camp', r.camp, { yaw: 30, dist: 12, height: 4, aim: 0.8, wait: 2000 });
  if (r.stair) await put('stair', r.stair, { yaw: 40, dist: 14, height: 5, aim: 2, wait: 2000 });
  if (r.hill) await put('hill', r.hill, { yaw: 0, dist: 30, height: 10, aim: 2, wait: 2000 });
  if (r.cross) await put('street', r.cross, { yaw: 10, dist: 9, height: 1.7, aim: 0.9, wait: 2000 });
  if (r.statue) await put('statue', r.statue, { yaw: 60, dist: 3, height: 1.4, aim: 0.6, wait: 2000 });
  if (r.student) await put('student', [r.student[0], 0, r.student[2]], { yaw: 20, dist: 3.2, height: 1.3, aim: 1.0, wait: 2000 });
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.values(res.shots).every(v => v > 0);
  return res;
};
