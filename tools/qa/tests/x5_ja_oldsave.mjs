// V8 (J-A) — save antigo: gera o Japao feudal com o visual/geracao antigos (__legacyJpFeudal), desliga a chave e carrega no visual novo
// (pack:pagoda, castle-jp, hill-jp saem do codigo novo). Confere 0 erros e fotografa castelo (fosso antigo de 4 faixas + castelo novo) e morro.
// Env: SEED=1  TYPE=japan-feudal  SIZE=medium  Q=media
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const TYPE = process.env.TYPE || 'japan-feudal', SEED = Number(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium';
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(process.env.Q || 'media')}); return 1;`);
  const r = await ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store;
    await __t2.clear();
    globalThis.__legacyJpFeudal = true;
    const m = G.generateMap(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED} });
    globalThis.__legacyJpFeudal = false;
    const ents = structuredClone(m.entities);
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    if (m.scene) { const s = { ...m.scene }; delete s.bounds; try { await st.updateScene(st.viewSceneId, Object.fromEntries(Object.entries(s).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).map(([kk, vv]) => [k + '.' + kk, vv]) : [[k, v]]))); } catch {} }
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(2500);
    const has = id => ents.filter(e => e.primitive === 'pack:' + id);
    const pos = e => e && [e.position[0], e.position[2], e.rotation?.[1] || 0];
    return { n: ents.length, pending: s.pending, hill: has('hill-jp').length, castle: pos(has('castle-jp')[0]), pagoda: has('pagoda').map(e => [e.position[0], e.position[1], e.position[2]]), water: ents.filter(e => e.kind === 'water').length };`, 420000);
  const out = { r, shots: [] };
  const shots = [];
  if (r.castle) { const [cx, cz, th] = r.castle, s = Math.sin(th), c = Math.cos(th); shots.push(['castle', cx + s * 27, 11, cz + c * 27, cx, 3.2, cz]); shots.push(['castle_top', cx + 4, 26, cz + 22, cx, 0, cz]); }
  if (r.pagoda[0]) { const [x, y, z] = r.pagoda[0]; shots.push(['pagoda', x + 11, y + 6.5, z + 13, x, y + 6.5, z]); }
  shots.push(['aerial', 24, 30, 48, 0, 0, 0]);
  for (const [name, px, py, pz, tx, ty, tz] of shots) {
    await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(50); return 1;`);
    await page.screenshot({ path: `${outDir}/oldsave_${name}.png` });
    out.shots.push(name);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && r.pending === 0;
  return out;
};
