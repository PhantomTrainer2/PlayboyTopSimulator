// V7-Z (1) — cavaleiro do feudal: o viajante montado tem que estar SENTADO na sela (pose 'ride', boneco vestido, sem o
// disco 'Y' sobre o dorso), em qualquer montaria (cavalo, mula, camelo), e o jogador tem que poder desmontar e remontar.
// Gera o japão feudal SEM passo externo de vestir (o viajante vem vestido do próprio gerador). Também confere o viajante
// de pé na estrada (boneco, não o disco). pass = ≥1 cavaleiro, todos sentados e vestidos, desmontar/remontar ok, sem erro.
// SEED=4 SIZE=medium TAG=a
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { genMap, look } from './v5l_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 4), SIZE = process.env.SIZE || 'medium', TAG = process.env.TAG || 'a';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js');`, 120000);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    ${genMap('japan-feudal', SEED, SIZE)}
    return 1;`, 300000);
  await new Promise(r => setTimeout(r, 15000));
  await mainEval(page, `await new Promise(res => { let k = 0; const off = window.vtt.engine.on('rendered', () => { if (++k >= 30) { off(); res(); } }); }); return 1;`, 120000);

  const probe = () => mainEval(page, `
    const app = window.vtt, st = app.store;
    const ents = Object.values(st.scene.entities);
    const riders = ents.filter(e => e.kind === 'token' && e.vehicleId).map(r => {
      const h = st.entity(r.vehicleId), tv = app.scenes.view(r.id), hv = app.scenes.view(r.vehicleId);
      return { id: r.id, name: r.name, horseId: r.vehicleId, species: h?.primitive || null, seat: r.seat ?? null, pose: r.pose || null,
        media: r.media?.type || null, custom: !!tv?.custom?.controller, discVis: tv?.disc ? tv.disc.visible : null,
        y: tv ? +tv.root.position.y.toFixed(3) : null, horseY: hv ? +hv.root.position.y.toFixed(3) : null,
        seatMeta: !!hv?.content?.userData?.veh?.meta?.seats?.[r.seat ?? 0] };
    });
    const walkers = ents.filter(e => e.kind === 'token' && e.npc?.role === 'traveler' && !e.vehicleId).map(e => ({ id: e.id, media: e.media?.type || null }));
    return { riders, walkers };`, 60000);

  const res = { SEED, SIZE, TAG, shots: {} };
  const p0 = await probe();
  res.before = p0.r ?? p0;
  const rs = res.before.riders || [];
  res.walkers = res.before.walkers || [];
  res.species = [...new Set(rs.map(r => r.species))];
  // sentado na sela: boneco, pose 'ride', disco oculto e altura do assento (0,9–3,0 m acima da montaria: camelo ≈2,5 m)
  res.sitting = rs.map(r => ({ name: r.name, species: r.species, media: r.media, custom: r.custom, pose: r.pose, discHidden: r.discVis === false, seated: r.y != null && r.horseY != null && r.y - r.horseY > 0.9 && r.y - r.horseY < 3.0, seatMeta: r.seatMeta }));
  const sitOk = res.sitting.length > 0 && res.sitting.every(s => s.media === 'doll' && s.custom && s.pose === 'ride' && s.discHidden && s.seated && s.seatMeta);
  res.walkersOk = res.walkers.length > 0 && res.walkers.every(w => w.media === 'doll');

  // desmontar e remontar pelo fluxo normal do jogo (app.vehicles.exit / enter)
  if (rs.length) {
    const r0 = rs[0];
    res.exit = await mainEval(page, `
      const app = window.vtt, st = app.store;
      await app.vehicles.exit(${JSON.stringify(r0.id)});
      await new Promise(r => setTimeout(r, 3000));
      const t = st.entity(${JSON.stringify(r0.id)}), tv = app.scenes.view(${JSON.stringify(r0.id)});
      return { vehicleId: t?.vehicleId ?? null, y: tv ? +tv.root.position.y.toFixed(3) : null };`, 60000);
    res.exit = res.exit.r ?? res.exit;
    let enter = null;
    for (let i = 0; i < 4 && !enter?.r?.vehicleId; i++) {
      enter = await mainEval(page, `
        const app = window.vtt, st = app.store;
        const got = await app.vehicles.enter(${JSON.stringify(r0.id)}, ${JSON.stringify(r0.horseId)}, 0).catch(e => 'erro: ' + e.message);
        await new Promise(r => setTimeout(r, 3500));
        const t = st.entity(${JSON.stringify(r0.id)}), tv = app.scenes.view(${JSON.stringify(r0.id)}), hv = app.scenes.view(${JSON.stringify(r0.horseId)});
        return { got: typeof got === 'string' ? got : got?.result ?? got, vehicleId: t?.vehicleId ?? null, seat: t?.seat ?? null, pose: t?.pose ?? null, y: tv ? +tv.root.position.y.toFixed(3) : null, horseY: hv ? +hv.root.position.y.toFixed(3) : null };`, 60000);
    }
    res.enter = enter?.r ?? enter;
  }
  const exitOk = res.exit && res.exit.vehicleId === null && res.exit.y != null && res.exit.y < 0.5;
  const enterOk = res.enter && res.enter.vehicleId === (rs[0] && rs[0].horseId) && res.enter.pose === 'ride' && res.enter.y - res.enter.horseY > 0.9;

  // prints: o cavaleiro de perto (o primeiro) e o viajante de pé
  if (rs.length) {
    const hp = await mainEval(page, `const h = window.vtt.store.entity(${JSON.stringify(rs[0].horseId)}); return h ? h.position : null;`, 30000);
    const H = hp?.r ?? hp;
    if (H) { await look(page, H, { yaw: 30, dist: 4.2, height: 1.9, aim: 1.1, wait: 2000 }); await page.screenshot({ path: `${outDir}/v7z_rider_${TAG}.png` }); res.shots.rider = `${outDir}/v7z_rider_${TAG}.png`; }
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && sitOk && res.walkersOk && exitOk && enterOk;
  return res;
};
