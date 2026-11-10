// V7 pacote T (item 21/22) — olhar a cidade fantasma no jogo (silent:'fog'): gera pelo caminho do diálogo, confere
// lotes vazios (city.types 'livre' e lotes sem construção), NPCs alegres (social 'pleasant'), erros de página, e tira
// screenshots: de cima, de rua, e de dentro de delegacia, motel, lanchonete, funerária e sanatório. Pass = sem erro,
// sem lote vazio e sem NPC alegre. Os prints são para OLHAR (out/v7t/c_*.png).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS, H_HELPERS } from './v7t_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, H_HELPERS);
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 7), SILENT = process.env.SILENT || 'fog';
  const out = { SIZE, SEED, SILENT, shots: [] };
  out.gen = await mainEval(page, `
    const t = window.__t, st = t.app.store;
    await t.quality('media');
    const g = await t.gen('horror-city', { size: '${SIZE}', seed: ${SEED}, silent: '${SILENT}' });
    const sc = g.map.scene;
    await st.updateScene(st.viewSceneId, { environment: sc.environment, weather: sc.weather, vision: sc.vision, 'vision.fogOfWar': false, grade: sc.grade || {}, mood: sc.mood || null, bounds: sc.bounds, background: sc.background }).catch(() => null);
    await t.sleep(7000);
    const ents = g.map.entities, toks = ents.filter(e => e.kind === 'token');
    const bld = g.map.city.buildings;
    return { name: sc.name, weather: sc.weather?.type, types: g.map.city.types, blocks: g.map.city.blocks,
      talkMoods: toks.filter(e => e.social).map(e => e.social.m), pleasantTalk: toks.filter(e => e.social?.m === 'pleasant').length,
      bldKinds: bld.reduce((a, b) => { a[b.kind] = (a[b.kind] || 0) + 1; return a; }, {}),
      hx: bld.filter(b => /^hx-/.test(b.kind)).map(b => ({ kind: b.kind, x: b.x, z: b.z, gid: b.groupId })),
      horror: g.map.city.horror, n: g.n };`, 900000);
  if (!out.gen.ok) { out.error = out.gen.e; out.pass = false; return out; }
  const G = out.gen.r;
  const shot = async (name) => { await page.screenshot({ path: `${outDir}/c_${name}.png` }); out.shots.push(name); };
  // 1) de cima (câmera alta)
  await mainEval(page, `const t = window.__t; const b = window.__t.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.9, cz + 2, cx, 0, cz); await t.sleep(3000); return 1;`, 60000);
  await shot('top');
  // 2) rua (olhos de gente, na calçada)
  await mainEval(page, `const t = window.__t; const b = window.__t.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx - 8, 2.4, cz + 10, cx + 10, 1.2, cz + 4); await t.sleep(3000); return 1;`, 60000);
  await shot('street');
  // 3) dentro das construções especiais: câmera no centro, olhos de 1,6 m, pela entrada
  for (const b of G.hx.slice(0, 5)) {
    await mainEval(page, `const t = window.__t; t.cam(${b.x - 4}, 1.6, ${b.z + 3}, ${b.x}, 1.2, ${b.z}); await t.sleep(2500); return 1;`, 60000);
    await shot(`in_${b.kind}`);
    await mainEval(page, `const t = window.__t; t.cam(${b.x}, 26, ${b.z + 14}, ${b.x}, 0, ${b.z}); await t.sleep(2000); return 1;`, 60000);
    await shot(`out_${b.kind}`);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks = {
    noEmptyLot: !(G.types?.livre > 0),
    noCheerfulNPC: G.pleasantTalk === 0,
    horrorBuildings: G.hx.length >= 3,
    noErrors: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
