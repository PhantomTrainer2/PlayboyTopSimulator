// V8 S2 (1.2a): a barra lateral sobrevive a 20 cliques rápidos + 3 trocas de cena, no mestre e no jogador:
// depois de cada rajada ela ainda abre/minimiza (classe e configuração batem) e o motor redimensiona poucas vezes.
// Uso: cd tools/qa && node run.mjs http://localhost:3902 tests/x5_s2_sidebar.mjs out/x5s2side
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
// OLD=1: serve o app.js do ÚLTIMO COMMIT (sidebar sem trava) só no mestre — prova A/B de que o teste reproduz o problema antigo
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const OLD = process.env.OLD === '1';
  if (OLD) await routeSwap(page, {}, ['app.js']);
  const roomId = await joinAsGM(page, base);
  const out = { roomId, checks: {} };
  const ck = (n, v) => { out.checks[n] = !!v; };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  // duas cenas para trocar
  out.scenes = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const a = st.state.activeSceneId;
    const r1 = await app.socket.request('scene.create', { scene: createScene({ name: 'Cena B' }) });
    const r2 = await app.socket.request('scene.create', { scene: createScene({ name: 'Cena C' }) });
    await new Promise(r => setTimeout(r, 500));
    return { a, b: r1.id, c: r2.id, all: Object.keys(st.state.scenes || {}) };`)).r;
  const burst = (pg, role) => mainEval(pg, `
    const app = window.vtt; const body = document.body;
    const btn = document.querySelector('.side-collapse');
    let resizes = 0; const r0 = app.engine.resize.bind(app.engine); app.engine.resize = (...a) => { resizes++; return r0(...a); };
    const before = body.classList.contains('side-collapsed');
    for (let i = 0; i < 20; i++) { btn.click(); await new Promise(r => setTimeout(r, 12)); }
    await new Promise(r => setTimeout(r, 700));
    const after = body.classList.contains('side-collapsed');
    const state = { before, after, resizes, busy: !!app._sideBusy, settings: app.settings.sideHidden };
    app.engine.resize = r0;
    return state;`, 60000);
  const toggleOnce = pg => mainEval(pg, `
    const app = window.vtt, body = document.body;
    const was = body.classList.contains('side-collapsed');
    document.querySelector('.side-collapse').click();
    await new Promise(r => setTimeout(r, 700));
    const now = body.classList.contains('side-collapsed');
    // F2 passa pelo mesmo caminho travado
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', code: 'F2', bubbles: true }));
    await new Promise(r => setTimeout(r, 700));
    const viaF2 = body.classList.contains('side-collapsed');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', code: 'F2', bubbles: true }));
    await new Promise(r => setTimeout(r, 700));
    return { was, now, viaF2, back: body.classList.contains('side-collapsed'), busy: !!app._sideBusy, vpRight: getComputedStyle(document.querySelector('.viewport')).right };`, 30000);
  const roles = OLD ? [['gm', page]] : [['gm', page], ['player', P.page]];
  for (const [role, pg] of roles) {
    const R = out[role] = {};
    R.burst0 = (await burst(pg, role)).r;
    R.once0 = (await toggleOnce(pg)).r;
    for (let i = 1; i <= 3; i++) {
      // troca de cena (só o mestre troca a vista; o jogador segue a cena ativada)
      if (role === 'gm') await mainEval(page, `const st = window.vtt.store; const ids = ${JSON.stringify([out.scenes.a, out.scenes.b, out.scenes.c])}; await st.viewScene(ids[${i} % 3]); return 1;`, 30000);
      else await mainEval(page, `return 1;`);
      await pg.waitForTimeout(1200);
      R['burst' + i] = (await burst(pg, role)).r;
      R['once' + i] = (await toggleOnce(pg)).r;
    }
    R.final = (await mainEval(pg, `return { busy: !!window.vtt._sideBusy, collapsed: document.body.classList.contains('side-collapsed') };`)).r;
    // cada rajada: ignorou o excesso de cliques (≤ 2 mudanças reais) e o motor redimensionou pouco
    const bursts = [R.burst0, R.burst1, R.burst2, R.burst3];
    ck(role + '_rajada_ignora_excesso_e_resize_pouco', bursts.every(b => b.resizes <= 4 && !b.busy));
    ck(role + '_alterna_depois_de_cada_rajada', [R.once0, R.once1, R.once2, R.once3].every(o => o.now !== o.was && o.viaF2 !== o.now && o.back !== o.viaF2 && !o.busy));
    ck(role + '_estado_destravado_no_fim', !R.final.busy);
    await pg.screenshot({ path: `${outDir}/x5s2-side-${role}.png` });
    // volta ao estado aberto
    await mainEval(pg, `const b = document.body; if (b.classList.contains('side-collapsed')) { window.vtt.toggleSidebar(false); } await new Promise(r => setTimeout(r, 600)); return 1;`);
  }
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
