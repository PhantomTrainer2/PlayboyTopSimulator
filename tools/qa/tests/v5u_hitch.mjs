// Pacote U: mede quadros longos ao criar tipos novos de monstro (arte pintada no worker, sem travar) e ao soltar
// um exército; informa se a pintura foi para o worker ou para a thread principal.
import { joinGMdnd, mainEval } from './v5u_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinGMdnd(page, base);
  await mainEval(page, `const C = window.vtt.cameras; C.setMode('orbit'); C.flyTo([0, 10, 18], [0, 0, 0], 0.05); await new Promise(r => setTimeout(r, 3000)); return 1;`);
  const r = await mainEval(page, `
    const app = window.vtt, B = app.bestiary, fr = [];
    let last = performance.now(), on = true;
    const f = () => { const n = performance.now(); fr.push(n - last); last = n; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(1500);
    const marks = {};
    const kinds = ['orc', 'troll', 'lobo', 'dragao-vermelho-jovem', 'lich', 'mimico'];
    let x = -10;
    for (const id of kinds) { const i0 = fr.length; await B.spawn(id, { position: [x, 0, 0], count: 3, formation: 'linha', select: false }); x += 5; await wait(1200); marks[id] = Math.round(Math.max(...fr.slice(i0))); }
    const i0 = fr.length;
    await B.spawn('goblin', { position: [0, 0, 8], count: 50, select: false });
    await wait(3000);
    marks.army50 = Math.round(Math.max(...fr.slice(i0)));
    on = false;
    const s = fr.slice(5).sort((a, b) => a - b);
    return { marks, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), over50: s.filter(v => v > 50).length, stats: B.stats, progs: app.engine.renderer.info.programs.length };`, 180000);
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return { pass: r.ok && !errors.length, r: r.ok ? r.r : r.e, errors };
};
