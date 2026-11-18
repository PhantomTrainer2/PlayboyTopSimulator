// K7 (item 3): 1º golpe / 1º glory kill numa cena assentada. Mede programas novos e pior quadro durante o golpe.
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': true, 'gore.gloryCooldown': 0, 'gore.level': 1 } });
  const wait = await settleWarm(page);
  const S = await arena(page, { tokens: [{ name: 'Golpeador', kind: 'doll', at: [-4, 0, 3], facing: 0, hp: 30 }, { name: 'Vitima', kind: 'doll', at: [-5, 0, 2], facing: Math.PI, hp: 6 }] });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Golpeador)}, '${process.env.W || 'tpl:espada'}'); return 1;`);
  await sleep(2500);
  const wait2 = await settleWarm(page);
  const p0 = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  await ev(page, `window.__qaF = []; let last = performance.now(); const loop = () => { const n = performance.now(); window.__qaF.push(n - last); last = n; if (window.__qaRunning) requestAnimationFrame(loop); }; window.__qaRunning = true; requestAnimationFrame(loop); return 1;`);
  const r = await ev(page, `
    const app = window.vtt, st = app.store, a = st.entity(${JSON.stringify(I.Golpeador)}), v = st.entity(${JSON.stringify(I.Vitima)});
    const g = await app.glory.check(a, v, 999);
    if (!g) return { err: 'sem escolha' };
    await new Promise(r => setTimeout(r, 250));
    await app.glory.choose(v.id, '${process.env.CH || 'kill'}');
    await new Promise(r => setTimeout(r, 1500));
    return { ok: true };`, 40000);
  const fr = await ev(page, `window.__qaRunning = false; return window.__qaF.slice(1);`);
  const p1 = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  return { wait, wait2, programsBefore: p0, programsAfter: p1, newPrograms: p1 - p0, worstFrameMs: Math.round(Math.max(0, ...fr)), r };
};
