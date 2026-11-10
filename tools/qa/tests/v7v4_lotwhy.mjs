// V7 pacote V4 (Tóquio, desempenho) — diagnóstico: por que cada parede NÃO entra no lote (engine/staticLots.js).
// Gera TYPE (japan-modern|city) com a semente/tamanho do v7v4_attr, liga staticLots (LOTS=1, padrão) e conta,
// para cada view de parede, o motivo de ficar de fora (mesma lógica de _viewOk/_compute).
// TYPE=japan-modern|city SIZE=medium SEED=4 TAG=x
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TYPE = process.env.TYPE || 'japan-modern', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4);
  const TAG = process.env.TAG || 'x';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const made = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    return { n: m.entities.length };`, 900000));
  if (!made.r) return { TYPE, error: String(made.e || '').slice(0, 300) };
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  const out = { TYPE, SIZE, SEED, TAG, gen: made.r };
  const LQ = (await mainEval(page, `
    const app = window.vtt, sm = app.scenes;
    if (!${process.env.NOSET === '1' ? 'true' : 'false'}) app.engine.settings.staticLots = true;
    await window.__t.sleep(2500);
    const why = {}, bump = k => why[k] = (why[k] || 0) + 1;
    const L = sm._lots;
    if (!L) return { noLotsInstance: true, gen: 0 };
    const views = [...sm.viewsOf('wall')];
    let ok = 0;
    for (const v of views) {
      const e = v.e;
      if (!e) { bump('sem entidade'); continue; }
      if (!L.enabled) bump('lote desligado');
      if (e.render === false) { bump('render=false (parede invisível)'); continue; }
      if (v._lotOff) bump('_lotOff (raio-X)');
      if (v._shake) bump('tremendo');
      if (v._shadowOnly) bump('só sombra');
      if (!v.root.visible) bump('raiz invisível');
      if (v._state !== 'intact') bump('estado ' + v._state);
      if (v.cracks || v.dents) bump('rachaduras/amassados');
      if (!v.mesh) { bump('sem malha'); continue; }
      const p = v.mesh.position; if (p.x || p.y || p.z) bump('malha deslocada (sink/shake)');
      const m = v.mesh.material;
      if (Array.isArray(m)) bump('material array');
      else {
        if (m.transparent) bump('transparente');
        if (m.isShaderMaterial) bump('ShaderMaterial');
        if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) bump('onBeforeCompile próprio');
        if (m.userData?.xray) bump('xray'); if (m.userData?.reflective) bump('reflective');
        bump('mat ' + m.type + (m.map ? ' map' : '') + (m.normalMap ? ' nmap' : '') + (m.userData?.surface ? ' surf=' + m.userData.surface : ''));
      }
      if (v.mesh.userData.noAO || v.mesh.userData.glass || v.mesh.userData.noPick || v.mesh.userData.helper) bump('userData noAO/glass/noPick');
      if (v._lotVis === undefined) bump('sem _lotVis (ainda não sincronizada)');
      if (L.viewMeshes.get(v)?.size) ok++;
    }
    const sigs = new Set(), cells = new Set(), sizes = [];
    for (const k of L.batches.keys()) { sigs.add(k.slice(0, k.lastIndexOf('@'))); cells.add(k.slice(k.lastIndexOf('@') + 1)); }
    for (const g of L.groups.values()) sizes.push(g.size);
    sizes.sort((a, b) => a - b);
    const dirtyN = L.dirty.size, unitN = L.units.size, groupsN = L.groups.size;
    return { views: views.length, noLot: views.length - ok, inLot: ok, batches: L.batches.size, sigs: sigs.size, cells: cells.size, groups: groupsN, units: unitN, dirty: dirtyN, sizeMax: sizes[sizes.length - 1], sizeMed: sizes[sizes.length >> 1], why, off: L.off, offReason: L.offReason, sample: [...L.batches.keys()].slice(0, 2).map(k => k.slice(0, 160)) };`, 300000));
  out.lots = LQ.r || { err: String(LQ.e || "").slice(0, 400) };
  out.lotMsgs = msgs.filter(m => /lotes|desligado/.test(m)).slice(0, 5);
  out.pass = !!out.lots;
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  return out;
};
