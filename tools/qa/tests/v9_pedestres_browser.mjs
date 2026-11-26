// V9 (W3, pedestres nas calçadas do cyberpunk) — medição no navegador: draw calls, programas, entidades, quadro.
// Cena cyberpunk grande, semente 4 (SEED/SIZE por variável de ambiente). Câmera a 25 m de uma fachada baixa (perto)
// e a 120 m (longe). renderer.info com autoReset desligado (média de 12 quadros por ponto de medição).
// MODE=base: só linha de base (moradores ligados e desligados por globalThis.__cyNoRes).
// MODE=full (padrão): também mede os pedestres ligados e desligados (ajuste 'walk' da sala) e confere entidades.
// node tools/qa/run.mjs http://localhost:3861 tools/qa/tests/v9_pedestres_browser.mjs tools/qa/out/v9
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

const SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'large';
const MODE = process.env.MODE || 'full';

// mede na página: média de N quadros de draw calls/triângulos; programas e entidades da cena
const MEASURE = `
  const app = window.vtt, R = app.engine.renderer, st = app.store;
  const sample = async (n = 12) => {
    let c = 0, t = 0; R.info.autoReset = false;
    for (let i = 0; i < n; i++) { R.info.reset(); await new Promise(r => requestAnimationFrame(r)); c += R.info.render.calls; t += R.info.render.triangles; }
    R.info.autoReset = true;
    return { calls: +(c / n).toFixed(1), tris: Math.round(t / n), programs: R.info.programs.length, entities: Object.keys(st.state?.scenes?.[st.viewSceneId]?.entities || {}).length };
  };
`;

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); return 1;`, 60000);
  const out = { seed: SEED, size: SIZE, mode: MODE };
  // cena: gera o cyberpunk, cria as entidades e grava a cena (névoa desligada, para ver a cena longe)
  out.setup = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const { map: m } = await t.make('cyberpunk', { size: ${JSON.stringify(SIZE)}, seed: ${SEED} });
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.updateScene(st.viewSceneId, flat);
    if (m.scene.traffic) await st.updateScene(st.viewSceneId, { traffic: m.scene.traffic }).catch(() => null);
    const fac = m.entities.filter(e => e.primitive === 'pack:cyber-facade' && Math.round((e.params.h || 0) / 3) <= 8);
    const f = fac[0];
    window.__v9 = { F: f ? { x: f.position[0], z: f.position[2], ry: f.rotation[1] } : null };
    await t.sleep(6000);
    return { n: m.entities.length, facades: fac.length, walks: (m.scene.traffic?.walks || []).length, F: window.__v9.F };`, 600000);
  if (!out.setup.ok || !out.setup.r?.F) return { ...out, error: 'sem fachada baixa ou cena nao criada' };
  const at = async (d) => mainEval(page, `
    const t = window.__t, F = window.__v9.F;
    const nx = Math.sin(F.ry), nz = Math.cos(F.ry);
    await t.cam(F.x + nx * ${d}, 6, F.z + nz * ${d}, F.x, 3, F.z);
    await t.sleep(3000);
    return 1;`, 60000);
  const pt = async (code) => (await mainEval(page, MEASURE + code, 300000));
  // linha de base: perto (25 m) com e sem moradores; longe (120 m) com moradores
  await at(25);
  out.near25 = await pt(`
    globalThis.__cyNoRes = false; await new Promise(r => setTimeout(r, 1000));
    const withRes = await sample();
    globalThis.__cyNoRes = true; await new Promise(r => setTimeout(r, 1000));
    const noRes = await sample(); globalThis.__cyNoRes = false;
    return { withResidents: withRes, withoutResidents: noRes, residentsDrawCalls: +(withRes.calls - noRes.calls).toFixed(1) };`);
  await at(120);
  out.far120 = await pt(`globalThis.__cyNoRes = false; await new Promise(r => setTimeout(r, 1000)); return await sample();`);
  if (MODE === 'full') {
    // ajuste do mestre (room.settings, como o painel): liga/desliga e densidade
    const setWalk = (on, dens) => mainEval(page, `
      const app = window.vtt, st = app.store;
      const ch = { 'cyberAtmos.walk': ${on} };
      if (${dens} !== null) ch['cyberAtmos.walk_int'] = ${dens === null ? 0 : dens};
      await app.socket.request('room.settings', { changes: ch });
      await new Promise(r => setTimeout(r, 2500));
      return { walk: st.state?.settings?.cyberAtmos?.walk ?? null, walk_int: st.state?.settings?.cyberAtmos?.walk_int ?? null };`, 60000);
    out.walkOff = await setWalk(false, null);
    await at(25);
    out.offNear25 = await pt(`globalThis.__cyNoRes = false; await new Promise(r => setTimeout(r, 1000)); const s = await sample(); return { ...s, ped: app.cyberPedestrians?.stats };`);
    out.walkOn02 = await setWalk(true, 0.2);
    out.onNear25 = await pt(`await new Promise(r => setTimeout(r, 1000)); const s = await sample(); return { ...s, ped: app.cyberPedestrians?.stats };`);
    out.walkOn100 = await setWalk(true, 1);
    out.on60Near25 = await pt(`await new Promise(r => setTimeout(r, 1500)); const s = await sample(); return { ...s, ped: app.cyberPedestrians?.stats };`);
    // movimento e calçada: 2 amostras com 2 s de intervalo; cada pedestre tem que estar no anel (perímetro) de alguma quadra e
    // longe do eixo de qualquer rua (mesma conta do v9_pedestres_node.mjs, com as arestas do grafo da cena)
    out.motion = await mainEval(page, `
      const app = window.vtt, st = app.store, mesh = app.engine.scene.getObjectByName('pedestres-cyber');
      if (!mesh) return { error: 'sem mesh' };
      const snap = () => { const a = mesh.instanceMatrix.array, n = mesh.count, P = []; for (let i = 0; i < n; i++) P.push([a[i * 16 + 12], a[i * 16 + 14]]); return P; };
      const s1 = snap(); await new Promise(r => setTimeout(r, 2000)); const s2 = snap();
      const moved = s1.filter((p, i) => Math.hypot(p[0] - s2[i][0], p[1] - s2[i][1]) > 0.5).length;
      const tr = st.scene?.traffic || {}, walks = tr.walks || [], nodes = tr.nodes || [], edges = tr.edges || [];
      const dRect = (px, pz, [x0, z0, x1, z1]) => { const seg = (a, b) => { const dx = b[0]-a[0], dz = b[1]-a[1], L = dx*dx+dz*dz || 1; const u = Math.max(0, Math.min(1, ((px-a[0])*dx+(pz-a[1])*dz)/L)); return Math.hypot(px-(a[0]+dx*u), pz-(a[1]+dz*u)); }; return Math.min(seg([x0,z0],[x1,z0]), seg([x1,z0],[x1,z1]), seg([x1,z1],[x0,z1]), seg([x0,z1],[x0,z0])); };
      const axes = edges.map(([f, t, , , , , , axis, av]) => { const A = nodes[f], B = nodes[t]; return axis === 0 ? { a: [Math.min(A[0],B[0]), A[1]], b: [Math.max(A[0],B[0]), A[1]], h: av ? 8 : 5 } : { a: [A[0], Math.min(A[1],B[1])], b: [A[0], Math.max(A[1],B[1])], h: av ? 8 : 5 }; });
      const segD = (px, pz, a, b) => { const dx = b[0]-a[0], dz = b[1]-a[1], L = dx*dx+dz*dz || 1; const u = Math.max(0, Math.min(1, ((px-a[0])*dx+(pz-a[1])*dz)/L)); return Math.hypot(px-(a[0]+dx*u), pz-(a[1]+dz*u)); };
      let onWalk = 0, offStreet = 0;
      for (const [x, z] of s2) {
        if (walks.some(w => dRect(x, z, w) < 0.05)) onWalk++;
        let ok = true; for (const ax of axes) if (segD(x, z, ax.a, ax.b) <= ax.h + 0.5) { ok = false; break; }
        if (ok) offStreet++;
      }
      return { n: s2.length, moved, onWalk, offStreet, ped: app.cyberPedestrians?.stats };`, 120000);
    // desligado de novo: nenhum mesh na cena e a contagem de draw/entidades volta ao da linha de base
    out.walkOff2 = await setWalk(false, null);
    out.offAgain = await pt(`await new Promise(r => setTimeout(r, 1000)); const s = await sample(); return { ...s, inScene: !!app.engine.scene.getObjectByName('pedestres-cyber'), ped: app.cyberPedestrians?.stats };`);
    // ajuste deixado como estava (padrão): desligado
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
