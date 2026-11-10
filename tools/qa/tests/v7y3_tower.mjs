// V7-Y3 (item 17) — torres entráveis com conteúdo (build/towers.js). Gera as três variantes (vigia, mago, prisão)
// lado a lado na mesa e confere: porta, escada entre andares, um cômodo por andar com móveis, baús, prisioneiro/guarda
// com ficha, telhado. Prints: y3_out_<kind>.png (de fora), y3_in_<kind>_<andar>.png (por dentro).
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep } from './v5l_lib.mjs';

const KINDS = [['vigia', -40], ['mago', 0], ['prisao', 40]];
export default async ({ page, outDir, base }) => {
  const out = { kinds: {} };
  await joinAsGM(page, base);
  const built = await ev(page, `
    const app = window.vtt, st = app.store;
    const { buildTower } = await import('/js/build/towers.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const { FLOOR_H } = await import('/js/engine/generators.js');
    const res = {};
    const ids = Object.keys(st.scene?.entities || {});
    if (ids.length) await st.deleteEntities(ids);
    let seed = 0;
    for (const [kind, X] of ${JSON.stringify(KINDS)}) {
      const extra = [];
      const people = (x, y, z, o = {}) => { const e = createEntity('token', { name: o.name || 'Ocupante', position: [x, y + 0.02, z], facing: o.facing ?? 0, disposition: 'neutral', level: o.level ?? 0, npc: { role: o.role || 'citizen', seed: 11 + (seed++), era: 'medieval', base: 'masc' }, vision: { enabled: false, range: 10, mode: 'normal' } }); extra.push(e); return e; };
      const t = buildTower({ kind, size: 'medium', seed: 'y3-' + kind, origin: [X, 0], facing: 0, locked: kind === 'prisao', banner: '#7a1420', people });
      const ents = [...t.ents, ...extra];
      for (let i = 0; i < ents.length; i += 300) await st.createEntities(ents.slice(i, i + 300));
      const byKind = {}; for (const e of ents) byKind[e.kind] = (byKind[e.kind] || 0) + 1;
      const propsPer = [0, 1, 2, 3].map(L => ents.filter(e => e.kind === 'prop' && (e.level ?? 0) === L).length);
      const stairs = ents.filter(e => e.stairs).map(e => ({ from: e.stairs.fromLevel, to: e.stairs.toLevel, bottom: e.stairs.bottom, top: e.stairs.top }));
      const chests = ents.filter(e => e.interact?.type === 'chest').map(e => ({ name: e.name, n: e.interact.items.length, level: e.level ?? 0 }));
      const npcs = ents.filter(e => e.kind === 'token').map(e => ({ name: e.name, role: e.npc?.role, level: e.level ?? 0, pos: e.position }));
      res[kind] = { X, W: t.W, floors: t.floors, H: t.H, n: ents.length, byKind, propsPer, stairs, chests, npcs, door: t.door ? { state: t.door.state, a: t.door.a, b: t.door.b, level: t.door.level } : null, FLOOR_H };
    }
    await new Promise(r => setTimeout(r, 2500));
    return res;
  `, 240000);
  for (const [kind, X] of KINDS) {
    const b = built[kind];
    out.kinds[kind] = { n: b.n, floors: b.floors, H: b.H, door: b.door, stairs: b.stairs.length, chests: b.chests.length, npcs: b.npcs.length, propsPer: b.propsPer, byKind: b.byKind };
  }
  // vista de fora (frente = +Z, a porta)
  await look(page, [0, 6, 0], { yaw: 0, dist: 30, height: 9, aim: 0, wait: 2500 });
  await page.screenshot({ path: `${outDir}/y3_out_all.png` });
  await look(page, [0, 12, 0], { yaw: 30, dist: 26, height: 22, aim: 2, wait: 2500 });
  await page.screenshot({ path: `${outDir}/y3_top_all.png` });
  for (const [kind, X] of KINDS) {
    await look(page, [X, 5, 0], { yaw: 25, dist: 17, height: 3, aim: 3, wait: 2000 });
    await page.screenshot({ path: `${outDir}/y3_out_${kind}.png` });
  }
  // por dentro: cada andar, câmera num canto olhando para o centro da sala
  for (const [kind, X] of KINDS) {
    const b = built[kind];
    for (let L = 0; L < b.floors; L++) {
      const y = L * 3 + 1.6;
      await look(page, [X + 0.6, y, 0.6], { yaw: 200, dist: 3.2, height: 0.2, aim: 0.2, wait: 1800 });
      await page.screenshot({ path: `${outDir}/y3_in_${kind}_${L}.png` });
    }
  }
  await sleep(500);
  out.pass = Object.values(out.kinds).every(k => k.floors >= 3 && k.door && k.stairs >= k.floors - 1 && k.chests >= 1 && k.n > 60);
  return out;
};
