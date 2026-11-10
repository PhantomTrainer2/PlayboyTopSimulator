// V7-Q itens 14 e 15 (pontes): 14 = "na ponte o token faz a animação de pulo em vez de andar/correr"; 15 = "a água
// abaixo das pontes não respeita a profundidade: o boneco fica de pé com o tronco embaixo d'água e pisca andando".
// Boneco pintado em 3ª pessoa: (a) atravessa a ponte andando e correndo — conta os quadros com animação jump/fall
// (tem que ser 0); (b) anda DENTRO do rio passando por baixo da ponte (perpendicular a ela) — conta quadros "de pé no
// fundo" (pés bem abaixo da água sem nadar), trocas nada/não-nada e o pior "degrau" de altura entre amostras.
// Também mede um jogador REMOTO (o mestre vê o token da jogadora atravessar) para o item 14.
// SCN=manual (rio + ponte à mão) | city | medieval | village (rio do gerador). OLD=1: serve os arquivos sem o conserto.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, setup, errorsOf } from './v5s_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

async function walk(page, id, a, b, { ms = 4000, run = false, label = '', startY = null } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const v = app.scenes.view('${id}');
    const y0 = ${startY === null ? `app.scenes.surfaceHeightAt(${a[0]}, ${a[1]}, 3, '${id}')` : startY};
    await st.moveToken('${id}', [${a[0]}, y0, ${a[1]}], 0).catch(() => null);
    await st.updateEntity('${id}', { pose: null, dive: null }).catch(() => null);
    await new Promise(r => setTimeout(r, 500));
    v.displayPos.set(${a[0]}, y0, ${a[1]}); v.targetPos.copy(v.displayPos);
    if (v._wst) { v._wst.fSwim = false; v._wst.dive = 0; }
    app.interaction.select(['${id}']);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 700));
    const dx = ${b[0] - a[0]}, dz = ${b[1] - a[1]};
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    const W = app.water?.world;
    const rows = [];
    const t0 = performance.now();
    ${run ? "kd('ShiftLeft', 'Shift');" : ''}
    kd('KeyW', 'w');
    while (performance.now() - t0 < ${ms}) {
      app.cameras.followYaw = Math.atan2(-dx, -dz);
      const p = v.displayPos;
      const q = W?.query(p.x, p.z, p.y);
      const ctl = v.custom?.controller;
      rows.push({ t: Math.round(performance.now() - t0), y: +p.y.toFixed(3), lvl: q ? +q.info.level.toFixed(3) : null, swim: app.water?.isSwimming(v) ? 1 : 0, pose: v.e.pose || '', anim: ctl?.curAnim || '', d: v.dragging ? 1 : 0, f: v.fall ? 1 : 0, k: app.tokenAirborne?.(v), vy: +(ctl?.vy || 0).toFixed(2), sp: +(ctl?.speed || 0).toFixed(2), st: v.animState || '' });
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    }
    ku('KeyW', 'w'); ${run ? "ku('ShiftLeft', 'Shift');" : ''}
    await new Promise(r => setTimeout(r, 800));
    let air = 0, standDeep = 0, flips = 0, maxStep = 0, inWater = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (/^(jump|fall)$/.test(r.anim)) air++;
      if (r.lvl !== null && r.y < r.lvl - 0.05) { inWater++; if (!r.swim && r.y < r.lvl - 0.95) standDeep++; }
      if (i > 0) { if (r.swim !== rows[i - 1].swim) flips++; maxStep = Math.max(maxStep, Math.abs(r.y - rows[i - 1].y)); }
    }
    const anims = {}; for (const r of rows) anims[r.anim] = (anims[r.anim] || 0) + 1;
    return { label: ${JSON.stringify(label)}, n: rows.length, air, standDeep, flips, inWater, maxStep: +maxStep.toFixed(3), anims, end: [+v.displayPos.x.toFixed(2), +v.displayPos.y.toFixed(2), +v.displayPos.z.toFixed(2)], sample: rows.filter((_, i) => i % 6 === 0).map(r => [r.t, r.y, r.lvl, r.swim, r.anim]), ...(${process.env.DETAIL === "1"} ? { rows: rows.map(r => [r.t, r.y, r.anim, r.d, r.f, r.k, r.vy, r.sp, r.st]) } : {}) };`, ms + 30000);
}

export default async ({ page, browser, base, outDir, msgs }) => {
  // OLD=1: a escolha de pulo/queda antiga (só pela velocidade vertical) e o rawFloor antigo, para comparar
  if (process.env.OLD === '1') await routeSwap(page, {
    'characters/dollMedia.js': [[
      '    const sig = airSignals(this.app, v, this.vy, this.speed, dt, this._airMem ||= {});\n    const rising = sig.rising, falling = sig.falling;',
      '    const stairs = !v.fall && !!this.app.levels?.onStairs?.(v.displayPos.x, v.displayPos.y, v.displayPos.z);\n    const rising = this.vy > 1.0 && !stairs, falling = (this.vy < -1.5 && !stairs) || !!v.fall; const sig = { moving: Math.abs(this.vy) > 0.6 };',
    ]],
    'water/world.js': [['    if (y > refY + 0.35) return this.app.scenes.surfaceHeightAt(x, z, refY + 0.3, excludeId);\n', '']],
    'actions/poses.js': [[
      "else if ((P.hop || P.rising || P.falling) && !P.teleport)",
      "else if ((P.hop || (Math.abs(P.vy) > 1.2 && !P.stairs)) && !P.teleport)",
    ]],
  });
  const roomId = await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const scn = process.env.SCN || 'manual';
  const out = { scn };
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const scn = ${JSON.stringify(scn)};
    let ents = [];
    if (scn === 'manual') {
      ents.push(createEntity('water', { name: 'Rio QA', position: [0, 0.15, 0], size: [0, 0], path: [[0, -20], [0, 20]], width: 6, depth: 2.5, flowSpeed: 0.3, waterKind: 'river', waveHeight: 0.03, waveSpeed: 1, opacity: 0.9 }));
      ents.push(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [0, 0, 0], rotation: [0, 0, 0], params: { length: 9.2, width: 3, pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true }));
    } else {
      const type = { city: 'city', medieval: 'medieval-city', village: 'village', japan: 'japan-feudal' }[scn];
      const m = generateMap(type, { size: 'small', seed: ${Number(process.env.SEED || 7)} });
      if (scn === 'village') app.water.decorateMap(m, { kind: 'river', seed: ${Number(process.env.SEED || 7)} });
      ents = m.entities;
      if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    }
    for (let i = 0; i < ents.length; i += 400) await st.createEntities(ents.slice(i, i + 400));
    const R = C.DEFAULT_RECIPE;
    await st.createEntities([createEntity('token', { name: 'Andarilho', position: [-8, 0, 0], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } })]);
    await new Promise(r => setTimeout(r, scn === 'manual' ? 3000 : 9000));
    const all = Object.values(st.scene.entities);
    const tok = all.find(e => e.name === 'Andarilho');
    const bridges = all.filter(e => e.kind === 'prop' && /water:bridge|arched-bridge/.test(e.primitive || '')).map(e => ({ id: e.id, pos: e.position, rot: e.rotation, params: e.params }));
    for (let i = 0; i < 60 && bridges.some(b => !app.scenes.view(b.id)?.content); i++) await new Promise(r => setTimeout(r, 500));
    return { tok: tok.id, bridges: bridges.slice(0, 2), n: all.length };`, 240000);
  const tok = out.setup.tok;
  out.runs = [];
  for (const br of out.setup.bridges) {
    const ry = br.rot?.[1] || 0, ax = Math.cos(ry), az = -Math.sin(ry), px = -az, pz = ax;
    const L = br.params?.length || br.params?.l || 6, half = L / 2 + 1.4;
    const a = [br.pos[0] - ax * half, br.pos[2] - az * half], b = [br.pos[0] + ax * half, br.pos[2] + az * half];
    const ms = Math.round((2 * half) / 3.0 * 1000 + 600);
    out.runs.push(await walk(page, tok, a, b, { ms, label: 'ponte andando' }));
    out.runs.push(await walk(page, tok, b, a, { ms: Math.round(ms / 1.6), run: true, label: 'ponte correndo' }));
    // dentro do rio: começa na água 6 m antes da ponte (ao lado do eixo, 1 m) e passa por baixo dela
    const off = 1.0;
    const u0 = [br.pos[0] + ax * off - px * 6, br.pos[2] + az * off - pz * 6], u1 = [br.pos[0] + ax * off + px * 6, br.pos[2] + az * off + pz * 6];
    out.runs.push(await walk(page, tok, u0, u1, { ms: 7000, label: 'por baixo (andando no rio)' }));
    // da margem para dentro do rio, rente à lateral da ponte
    const m0 = [br.pos[0] - ax * (half + 1) + px * 0.2, br.pos[2] - az * (half + 1) + pz * 0.2];
    out.runs.push(await walk(page, tok, [m0[0] - px * 2.2, m0[1] - pz * 2.2], [br.pos[0] - px * 2.2 + ax * 1.5, br.pos[2] - pz * 2.2 + az * 1.5], { ms: 5000, label: 'margem → rio ao lado da ponte' }));
    // solto (mouse) DENTRO do rio embaixo da ponte, no chão padrão (y = 0), e andando ao longo do rio
    out.runs.push(await walk(page, tok, [br.pos[0] + ax * off, br.pos[2] + az * off], [br.pos[0] + ax * off + px * 6, br.pos[2] + az * off + pz * 6], { ms: 4500, startY: 0, label: 'solto embaixo da ponte (y = 0)' }));
    await page.screenshot({ path: `${outDir}/bridge-${scn}-under.png` });
    // sonda: em cada ponto embaixo do tabuleiro (sobre água funda), o token conta como "na água"?
    out.probe = await ev(page, `
      const app = window.vtt, W = app.water.world, e = app.store.entity('${tok}');
      const br = ${JSON.stringify(br)}, ry = br.rot?.[1] || 0, ax = Math.cos(ry), az = -Math.sin(ry), px = -az, pz = ax;
      const L = br.params?.length || br.params?.l || 6, Wd = br.params?.width || 3;
      let n = 0, bad = 0; const ex = [];
      for (let s = -L / 2; s <= L / 2; s += 0.25) for (let t = -Wd / 2 + 0.2; t <= Wd / 2 - 0.2; t += 0.4) {
        const x = br.pos[0] + ax * s + px * t, z = br.pos[2] + az * s + pz * t;
        const q = W.query(x, z), h = Math.max(0.4, e.size?.[1] ?? 1.6); if (!q || q.info.bed < h * 0.62 + 0.1) continue; // só água funda o bastante para nadar
        for (const refY of [0, q.info.level - 1.2, q.info.level - q.info.bed + 0.02]) {
          n++; const tw = W.tokenWater(e, x, z, refY);
          if (!tw?.swim) { bad++; if (ex.length < 6) ex.push([+s.toFixed(2), +t.toFixed(2), +refY.toFixed(2), tw ? +tw.depth.toFixed(2) : null]); }
        }
      }
      return { n, bad, ex };`);
    break;
  }
  // jogador remoto: a jogadora atravessa a ponte andando; o MESTRE olha (estimativa pela velocidade vertical)
  if (process.env.REMOTE !== '0' && out.setup.bridges[0]) {
    const br = out.setup.bridges[0];
    const ry = br.rot?.[1] || 0, ax = Math.cos(ry), az = -Math.sin(ry);
    const L = br.params?.length || br.params?.l || 6, half = L / 2 + 1.4;
    const a = [br.pos[0] - ax * half, br.pos[2] - az * half], b = [br.pos[0] + ax * half, br.pos[2] + az * half];
    const pm = [];
    const { ctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Jogadora', pm);
    const uid = await ev(pp, `return window.vtt.store.user.id;`);
    await ev(page, `const st = window.vtt.store, app = window.vtt; app.cameras.setMode('orbit'); app.interaction.select([]); await new Promise(r => setTimeout(r, 1200)); const y = app.scenes.surfaceHeightAt(${a[0]}, ${a[1]}, 3, '${tok}'); await st.updateEntity('${tok}', { ownerIds: ['${uid}'], pose: null, dive: null }); await st.moveToken('${tok}', [${a[0]}, y, ${a[1]}], 0); const v = app.scenes.view('${tok}'); v.displayPos.set(${a[0]}, y, ${a[1]}); v.targetPos.copy(v.displayPos); if (v._wst) { v._wst.fSwim = false; v._wst.dive = 0; } return true;`);
    await new Promise(r => setTimeout(r, 3000));
    // mestre grava a animação vista enquanto a jogadora anda
    const rec = ev(page, `
      const app = window.vtt, v = app.scenes.view('${tok}'); const rows = []; const t0 = performance.now();
      app.cameras.setMode('orbit'); app.engine.camera.position.set(${br.pos[0]} + 6, 5, ${br.pos[2]} + 6); app.cameras.controls.target.set(${br.pos[0]}, 0.5, ${br.pos[2]}); app.cameras.controls.update();
      while (performance.now() - t0 < 9000) { rows.push(v.custom?.controller?.curAnim || ''); await new Promise(r => setTimeout(r, 40)); }
      const anims = {}; for (const a of rows) anims[a] = (anims[a] || 0) + 1; return { anims, air: rows.filter(a => /^(jump|fall)$/.test(a)).length, n: rows.length };`, 40000);
    await new Promise(r => setTimeout(r, 300));
    const pr = await walk(pp, tok, a, b, { ms: Math.round((2 * half) / 3.0 * 1000 / 1.6 + 600), run: true, label: 'jogadora correndo (local)' });
    out.remote = { player: { air: pr.air, anims: pr.anims, sample: pr.sample.slice(0, 6) }, gmView: await rec };
    await ctx.close();
  }
  out.errors = errorsOf(msgs);
  out.summary = out.runs.map(r => ({ label: r.label, air: r.air, standDeep: r.standDeep, flips: r.flips, inWater: r.inWater, maxStep: r.maxStep, anims: r.anims }));
  const br = out.runs.filter(r => /^ponte/.test(r.label)), wr = out.runs.filter(r => !/^ponte/.test(r.label));
  out.pass = out.runs.length >= 4 && br.every(r => r.air === 0) && wr.every(r => r.standDeep <= 2 && r.flips <= 2)
    && (!out.remote || out.remote.gmView.air <= 3) && (!out.probe || out.probe.bad === 0) && !out.errors.length;
  return out;
};
