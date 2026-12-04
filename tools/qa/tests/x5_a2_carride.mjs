// V8 A2 — 2.3d: carona no teto com o carro ANDANDO de verdade (motorista simulando, sim do veículo a 9 m/s).
// Duas rodadas:
//  1) "cru": como está — mede se o token do teto é atropelado pelo PRÓPRIO carro (veh.runover de vehicles/manager.js, pacote B1);
//  2) "filtrado": só no teste, o laço de colisão do manager (_simulate) não enxerga o passageiro do teto (o que a linha
//     `if (this.app.platformOf?.(tv.e.id)) continue;` em manager.js faria) → confere que a plataforma móvel leva o token junto,
//     sem expulsá-lo e sem dano.
// Prints: carride-start.png, carride-moving.png.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, look, T } from './x5_a2_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  await joinAsGM(page, base);
  await useDnd(page);
  const phase = async (name, x0, hack) => {
    const car = await ev(page, `
      const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
      const r = await st.createEntities([createEntity('prop', { name: 'Sedan ' + ${JSON.stringify(name)}, primitive: 'veh:sedan', position: [${x0}, 0, 0], rotation: [0, 0, 0] })]);
      for (let i = 0; i < 80 && !app.vehicles.manager.metaOf(r.ids[0]); i++) await new Promise(r => setTimeout(r, 250));
      await new Promise(r => setTimeout(r, 1500)); return r.ids[0];`);
    const D = await mkChar(page, { name: 'Motorista ' + name, pos: [x0 + 3, 0, 0], hp: 40 });
    const R = await mkChar(page, { name: 'Passageiro ' + name, pos: [x0 + 0.3, 0, -0.6], hp: 40 });
    await ev(page, `await window.vtt.vehicles.enter(${JSON.stringify(D.id)}, ${JSON.stringify(car)}, 0); await new Promise(r => setTimeout(r, 3500)); return 1;`);
    await ev(page, `
      const app = window.vtt, st = app.store; const v = app.scenes.view(${JSON.stringify(R.id)});
      const y = app.scenes.surfaceHeightAt(${x0} + 0.3, -0.6, 3, ${JSON.stringify(R.id)});
      await st.updateEntity(${JSON.stringify(R.id)}, { position: [${x0} + 0.3, y, -0.6] }); v.displayPos.set(${x0} + 0.3, y, -0.6); v.targetPos.copy(v.displayPos);
      await new Promise(r => setTimeout(r, 1200)); return y;`);
    await look(page, [x0, 1, 0], { yaw: 70, dist: 8, height: 2, wait: 500 });
    if (name === 'filtrado') await page.screenshot({ path: outDir + '/carride-start.png' });
    const MEAS = id => `(() => { const car = window.vtt.scenes.view(${JSON.stringify(car)}).root, v = window.vtt.scenes.view(${JSON.stringify(id)}); const c = Math.cos(car.rotation.y), s = Math.sin(car.rotation.y); const dx = v.displayPos.x - car.position.x, dz = v.displayPos.z - car.position.z; return { lx: +(dx * c - dz * s).toFixed(2), lz: +(dx * s + dz * c).toFixed(2), dy: +(v.displayPos.y - car.position.y).toFixed(2), car: [+car.position.x.toFixed(1), +car.position.z.toFixed(1)] }; })()`;
    const before = await ev(page, `return ${MEAS(R.id)};`);
    const drive = await ev(page, `
      const app = window.vtt, V = app.vehicles, st = app.store; const rt = V.manager.rt.get(${JSON.stringify(car)}); const sim = rt.sim;
      window.__ro = 0; const rq = app.socket.request.bind(app.socket); app.socket.request = (t, p, ...r) => { if (t === 'veh.runover') window.__ro++; return rq(t, p, ...r); };
      ${hack ? `const ot = app.scenes.tokens.bind(app.scenes); app.scenes.tokens = function* () { const hide = new Error().stack.includes('_simulate'); for (const v of ot()) { if (hide && v.e.id === ${JSON.stringify(R.id)}) continue; yield v; } };` : ''}
      const hp = () => { const a = st.actor(st.entity(${JSON.stringify(R.id)}).actorId); const pv = a.data.pv; return typeof pv === 'object' ? (pv.value ?? pv.atual) : pv; };
      const hp0 = hp(); const t0 = Date.now(); let n = 0;
      while (Date.now() - t0 < 3000) { sim.vx = 0; sim.vz = 9; sim.speed = 9; sim.yaw = 0; await new Promise(r => requestAnimationFrame(r)); n++; }
      const mid = ${MEAS(R.id)};
      sim.vx = 0; sim.vz = 0; sim.speed = 0;
      return { frames: n, hp0, hp1: hp(), runovers: window.__ro, mid, simZ: +sim.z.toFixed(1) };`, 60000);
    if (name === 'filtrado') await page.screenshot({ path: outDir + '/carride-moving.png' });
    await sleep(1500);
    const after = await ev(page, `return { ...${MEAS(R.id)}, pose: window.vtt.store.entity(${JSON.stringify(R.id)}).pose || null };`);
    const dl = [drive.mid.lx - before.lx, drive.mid.lz - before.lz];
    return { before, drive, after, dl: dl.map(x => +x.toFixed(2)), followed: drive.mid.car[1] > 15 && Math.hypot(...dl) < 0.6 && drive.mid.dy > 1.0, runover: drive.runovers > 0 || drive.hp1 < drive.hp0 };
  };
  out.cru = await phase('cru', 0, false);
  out.filtrado = await phase('filtrado', 40, true);
  // a plataforma só é considerada aprovada com o filtro (o atropelo do próprio carro é do manager — ver relatório); o "cru" é informativo
  out.pass = !!(out.filtrado.followed && !out.filtrado.runover && out.filtrado.after.pose !== 'lie');
  out.info = { cruAtropeloDoProprioCarro: out.cru.runover, cruAcompanhou: out.cru.followed };
  out.msgs = msgs.slice(0, 8);
  return out;
};
