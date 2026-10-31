// Pacote T2 (V5, pedido 62): olhar as salas da masmorra de enigmas (um print por enigma, de cima em ¾).
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { rooms: [] };
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  const g = await mainEval(page, `
    const r = await __t2.gen('puzzle-dungeon', { size: 'large', seed: Number(${JSON.stringify(process.env.SEED || '7')}), counts: { levers: 1, plates: 1, statues: 1, runes: 1, scale: 1, mirrors: 1, keys: 1, traps: 1 } });
    await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.ambient': 1.6, 'vision.globalLight': true });
    const st = window.vtt.store;
    const ctrls = Object.values(st.scene.entities).filter(e => e.kind === 'note' && e.puzzle);
    return { n: r.n, genMs: r.genMs, createMs: r.createMs, worstFrame: r.worstFrame, puzzles: ctrls.map(c => { const ps = c.puzzle.pieces.map(id => st.entity(id)).filter(Boolean); const cx = ps.reduce((a, p) => a + p.position[0], 0) / ps.length, cz = ps.reduce((a, p) => a + p.position[2], 0) / ps.length; return { id: c.id, kind: c.puzzle.kind, c: [cx, cz], n: ps.length }; }) };`, 120000);
  out.gen = g.ok ? { ...g.r, puzzles: g.r.puzzles.map(p => p.kind) } : g.e;
  if (!g.ok) return out;
  for (const p of g.r.puzzles) {
    await mainEval(page, `__t2.cam(${p.c[0] + 7}, 8.5, ${p.c[1] + 7}, ${p.c[0]}, 0.6, ${p.c[1]}); await __t2.sleep(2200); return 1;`);
    await page.screenshot({ path: `${outDir}/t2_pz_${p.kind}.png` });
    out.rooms.push(p.kind);
  }
  const errs = msgs.filter(m => /pageerror|\[error\]/.test(m));
  out.errors = errs.slice(0, 8);
  out.pass = g.ok && out.rooms.length === 8 && !errs.length;
  return out;
};
