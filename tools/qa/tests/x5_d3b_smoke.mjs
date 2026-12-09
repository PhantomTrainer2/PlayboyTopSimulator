// V8 (D3b): cópia de smoke.mjs que também grava o erro de geração (genError) quando o mapa não gera; timeout de 300 s.
// Fumaça: mestre gera um mapa (MAP=village por padrão) numa cena, cria tokens, abre todas as abas e o menu do
// token; jogadora entra, abre as abas e liga o microfone; nenhum erro de página. Prints: smoke-gm/player.png.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const genRaw = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const t0 = performance.now();
    const m = generateMap(${JSON.stringify(process.env.MAP || 'village')}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.createEntities([createEntity('token', { name: 'Herói', position: [0, 0, 0] }), createEntity('token', { name: 'Goblin', position: [2, 0, 1] })]);
    await new Promise(r => setTimeout(r, 4000));
    return { n: m.entities.length, ms: Math.round(performance.now() - t0), views: app.scenes.views.size };
  `, 300000));
  out.gen = genRaw.r; if (!genRaw.ok) out.genError = String(genRaw.e).slice(0, 600);
  const tabs = async (pg) => {
    const n = await pg.evaluate(() => document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]').length);
    for (let i = 0; i < n; i++) {
      await pg.evaluate(i => [...document.querySelectorAll('.sidebar .tab-btn, .sidebar .tabs button, .sidebar [role=tab]')][i]?.click(), i);
      await pg.waitForTimeout(300);
    }
    return n;
  };
  out.gmTabs = await tabs(page);
  out.menu = (await mainEval(page, `
    const app = window.vtt; const tok = Object.values(app.store.scene.entities).find(e => e.kind === 'token');
    const v = app.scenes.view(tok.id);
    app._contextMenu({ entity: tok, x: 400, y: 300, clientX: 400, clientY: 300, point: v.root.position.clone() });
    await new Promise(r => setTimeout(r, 300));
    const n = document.querySelectorAll('.context-menu *, .ctx-menu *').length;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    return n;`)).r;
  await page.screenshot({ path: `${outDir}/smoke-gm.png` });
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  out.pTabs = await tabs(P.page);
  out.pMic = (await mainEval(P.page, `await window.vtt.toggleMic(); return window.vtt.rtc.micEnabled;`)).r;
  await P.page.waitForTimeout(3000);
  await P.page.screenshot({ path: `${outDir}/smoke-player.png` });
  out.fps = (await mainEval(page, `let n = 0; const t0 = performance.now(); await new Promise(r => { const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); return Math.round(n / 3);`)).r;
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  out.pass = !!out.gen?.n && out.pMic === true && !out.errors.length;
  return out;
};
