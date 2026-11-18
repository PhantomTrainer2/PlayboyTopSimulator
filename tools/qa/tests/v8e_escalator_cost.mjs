// V8 (Shopping 5, item 3) — custo do tick da escada rolante do shopping (servidor, server/mods/mallEscalator.js) com
// TOK tokens carregados (1 ou 3). O escalator.stats é acumulado desde o início do servidor, então a média é a
// diferença entre duas leituras (soma = meanMs × ticks). Meta: média ≤ 1 ms por tick.
// Env: TOK (1), SIZE (medium), SEED (4), WIN (6 s de janela medida).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TOK = Number(process.env.TOK || 1), WIN = Number(process.env.WIN || 6);
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const escs = f.ents(e => e.kind === 'prop' && (e.primitive === 'stairs' || e.stairs) && /Escada rolante/.test(e.name || ''))
      .sort((a, b) => (a.level ?? 0) - (b.level ?? 0));
    const e = escs[0];
    return { id: e.id, p: e.position, ry: e.rotation?.[1] || 0, len: e.params?.length ?? 6, hgt: e.params?.height ?? 3, n: escs.length };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const E = g.r;
  const ramp = (lz) => [+(E.p[0] + lz * Math.sin(E.ry)).toFixed(3), +(E.p[2] + lz * Math.cos(E.ry)).toFixed(3)];
  // tokens NPC (sem dono: a esteira leva) espalhados na rampa, em lz = 1,0 … (sem encostar na saída)
  const made = await mainEval(page, `
    const { createEntity } = await import('/js/shared/entities.js');
    const pts = [];
    for (let i = 0; i < ${TOK}; i++) {
      const lz = 1.0 + i * 1.2, x = ${E.p[0]} + lz * Math.sin(${E.ry}), z = ${E.p[2]} + lz * Math.cos(${E.ry});
      const y = ${E.p[1]} + ${E.hgt} * lz / ${E.len} + 0.055;
      pts.push([x, y, z]);
    }
    await window.vtt.store.createEntities(pts.map((p, i) => createEntity('token', { name: 'Esc' + i, position: [p[0], p[1] - 0.055, p[2]], ownerIds: [] })));
    return pts.length;`);
  await page.waitForTimeout(1200);
  const stats = () => mainEval(page, `return await window.vtt.socket.request('escalator.stats', {});`).then(r => r.r);
  const s0 = await stats();
  await page.waitForTimeout(WIN * 1000);
  const s1 = await stats();
  const dTicks = s1.ticks - s0.ticks;
  const sum0 = s0.meanMs * s0.ticks, sum1 = s1.meanMs * s1.ticks;
  const meanWin = dTicks > 0 ? (sum1 - sum0) / dTicks : null;
  // a esteira segue carregando? (posição de um dos tokens muda na janela)
  const pos = await mainEval(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token' && /^Esc\\d$/.test(e.name)).map(e => e.position);`);
  const cost = { tok: TOK, ticks: dTicks, meanMs: meanWin != null ? +meanWin.toFixed(3) : null, maxMsCum: s1.maxMs, writesWin: s1.writes - s0.writes, writeMsWin: s1.writeMs != null && s0.writeMs != null ? +(s1.writeMs - s0.writeMs).toFixed(2) : null, timers: s1.timers, pos: pos.r ?? pos };
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: cost.meanMs != null && cost.meanMs <= 1.0 && dTicks > 10 && bad.length === 0, cost, made: made.r, bad: bad.slice(0, 5) };
};
