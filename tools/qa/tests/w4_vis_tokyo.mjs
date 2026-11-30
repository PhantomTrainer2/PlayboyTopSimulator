// W4 validação visual — item 18 (Tóquio): lámen com clientes no balcão, trem andando, pachinko. japan-modern médio.
// SEED=1 SIZE=medium TAG=s1  (noite, padrão do mapa)
import { look, shot, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', TAG = process.env.TAG || ('s' + SEED);
  const ONLY = (process.env.ONLY || '').split(',').filter(Boolean), want = k => !ONLY.length || ONLY.includes(k);
  const res = { SEED, SIZE, shots: {} };
  res.setup = await setup(page, base, 'japan-modern', { size: SIZE, seed: SEED });
  // ---- inventário (mapa gerado) e estado vivo (store)
  res.inv = await ev(page, `
    const E = globalThis.__w4.entities, st = window.vtt.store, live = st.scene.entities;
    const prim = p => E.filter(e => (e.primitive || '') === p || (e.primitive || '') === 'pack:' + p);
    const toks = E.filter(e => e.kind === 'token');
    const cooks = toks.filter(t => /\\(cozinheiro\\)/.test(t.name || ''));
    const cust = toks.filter(t => /\\(cliente\\)/.test(t.name || ''));
    const groups = {};
    for (const e of E) if (e.groupId) (groups[e.groupId] ||= []).push(e);
    const ramen = [];
    for (const [gid, list] of Object.entries(groups)) {
      const hasChochin = list.some(e => /chochin$/.test(e.primitive || '') && e.params?.text === '麺');
      const sign = list.some(e => /jp-sign$/.test(e.primitive || '') && e.params?.text === 'ラーメン');
      const neon = list.some(e => /neon/.test(e.primitive || '') && e.params?.text === 'ラーメン');
      const counters = list.filter(e => /bar-counter$/.test(e.primitive || '')).length;
      const stools = list.filter(e => /stool$/.test(e.primitive || '')).length;
      const cu = list.filter(e => e.kind === 'token' && /\\(cliente\\)/.test(e.name || ''));
      const ck = list.filter(e => e.kind === 'token' && /\\(cozinheiro\\)/.test(e.name || ''));
      const names = [...new Set(list.map(e => e.name).filter(Boolean))].slice(0, 6);
      if (counters && ck.length) {
        ramen.push({ gid, counters, stools, customers: cu.length, sitting: cu.filter(c => c.pose === 'sit').length, cooks: ck.length, custPos: cu.map(c => c.position), cookPos: ck.map(c => c.position), counterPos: list.filter(e => /bar-counter$/.test(e.primitive || '')).map(e => e.position), names, prims: Object.fromEntries(Object.entries(list.reduce((h, e) => { const k = e.primitive || e.kind; h[k] = (h[k] || 0) + 1; return h; }, {})).filter(([k]) => /counter|stool|pot|ramen|noodle|kitchen|oven|fridge/.test(k)) ) });
      }
    }
    for (const r of ramen) r.liveCustomers = Object.values(live).filter(e => e.kind === 'token' && e.groupId === r.gid && /\\(cliente\\)/.test(e.name || '')).length;
    const train = Object.values(live).filter(e => /train-jp$/.test(e.primitive || '')).map(e => ({ id: e.id, pos: e.position, rot: e.rotation, params: e.params }));
    const hist = list => list.reduce((h, e) => { const k = e.primitive || e.kind; h[k] = (h[k] || 0) + 1; return h; }, {});
    const cookDbg = cooks.map(c => { const gl = groups[c.groupId] || []; const fused = {}; for (const e of gl) if (Array.isArray(e.params?.items)) for (const it of e.params.items) fused[it[0]] = (fused[it[0]] || 0) + 1; return { gid: c.groupId, pos: c.position, name: c.name, grp: gl.length, counters: gl.filter(e => /bar-counter|counter/.test(e.primitive || '')).length, hist: hist(gl), fused, cust: gl.filter(e => e.kind === 'token' && /\(cliente\)/.test(e.name || '')).length, custSit: gl.filter(e => e.kind === 'token' && /\(cliente\)/.test(e.name || '') && e.pose === 'sit').length }; });
    const platform = prim('platform-jp').map(e => ({ pos: e.position, rot: e.rotation, params: e.params }));
    const pachRows = prim('pachinko-row').map(e => ({ pos: e.position, rot: e.rotation, name: e.name, id: e.id, gid: e.groupId || null }));
    const players = toks.filter(t => /\\(jogador\\)/.test(t.name || '')).map(t => ({ pos: t.position, pose: t.pose, name: t.name }));
    const yatai = prim('ramen-yatai').map(e => e.position);
    return { cookDbg, ramen, ramenCount: ramen.length, cooks: cooks.length, customersTotal: cust.length, train, platform, pachRows, players, yatai };`, 90000);
  const I = res.inv;
  await sleep(6000);
  const put = async (name, T, o) => { await look(page, T, o); res.shots[name] = await shot(page, `${outDir}/w4_vis_tokyo_${TAG}_${name}.png`); };
  const hideRoofs = on => ev(page, `
    const st = window.vtt.store; const roofs = Object.values(st.scene.entities).filter(e => e.roof);
    if (roofs.length) await st.updateEntities(roofs.map(e => ({ id: e.id, changes: { roofHidden: ${on} } })));
    await new Promise(r => setTimeout(r, 1200)); return roofs.length;`, 60000);

  // ---- lámen
  const R = !want('ramen') ? null : (I.ramen || []).slice().sort((a, b) => b.customers - a.customers)[0];
  if (R) {
    const c = R.counterPos[0] || R.cookPos[0];
    const cx = R.counterPos.length ? R.counterPos.reduce((s, p) => s + p[0], 0) / R.counterPos.length : c[0];
    const cz = R.counterPos.length ? R.counterPos.reduce((s, p) => s + p[2], 0) / R.counterPos.length : c[2];
    res.ramenShot = { cx, cz, y: c[1] };
    await hideRoofs(true);
    await put('lamen_topo', [cx, c[1], cz], { yaw: 0, dist: 5, height: 7, aim: 0.5, wait: 2500 });
    await put('lamen_obl_a', [cx, c[1], cz], { yaw: 0, dist: 4.5, height: 3.2, aim: 0.9, wait: 1500 });
    await put('lamen_obl_b', [cx, c[1], cz], { yaw: 180, dist: 4.5, height: 3.2, aim: 0.9, wait: 1500 });
    await put('lamen_obl_c', [cx, c[1], cz], { yaw: 90, dist: 5, height: 3.2, aim: 0.9, wait: 1500 });
    await hideRoofs(false);
    await put('lamen_fachada', [cx, c[1], cz], { yaw: 0, dist: 14, height: 2, aim: 1.5, wait: 1500 });
  }

  // ---- 2ª loja de lámen (cozinheiro sem balcão no mesmo grupo): vista de cima sem telhado
  if (want('ramen2')) {
    const C = (I.cookDbg || []).filter(c => !c.counters);
    for (const [i, c] of C.entries()) {
      await hideRoofs(true);
      await put('lamen2_topo' + i, [c.pos[0], c.pos[1], c.pos[2]], { yaw: 0, dist: 4, height: 11, aim: 0.5, wait: 2500 });
      await put('lamen2_obl' + i, [c.pos[0], c.pos[1], c.pos[2]], { yaw: 180, dist: 5, height: 3.4, aim: 0.9, wait: 1500 });
      await hideRoofs(false);
    }
  }

  // ---- trem: bbox da raiz da view em amostras de 0,5 s por ~15 s
  if (want('train') && (I.train || []).length) {
    const t = I.train[0];
    const sample = () => ev(page, `
      const app = window.vtt, T = await import('three');
      const v = app.scenes.view(${JSON.stringify(t.id)}); if (!v?.root) return null;
      v.root.updateMatrixWorld(true);
      const b = new T.Box3().setFromObject(v.root), c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3());
      return { cx: +c.x.toFixed(2), cy: +c.y.toFixed(2), cz: +c.z.toFixed(2), sx: +s.x.toFixed(1), sz: +s.z.toFixed(1), vis: v.root.visible };`, 20000);
    const first = await sample();
    res.trainBbox = first;
    const along = first && first.sx >= first.sz ? 'x' : 'z';
    const yaw = along === 'x' ? 0 : 90;
    const T0 = first ? [first.cx, 0, first.cz] : t.pos;
    const series = [];
    const t0 = Date.now();
    await look(page, T0, { yaw, dist: 24, height: 9, aim: 1.5, wait: 500 });
    const A = await sample(); series.push({ t: 0, ...A });
    res.shots.trem_A = await shot(page, `${outDir}/w4_vis_tokyo_${TAG}_trem_A.png`);
    const tA = Date.now() - t0;
    let shotB = false, tB = null;
    const d = (s) => (along === 'x' ? s.cx - A.cx : s.cz - A.cz);
    for (let i = 0; i < 30; i++) {
      await sleep(500);
      const s = await sample(); series.push({ t: +((Date.now() - t0) / 1000).toFixed(1), ...s });
      if (!shotB && s && A && Math.abs(d(s)) > 1.0) {
        res.shots.trem_B = await shot(page, `${outDir}/w4_vis_tokyo_${TAG}_trem_B.png`); shotB = true; tB = +((Date.now() - t0) / 1000).toFixed(1);
      }
    }
    res.trem = { along, tA: +(tA / 1000).toFixed(1), tB, series: series.map(s => [s.t, s.cx, s.cz]), moved: series.some(s => s && A && Math.abs(d(s)) > 1.0) };
    await put('trem_lado_oposto', T0, { yaw: yaw + 180, dist: 15, height: 2.6, aim: 1.5, wait: 1500 });
    await put('trem_obl', T0, { yaw: yaw + (along === 'x' ? 40 : -40), dist: 18, height: 5, aim: 1.2, wait: 1500 });
    await put('trem_topo', T0, { yaw: yaw, dist: 6, height: 28, aim: 0, wait: 1500 });
  }

  // ---- pachinko: fileira externa e salão
  const rows = I.pachRows || [];
  const hall = rows.filter(r => /salão/.test(r.name || ''));
  const outdoor = rows.filter(r => !/salão/.test(r.name || ''));
  res.pachSummary = { rows: rows.length, hall: hall.length, outdoor: outdoor.length };
  const deg = r => ((r.rot?.[1] || 0) * 180 / Math.PI);
  res.pachRot = rows.map(r => [r.name, +deg(r).toFixed(0)]);
  if (want('pach') && outdoor.length) {
    for (const [i, r] of outdoor.slice(0, 2).entries()) {
      const p = r.pos;
      await put('pachinko_fora_frente' + i, [p[0], p[1], p[2]], { yaw: deg(r), dist: 5, height: 1.6, aim: 0.9, wait: 2000 });
    }
  }
  if (want('pach') && hall.length) {
    const r = hall[0], p = r.pos; await hideRoofs(true);
    await put('pachinko_salao_frente', [p[0], p[1], p[2]], { yaw: deg(r), dist: 5, height: 1.6, aim: 0.9, wait: 2000 });
    await put('pachinko_salao_frente_alto', [p[0], p[1], p[2]], { yaw: deg(r), dist: 4.5, height: 3.4, aim: 0.8, wait: 1500 });
    // W4 (Japão): vista de cima do salão inteiro (as duas fileiras)
    if (hall.length > 1) { const c = [(hall[0].pos[0] + hall[1].pos[0]) / 2, hall[0].pos[1], (hall[0].pos[2] + hall[1].pos[2]) / 2]; await put('pachinko_salao_topo2', c, { yaw: 0, dist: 3, height: 13, aim: 0, wait: 2000 }); }
    await hideRoofs(false);
  }
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0;
  return res;
};
