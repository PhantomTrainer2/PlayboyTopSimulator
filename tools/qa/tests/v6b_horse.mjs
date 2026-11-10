// V6-B (21): modelo do cavalo — parado, passo, trote, galope (modelos soltos animados pela mesma função das montarias)
// e um cavalo de verdade (prop mount:horse) montado por um boneco. Folha de contato: cada andadura de 6 ângulos.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, cam, grab, sheet } from './v6b_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const species = process.env.SPECIES || 'horse';
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, THREE = await import('three');
    const M = await import('/js/vehicles/mounts.js?v=' + Date.now());
    const gaits = [['parado', 0], ['passo', 1.6], ['trote', 4.2], ['galope', 10]];
    const list = [];
    gaits.forEach(([n, sp], i) => {
      const m = M.buildMount(${JSON.stringify(species)}, { coat: ${JSON.stringify(process.env.COAT || 'baio')} });
      m.root.position.set(-15 + i * 10, 0, -12);
      app.engine.scene.add(m.root);
      app.scenes.warmObject?.(m.root);
      list.push({ n, sp, m });
    });
    let t = 0;
    window.__horses = list;
    window.__hpause = false;
    app.frameHooks.push(() => {
      if (window.__hpause) return;
      const dt = 1 / 60; t += dt;
      for (const h of list) { h.m.parts.animate({ speed: h.sp, steer: 0, dt, t, near: true, dist: 6, riders: 0, root: h.m.root }); h.m.root.updateMatrixWorld(true); }
    });
    // cavalo de verdade com cavaleiro
    const { createEntity } = await import('/js/shared/entities.js');
    const C = app.characters;
    await st.createEntities([createEntity('prop', { name: 'Cavalo QA', primitive: 'mount:${species}', position: [12, 0, 6], rotation: [0, 0, 0] }), createEntity('token', { name: 'Cavaleiro', position: [10.5, 0, 6], media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE) })]);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const hid = by('Cavalo QA'), rid = by('Cavaleiro');
    let rode = null;
    for (let i = 0; i < 20; i++) { try { rode = await app.vehicles?.enter?.(rid, hid, 0); break; } catch (e) { rode = String(e.message || e); await new Promise(r => setTimeout(r, 1000)); } }
    await new Promise(r => setTimeout(r, 2500));
    return { n: list.length, hid, rid, rode: rode === undefined ? 'undef' : rode, vehicleId: st.entity(rid)?.vehicleId || null };`, 120000);
  const rows = [];
  const YAWS = [90, 45, 0, 135, 180, 270];
  for (let i = 0; i < 4; i++) {
    const cells = [];
    for (const yaw of YAWS) {
      // congela num instante do ciclo (mesmo quadro em todos os ângulos)
      await ev(page, `window.__hpause = false; await new Promise(r => setTimeout(r, 400)); window.__hpause = true; return 1;`);
      await cam(page, [-15 + i * 10, 0, -12], { yaw, dist: 5.6, height: 1.0, tY: 0.85, wait: 700 });
      cells.push({ label: `${yaw}°`, b64: await grab(page, { w: 640, h: 520, cy: 470 }) });
    }
    rows.push({ label: ['parado', 'passo', 'trote', 'galope'][i], cells });
  }
  await ev(page, `window.__hpause = false; return 1;`);
  // montado
  const cells = [];
  for (const yaw of YAWS) { await cam(page, [12, 0, 6], { yaw, dist: 5, height: 1.6, tY: 1.1, wait: 900 }); cells.push({ label: `${yaw}°`, b64: await grab(page, { w: 640, h: 560, cy: 450 }) }); }
  rows.push({ label: 'montado', cells });
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 250, ch: 205 });
  for (const [i, r] of rows.entries()) for (const [j, c] of r.cells.entries()) if (j < 3) (await import('node:fs')).writeFileSync(`${outDir}/${r.label}_${YAWS[j]}.png`, Buffer.from(c.b64, 'base64'));
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = !out.pageErrors.length && out.setup.vehicleId === out.setup.hid;
  return out;
};
