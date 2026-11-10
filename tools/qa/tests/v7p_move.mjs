// V7 pacote P (itens 4 e 5): FPS ao mover token como jogadora (arrastando e em 3ª pessoa) e do mestre na Visão do
// Grupo / do Selecionado enquanto ela anda, num mapa pesado. MAP=city SIZE=medium Q=media; PROF=p|g|pg perfil de CPU
// (jogadora / mestre) em cada cenário; ONLY=idle,drag,walk,party,selected filtra cenários.
import { mainEval, P_HELPERS, setupRoom, camOnToken, cpuProfile, dragToken, walkThird } from './v7p_lib.mjs';
export default async ({ page, ctx, browser, base, outDir, msgs }) => {
  const MAP = process.env.MAP || 'city', SIZE = process.env.SIZE || 'medium', Q = process.env.Q || 'media';
  const PROF = process.env.PROF || '', ONLY = (process.env.ONLY || 'idle,drag,walk,party,selected').split(',');
  const DUR = Number(process.env.DUR || 5000);
  const out = { MAP, SIZE, Q, before: !!process.env.BEFORE };
  const R = await setupRoom({ page, browser, base, msgs, map: MAP, size: SIZE, quality: Q });
  out.gen = R.gen; out.pos = R.pos;
  const P = R.P;
  out.gpu = (await mainEval(P.page, `const gl = window.vtt.engine.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?';`)).r;
  // mestre olhando para o mesmo lugar (câmera tática)
  await camOnToken(page, R.tokenId, 22, 16);
  const meas = (pg) => mainEval(pg, `${P_HELPERS} return await __p.measure(${DUR});`, DUR + 30000).then(r => r.ok ? r.r : r);
  const run = async (name, drive, profWho = '') => {
    if (!ONLY.includes(name)) return;
    const pp = profWho.includes('p') && PROF.includes('p'), pg = profWho.includes('g') && PROF.includes('g');
    const go = async () => { const [a, b] = await Promise.all([meas(P.page), meas(page), drive()]); return { player: a, gm: b }; };
    let res;
    if (pp && pg) { let inner; const outer = await cpuProfile(ctx, page, async () => { inner = await cpuProfile(P.ctx, P.page, go); return inner.ret; }); res = { ...outer.ret, profP: { ...inner, ret: undefined }, profG: { ...outer, ret: undefined } }; }
    else if (pp) { const pr = await cpuProfile(P.ctx, P.page, go); res = { ...pr.ret, profP: { ...pr, ret: undefined } }; }
    else if (pg) { const pr = await cpuProfile(ctx, page, go); res = { ...pr.ret, profG: { ...pr, ret: undefined } }; }
    else res = await go();
    out[name] = res;
  };
  const at = await camOnToken(P.page, R.tokenId);
  await run('idle', async () => { }, 'pg');
  await run('drag', async () => { await new Promise(r => setTimeout(r, 300)); await dragToken(P.page, at, DUR - 600); }, 'pg');
  await P.page.screenshot({ path: `${outDir}/v7p_drag_player.png` });
  await run('walk', async () => { await walkThird(P.page, R.tokenId, DUR - 300); }, 'pg');
  await P.page.screenshot({ path: `${outDir}/v7p_walk_player.png` });
  // mestre na Visão do Grupo enquanto a jogadora anda em 3ª pessoa
  await mainEval(page, `const app = window.vtt; app.vision.mode = 'party'; app.vision.dirty = true; app.vision._loadExplored(); return 1;`);
  await run('party', async () => { await walkThird(P.page, R.tokenId, DUR - 300); }, 'g');
  await page.screenshot({ path: `${outDir}/v7p_party_gm.png` });
  await mainEval(page, `const app = window.vtt; app.interaction.select([${JSON.stringify(R.tokenId)}]); app.vision.selectedIds = [${JSON.stringify(R.tokenId)}]; app.vision.mode = 'selected'; app.vision.dirty = true; return 1;`);
  await run('selected', async () => { await walkThird(P.page, R.tokenId, DUR - 300); }, 'g');
  await mainEval(page, `const app = window.vtt; app.vision.mode = 'off'; return 1;`);
  out.final = (await mainEval(P.page, `const app = window.vtt, v = app.scenes.view(${JSON.stringify(R.tokenId)}); return { pos: v.displayPos.toArray().map(n => +n.toFixed(2)), segs: app.scenes.segments.length, lights: app.scenes.visionLights().length, views: app.scenes.views.size };`)).r;
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 15);
  out.pass = !out.errors.length;
  return out;
};
