// W5 hospital — salas grandes mobiliadas + tomógrafo mais legível.
// Mede: objetos por sala grande (plano do hospital x entidades geradas), desenhos (draw calls) do hospital com telhado
// escondido, prints de cima, de cada sala grande e do tomógrafo. SEED=1 SIZE=medium TAG=antes|depois STYLE=modern
// Saída: out/w5_hospital_salas/w5_hosp_<TAG>_*.png e o JSON com os números (res.rooms, res.calls).
import { shot, sleep } from './v5l_lib.mjs';
import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', TAG = process.env.TAG || 'teste', STYLE = process.env.STYLE || 'modern';
  const BIG = (process.env.BIG || 'hosp-or,hosp-doctor,hosp-bloodbank,hosp-lobby,hosp-imaging,hosp-maternity').split(',');
  const res = { SEED, SIZE, TAG, shots: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); const app = window.vtt; const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000)); return 1;`, 120000);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen('hospital', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: ${JSON.stringify(STYLE)} });
    const m = g.map; globalThis.__w5 = m;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon'; flat['environment.timeSpeed'] = 0;
    await st.updateScene(st.viewSceneId, flat);
    await t.sleep(3500);
    const roofs = Object.values(st.scene.entities).filter(e => e.roof);
    if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: true } })));
    for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
    // espera todos os objetos terem a malha pronta (a contagem de desenhos só vale com a cena completa)
    for (let k = 0; k < 300; k++) { const pend = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && (() => { const v = app.scenes.view(e.id); return v && !v.content; })()).length; if (!pend) break; await t.sleep(300); }
    await t.sleep(4000);
    const { hospitalPlan } = await import('/js/build/hospital.js');
    const plan = hospitalPlan({ size: ${JSON.stringify(SIZE)}, style: ${JSON.stringify(STYLE)}, seed: ${SEED} });
    const E = m.entities;
    const pr = e => (e.primitive || '').replace(/^pack:/, '');
    // o elevador de cada andar diz o deslocamento entre planta e mundo (esperado: zero)
    const el = E.find(e => e.primitive === 'pack:hosp-elevator' && (e.level || 0) === 0);
    const NOISE = new Set(['ceiling-lamp', 'ceiling-panel', 'chandelier', 'store-sign', 'light-switch', 'hosp-spot-cone', 'hosp-sheet', 'ac-split', 'breaker-panel']);
    const rooms = [];
    plan.floors.forEach((f, L) => f.rooms.forEach((rm, k) => {
      const inR = e => e.position && (e.level || 0) === L && e.position[0] >= rm.x0 && e.position[0] <= rm.x1 && e.position[2] >= rm.z0 && e.position[2] <= rm.z1;
      const props = E.filter(e => e.kind === 'prop' && e.primitive && e.primitive.startsWith('pack:') && inR(e));
      const hist = {}; for (const e of props) { const p = pr(e); hist[p] = (hist[p] || 0) + 1; }
      rooms.push({ L, k, type: rm.type, rect: [rm.x0, rm.x1, rm.z0, rm.z1], w: +(rm.x1 - rm.x0).toFixed(1), d: +(rm.z1 - rm.z0).toFixed(1),
        props: props.length, mobiliario: props.filter(e => !NOISE.has(pr(e))).length, tokens: E.filter(e => e.kind === 'token' && inR(e)).length, hist });
    }));
    return { n: E.length, nprops: E.filter(e => e.kind === 'prop').length, ntok: E.filter(e => e.kind === 'token').length, genMs: g.genMs,
      elev: el ? el.position : null, rooms, W: plan.W, D: plan.D };`, 900000);
  res.n = r.n; res.nprops = r.nprops; res.ntok = r.ntok; res.genMs = r.genMs; res.elev = r.elev;
  res.rooms = r.rooms.filter(x => BIG.includes(x.type)).map(x => ({ L: x.L, type: x.type, w: x.w, d: x.d, props: x.props, mobiliario: x.mobiliario, tokens: x.tokens, hist: x.hist }));
  res.allRooms = r.rooms.map(x => `${x.L}:${x.type}=${x.mobiliario}`).join(' ');
  const drawn = async () => ev(page, `const R = window.vtt.engine.renderer; const out = [];
    for (let i = 0; i < 9; i++) { R.info.autoReset = false; R.info.reset(); await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); out.push(R.info.render.calls); R.info.autoReset = true; }
    out.sort((a, b) => a - b);
    let meshes = 0; window.vtt.engine.scene.traverseVisible(o => { if (o.isMesh) meshes++; });
    return { calls: out[4], min: out[0], max: out[8], meshes };`, 90000);
  const put = async (name, cam, tgt) => {
    await ev(page, `const f = window.__t; f.cam(${cam.join(',')}, ${tgt.join(',')}); await f.frames(40); await new Promise(r => setTimeout(r, 1800));`, 60000);
    res.shots[name] = await shot(page, `${outDir}/w5_hosp_${TAG}_${name}.png`, { frames: 3 });
  };
  const W = r.W, D = r.D;
  res.calls = {};
  await put('topo', [0, Math.max(W, D) * 1.05 + 3, 0.8], [0, 0, 0]);
  await sleep(4000);
  res.calls.topo = await drawn();
  // uma foto por sala grande (a primeira de cada tipo por andar; só o andar de cima + térreo)
  const seen = new Set();
  for (const x of r.rooms) {
    if (!BIG.includes(x.type)) continue;
    const key = x.type + ':' + x.L; if (seen.has(key)) continue; seen.add(key);
    const [x0, x1, z0, z1] = x.rect, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const front = z0 > 0; // fileira da frente (z > 0): a porta fica na borda z0; fileira de trás: porta na borda z1
    const zN = front ? z0 + 0.9 : z1 - 0.9, zF = front ? z1 - 1 : z0 + 1;
    const base = await ev(page, `const e = globalThis.__w5.entities.find(e => e.kind === 'prop' && (e.level || 0) === ${x.L} && e.position && e.position[0] > ${x0} && e.position[0] < ${x1} && e.position[2] > ${z0} && e.position[2] < ${z1}); return e ? e.position[1] : ${x.L} * 3.2;`, 20000);
    const y0 = base - 0.02 + 1.9;
    await put(`sala_${x.type}_L${x.L}`, [x0 + 0.8, y0, zN], [cx + 1, y0 - 0.9, (cz + zF) / 2]);
  }
  // tomógrafo, de frente e de lado
  const ct = await ev(page, `const e = globalThis.__w5.entities.find(e => e.primitive === 'pack:hosp-ct'); return e ? { p: e.position, rot: e.rotation?.[1] || 0 } : null;`, 20000);
  if (ct) {
    const p = ct.p, rot = ct.rot, fx = Math.sin(rot), fz = Math.cos(rot), sx = Math.cos(rot), sz = -Math.sin(rot), D2 = 4.5, y = p[1] || 0;
    await put('ct_f', [p[0] + fx * D2, y + 1.7, p[2] + fz * D2 + 0.001], [p[0], y + 1.0, p[2]]);
    await put('ct_o', [p[0] + fx * D2 * 0.6 + sx * D2 * 0.7, y + 2.8, p[2] + fz * D2 * 0.6 + sz * D2 * 0.7], [p[0], y + 0.9, p[2]]);
    await put('ct_p', [p[0] + fx * 2.2 - sx * 2.0, y + 1.5, p[2] + fz * 2.2 - sz * 2.0], [p[0], y + 0.9, p[2] + fz * 0.3]);
    res.ct = ct;
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0 && !!ct;
  return res;
};
