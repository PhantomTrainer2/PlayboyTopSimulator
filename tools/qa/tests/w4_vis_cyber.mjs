// W4 validação visual — item 2 (cyberpunk): pedestres nas calçadas (mods/cyberPedestrians.js) e moradores nas
// janelas (mods/cyberResidents.js). Cyberpunk médio, semente 1, noite (padrão do mapa). Prints na altura da rua.
// SEED=1 SIZE=medium TAG=a
import { look, shot, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', TAG = process.env.TAG || 'a';
  const res = { SEED, SIZE, shots: {}, ped: {}, res: {} };
  res.setup = await setup(page, base, 'cyberpunk', { size: SIZE, seed: SEED });
  await sleep(8000);
  res.stats0 = await ev(page, `const a = window.vtt; return { ped: a.cyberPedestrians?.stats || null, res: a.moradoresCyber?.stats || null, walks: (globalThis.__w4.scene.traffic?.walks || []).length, cyberAtmos: !!window.vtt.store.scene?.environment?.cyberAtmos, settings: window.vtt.store.state?.settings?.cyberAtmos || null };`, 30000);
  const put = async (name, T, o) => { await look(page, T, o); res.shots[name] = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_${name}.png`); };
  const setWalk = (dens) => ev(page, `
    const app = window.vtt;
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.walk': true, 'cyberAtmos.walk_int': ${dens} } });
    await new Promise(r => setTimeout(r, 2500));
    return app.cyberPedestrians?.stats || null;`, 60000);
  // peds em volta de um ponto: instâncias com escala > 0 (dentro de 60 m da câmera) e mais perto que R de P
  const pedsNear = (P, R) => ev(page, `
    const m = window.vtt.engine.scene.getObjectByName('pedestres-cyber'); if (!m) return { n: -1, list: [] };
    const a = m.instanceMatrix.array, out = [];
    for (let i = 0; i < m.count; i++) { const o = i * 16, s = Math.hypot(a[o], a[o + 1], a[o + 2]); if (s < 0.01) continue; const x = a[o + 12], y = a[o + 13], z = a[o + 14]; const d = Math.hypot(x - ${P[0]}, z - ${P[1]}); if (d <= ${R}) out.push([i, +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +d.toFixed(1)]); }
    return { n: out.length, count: m.count, list: out.slice(0, 12) };`, 20000);

  // ---- pedestres: varre lados de calçada; escolhe o ponto com mais pedestres perto; 2 densidades
  const walks = await ev(page, `const w = (globalThis.__w4.scene.traffic?.walks || []).slice(); const B = globalThis.__w4.scene.bounds; const c = [B.minX + B.size / 2, B.minZ + B.size / 2]; w.sort((p, q) => Math.hypot((p[0] + p[2]) / 2 - c[0], (p[1] + p[3]) / 2 - c[1]) - Math.hypot((q[0] + q[2]) / 2 - c[0], (q[1] + q[3]) / 2 - c[1])); return w.slice(0, 14);`, 30000);
  res.walksUsed = walks.length;
  for (const dens of [0.2, 1]) {
    const key = 'd' + String(dens).replace('.', '');
    res.ped[key] = { stats: await setWalk(dens), probes: [] };
    let best = null;
    for (const w of walks.slice(0, 10)) {
      const T = [(w[0] + w[2]) / 2, 0.06, w[1]]; // meio do lado z0 do anel
      await look(page, T, { yaw: 180, dist: 9, height: 1.7, aim: 1.4, wait: 1300 });
      const pn = await pedsNear([T[0], T[2]], 22);
      res.ped[key].probes.push({ T: [+T[0].toFixed(1), +T[2].toFixed(1)], n: pn.n });
      if (!best || pn.n > best.n) best = { T, n: pn.n, w };
      if (pn.n >= 4) break;
    }
    res.ped[key].best = best && { T: best.T, n: best.n };
    if (best) {
      const T = best.T;
      // sentido: de frente para a calçada (câmera na rua), e ao longo dela
      await look(page, T, { yaw: 180, dist: 9, height: 1.7, aim: 1.4, wait: 1500 });
      const p0 = await pedsNear([T[0], T[2]], 25);
      res.shots['ped_' + key + '_a'] = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_ped_${key}_a.png`);
      await sleep(2500);
      const p1 = await pedsNear([T[0], T[2]], 25);
      res.shots['ped_' + key + '_b'] = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_ped_${key}_b.png`);
      res.ped[key].t0 = p0; res.ped[key].t1 = p1;
      // ao longo da calçada, mais perto
      await put('ped_' + key + '_alongo', [T[0] - 6, 0.06, T[2]], { yaw: 90, dist: 10, height: 1.6, aim: 1.2, wait: 1500 });
      res.ped[key].alongo = await pedsNear([T[0], T[2]], 25);
      // pedestre mais próximo (de perto)
      const nearest = (p1.list || []).slice().sort((a, b) => a[4] - b[4])[0];
      if (nearest) {
        await put('ped_' + key + '_perto', [nearest[1], 0.06, nearest[3]], { yaw: 180, dist: 5, height: 1.5, aim: 1.0, wait: 1200 });
        res.ped[key].nearest = nearest;
      }
    }
  }
  res.ped.stats = await ev(page, `return window.vtt.cyberPedestrians?.stats || null;`, 20000);

  // ---- moradores nas janelas: fachadas baixas; câmera na rua olhando a fachada
  await setWalk(0.2);
  const facs = await ev(page, `
    const F = globalThis.__w4.entities.filter(e => e.primitive === 'pack:cyber-facade' && Math.round((e.params?.h || 0) / 3) <= 8 && Math.round((e.params?.h || 0) / 3) >= 2); // W4: só prédios com pele de janelas (2+ andares)
    const B = globalThis.__w4.scene.bounds, c = [B.minX + B.size / 2, B.minZ + B.size / 2];
    F.sort((p, q) => Math.hypot(p.position[0] - c[0], p.position[2] - c[1]) - Math.hypot(q.position[0] - c[0], q.position[2] - c[1]));
    return F.slice(0, 40).map(f => [f.position[0], f.position[2], f.rotation?.[1] || 0, f.params?.h || 0, f.params?.w || 0]);`, 30000);
  res.res.facades = facs.length;
  res.res.probes = [];
  const figs = (P, R) => ev(page, `
    const g = window.vtt.engine.scene.getObjectByName('moradores-cyber'); const T = await import('three');
    const out = []; if (g) for (const f of g.children) { const p = f.getWorldPosition(new T.Vector3()); const d = Math.hypot(p.x - ${P[0]}, p.z - ${P[1]}); if (d <= ${R}) out.push([+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +d.toFixed(1), f.visible]); }
    return { n: out.length, list: out.slice(0, 12), stats: window.vtt.moradoresCyber?.stats || null };`, 20000);
  let bestF = null;
  for (let i = 0; i < Math.min(facs.length, 14); i += 2) {
    const f = facs[i]; const nx = Math.sin(f[2]), nz = Math.cos(f[2]);
    const T = [f[0] + nx * 10, 0.06, f[1] + nz * 10];
    const yaw = Math.atan2(nx, nz) * 180 / Math.PI; // câmera no lado de fora, olhando a fachada em (f[0], f[1])
    await look(page, [f[0], 0, f[1]], { yaw, dist: 10, height: 1.7, aim: 8, wait: 1600 });
    const fg = await figs([f[0], f[1]], 18);
    res.res.probes.push({ f: [+f[0].toFixed(1), +f[1].toFixed(1), +(f[2] * 57.3).toFixed(0), f[3]], n: fg.n, active: fg.stats && fg.stats.active });
    if (!bestF || fg.n > bestF.n) bestF = { f, n: fg.n, yaw, list: fg.list };
    if (fg.n >= 3) break;
  }
  res.res.best = bestF && { f: bestF.f, n: bestF.n, yaw: bestF.yaw };
  if (bestF) {
    const f = bestF.f;
    await look(page, [f[0], 0, f[1]], { yaw: bestF.yaw, dist: 10, height: 1.7, aim: 8, wait: 1800 });
    res.res.listA = await figs([f[0], f[1]], 18);
    res.shots.res_rua = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_res_rua.png`);
    await look(page, [f[0], 0, f[1]], { yaw: bestF.yaw + 25, dist: 16, height: 2.5, aim: 8, wait: 1500 });
    res.shots.res_rua_larga = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_res_rua_larga.png`);
    const near = (res.res.listA.list || []).slice().sort((a, b) => a[3] - b[3])[0];
    if (near) {
      await look(page, [near[0], near[1], near[2]], { yaw: bestF.yaw, dist: 6, height: 0.6, aim: 0.5, wait: 1500 });
      res.shots.res_perto = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_res_perto.png`);
      res.res.nearest = near;
      await sleep(2000);
      res.shots.res_perto_b = await shot(page, `${outDir}/w4_vis_cyber_${TAG}_res_perto_b.png`);
    }
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0;
  return res;
};
