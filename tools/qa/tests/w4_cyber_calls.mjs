// W4 (cyber, item 2): custo antes/depois (draw calls, programas, ms/quadro dos pedestres, moradores ativos) em vistas fixas
// do cyberpunk médio, semente 1, depois de aquecer. Mesmo arquivo roda antes e depois da mudança.
// A: rua com pedestres (densidade 1), vista de T=[-21.5, 0.06, 8]. B: fachada alta mais perto do centro (moradores).
import { look, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base }) => {
  const res = {};
  res.setup = await setup(page, base, 'cyberpunk', { size: 'medium', seed: 1 });
  await sleep(6000);
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.walk': true, 'cyberAtmos.walk_int': 1 } }); await new Promise(r => setTimeout(r, 2500)); return 1;`, 60000);
  const meas = async (tag) => {
    await sleep(2500);
    const m = await ev(page, `const r = await window.__t.measure(120); const a = window.vtt; return { calls: r.calls, programs: r.programs, frame: r.frame, cpu: r.cpu, gpu: r.gpu, ped: a.cyberPedestrians?.stats, res: a.moradoresCyber?.stats };`, 120000);
    res[tag] = m;
  };
  await look(page, [-21.5, 0.06, 8], { yaw: 180, dist: 9, height: 1.7, aim: 1.4, wait: 2500 });
  await meas('A_street');
  const f = await ev(page, `
    const F = globalThis.__w4.entities.filter(e => e.primitive === 'pack:cyber-facade' && (e.params?.h || 0) >= 12 && (e.params?.h || 0) <= 24);
    const B = globalThis.__w4.scene.bounds, c = [B.minX + B.size / 2, B.minZ + B.size / 2];
    F.sort((p, q) => Math.hypot(p.position[0] - c[0], p.position[2] - c[1]) - Math.hypot(q.position[0] - c[0], q.position[2] - c[1]));
    return F.slice(0, 3).map(e => [e.position[0], e.position[2], e.rotation?.[1] || 0, e.params.h, e.params.w]);`, 30000);
  res.facades = f;
  if (f[0]) {
    const [x, z, ry] = f[0]; const nx = Math.sin(ry), nz = Math.cos(ry), yaw = Math.atan2(nx, nz) * 180 / Math.PI;
    await look(page, [x, 0, z], { yaw, dist: 14, height: 1.7, aim: 6, wait: 2500 });
    await meas('B_facade');
  }
  res.pass = true;
  return res;
};
