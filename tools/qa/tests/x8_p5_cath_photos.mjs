// V8 (P5, 5.4) — fotos da fachada da catedral (dia e noite) em varias posicoes de camera (cidade medieval medium, semente 1, hills).
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x8_p5_cath_photos.mjs out/x8p5_cath
import { joinGMsys, T2, D2, ev, genMap } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1), RELIEF = process.env.RELIEF || 'hills';
  const out = { shots: [] };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  await genMap(page, 'medieval-city', { size: SIZE, seed: SEED, relief: RELIEF });
  await settleWarm(page, 240000);
  const shot = async (name, p, t) => { await ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await __t2.frames(50); return 1;`); await page.waitForTimeout(2500); const f = `${outDir}/cath_${name}.png`; await page.screenshot({ path: f }); out.shots.push(f); };
  const c = await ev(page, `
    const ents = Object.values(window.vtt.store.scene.entities);
    const g = ents.find(e => e.primitive === 'pack:city-cathedral-deco');
    const gid = g?.groupId; const door = ents.find(e => e.kind === 'door' && e.name === 'Portal da catedral' && e.groupId === gid);
    const walls = ents.filter(e => e.kind === 'wall' && e.groupId === gid), xs = walls.flatMap(w => [w.a[0], w.b[0]]), zs = walls.flatMap(w => [w.a[1], w.b[1]]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const dm = door ? [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] : [cx, cz];
    let fx = dm[0] - cx, fz = dm[1] - cz; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
    return { door: dm, y: door ? door.bottom : 0, fx, fz, sx: fz, sz: -fx, cx, cz, deco: g.position, rot: g.rotation };`, 30000);
  out.c = c;
  const P = (f, sd, up) => [c.door[0] + c.fx * f + c.sx * sd, c.y + up, c.door[1] + c.fz * f + c.sz * sd];
  const cams = { A: [P(20, 0, 22), [c.door[0], c.y + 7, c.door[1]]], B: [P(26, 12, 24), [c.door[0], c.y + 7, c.door[1]]], C: [P(18, -14, 20), [c.door[0], c.y + 7, c.door[1]]], D: [P(12, 0, 15), [c.door[0], c.y + 8, c.door[1]]] };
  for (const [k, [p, t]] of Object.entries(cams)) await shot(k + '_day', p, t);
  await ev(page, `const M = await import('/js/build/medievalCity.js'); const st = window.vtt.store; await st.updateScene(st.viewSceneId, { environment: M.envPreset('night') }); await __d2.sleep(2500); return 1;`);
  for (const k of ['A', 'B']) await shot(k + '_night', cams[k][0], cams[k][1]);
  out.pass = true;
  return out;
};
