// V6 (A, item 7) — ponte: token anda, corre e pula em 3ª pessoa por cima de pontes de todos os geradores e não pode
// cair na água nem "quicar". SCN=manual (rio + ponte de madeira à mão) | river (vila + rio do gerador) | lake (lago
// da praça com ponte, cidade) | japan (ponte arqueada) | medieval (rio + ponte de pedra). Prints: v6a-bridge-*.png.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, sleep, errorsOf } from './v5s_lib.mjs';

/** Atravessa a ponte em 3ª pessoa: começa em a, anda na direção de b por `ms`; registra y/pose/nado a cada 80 ms. */
export async function cross(page, id, a, b, { ms = 5000, run = false, jumps = 0, label = '' } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const v = app.scenes.view('${id}');
    // começa parado na cabeceira (no chão de verdade)
    const y0 = app.scenes.surfaceHeightAt(${a[0]}, ${a[1]}, 3, '${id}');
    await st.moveToken('${id}', [${a[0]}, y0, ${a[1]}], 0).catch(() => null);
    await st.updateEntity('${id}', { pose: null, dive: null }).catch(() => null);
    await new Promise(r => setTimeout(r, 400));
    v.displayPos.set(${a[0]}, y0, ${a[1]}); v.targetPos.copy(v.displayPos);
    if (v._wst) { v._wst.fSwim = false; v._wst.dive = 0; }
    app.interaction.select(['${id}']);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 600));
    const dx = ${b[0] - a[0]}, dz = ${b[1] - a[1]};
    app.cameras.followYaw = Math.atan2(-dx, -dz);
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    const W = app.water?.world;
    const rows = [];
    const t0 = performance.now();
    ${run ? "kd('ShiftLeft', 'Shift');" : ''}
    kd('KeyW', 'w');
    let nextJump = ${jumps ? 400 : 1e9};
    while (performance.now() - t0 < ${ms}) {
      app.cameras.followYaw = Math.atan2(-dx, -dz);
      const t = performance.now() - t0;
      if (t > nextJump) { kd('Space', ' '); setTimeout(() => ku('Space', ' '), 60); nextJump += ${jumps ? Math.round(5000 / Math.max(1, jumps)) : 1e9}; }
      const p = v.displayPos;
      const q = W?.query(p.x, p.z, p.y);
      const deck = app.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.6, '${id}');
      rows.push([Math.round(t), +p.x.toFixed(2), +p.y.toFixed(3), +p.z.toFixed(2), v.e.pose || '', app.water?.isSwimming(v) ? 1 : 0, q ? +q.info.level.toFixed(2) : null, +deck.toFixed(3), v.root.position.y.toFixed(3)]);
      await new Promise(r => setTimeout(r, 80));
    }
    ku('KeyW', 'w'); ${run ? "ku('ShiftLeft', 'Shift');" : ''}
    await new Promise(r => setTimeout(r, 900));
    // resumo: menor altura sobre a água, se nadou, se "quicou" (subidas/descidas bruscas)
    let minOver = Infinity, swam = 0, bounces = 0, under = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r[0] > 300 && r[6] !== null) { minOver = Math.min(minOver, r[2] - r[6]); if (r[2] < r[6] - 0.05) under++; }
      if (r[0] > 600 && (r[5] || r[4] === "swim")) swam++;
      if (i > 1) { const d1 = rows[i - 1][2] - rows[i - 2][2], d2 = r[2] - rows[i - 1][2]; if (Math.abs(d1) > 0.12 && Math.abs(d2) > 0.12 && Math.sign(d1) !== Math.sign(d2)) bounces++; }
    }
    const end = v.displayPos;
    return { label: ${JSON.stringify(label)}, n: rows.length, minOver: minOver === Infinity ? null : +minOver.toFixed(3), swam, under, bounces, end: [+end.x.toFixed(2), +end.y.toFixed(2), +end.z.toFixed(2)], pose: v.e.pose || null, rows: rows.filter((_, i) => i % 3 === 0) };`, ms + 30000);
}

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { scn: process.env.SCN || 'manual' };
  const scn = out.scn;
  // cena
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const scn = ${JSON.stringify(scn)};
    let ents = [];
    if (scn === 'manual') {
      ents.push(createEntity('water', { name: 'Rio QA', position: [0, 0.15, 0], size: [0, 0], path: [[0, -20], [0, 20]], width: 6, depth: 2.5, flowSpeed: 1, waterKind: 'river', shallowColor: '#4a9a8e', deepColor: '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9 }));
      ents.push(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [0, 0, 0], rotation: [0, 0, 0], params: { length: 9.2, width: 3, pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true }));
    } else {
      const type = { river: 'village', lake: 'city', japan: 'japan-feudal', medieval: 'medieval-city', city: 'city' }[scn];
      const m = generateMap(type, { size: scn === 'lake' || scn === 'city' ? 'medium' : 'small', seed: ${Number(process.env.SEED || 7)} });
      if (scn === 'river') app.water.decorateMap(m, { kind: 'river', seed: ${Number(process.env.SEED || 7)} });
      ents = m.entities;
      if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    }
    for (let i = 0; i < ents.length; i += 400) await st.createEntities(ents.slice(i, i + 400));
    await st.createEntities([createEntity('token', { name: 'Andarilho', position: [-8, 0, 0] })]);
    await new Promise(r => setTimeout(r, scn === 'manual' ? 3000 : 9000));
    const all = Object.values(st.scene.entities);
    const tok = all.find(e => e.name === 'Andarilho');
    const bridges = all.filter(e => e.kind === 'prop' && /water:bridge|arched-bridge/.test(e.primitive || '')).map(e => ({ id: e.id, prim: e.primitive, pos: e.position, rot: e.rotation, params: e.params, collider: e.collider }));
    // espera as pontes ficarem prontas (o conteúdo entra depois do pré-aquecimento dos shaders)
    for (let i = 0; i < 60 && bridges.some(b => !app.scenes.view(b.id)?.content); i++) await new Promise(r => setTimeout(r, 500));
    // fendas: amostra o chão ao longo do eixo de cada ponte (1 cm) — quantos pontos caem fora do tabuleiro
    const gaps = bridges.map(b => {
      const ry = b.rot?.[1] || 0, ax = Math.cos(ry), az = -Math.sin(ry);
      const L = b.prim === 'water:bridge' ? (b.params?.length || 9) : (b.params?.l || 6);
      let miss = 0, n = 0;
      for (let s = -L / 2 + 1.5; s <= L / 2 - 1.5; s += 0.01) { const x = b.pos[0] + ax * s, z = b.pos[2] + az * s; const y = app.scenes.surfaceHeightAt(x, z, b.pos[1] + 3); n++; if (y < b.pos[1] + 0.1) miss++; }
      return { id: b.id, miss, n };
    });
    return { tok: tok.id, bridges, gaps, n: all.length };`, 240000);
  const tok = out.setup.tok;
  const list = out.setup.bridges.slice(0, Number(process.env.MAXB || 3));
  out.runs = [];
  let k = 0;
  for (const br of list) {
    const ry = br.rot?.[1] || 0;
    const L = br.prim === 'water:bridge' ? (br.params?.length || 9) : (br.params?.l || 6) + 0.6;
    // eixo da ponte (x local) no mundo: (cos ry, -sin ry)
    const ax = Math.cos(ry), az = -Math.sin(ry);
    const half = L / 2 + 1.4;
    const a = [br.pos[0] - ax * half, br.pos[2] - az * half], b = [br.pos[0] + ax * half, br.pos[2] + az * half];
    const msW = Math.round((2 * half) / 3.2 * 1000 + 800);
    for (const mode of ['walk', 'run', 'jump', 'back']) {
      const o = mode === 'back' ? await cross(page, tok, b, a, { ms: msW, label: `${br.prim}#${k} volta` })
        : await cross(page, tok, a, b, { ms: mode === 'run' ? Math.round(msW / 1.6) : msW, run: mode === 'run', jumps: mode === 'jump' ? 4 : 0, label: `${br.prim}#${k} ${mode}` });
      out.runs.push(o);
      if (mode === 'walk') {
        await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${br.pos[0] + az * 7 + ax * 2}, 3.5, ${br.pos[2] - ax * 7 + az * 2}); app.cameras.controls.target.set(${br.pos[0]}, 0.3, ${br.pos[2]}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1200)); return 1;`);
        await page.screenshot({ path: `${outDir}/v6a-bridge-${scn}-${k}.png` });
      }
    }
    k++;
  }
  // corrimão: do meio da ponte andando de lado (não cai no rio) · nadador passa por baixo da ponte (correnteza)
  const br0 = list.find(b => b.prim === 'water:bridge' && b.params?.rails !== false && !b.params?.pier);
  if (br0) {
    const ry = br0.rot?.[1] || 0, ax = Math.cos(ry), az = -Math.sin(ry);
    const px = -az, pz = ax; // perpendicular (z local)
    const side = await cross(page, tok, [br0.pos[0], br0.pos[2]], [br0.pos[0] + px * 6, br0.pos[2] + pz * 6], { ms: 2500, label: 'corrimão (de lado)' });
    out.rail = { end: side.end, under: side.under, swam: side.swam, off: +Math.hypot(side.end[0] - br0.pos[0], side.end[2] - br0.pos[2]).toFixed(2), halfW: (br0.params?.width || 3) / 2 };
    out.runs.push(side);
    if (scn === 'manual') {
      // nadador: começa no rio 5 m antes da ponte e nada na direção dela (passa por baixo)
      out.underSwim = await ev(page, `
        const app = window.vtt, st = app.store, v = app.scenes.view('${tok}');
        const sx = ${br0.pos[0]} - ${px} * 5, sz = ${br0.pos[2]} - ${pz} * 5;
        const q = app.water.world.query(sx, sz);
        const y = q.info.level - 1.18;
        await st.moveToken('${tok}', [sx, y, sz], 0); v.displayPos.set(sx, y, sz); v.targetPos.copy(v.displayPos);
        await new Promise(r => setTimeout(r, 300));
        app.cameras.setMode('follow', { view: v });
        app.cameras.followYaw = Math.atan2(-${px}, -${pz});
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
        const t0 = performance.now(); let maxD = 0;
        while (performance.now() - t0 < 6500) { app.cameras.followYaw = Math.atan2(-${px}, -${pz}); const p = v.displayPos; maxD = Math.max(maxD, (p.x - sx) * ${px} + (p.z - sz) * ${pz}); await new Promise(r => setTimeout(r, 100)); }
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
        return { maxD: +maxD.toFixed(2), swimming: app.water.isSwimming(v) };`, 30000);
    }
  }
  // print em 3ª pessoa no meio da ponte
  if (list[0]) {
    await ev(page, `const app = window.vtt, st = app.store; const v = app.scenes.view('${tok}'); const br = ${JSON.stringify(list[0])};
      const y = app.scenes.surfaceHeightAt(br.pos[0], br.pos[2], 3, '${tok}'); v.displayPos.set(br.pos[0], y, br.pos[2]); v.targetPos.copy(v.displayPos); await st.moveToken('${tok}', [br.pos[0], y, br.pos[2]], 0);
      app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 1500)); return y;`);
    await page.screenshot({ path: `${outDir}/v6a-bridge-${scn}-3p.png` });
  }
  out.errors = errorsOf(msgs);
  const bad = out.runs.filter(r => r.swam > 0 || r.under > 0 || (r.bounces > 1 && !/ jump$/.test(r.label))); // no pulo, subir e descer é esperado
  out.summary = out.runs.map(r => ({ label: r.label, minOver: r.minOver, swam: r.swam, under: r.under, bounces: r.bounces, end: r.end }));
  out.gaps = out.setup.gaps;
  out.pass = out.runs.length > 0 && !bad.length && !out.errors.length && out.setup.gaps.every(g => g.miss === 0)
    && (!out.rail || out.rail.off <= out.rail.halfW) && (!out.underSwim || out.underSwim.maxD > 7);
  return out;
};
