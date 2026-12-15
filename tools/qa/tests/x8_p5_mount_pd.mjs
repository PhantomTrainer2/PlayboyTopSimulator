// V8 (P5, contrato "nada compila durante o jogo") — programas de shader que nascem em RENDER quando a camera passa por uma montaria (SkinnedMesh de veiculo)
// depois de settleWarm, na cidade medieval (medium, semente 1, hills; env SIZE/SEED/RELIEF/Q). pass = 0 programas RENDER.
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x8_p5_mount_pd.mjs out/x8p5_mount
import { joinGMsys, T2, D2, ev, genMap } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1), RELIEF = process.env.RELIEF || 'hills', Q = process.env.Q || 'high';
  const out = { size: SIZE, seed: SEED, relief: RELIEF, quality: Q };
  await joinGMsys(page, base, 'dnd5e');
  // KEEPSSR=1 (só teste): o vigia de FPS (app.js) desliga o SSR sozinho em rodadas lentas e o postfx.build() refaz as passagens
  // no meio da medição (programas novos em RENDER que não são das montarias). Com KEEPSSR, essas chamadas são ignoradas e contadas.
  if (process.env.KEEPSSR === '1') await ev(page, `const E = window.vtt.engine, o = E.applyGraphics; E.applyGraphics = function (g, ...r) { if (g && Object.keys(g).length === 1 && g.ssr === false) { window.__ssrBlocked = (window.__ssrBlocked || 0) + 1; return; } return o.call(this, g, ...r); }; return 1;`);
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('${Q}'); return 1;`);
  await genMap(page, 'medieval-city', { size: SIZE, seed: SEED, relief: RELIEF });
  const wait = await settleWarm(page, 240000);
  out.warm = { settled: wait.settled, programs: wait.programs, mode: wait.mode };
  await ev(page, PD, 60000);
  await ev(page, `window.__pd.mark('mt'); return 1;`, 10000);
  const mounts = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'prop' && /^mount:/.test(e.primitive || '')).map(e => ({ id: e.id, p: e.primitive, pos: e.position }));`, 30000);
  out.mounts = mounts.length;
  for (const [i, m] of mounts.slice(0, 5).entries()) {
    await ev(page, `__t2.cam(${m.pos[0] + 5}, ${m.pos[1] + 3}, ${m.pos[2] + 5}, ${m.pos[0]}, ${m.pos[1] + 1}, ${m.pos[2]}); await __t2.frames(40); return 1;`);
    await page.waitForTimeout(1200);
    if (i === 0) await page.screenshot({ path: `${outDir}/mount0.png` });
  }
  const rep = await ev(page, `return window.__pd.report('mt', { full: true });`, 30000);
  out.progs = { fresh: rep.fresh?.length ?? 0, byVia: rep.byVia, render: (rep.fresh || []).filter(f => f.via === 'RENDER').map(f => ({ name: f.name, closestDiff: f.closestDiff })) };
  out.progs.renderLog = await ev(page, `return (window.__pdLog || []).filter(x => x.via === 'RENDER').slice(-6).map(x => ({ frame: x.frame, obj: x.obj, mat: x.mat, objMat: x.objMat }));`, 30000);
  out.ssrBlocked = await ev(page, `return window.__ssrBlocked || 0;`, 10000);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = (rep.byVia?.RENDER || 0) === 0 && out.errors.length === 0 && mounts.length > 0;
  return out;
};
