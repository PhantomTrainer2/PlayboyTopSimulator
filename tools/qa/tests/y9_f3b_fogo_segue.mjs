// V9 (3.2a) — fumaça e fogo presos ao veículo, em DOIS clientes: o carro anda 30 m por veh.sync (vindo de um 2º mestre por
// WebSocket) e as partículas vão junto em todos os quadros. Também: prints (fumaça leve, fogo, "prestes a explodir",
// explosão), amostragem de 120 ms perto do carro (doom.js) e nenhum programa de shader nascendo no quadro.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { connect, sleep } from './y9_f3b_p1_lib.mjs';

// amostrador por quadro (depois do gerente, 11, e do fogo, 13)
const SAMPLER = id => `
  const app = window.vtt, F = app.destruction._fire;
  const THREE = await import('three');
  const id = ${JSON.stringify(id)};
  window.__seg = []; window.__rec = false;
  const hood = new THREE.Vector3(), m = new THREE.Vector3(), q = new THREE.Quaternion();
  const mean = geo => { m.set(0, 0, 0); const a = geo.attributes.aBase.array, n = geo.instanceCount; for (let i = 0; i < n; i++) { m.x += a[i * 3]; m.y += a[i * 3 + 1]; m.z += a[i * 3 + 2]; } return n ? m.divideScalar(n) : null; };
  app.engine.onUpdate(() => {
    if (!window.__rec) return;
    const v = app.scenes.view(id), meta = v?.content?.userData.veh?.meta;
    if (!meta) return;
    const P = v.root.position;
    hood.fromArray(meta.smoke || [0, 1, 1]).applyQuaternion(v.root.quaternion).add(P);
    const s = mean(F.smoke.geometry), smoke = s ? s.distanceTo(hood) : null;
    const f = mean(F.flames.geometry);
    let flame = null, local = null;
    if (f) { flame = Math.hypot(f.x - P.x, f.z - P.z); local = f.sub(P).applyQuaternion(q.copy(v.root.quaternion).invert()).toArray(); }
    const l = F.lights[0];
    window.__seg.push({ x: P.x, z: P.z, smoke, flame, local, ns: F.smoke.geometry.instanceCount, nf: F.flames.geometry.instanceCount, light: l.intensity > 0 ? Math.hypot(l.position.x - P.x, l.position.z - P.z) : null });
  }, 14);
  return 1;`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const port = +new URL(base).port;
  const room = await joinAsGM(page, base);
  const PL = await joinAsPlayer(browser, base, room, 'Vizinha', msgs);
  const pp = PL.page;
  const W = await connect(port, room, { gm: true, name: 'Motor QA' });

  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const uid = Object.values(st.state.users).find(u => u.name === 'Vizinha')?.id;
    await st.createEntities([
      createEntity('prop', { name: 'CarroFogo', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 } }),
      createEntity('token', { name: 'Vizinha', position: [-6, 0, 3], ownerIds: [uid], size: [0.8, 1.7], stats: { hp: { value: 100, max: 100 } } }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    for (let i = 0; i < 160 && !app.vehicles.manager.metaOf(E('CarroFogo')); i++) await new Promise(r => setTimeout(r, 250));
    return { car: E('CarroFogo'), tok: E('Vizinha'), sid: st.viewSceneId };`, 60000);
  await sleep(6000);
  await look(page, [0, 0, 0], { yaw: 60, dist: 8, height: 2.6 });
  await look(pp, [0, 0, 0], { yaw: 60, dist: 8, height: 2.6 });
  for (const p of [page, pp]) { await ev(p, PD); await ev(p, SAMPLER(ids.car)); await ev(p, `window.__pd.mark('a'); return 1;`); }

  let z = 0, ts = 1000;
  const damage = amount => W.req('destr.damage', { sceneId: ids.sid, id: ids.car, amount });
  const drive = async to => { // ~3 s, 10 m/s, em quadros como os do motorista
    const from = z, n = 40;
    for (const p of [page, pp]) await ev(p, `window.__seg = []; window.__rec = true; return 1;`);
    for (let i = 1; i <= n; i++) { z = from + (to - from) * i / n; W.send('veh.sync', { sceneId: ids.sid, id: ids.car, p: [0, 0, z], r: [0, 0, 0], s: Math.sign(to - from) * 10, ts: (ts += 75) }); await sleep(75); }
    await sleep(700);
    const res = [];
    for (const p of [page, pp]) res.push(await ev(p, `window.__rec = false; return window.__seg;`));
    return res;
  };
  const max = (a, k) => Math.max(...a.map(s => s[k] ?? Infinity));
  const sum = (a, fn) => { const n = a.length; return { n, andou: n ? +(Math.max(...a.map(s => s.z)) - Math.min(...a.map(s => s.z))).toFixed(1) : 0, ...fn(a) }; };

  // ------------------------------------------------------------ 30 % de PV: só fumaça leve no capô
  await damage(70);
  await sleep(1800);
  out.s30 = await ev(page, `const F = window.vtt.destruction._fire, e = window.vtt.store.entity('${ids.car}'); return { hp: e.interact.hp, burn: !!e.burn, smoke: F.smoke.geometry.instanceCount, flames: F.flames.geometry.instanceCount, light: F.lights[0].intensity, sounds: F.sounds.slots.size };`);
  ck('30% de PV: 5 rolos de fumaça, sem chama, sem luz, sem estalo, sem fogo', out.s30.smoke === 5 && out.s30.flames === 0 && out.s30.light === 0 && out.s30.sounds === 0 && !out.s30.burn, out.s30);
  await look(page, [0, 0, 0], { yaw: 60, dist: 6.5, height: 1.8, wait: 2500 });
  for (const k of ['a', 'b', 'c']) { await page.screenshot({ path: outDir + '/1-fumaca-leve-' + k + '.png' }); await sleep(900); }
  await look(page, [0, 0, 15], { yaw: 90, dist: 34, height: 12 });
  await look(pp, [0, 0, 15], { yaw: 90, dist: 34, height: 12 });
  let r = await drive(30);
  for (const [i, who] of ['mestre', 'jogadora'].entries()) {
    const s = sum(r[i], a => ({ maxFumacaCapo: +max(a, 'smoke').toFixed(2) }));
    ck(`fumaça acompanha o carro por 30 m (${who})`, s.andou > 25 && s.maxFumacaCapo <= 0.6, s);
  }

  // ------------------------------------------------------------ 12 %: pega fogo
  await damage(18);
  await sleep(3500);
  out.s12 = await ev(page, `const F = window.vtt.destruction._fire, e = window.vtt.store.entity('${ids.car}'); return { hp: e.interact.hp, burn: !!e.burn, smoke: F.smoke.geometry.instanceCount, flames: F.flames.geometry.instanceCount, followers: F._followers?.length ?? null };`);
  ck('12% de PV: pega fogo', out.s12.burn && out.s12.flames > 0, out.s12);
  await look(page, [0, 0, z], { yaw: 60, dist: 8.5, height: 2.8, wait: 2500 });
  await page.screenshot({ path: outDir + '/2-fogo-no-carro.png' });
  await look(page, [0, 0, z], { yaw: 95, dist: 6, height: 1.6, wait: 1200 });
  await page.screenshot({ path: outDir + '/3-fogo-de-lado.png' });
  await look(page, [0, 0, 15], { yaw: 90, dist: 34, height: 12 });
  r = await drive(0);
  for (const [i, who] of ['mestre', 'jogadora'].entries()) {
    const a = r[i], l0 = a[0]?.local;
    const s = sum(a, a => ({ maxCentro: +max(a, 'flame').toFixed(2), desvioLocal: +Math.max(...a.map(x => x.local && l0 ? Math.hypot(x.local[0] - l0[0], x.local[2] - l0[2]) : Infinity)).toFixed(3), maxLuz: +Math.max(...a.map(x => x.light ?? Infinity)).toFixed(2) }));
    ck(`fogo e luz acompanham o carro por 30 m (${who})`, s.andou > 25 && s.maxCentro <= 1.2 && s.desvioLocal <= 0.15 && s.maxLuz <= 2.5, s);
  }
  await look(page, [0, 0, 0], { yaw: 60, dist: 8.5, height: 2.8, wait: 1500 });
  await page.screenshot({ path: outDir + '/4-fogo-depois-de-andar.png' });

  // ------------------------------------------------------------ apagado crítico (12 % de PV): 18 rolos, sem chama, pintura de volta
  await W.req('destr.extinguish', { sceneId: ids.sid, id: ids.car });
  await sleep(2000);
  out.ext = await ev(page, `const F = window.vtt.destruction._fire, e = window.vtt.store.entity('${ids.car}'), v = window.vtt.scenes.view('${ids.car}');
    let glow = 0; v.content.traverse(o => { const m = o.material; if (o.isMesh && m?.emissive && Math.abs(m.emissive.g - 0.28) < 0.02 && Math.abs(m.emissive.b - 0.04) < 0.02 && m.emissiveIntensity > 0.05) glow++; });
    return { hp: e.interact.hp, burn: !!e.burn, smoke: F.smoke.geometry.instanceCount, flames: F.flames.geometry.instanceCount, light: F.lights[0].intensity, glow };`);
  ck('apagado com 12 % de PV: 18 rolos de fumaça, sem chama nem luz, pintura normal', !out.ext.burn && out.ext.smoke === 18 && out.ext.flames === 0 && out.ext.light === 0 && out.ext.glow === 0, out.ext);
  await look(page, [0, 0, 0], { yaw: 60, dist: 6.5, height: 1.8, wait: 2500 });
  await page.screenshot({ path: outDir + '/4b-apagado-critico.png' });
  await look(page, [0, 0, 0], { yaw: 60, dist: 8.5, height: 2.8, wait: 500 });

  // ------------------------------------------------------------ programas
  for (const [p, who] of [[page, 'mestre'], [pp, 'jogadora']]) {
    const rep = await ev(p, `const r = window.__pd.report('a'); return { byVia: r.byVia, fresh: r.fresh.filter(f => f.via === 'RENDER').map(f => ({ n: f.name, u: f.users, d: f.closestDiff })) };`);
    ck(`0 programas nascidos no quadro com fumaça e fogo (${who})`, !rep.byVia.RENDER, rep);
  }

  // ------------------------------------------------------------ PV 0: prestes a explodir e explosão
  ck('sem carro prestes a explodir: amostragem normal', !(await ev(pp, `return window.vtt.interaction.auditMs || 0;`)));
  await damage(50);
  await sleep(1200);
  out.near = await ev(pp, `return window.vtt.interaction.auditMs ?? null;`);
  ck('carro prestes a explodir a < 40 m do meu token: amostra a cada 120 ms', out.near === 120, out.near);
  await look(page, [0, 0, 0], { yaw: 55, dist: 11, height: 3.5, wait: 600 });
  await page.screenshot({ path: outDir + '/5-prestes-a-explodir.png' });
  await page.waitForFunction(() => true);
  await ev(page, `for (let i = 0; i < 400; i++) { const e = window.vtt.store.entity('${ids.car}'); if (e?.wreck?.boom) return 1; await new Promise(r => setTimeout(r, 30)); } return 0;`, 30000);
  await page.screenshot({ path: outDir + '/6-explosao.png' });
  await sleep(350);
  await page.screenshot({ path: outDir + '/7-explosao-350ms.png' });
  await sleep(2500);
  await page.screenshot({ path: outDir + '/8-carcaca.png' });
  out.after = await ev(pp, `return { audit: window.vtt.interaction.auditMs ?? null, wreck: window.vtt.store.entity('${ids.car}').wreck };`);
  ck('depois da explosão a amostragem volta ao normal', !out.after.audit && out.after.wreck?.boom, out.after);
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/.test(m)).slice(0, 10);
  ck('sem erros de página', !out.errors.length, out.errors);
  await W.close();
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
