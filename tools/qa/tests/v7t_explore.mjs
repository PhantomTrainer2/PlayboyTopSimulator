// V7 pacote T — exploração: gera um mapa de terror (TYPE, SEED, SIZE) como o diálogo e fotografa cenas, atos,
// enforcados e monstros de perto (out/<pasta>/x_*.png). Informativo.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS, H_HELPERS } from './v7t_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, H_HELPERS);
  const TYPE = process.env.TYPE || 'horror-city', SIZE = process.env.SIZE || 'small', SEED = +(process.env.SEED || 7);
  const out = { TYPE, SIZE, SEED };
  const r = await mainEval(page, `
    const t = window.__t, st = t.app.store;
    await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const sc = g.map.scene;
    await st.updateScene(st.viewSceneId, { environment: sc.environment, weather: sc.weather, 'vision.fogOfWar': false, grade: sc.grade || {}, mood: sc.mood || null, bounds: sc.bounds }).catch(() => null);
    await t.sleep(6000);
    const T = window.__h.toks();
    const pick = f => T.filter(f).map(e => ({ id: e.id, name: e.name, p: e.position, k: e.hact?.k || e.hscene?.k || e.rig?.m || null, r: e.hscene?.r, actor: !!e.actorId, anim: window.__h.anim(e.id) }));
    return { n: g.n, city: g.map.city?.horror, monsters: pick(e => e.media?.recipe?.horror), acts: pick(e => e.hact).slice(0, 12), scenes: pick(e => e.hscene), rigs: pick(e => e.rig), talks: T.filter(e => e.social?.k === 'talk').map(e => e.social.m) };`, 900000);
  if (!r.ok) { out.error = r.e; out.pass = false; return out; }
  Object.assign(out, r.r);
  const shots = [];
  const sc = (out.scenes || []).filter(s => s.r && /killer|monster|^a$/.test(s.r)).slice(0, 4);
  const hs = (out.rigs || []).filter(s => s.k === 'hang' || s.k === 'feet').slice(0, 2);
  const ac = (out.acts || []).slice(0, 4);
  for (const [i, s] of [...sc.map(x => ['scene', x]), ...hs.map(x => ['hang', x]), ...ac.map(x => ['act', x])].entries()) {
    const [kind, x] = s;
    const res = await mainEval(page, `await window.__h.look(${JSON.stringify(x.p)}, ${kind === 'hang' ? 4.5 : 3.6}, ${kind === 'hang' ? 1.6 : 1.4}, ${0.4 + i}); await window.__h.sleep(1200); return window.__h.anim(${JSON.stringify(x.id)});`, 60000);
    const f = `${outDir}/x_${kind}_${i}_${x.k}.png`;
    await page.screenshot({ path: f });
    shots.push({ kind, k: x.k, name: x.name, anim: res.r, f });
  }
  out.shots = shots;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length;
  return out;
};
