// V7 pacote V (item 19) — close dos campos de flores japonesas (mapa feudal pequeno).
// Gera o mapa, lista as posições de flower-field e tira fotos de perto (dist 8) e de rua (dist 20).
// pass = há campos, e as fotos têm luminância > 0 (não saiu tela preta).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { look, shot, genMap } from './v5l_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SEED = +(process.env.SEED || 4);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); return 1;`, 60000);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    ${genMap('japan-feudal', SEED, process.env.SIZE || 'small')}
    return 1;`, 240000);
  const fields = await mainEval(page, `
    const st = window.vtt.store;
    return (globalThis.__qaMap?.entities || []).filter(e => /flower-field/.test(e.primitive || '')).map(e => [e.position[0], e.position[2], e.params?.r || 5.5]);`, 60000);
  const list = Array.isArray(fields) ? fields : (fields?.r || []);
  const res = { fields: list.length, shots: {} };
  for (let i = 0; i < Math.min(2, list.length); i++) {
    const [x, z, r] = list[i];
    await look(page, [x, 0, z], { yaw: 20, dist: 8, height: 2, aim: 0.3, wait: 2500 });
    res.shots['close' + i] = await shot(page, `${outDir}/v7m2_close${i}.png`);
    await look(page, [x, 0, z], { yaw: 0, dist: 22, height: 3, aim: 0.5, wait: 2500 });
    res.shots['far' + i] = await shot(page, `${outDir}/v7m2_far${i}.png`);
  }
  res.pass = list.length > 0 && Object.values(res.shots).every(v => v > 0);
  return res;
};
