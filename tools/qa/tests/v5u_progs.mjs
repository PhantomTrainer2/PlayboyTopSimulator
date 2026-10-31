// Pacote U: que programas (shaders) aparecem ao criar cada tipo de monstro, e o maior quadro.
import { joinGMdnd, mainEval } from './v5u_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinGMdnd(page, base);
  await mainEval(page, `const C = window.vtt.cameras; C.setMode('orbit'); C.flyTo([0, 10, 18], [0, 0, 0], 0.05); await new Promise(r => setTimeout(r, 3000)); return 1;`);
  const r = await mainEval(page, `
    const app = window.vtt, B = app.bestiary, R = app.engine.renderer, fr = [];
    let last = performance.now(), on = true;
    const f = () => { const n = performance.now(); fr.push(n - last); last = n; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const names = () => new Set(R.info.programs.map(p => p.name + '|' + p.cacheKey.length + '|' + p.cacheKey.slice(0, 60)));
    await wait(1000);
    const out = [];
    const seq = (${JSON.stringify(process.env.U_SEQ || 'tok:doll,orc,orc,troll,dragao-vermelho-jovem,lich,goblin*50')}).split(',');
    let x = -10;
    for (const s of seq) {
      const before = names(); const i0 = fr.length; const t0 = performance.now();
      if (s === 'tok:doll') { const { createEntity } = await import('/js/shared/entities.js'); const { randomRecipe } = await import('/js/characters/catalog.js'); await app.store.createEntity(createEntity('token', { name: 'D', media: { type: 'doll', recipe: randomRecipe(5) }, size: [1.2, 2.2], position: [x, 0, -4] })); }
      else { const [id, n] = s.split('*'); await B.spawn(id, { position: [x, 0, 0], count: Number(n || 1), select: false }); }
      x += 4;
      await wait(2500);
      const now = names(); const added = [...now].filter(k => !before.has(k));
      out.push({ s, spawn: Math.round(performance.now() - t0), maxFrame: Math.round(Math.max(...fr.slice(i0))), long: fr.slice(i0).filter(v => v > 100).map(v => Math.round(v)), added });
    }
    on = false;
    return out;`, 240000);
  return { pass: r.ok, r: r.ok ? r.r : r.e };
};
