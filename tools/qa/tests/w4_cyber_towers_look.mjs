// W4 (cyber, item 2): prints de dia (14h) e de noite (23h) das torres e fachadas do cyberpunk médio (semente 1):
// rua (base da torre), meia altura, de cima, torre de fundo (skyline) e fachada de prédio comum com janelas reais.
// TAG=a node run.mjs http://localhost:3881 tests/w4_cyber_towers_look.mjs out/w4_ctl
import { look, shot, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base, outDir }) => {
  const TAG = process.env.TAG || 'a';
  const res = { shots: {} };
  res.setup = await setup(page, base, 'cyberpunk', { size: 'medium', seed: 1 });
  await sleep(6000);
  const pick = await ev(page, `
    const E = globalThis.__w4.entities, B = globalThis.__w4.scene.bounds, c = [B.minX + B.size / 2, B.minZ + B.size / 2];
    const dist = e => Math.hypot(e.position[0] - c[0], e.position[2] - c[1]);
    const T = E.filter(e => e.primitive === 'pack:cyber-tower' && e.name === 'Arranha-céu').sort((p, q) => dist(p) - dist(q));
    const S = E.filter(e => e.primitive === 'pack:cyber-tower' && e.name !== 'Arranha-céu');
    S.sort((p, q) => dist(q) - dist(p));
    const F = E.filter(e => e.primitive === 'pack:cyber-facade' && (e.params?.h || 0) >= 12 && (e.params?.h || 0) <= 24).sort((p, q) => dist(p) - dist(q));
    const FB = E.filter(e => e.primitive === 'pack:cyber-facade' && e.params?.base === 0 && (e.params?.h || 0) >= 9).sort((p, q) => dist(p) - dist(q));
    const o = e => e && ({ p: e.position, ry: e.rotation?.[1] || 0, params: e.params });
    return { tower: o(T[0]), tower2: o(T[1]), sky: o(S[0]), facade: o(F[0]), bloco: o(FB[0]), nT: T.length, nS: S.length, nF: F.length };`, 30000);
  res.pick = pick;
  for (const [tag, tod] of [['dia', 14], ['noite', 23]]) {
    await ev(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'environment.timeOfDay': ${tod}, 'environment.timeSpeed': 0 }); return 1;`, 30000);
    await sleep(4000);
    const put = async (name, T, o) => { await look(page, T, o); res.shots[tag + '_' + name] = await shot(page, `${outDir}/w4_ctl_${TAG}_${tag}_${name}.png`); };
    if (pick.tower) {
      const [x, y, z] = pick.tower.p, h = pick.tower.params.h;
      await put('rua', [x + 14, y, z + 14], { yaw: 225, dist: 22, height: 1.7, aim: 14, wait: 2200 });
      await put('meia', [x, y, z], { yaw: 35, dist: 70, height: h * 0.5, aim: h * 0.5, wait: 2200 });
      await put('cima', [x, y, z], { yaw: 35, dist: 40, height: h + 40, aim: h * 0.6, wait: 2200 });
      await put('geral', [x, y, z], { yaw: 35, dist: 160, height: 60, aim: 25, wait: 2200 });
    }
    if (pick.tower2) {
      const [x, y, z] = pick.tower2.p, h = pick.tower2.params.h;
      await put('dmg_meia', [x, y, z], { yaw: 215, dist: 60, height: h * 0.55, aim: h * 0.5, wait: 2200 });
      await put('dmg_topo', [x, y + h, z], { yaw: 215, dist: 28, height: 14, aim: -2, wait: 2200 });
    }
    if (pick.sky) {
      const [x, y, z] = pick.sky.p, ox = -x, oz = -z, L = Math.hypot(ox, oz) || 1, yaw = Math.atan2(ox / L, oz / L) * 180 / Math.PI;
      await put('skyline', [x, y, z], { yaw, dist: 90, height: 12, aim: 30, wait: 2500 });
    }
    if (pick.bloco) {
      const [x, y, z] = pick.bloco.p, ry = pick.bloco.ry, yaw = Math.atan2(Math.sin(ry), Math.cos(ry)) * 180 / Math.PI;
      await put('bloco', [x, y, z], { yaw, dist: 16, height: 5, aim: 6, wait: 2200 });
    }
    if (pick.facade) {
      const [x, y, z] = pick.facade.p, ry = pick.facade.ry, yaw = Math.atan2(Math.sin(ry), Math.cos(ry)) * 180 / Math.PI;
      await put('fachada', [x, y, z], { yaw, dist: 16, height: 6, aim: 7, wait: 2200 });
      await put('fachada_rua', [x, y, z], { yaw, dist: 7, height: 1.7, aim: 6, wait: 2200 });
    }
  }
  res.pass = true;
  return res;
};
