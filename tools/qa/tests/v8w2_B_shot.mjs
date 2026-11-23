// V8 pacote B — capturas para conferência visual (feudal: cerejeira, matsu, campo de flores, vista geral; Tóquio: rua
// com conjuntos fundidos). Env: MAP (japan-feudal|japan-modern), SIZE, SEED, Q, TAG (nome da pasta de saída).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir }) => {
  const MAP = process.env.MAP || 'japan-feudal', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'media';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' }); await window.__t.sleep(800); return 1;`, 120000);
  const info = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': ${MAP === 'japan-modern' ? 22 : 13} });
    const g = await t.gen('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    const E = Object.values(st.scene.entities);
    const find = re => E.find(e => e.kind === 'prop' && re.test(String(e.primitive || '')));
    const pos = re => { const e = find(re); return e ? e.position : null; };
    await t.sleep(2500);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(1500);
    const toks = E.filter(e => e.kind === 'token' && e.position).map(e => e.position);
    const cx = toks.length ? toks.reduce((a, p) => a + p[0], 0) / toks.length : 0, cz = toks.length ? toks.reduce((a, p) => a + p[2], 0) / toks.length : 0;
    const js = E.find(e => e.primitive === 'pack:jp-set' && e.params?.items?.length > 2);
    const jpset = js ? [js.position[0] + js.params.items[1][1], js.params.items[1][2], js.position[2] + js.params.items[1][3]] : null;
    return { sak: pos(/sakura/), matsu: pos(/matsu/), field: pos(/flower-field/), cw: pos(/power-wires|trash-bags|cat-jp|jp-set/), jpset, center: [cx, cz], tokens: toks.length };`, 900000);
  const P = info.r;
  const shots = {};
  shots.overview = [P.center[0], 70, P.center[1] + 4, P.center[0], 0, P.center[1]];
  if (P.sak) shots.sakura = [P.sak[0] + 3.2, 2.2, P.sak[2] + 4.5, P.sak[0], 2.2, P.sak[2]];
  if (P.matsu) shots.matsu = [P.matsu[0] + 3.5, 2.0, P.matsu[2] + 4.5, P.matsu[0], 2.4, P.matsu[2]];
  if (P.field) shots.field = [P.field[0] + 5, 3.6, P.field[2] + 9, P.field[0], 0.4, P.field[2]];
  if (P.jpset) shots.street = [P.jpset[0] + 2, 1.7, P.jpset[2] + 6, P.jpset[0], 0.5, P.jpset[2]];
  const names = [];
  for (const [k, c] of Object.entries(shots)) {
    await mainEval(page, `window.__t.cam(${c.join(',')}); await window.__t.sleep(2500); await window.__t.frames(20); return 1;`, 240000);
    await page.screenshot({ path: `${outDir}/${MAP}_${SIZE}_${SEED}_${k}.png` });
    names.push(k);
  }
  return { info: P, shots: names };
};
