// V8 (Tóquio vivo, passo 3): gera Tóquio (médio, semente 4), confere o que foi posto (corvos, bicicletas fundidas,
// bueiros com vapor, hokora, pachinko com jogadores, trem parado, yatai com cozinheiro e clientes sentados) e o custo:
// entidades até +15% da linha de base (3778, antes da V8) e soma das passadas de renderer.render por quadro até
// 1,25 × cidade moderna (CITY_TOP / CITY_MID = base_city, 1672 / 1677). Também tira fotos de perto de cada item novo.
// TYPE fixo em japan-modern. Env: SIZE, SEED, Q, TAG, WAIT. pass = sem erro de página, dentro dos limites e itens presentes.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';

const BASE_N = 3778, BASE_PROG = 256;

export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'v8';
  const CITY_TOP = +(process.env.CITY_TOP || 1672), CITY_MID = +(process.env.CITY_MID || 1677);
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const made = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('japan-modern', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    window.__t.bounds = m.scene.bounds;
    const NEW = ['pack:crows', 'pack:bike-rack', 'pack:manhole', 'pack:pachinko-row', 'pack:hokora', 'pack:train-jp', 'pack:stool', 'pack:ramen-yatai'];
    const cnt = {}, pos = {};
    for (const e of E) {
      const pr = e.primitive || '';
      let k = e.kind;
      if (e.kind === 'prop') k = pr;
      else if (e.kind === 'emitter') k = 'emitter:' + (e.name || '');
      else if (e.kind === 'token') k = 'token:' + (e.npc?.role || '-') + (e.pose === 'sit' ? ':sit' : '');
      cnt[k] = (cnt[k] || 0) + 1;
      if (NEW.includes(pr)) (pos[pr] ||= []).push(e.position);
      if (e.kind === 'token' && e.npc?.role === 'cook') (pos['cook'] ||= []).push(e.position);
      if (e.kind === 'token' && e.npc?.role === 'customer' && e.pose === 'sit') (pos['seated'] ||= []).push(e.position);
    }
    return { n: E.length, cnt, pos: Object.fromEntries(Object.entries(pos).map(([k, v]) => [k, v.slice(0, 4)])), bounds: m.scene.bounds.size, genMs: g.genMs };`, 900000));
  const out = { TYPE: 'japan-modern', SIZE, SEED, Q, TAG, BASE_N, gen: made.r || { error: String(made.e || '').slice(0, 300) }, views: {}, close: {} };
  if (!made.r) return out;
  const r = made.r;
  out.counts = {
    crows: r.cnt['pack:crows'] || 0, bikeRack: r.cnt['pack:bike-rack'] || 0, manhole: r.cnt['pack:manhole'] || 0,
    emitterVapor: r.cnt['emitter:Vapor do bueiro'] || 0, pachinko: r.cnt['pack:pachinko-row'] || 0, hokora: r.cnt['pack:hokora'] || 0,
    train: r.cnt['pack:train-jp'] || 0, stools: r.cnt['pack:stool'] || 0, yatai: r.cnt['pack:ramen-yatai'] || 0,
    cook: r.cnt['token:cook'] || 0, seatedCustomers: r.cnt['token:customer:sit'] || 0, konbiniShelves: r.cnt['pack:grocery-shelf'] || 0,
  };
  out.pos = r.pos; out.n = r.n; out.nRatio = +(r.n / BASE_N).toFixed(3);
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  const B = (await mainEval(page, 'return window.__t.bounds;')).r, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6] };
  for (const [k, c] of Object.entries(VIEWS)) {
    const res = await mainEval(page, `
      const t = window.__t, app = t.app;
      t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500);
      // passadas de renderer.render por quadro (soma de todas as chamadas de render, como no v7z_diag)
      const R = app.engine.renderer, passes = [], orig = R.render;
      R.render = function (sc, cm) { const c0 = R.info.render.calls, auto = R.info.autoReset; R.info.autoReset = false; try { return orig.call(this, sc, cm); } finally { passes.push(R.info.render.calls - c0); R.info.autoReset = auto; } };
      await t.frames(3); R.render = orig;
      const meas = await t.measure(30);
      return { passSum: passes.reduce((a, b) => a + b, 0) / 3, calls: meas.calls, frame: meas.frame, programs: meas.programs, tris: meas.tris };`, 240000);
    out.views[k] = res.r || { error: String(res.e || '').slice(0, 300) };
    await page.screenshot({ path: `${outDir}/v8_${TAG}_${k}.png` });
  }
  // fotos de perto: um enquadramento por item novo (câmera a 3,5 m, olhando para o item)
  const CLOSE = ['pack:pachinko-row', 'pack:train-jp', 'pack:bike-rack', 'pack:crows', 'pack:hokora', 'pack:manhole', 'cook'];
  for (const key of CLOSE) {
    const p = (r.pos || {})[key]?.[0];
    if (!p) { out.close[key] = 'ausente'; continue; }
    const [x, y, z] = p;
    await mainEval(page, `window.__t.cam(${(x + 3.2).toFixed(2)}, ${(Math.max(1.6, y + 1.8)).toFixed(2)}, ${(z + 3.2).toFixed(2)}, ${x.toFixed(2)}, ${Math.max(0.5, y + 0.8).toFixed(2)}, ${z.toFixed(2)}); await window.__t.sleep(1800); return 1;`, 60000);
    const safe = key.replace(/[^a-z0-9]+/gi, '_');
    await page.screenshot({ path: `${outDir}/v8_${TAG}_close_${safe}.png` });
    out.close[key] = 'ok';
  }
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  const topSum = out.views.top?.passSum, midSum = out.views.mid?.passSum;
  out.limits = {
    entities: out.nRatio <= 1.15,
    drawsTop: topSum <= 1.25 * CITY_TOP, drawsMid: midSum <= 1.25 * CITY_MID,
    programs: (out.views.top?.programs ?? 999) <= BASE_PROG + 3,
    frame: (out.views.top?.frame ?? 999) < 100 && (out.views.mid?.frame ?? 999) < 100,
    items: out.counts.bikeRack >= 1 && out.counts.cook >= 1 && out.counts.seatedCustomers >= 2,
  };
  out.pass = !out.errors.length && !!topSum && !!midSum && Object.values(out.limits).every(Boolean);
  return out;
};
