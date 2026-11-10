// V6-F: folhas de ângulos das montarias (antes/depois). Para cada espécie: parado, passo, trote, galope (modelos soltos
// animados pela mesma função das montarias, congelados no mesmo instante em todos os ângulos), montado (objeto de verdade
// com um boneco na sela) e morto (deitado) — 8 ângulos: frente, ¾, lado, ¾ trás, trás, outro lado, de cima, baixo-lado.
// Variações de pelagem/arreio: parado nos 8 ângulos. ORIG=1 serve o mounts.js de antes (tools/qa/v6/f_orig).
// SPECIES=horse,camel limita; VAR=0 pula as variações. Saída: <out>/<tag>_<rótulo>.png
import { joinAsGM } from '../lib.mjs';
import { RETRY } from './v5l_lib.mjs';
import { ev, sleep, sheet, origRoute, cam, grabCanvas, ANGLES, SPECIES_LIST, VARIANTS, writeB64 } from './v6f_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const orig = !!process.env.ORIG;
  const tag = process.env.TAG || (orig ? 'antes' : 'depois');
  if (orig) await origRoute(page);
  await joinAsGM(page, base);
  const only = process.env.SPECIES ? process.env.SPECIES.split(',') : null;
  const out = { tag, species: {} };
  await ev(page, `const app = window.vtt, st = app.store; ${RETRY}
    await retry(() => st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 10.5, 'environment.timeSpeed': 0 }));
    window.__M = await import('/js/vehicles/mounts.js');
    window.__fl = []; window.__fpause = false; let t = 0;
    app.frameHooks.push(() => {
      if (window.__fpause) return;
      const d = 1 / 60; t += d;
      for (const h of window.__fl) {
        if (h.dead || !h.m.root.visible) continue;
        h.m.parts.rig.idle = 0;
        h.m.parts.animate({ speed: h.sp, steer: 0, dt: d, t, near: true, dist: 6, riders: 0, root: h.m.root });
        h.m.root.updateMatrixWorld(true);
      }
    });
    await new Promise(r => setTimeout(r, 3000));
    return 1;`, 60000);

  const shootRow = async (T, h, label) => {
    const cells = [];
    for (const [al, yaw, d, hh, ty] of ANGLES) {
      await cam(page, T, { yaw, dist: d * h, height: hh * h, tY: ty * h, wait: 450 });
      cells.push({ label: al, b64: await grabCanvas(page) });
    }
    return { label, cells };
  };

  const runSpecies = async (label, sp, params, prim, full) => {
    const info = await ev(page, `
      const app = window.vtt, M = window.__M, S = M.SPECIES[${JSON.stringify(sp)}];
      for (const h of window.__fl) h.m.root.parent?.remove(h.m.root);
      window.__fl = [];
      const sw = S.stride[0];
      const rows = ${full} ? [['parado', 0], ['passo', sw * 0.9], ['trote', sw * 2.2], [S.max >= sw * 3.2 ? 'galope' : 'trote (máx.)', Math.max(S.max, sw * 2.6)]] : [['parado', 0]];
      for (const [n, v] of rows) {
        const m = M.buildMount(${JSON.stringify(sp)}, ${JSON.stringify(params)});
        m.root.position.set(0, 0, 0); m.root.visible = false;
        app.engine.scene.add(m.root); app.scenes.warmObject?.(m.root);
        window.__fl.push({ n, sp: v, m });
      }
      if (${full}) {
        const m = M.buildMount(${JSON.stringify(sp)}, ${JSON.stringify(params)});
        m.root.visible = false; app.engine.scene.add(m.root);
        m.parts.animate({ speed: 0, steer: 0, dt: 1 / 60, t: 0, near: true, dist: 6, riders: 0, root: m.root, dead: true, deadSnap: true });
        m.root.updateMatrixWorld(true);
        window.__fl.push({ n: 'morto', sp: 0, m, dead: true });
      }
      const tri = g => g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      const r = window.__fl[0].m.parts.rig;
      return { h: S.h, rows: window.__fl.map(h => h.n), tris: tri(r.mesh.geometry), lod: r.lod ? tri(r.lod.geometry) : null };`, 60000);
    const h = info.h * (sp === 'elephant' || sp === 'mammoth' ? 1.15 : 1);
    const rows = [];
    for (let i = 0; i < info.rows.length; i++) {
      await ev(page, `window.__fpause = false; window.__fl.forEach((h, j) => { h.m.root.visible = j === ${i}; h.m.root.updateMatrixWorld(true); }); await new Promise(r => setTimeout(r, 700)); window.__fpause = true; return 1;`);
      rows.push(await shootRow([0, 0, 0], h, info.rows[i]));
    }
    await ev(page, `window.__fpause = false; window.__fl.forEach(h => { h.m.root.visible = false; }); return 1;`);
    if (full && prim) {
      // montado: objeto de verdade + boneco
      const m = await ev(page, `const app = window.vtt, st = app.store, C = app.characters; ${RETRY}
        const { createEntity } = await import('/js/shared/entities.js');
        await retry(() => st.createEntities([createEntity('prop', { name: 'Mont ${label}', primitive: ${JSON.stringify(prim)}, position: [40, 0, 0], rotation: [0, 0, 0] }), createEntity('token', { name: 'Cav ${label}', position: [36, 0, 0], media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE) })]));
        await new Promise(r => setTimeout(r, 2500));
        const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
        const hid = by('Mont ${label}'), rid = by('Cav ${label}');
        let rode = null;
        for (let i = 0; i < 20; i++) { try { rode = await app.vehicles?.enter?.(rid, hid, 0); break; } catch (e) { rode = String(e.message || e); await new Promise(r => setTimeout(r, 1000)); } }
        await new Promise(r => setTimeout(r, 2500));
        return { hid, rid, ok: st.entity(rid)?.vehicleId === hid };`, 90000);
      const hy = sp === 'mammoth' ? 0.95 : 0;
      rows.push(await shootRow([40, hy, 0], h * 1.05, 'montado'));
      info.mounted = m.ok;
      await ev(page, `const st = window.vtt.store; ${RETRY} await retry(() => st.deleteEntities(['${m.rid}', '${m.hid}'])); await new Promise(r => setTimeout(r, 800)); return 1;`);
    }
    await sheet(browser, `${outDir}/${tag}_${label}.png`, rows, { cw: 185, ch: 148 });
    // lado e ¾ em tamanho cheio (parado e galope) para olhar de perto
    writeB64(`${outDir}/${tag}_${label}_parado_lado.jpg`, rows[0].cells[2].b64);
    writeB64(`${outDir}/${tag}_${label}_parado_34.jpg`, rows[0].cells[1].b64);
    if (rows[3]) writeB64(`${outDir}/${tag}_${label}_galope_lado.jpg`, rows[3].cells[2].b64);
    const mo = rows.find(r => r.label === 'montado');
    if (mo) { writeB64(`${outDir}/${tag}_${label}_montado_lado.jpg`, mo.cells[2].b64); writeB64(`${outDir}/${tag}_${label}_montado_34.jpg`, mo.cells[1].b64); writeB64(`${outDir}/${tag}_${label}_montado_tras.jpg`, mo.cells[3].b64); }
    const mt = rows.find(r => r.label === 'morto');
    if (mt) writeB64(`${outDir}/${tag}_${label}_morto_34.jpg`, mt.cells[1].b64);
    out.species[label] = info;
  };

  for (const [label, sp, params, prim] of SPECIES_LIST) if (!only || only.includes(sp) || only.includes(label)) await runSpecies(label, sp, params, prim, true);
  if (process.env.VAR !== '0') for (const [label, sp, params] of VARIANTS) if (!only || only.includes(sp) || only.includes(label)) await runSpecies(label, sp, params, null, false);
  out.pageErrors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = !out.pageErrors.length && Object.values(out.species).every(s => s.mounted !== false);
  return out;
};
