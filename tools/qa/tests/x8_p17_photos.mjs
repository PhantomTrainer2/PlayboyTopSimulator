// V8 (P17) — fotos do hospital em L/H (moderno): exterior aéreo (frente e fundos), marquise de emergência com ambulância, heliponto à noite,
// recepção e um andar do meio. Com o hook PD (x5_diag_progs_lib): confere 0 programas RENDER depois de settleWarm, ao subir andares
// (teleporte do token seguido) e ao entrar nas alas. Env: SIZES (small,medium,large), SEED (4). Saída: out/x8_p17/x6_p17_<tam>_<vista>.png + JSON.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { routeBefore } from './x8_p17_base_lib.mjs';
// BASE=1: serve o HEAD dos arquivos do P17 (hospital antigo retangular) para comparar o aquecimento de shaders (0 programas RENDER)
const P17_FILES = ['build/hospital.js', 'engine/generators.js', 'build/rooftops.js', 'engine/architecture.js'];

const SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const SEED = Number(process.env.SEED || 4);
const SHOTS = process.env.SHOTS ? process.env.SHOTS.split(',') : null;

export default async ({ page, base, outDir, msgs }) => {
  if (process.env.BASE === '1') await routeBefore(page);
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = {};
  for (const size of SIZES) {
    const g = await mainEval(page, `
      const E = await import('/js/build/establishments.js');
      const { hospitalPlan } = await import('/js/build/hospital.js');
      const r = E.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} });
      const rooms = r.building.rooms || [];
      const R0 = t => rooms.filter(q => q.L === 0 && q.type === t)[0];
      const lobby = R0('hosp-lobby'), er = R0('hosp-er');
      const corr = L => rooms.filter(q => q.L === L && q.type === 'hosp-corridor').sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0))[0];
      const heli = r.entities.find(e => e.primitive === 'pack:hosp-helipad');
      return { size: r.building.size, floors: r.building.floors, lobby, er, c2: corr(2), heli: heli.position, voids: hospitalPlan({ style: 'modern', size: ${JSON.stringify(size)}, seed: ${SEED} }).shape.voids };`, 240000);
    if (!g.ok) { rows[size] = { err: g.e }; continue; }
    const I = g.r, [W, D] = I.size, nf = I.floors;
    await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      window.vtt.cameras.followTarget = null; // o token seguido do tamanho anterior continuava como ponto de foco do cityLod (corte por andar errado)
      await f.gen('hospital', { size: ${JSON.stringify(size)}, seed: ${SEED}, style: 'modern' });
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      const E0 = await import('/js/build/establishments.js'); const want = E0.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} }).entities.length; for (let i = 0; i < 400 && Object.keys(window.vtt.store.scene.entities).length < want; i++) await new Promise(r => setTimeout(r, 300)); // espera TODAS as entidades chegarem (f.gen devolve antes do fim com ~2500 entidades)
      await f.ready(60000); await f.frames(60);
      return true;`, 300000);
    const wait = await settleWarm(page);
    await mainEval(page, PD, 60000);
    await mainEval(page, `window.__pd.mark('x8p17')`, 10000).catch(() => {});
    const row = { size, floors: nf, wait: { settled: wait.settled, programs: wait.programs }, shots: [] };
    const cam = async (name, c, opts = {}) => {
      if (SHOTS && !SHOTS.includes(name)) return;
      if (opts.hide !== undefined) await mainEval(page, `await window.__f.hideRoofs(${!!opts.hide});`, 60000);
      if (opts.tod !== undefined) await mainEval(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${opts.tod} });`, 30000);
      await mainEval(page, `window.__f.cam(${c.join(',')}); await window.__f.frames(50); window.vtt.cityLod?.refresh?.();`, 60000);
      await page.waitForTimeout(3000); // o corte do cityLod (3×/s) e a luz do dia/noite assentam
      // o religamento das views do prédio é parcelado: espera o corte estabilizar (3 amostras iguais, até 25 s)
      for (let i = 0, prev = '', eq = 0; i < 25 && eq < 3; i++) {
        const cur = JSON.stringify((await mainEval(page, `const s = window.vtt.cityLod.stats; return [s.hiddenViews, s.hiddenFloor, s.hiddenGroups];`, 10000)).r);
        eq = cur === prev ? eq + 1 : 0; prev = cur; await page.waitForTimeout(1000);
      }
      row.dbg = row.dbg || {}; row.dbg[name] = (await mainEval(page, `const app = window.vtt, E = Object.values(app.store.scene.entities), sm = app.scenes; const p = app.engine.camera.position; const fl = E.filter(e => e.kind === 'prop' && e.primitive === 'floor' && e.params); const per = {}; for (const e of fl) { const k = e.level || 0; const v = sm.view(e.id); (per[k] ||= [0, 0]); per[k][0]++; if (!v?._lodHidden) per[k][1]++; } const roofs = E.filter(e => e.roof).map(e => e.roofHidden); const foc = [app.cameras?.followTarget?.displayPos, ...(app.interaction?.selectedEntities?.() || []).filter(e => e.kind === 'token').map(e => sm.view(e.id)?.displayPos), ...(sm.tokens?.() || []).filter(v => v.e && sm.isPlayerOwned?.(v.e)).map(v => v.displayPos)].filter(Boolean).map(q => [q.x, q.y, q.z]); return { cam: [p.x, p.y, p.z].map(x => +x.toFixed(1)), floorsVisible: per, roofs, foc, lvHidden: [...(app.levels?.hidden || [])].length, stats: app.cityLod.stats };`, 20000)).r;
      await page.screenshot({ path: `${outDir}/x6_p17${process.env.BASE === '1' ? 'base' : ''}_${size}_${name}.png` });
      row.shots.push(name);
    };
    const S = Math.max(W, D);
    // exterior aéreo, telhado no lugar (frente e fundos: o pátio do L/H)
    await cam('aereo_frente', [W * 0.55, S * 0.95, D * 1.0 + 8, 0, 4, 0], { hide: false, tod: 15 });
    await cam('aereo_fundos', [W * 0.8, S * 0.95, -D * 1.0 - 4, 0, 4, 0]);
    // V8 (P17, E7): pátio(s) de dia e à noite — de dentro do vazio, olhando as faces côncavas (interiores falsos das janelas altas); aéreo à noite
    const open = v => ({ r: Math.abs(v.x1 - W / 2) < 0.1, l: Math.abs(v.x0 + W / 2) < 0.1, b: Math.abs(v.z0 + D / 2) < 0.1, f: Math.abs(v.z1 - D / 2) < 0.1 });
    const patioCam = (v, k) => {
      const o = open(v), cx = (v.x0 + v.x1) / 2, cz = (v.z0 + v.z1) / 2, y = Math.min(nf, 4) * 3 + 2;
      const sx = o.r ? 1 : o.l ? -1 : 0, sz = o.f ? 1 : o.b ? -1 : 0;
      const ex = sx ? (sx > 0 ? v.x1 : v.x0) : cx, ez = sz ? (sz > 0 ? v.z1 : v.z0) : cz; // ponto aberto: canto (2 lados) ou meio do lado (1 lado)
      const out = (sx && sz) ? 2 : 8; // canto: dentro do pátio; um lado só: 8 m para fora, olhando para dentro
      return [ex - sx * (sx && sz ? out : 0) + (sx && !sz ? sx * out : 0), y, ez - sz * (sx && sz ? out : 0) + (sz && !sx ? sz * out : 0), (sx && sz) ? cx - sx * (v.x1 - v.x0) * 0.35 : cx, Math.min(nf, 4) * 3 - 1, (sx && sz) ? cz - sz * (v.z1 - v.z0) * 0.35 : cz];
    };
    for (const [tag, tod] of [['dia', 15], ['noite', 22]]) {
      if (tag === 'noite') await cam('aereo_noite', [W * 0.55, S * 0.95, D * 1.0 + 8, 0, 4, 0], { tod });
      for (let k = 0; k < I.voids.length; k++) await cam(`patio${k ? k + 1 : ''}_${tag}`, patioCam(I.voids[k], k), { tod });
    }
    // marquise de emergência com a ambulância (x1 = W/2, centro do pronto-socorro)
    const zE = (I.er.z0 + I.er.z1) / 2;
    await cam('marquise', [W / 2 + 9, 3.4, zE + 10, W / 2 + 1, 1.6, zE], { tod: 15 });
    // heliponto à noite (telhado no lugar: o heliponto fica por cima)
    await cam('heliponto_noite', [I.heli[0] + 11, nf * 3 + 8, I.heli[2] + 13, I.heli[0], nf * 3 + 0.8, I.heli[2]], { tod: 22 });
    // recepção (dentro, térreo; sem telhado para a câmera livre)
    const lcx = (I.lobby.x0 + I.lobby.x1) / 2;
    await cam('recepcao', [lcx, 1.7, I.lobby.z0 + 0.9, lcx, 1.2, I.lobby.z1 - 1.5], { hide: true, tod: 15 });
    // um andar do meio (corredor do 2º andar, olhando ao longo dele)
    const c2 = I.c2;
    const long = c2.x1 - c2.x0 >= c2.z1 - c2.z0;
    const cy = 3 * 2 + 1.7;
    await cam('andar_meio', long ? [c2.x0 + 1.5, cy, (c2.z0 + c2.z1) / 2, c2.x1 - 1, cy - 0.4, (c2.z0 + c2.z1) / 2] : [(c2.x0 + c2.x1) / 2, cy, c2.z0 + 1.5, (c2.x0 + c2.x1) / 2, cy - 0.4, c2.z1 - 1]);
    // sobe os andares e entra nas alas com o token seguido: nenhum programa novo em RENDER
    const st = await mainEval(page, `
      const app = window.vtt, st = app.store, sm = app.scenes;
      const { createEntity } = await import('/js/shared/entities.js');
      const lob = ${JSON.stringify(I.lobby)};
      const tok = createEntity('token', { name: 'Teste P17', position: [(lob.x0 + lob.x1) / 2, 0.02, (lob.z0 + lob.z1) / 2], facing: 0, disposition: 'neutral' });
      await st.createEntities([tok]);
      await new Promise(r => setTimeout(r, 1500));
      const tid = Object.values(st.scene.entities).find(e => e.name === 'Teste P17').id;
      app.cameras.setMode('follow', { view: sm.view(tid) });
      const R = app.engine.renderer;
      const out = [];
      const rooms = ${JSON.stringify([])};
      return { tid };`, 60000);
    const jumps = [];
    const rooms = await mainEval(page, `
      const E = await import('/js/build/establishments.js');
      const r = E.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} });
      return (r.building.rooms || []).filter(q => q.type === 'hosp-corridor').map(q => ({ L: q.L, x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 }));`, 120000);
    for (const q of rooms.r) {
      const y = q.L * 3 + 0.02 + (q.L === 0 ? 0 : 0);
      const r = await mainEval(page, `
        const app = window.vtt, st = app.store, tid = ${JSON.stringify(st.r.tid)};
        const fr = []; let last = performance.now();
        const off = app.engine.on('rendered', () => { const n = performance.now(); fr.push(n - last); last = n; });
        await st.updateEntity(tid, { position: [${q.x}, ${y}, ${q.z}] });
        await new Promise(r => setTimeout(r, 1500));
        off();
        return { L: ${q.L}, x: ${q.x}, z: ${q.z}, worst: Math.max(...fr.slice(1)), y: app.scenes.view(tid)?.displayPos?.y ?? null };`, 60000);
      jumps.push(r.r);
    }
    const pd = await mainEval(page, `const log = window.__pdLog || []; const rec = log.filter(r => r.via === 'RENDER'); return { render: rec.length, names: rec.slice(0, 6).map(r => r.name + ' ' + (r.obj || '')), precompile: log.filter(r => r.via === 'PRECOMPILE').length };`, 30000);
    row.jumps = jumps; row.pd = pd.r;
    rows[size] = row;
  }
  const pass = Object.values(rows).every(r => r && !r.err && r.pd && r.pd.render === 0);
  return { pass, rows, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
