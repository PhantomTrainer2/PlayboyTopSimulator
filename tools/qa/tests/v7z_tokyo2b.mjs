// V8 (Tóquio vivo, passo 4) — fotos de conferência: Tóquio médio semente 4 criado na cena e três enquadramentos
// calculados a partir das entidades criadas: (a) a plataforma com o trem, vista do lado de fora do trilho;
// (b) a porta do pachinko, olhando para a fileira de máquinas; (c) a porta do lámen, olhando para o balcão.
// pass = sem erro de página e os três alvos achados (as fotos ficam em tools/qa/out/v8t2/v8t2b_*.png).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const made = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('japan-modern', { size: 'medium', seed: 4 });
    const m = g.map, flat = {};
    for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    await t.sleep(4000);
    return { n: Object.keys(app.store.scene.entities).length };`, 900000);
  const out = { made: made.r || String(made.e || '').slice(0, 200), shots: {}, errors: [] };
  if (!made.r) return out;
  const find = (pred) => mainEval(page, `
    const ents = Object.values(window.vtt.store.scene.entities);
    const P = ${pred.toString()};
    return ents.filter(P).map(e => e.position).slice(0, 40);`, 60000);
  const plat = (await find(e => e.primitive === 'pack:platform-jp')).r || [];
  const trk = (await find(e => e.primitive === 'pack:track-jp')).r || [];
  const pach = (await find(e => e.name && /^Entrada — Pachinko/.test(e.name))).r || [];
  const pachRow = (await find(e => e.primitive === 'pack:pachinko-row')).r || [];
  const ramen = (await find(e => e.name && /^Entrada — (Ramen|Menya|Tonkotsu|Lámen)/.test(e.name))).r || [];
  const counter = (await find(e => e.primitive === 'pack:bar-counter')).r || [];
  const near = (list, p) => list.slice().sort((a, b) => Math.hypot(a[0] - p[0], a[2] - p[2]) - Math.hypot(b[0] - p[0], b[2] - p[2]))[0];
  const shot = async (key, cam, look) => {
    const r = await mainEval(page, `window.__t.cam(${cam.map(v => v.toFixed(2)).join(',')}, ${look.map(v => v.toFixed(2)).join(',')}); await window.__t.sleep(1800); return 1;`, 60000);
    await page.screenshot({ path: `${outDir}/v8t2b_${key}.png` });
    out.shots[key] = r.e ? 'erro' : 'ok';
  };
  if (plat.length && trk.length) {
    const p = plat[0], t = near(trk, p);
    let dx = t[0] - p[0], dz = t[2] - p[2]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    await shot('platform', [t[0] + dx * 8, 3.4, t[2] + dz * 8], [t[0], 1.4, t[2]]);
  } else out.shots.platform = 'ausente';
  // dentro do salão: a câmera fica a uns 35% do caminho da fileira (ou do balcão) até a porta, com a porta atrás
  const inside = (from, to, k) => [from[0] + (to[0] - from[0]) * k, from[2] + (to[2] - from[2]) * k];
  if (pach.length && pachRow.length) {
    const d = pach[0], row = near(pachRow, d), [cx, cz] = inside(row, d, 0.35);
    await shot('pachinko', [cx, 1.7, cz], [row[0], 1.0, row[2]]);
  } else out.shots.pachinko = 'ausente';
  if (ramen.length && counter.length) {
    const d = ramen[0], c = near(counter, d), [cx, cz] = inside(c, d, 0.35);
    await shot('ramen', [cx, 1.7, cz], [c[0], 1.0, c[2]]);
  } else out.shots.ramen = 'ausente';
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  out.pass = !out.errors.length && Object.values(out.shots).every(v => v === 'ok');
  return out;
};
