// Ajudantes do pacote S (V5 — água com corpo e natação). Reaproveita ev/sleep/setup/shot/measureGpu do pacote M.
import { mainEval } from '../lib.mjs';
export { ev, sleep, setup, shot, measure, measureGpu, measureAB } from './v5m_lib.mjs';
import { ev } from './v5m_lib.mjs';

/** Cena nova vazia (aba), ativa e vista pelo mestre. Devolve o id. */
export async function newScene(page, name = 'Água QA') {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const r = await st.request('scene.create', { name: ${JSON.stringify(name)} }).catch(e => null);
    const id = r?.id || r?.sceneId || r?.scene?.id;
    if (id) { await st.request('scene.activate', { sceneId: id }).catch(() => null); await st.request('scene.view', { sceneId: id }).catch(() => null); }
    await new Promise(r => setTimeout(r, 1500));
    return st.viewSceneId;`);
}

/** Gera um mapa (village/city…) com água (kind) na cena atual. */
export async function genWithWater(page, map = 'village', water = 'island', seed = 7, size = 'small') {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap(${JSON.stringify(map)}, { size: ${JSON.stringify(size)}, seed: ${seed} });
    app.water.decorateMap(m, { kind: ${JSON.stringify(water)}, seed: ${seed} });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    await new Promise(r => setTimeout(r, 5000));
    return { n: m.entities.length, water: m.water, bounds: m.scene?.bounds || null };`, 180000);
}

/** Erros de página/console relevantes. */
export const errorsOf = msgs => msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/favicon|ERR_ABORTED|net::|Failed to load resource/i.test(m)).slice(0, 25);

export { mainEval };
