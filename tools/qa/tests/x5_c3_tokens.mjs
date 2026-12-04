// V8 C3 — tokens no lago escavado: entram (respingo), vadeiam com os pés no leito real do terreno, nadam na superfície e
// mergulham até o leito REAL (altura lida do heightfield); afogamento usa a profundidade real.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, mkScene, cam, sleep } from './x5_c3_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v; if (info !== undefined) out.checks[k + '_info'] = info; };
  out.scene = await mkScene(page, { carve: true });
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(1200);
  await ev(page, `const fx = window.vtt.water.fx; window.__spl = 0; const o = fx.splash.bind(fx); fx.splash = (...a) => { window.__spl++; return o(...a); }; return 1;`);
  out.make = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([
      createEntity('token', { name: 'Nadador', position: [-11, 0.01, 0], swim: 90 }),
      createEntity('token', { name: 'Vadeador', position: [-11, 0.01, 4], swim: 90 }),
      createEntity('token', { name: 'Afogado', position: [-11, 0.01, -4], swim: 5 }),
    ]);
    await new Promise(r => setTimeout(r, 1200));
    window.__ids = r.ids; return r.ids;`);
  const [nad, vad, afo] = out.make;
  // entram na água: mover o token a posição dentro do lago e acomodar (tabuleiro)
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.moveToken(${JSON.stringify(nad)}, [0, 0.01, 0], 0);
    await st.moveToken(${JSON.stringify(vad)}, [7.7, 0.01, 4], 0);
    await st.moveToken(${JSON.stringify(afo)}, [-3, 0.01, -4], 0);
    await new Promise(r => setTimeout(r, 600));
    for (const id of [${JSON.stringify(nad)}, ${JSON.stringify(vad)}, ${JSON.stringify(afo)}]) app.water.settle(st.entity(id));
    await new Promise(r => setTimeout(r, 2500)); return 1;`);
  const read = id => ev(page, `
    const app = window.vtt, st = app.store, tv = app.scenes.viewsOf('terrain')[0]; const e = st.entity(${JSON.stringify(id)});
    const h = e.size?.[1] ?? 1.6;
    return { y: +e.position[1].toFixed(3), pose: e.pose || null, dive: e.dive ?? null, ty: +tv.surfaceHeightAt(e.position[0], e.position[2]).toFixed(3), h, swimming: app.water.isSwimming(e.id), breath: e.needs?.breath ?? null };`);
  out.nad1 = await read(nad); out.vad1 = await read(vad); out.afo1 = await read(afo);
  ok('nadador boia na superfície (pose swim, cabeça fora: y ≈ 0,15 − 0,74·h)', out.nad1.pose === 'swim' && Math.abs(out.nad1.y - (0.15 - 0.74 * out.nad1.h)) < 0.05, out.nad1);
  ok('vadeador (margem rasa) com os pés no leito real do terreno', out.vad1.pose !== 'swim' && Math.abs(out.vad1.y - out.vad1.ty) < 0.06, out.vad1);
  // mergulha até o fundo
  await ev(page, `await window.vtt.water.dive(${JSON.stringify(nad)}, 20); await new Promise(r => setTimeout(r, 2500)); return 1;`);
  out.nad2 = await read(nad);
  ok('mergulha até o leito real (pés ≤ 0,45 m acima do terreno e nunca abaixo dele)', out.nad2.y >= out.nad2.ty - 0.03 && out.nad2.y - out.nad2.ty <= 0.45 && out.nad2.dive > 1.4, out.nad2);
  // quem não sabe nadar: cabeça debaixo d'água → fôlego cai (profundidade real)
  await sleep(4000);
  out.afo2 = await read(afo);
  ok('quem não sabe nadar afunda (cabeça abaixo da superfície) e o fôlego cai', out.afo2.y < 0.15 - 0.5 * out.afo2.h && (out.afo2.breath === null || out.afo2.breath < 100), out.afo2);
  out.spl = await ev(page, `return window.__spl;`);
  ok('respingos ao entrar (≥ 2)', out.spl >= 2, out.spl);
  // outro cliente enxerga
  out.pl = await ev(P.page, `const app = window.vtt; return { swim: app.water.isSwimming(${JSON.stringify(nad)}), y: +app.store.entity(${JSON.stringify(nad)}).position[1].toFixed(3) };`);
  ok('outro cliente vê o nadador na mesma altura', Math.abs(out.pl.y - out.nad2.y) < 0.02, out.pl);
  await cam(page, [5, 0.5, 8], [0, -1.8, 0]);
  await page.screenshot({ path: `${outDir}/tokens_side.png` });
  await cam(page, [-5, -2.2, 6], [0, -2.8, 0]);
  await page.screenshot({ path: `${outDir}/tokens_under.png` });
  await P.ctx.close();
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU stall/i.test(m)).slice(0, 8);
  out.pass = Object.entries(out.checks).filter(([k]) => !k.endsWith('_info')).every(([, v]) => v === true) && out.errors.length === 0;
  return out;
};
