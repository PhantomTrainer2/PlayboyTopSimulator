// V7 pacote V3 (bloco 1) — olhar o que o bloco 1 gerou no Japão feudal: cavaleiro montado, moinho, barcos e redes
// na margem do lago, cemitério, santuário de beira de estrada, pescador, lavadeira, ferreiro e cozinheiro.
// Cria o mapa numa cena nova (TYPE/SIZE/SEED/TAG) e tira prints por alvo. pass = sem erro de página e prints com luz.
// TYPE=japan-feudal SIZE=medium SEED=4 TAG=a
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { look, shot, genMap } from './v5l_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'japan-feudal', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), TAG = process.env.TAG || 'v';
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (e) { console.warn('[t] themeCity', e.message); }`, 120000);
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
    const st = window.vtt.store; const E = (globalThis.__qaMap?.entities || []), P = E.filter(e => e.kind === 'prop'), T = E.filter(e => e.kind === 'token');
    const at = p => [p.position[0], p.position[2]];
    const pick = re => P.filter(p => re.test(String(p.primitive || ''))).map(at);
    const npc = role => T.filter(e => e.npc && e.npc.role === role).map(at);
    const horse = P.find(p => /mount:horse/.test(p.primitive || ''));
    const rider = T.find(e => e.vehicleId && horse && e.vehicleId === horse.id);
    const pond = E.find(e => e.kind === 'water' && /Lago/.test(e.name || ''));
    const tomb = pick(/tombstone/);
    const cem = tomb.length ? [tomb.reduce((a, p) => a + p[0], 0) / tomb.length, tomb.reduce((a, p) => a + p[1], 0) / tomb.length] : null;
    const B = globalThis.__qaMap.scene.bounds;
    return { c: [B.minX + B.size / 2, B.minZ + B.size / 2], size: B.size,
      horse: horse ? at(horse) : null, rider: rider ? at(rider) : null, pond: pond ? at(pond) : null,
      mill: pick(/watermill/)[0] || null, net: pick(/fish-net/)[0] || null, boats: pick(/fishing-boat/),
      cemetery: cem, shrine: pick(/torii\b/)[0] || null, angler: npc('angler')[0] || null, washer: npc('washer')[0] || null,
      smith: npc('smith')[0] || null, cook: npc('cook')[0] || null, child: npc('child')[0] || null,
      counts: { mapRide: T.filter(e => e.vehicleId).length, storeRide: Object.values(st.state?.scenes?.[st.viewSceneId]?.entities || {}).filter(e => e.vehicleId).length, storeHorse: Object.values(st.state?.scenes?.[st.viewSceneId]?.entities || {}).filter(e => /mount:horse/.test(e.primitive || '')).length, horse: P.filter(p => /mount:horse/.test(p.primitive || '')).length, rider: !!rider, mill: pick(/watermill/).length, boats: pick(/fishing-boat/).length, nets: pick(/fish-net/).length, tombs: tomb.length, angler: npc('angler').length, washer: npc('washer').length, smith: npc('smith').length, cook: npc('cook').length, kids: npc('child').length } };`, 120000);
  const r0 = spots.r || {};
  const res = { TYPE, SIZE, SEED, counts: r0.counts, spots: r0, raw: spots, shots: {} };
  const put = async (name, T, o) => {
    await look(page, T, o);
    res.shots[name] = await shot(page, `${outDir}/v7v3_${TAG}_${TYPE}_${SIZE}_${name}.png`);
  };
  const Y = [0, 0];
  const at = p => (p ? [p[0], 0, p[1]] : null);
  if (r0.cemetery) await put('cemetery', at(r0.cemetery), { yaw: 20, dist: 12, height: 4, aim: 0.8, wait: 2000 });
  if (r0.horse) await put('horse', at(r0.horse), { yaw: 30, dist: 5, height: 2, aim: 1.0, wait: 2000 });
  if (r0.mill) await put('mill', at(r0.mill), { yaw: 20, dist: 14, height: 5, aim: 1.5, wait: 2000 });
  if (r0.pond) await put('pond', at(r0.pond), { yaw: 0, dist: 22, height: 12, aim: 0, wait: 2000 });
  if (r0.shrine) await put('shrine', at(r0.shrine), { yaw: 40, dist: 9, height: 2.5, aim: 1.2, wait: 2000 });
  if (r0.smith) await put('smith', at(r0.smith), { yaw: 30, dist: 4, height: 1.6, aim: 1.1, wait: 2000 });
  if (r0.cook) await put('cook', at(r0.cook), { yaw: 30, dist: 4, height: 1.6, aim: 1.1, wait: 2000 });
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0 && Object.values(res.shots).every(v => v > 0);
  return res;
};
