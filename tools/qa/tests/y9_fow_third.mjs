// V9 (1.4a) — sem névoa de guerra na 3ª pessoa de um JOGADOR.
// Jogadora segue o token (follow): atm.fowEnabled = 0 (sem escurecimento), o passe de desfoque desligado, tokens atrás de parede
// continuam visíveis; `vision.active` e os polígonos NÃO mudam (canSee continua falso atrás da parede); a volta ao modo tático
// restaura a névoa (fowEnabled 1, token atrás da parede some) e a área explorada pelo caminho está lá (mapa não volta preto).
// Mestre com pré-visualização (party) em 3ª pessoa continua com névoa. Nenhum programa de shader novo ao alternar.
// OLD=1: serve vision.js do último commit (o teste tem que FALHAR). Prints: y9-fow-*.png
import { mainEval, joinAsGM } from '../lib.mjs';
import { joinPlayer, isOld, routeHead, oldFiles } from './y9_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const FILES = oldFiles(['engine/vision.js']);
  const old = isOld();
  if (old) await routeHead(page, FILES);
  const roomId = await joinAsGM(page, base);
  const out = { old }, checks = [];
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  const P = await joinPlayer(browser, base, roomId, 'Espiã', msgs, FILES);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms)); const atm = () => app.engine.postfx.atmosphere.uniforms; const progs = () => app.engine.renderer.info.programs.length; `;
  const gm = (c, t) => ev(page, PRE + c, t), pl = (c, t) => ev(P.page, PRE + c, t);

  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0 });
    const list = [
      createEntity('wall', { name: 'P1', a: [-12, 8], b: [12, 8], height: 3, thickness: 0.3, material: 'brick' }),
      createEntity('wall', { name: 'P2', a: [-12, -14], b: [12, -14], height: 3, thickness: 0.3, material: 'stone' }),
      createEntity('prop', { name: 'Caixa A', primitive: 'crate', position: [6, 0, 5] }),
      createEntity('token', { name: 'Espiã', position: [0, 0, 0], facing: 0, ownerIds: [pid], vision: { enabled: true, range: 14, mode: 'normal' } }),
      createEntity('token', { name: 'Vigia', position: [4, 0, -3], disposition: 'hostile' }),
      createEntity('token', { name: 'Oculto', position: [3, 0, 12], disposition: 'hostile' }),
    ];
    await st.createEntities(list);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { tok: E('Espiã'), vig: E('Vigia'), ocu: E('Oculto'), sid: st.viewSceneId, active: st.state.activeSceneId };`);
  const I = out.setup;
  const state = (extra = '') => pl(`
    const v = app.vision, ov = app.scenes.view('${I.ocu}'), vg = app.scenes.view('${I.vig}');
    return { mode: app.cameras.mode, fowEnabled: atm().fowEnabled.value, active: v.active, polys: v.sourcePolys.length, canSeeBehindWall: v.canSee(3, 12), oculto: ov.root.visible, vigia: vg.root.visible, progs: progs(), blur: !!app.engine.postfx.fowBlurPass?.enabled, ver: v._visVer ${extra} };`);

  out.warm = await settleWarm(P.page, 90000); // espera o "Preparando gráficos" assentar (programas e fotos de verdade)
  await settleWarm(page, 60000);

  // ---- tático (iso): névoa ligada, o token atrás da parede some
  await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('iso'); await wait(2500); return 1;`);
  out.tactical = await state();
  ck('tático: névoa ligada (fowEnabled 1) e token atrás da parede escondido', out.tactical.fowEnabled === 1 && out.tactical.oculto === false && out.tactical.vigia === true && out.tactical.active === true, out.tactical);
  await P.page.screenshot({ path: `${outDir}/y9-fow-1-tatico.png` });

  // ---- 3ª pessoa: sem névoa, sem esconder tokens; active/polígonos/canSee iguais
  out.progs0 = (await state()).progs;
  await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('follow', { view: v }); await wait(2500); return 1;`);
  out.third = await state();
  ck('3ª pessoa: sem névoa (fowEnabled 0)', out.third.mode === 'follow' && out.third.fowEnabled === 0, out.third);
  ck('3ª pessoa: o token atrás da parede NÃO é escondido pela névoa', out.third.oculto === true, out.third);
  ck('3ª pessoa: `active` e polígonos não mudam (canSee atrás da parede segue falso)', out.third.active === true && out.third.polys >= 1 && out.third.canSeeBehindWall === false, out.third);
  ck('3ª pessoa: passe de desfoque desligado', out.third.blur === false, out.third);
  await P.page.screenshot({ path: `${outDir}/y9-fow-2-terceira.png` });

  // caminha em 3ª pessoa (o mestre move o token): os polígonos e a área explorada seguem atualizando por baixo
  await gm(`for (let i = 1; i <= 10; i++) { await st.updateEntity('${I.tok}', { position: [i * 0.9, 0, i * 0.4] }); await wait(350); } await wait(800); return 1;`, 60000);
  out.walk = await state();
  ck('caminhando em 3ª pessoa: polígonos atualizam (versão da visão avançou)', out.walk.ver > out.third.ver, { a: out.third.ver, b: out.walk.ver });
  await P.page.screenshot({ path: `${outDir}/y9-fow-3-terceira-andou.png` });

  // ---- volta ao tático: névoa de novo, token escondido de novo e o caminho explorado aparece (mapa não preto)
  await pl(`app.cameras.setMode('iso'); await wait(2500); return 1;`);
  out.back = await state();
  ck('volta ao tático: fowEnabled 1 e token atrás da parede escondido de novo', out.back.fowEnabled === 1 && out.back.oculto === false, out.back);
  const lit = await pl(`
    // a área explorada por onde o token andou em 3ª pessoa: lê o rtExplored (1024²) em 3 pontos do caminho percorrido
    const v = app.vision, r = app.engine.renderer, b = v.bounds, res = v.res, buf = new Uint8Array(4);
    const at = (x, z) => { const px = Math.floor((x - b.minX) / b.size * res), pz = Math.floor((z - b.minZ) / b.size * res); r.readRenderTargetPixels(v.rtExplored, px, pz, 1, 1, buf); return buf[0]; };
    return { path: [at(1.8, 0.8), at(4.5, 2), at(8, 3.4)], far: at(-6, -22) };`);
  out.explored = lit;
  ck('a área explorada em 3ª pessoa foi gravada (não volta preto) e o que ficou atrás da parede segue inexplorado', lit.path.some(x => x > 20) && lit.far < 20, lit);
  await P.page.screenshot({ path: `${outDir}/y9-fow-4-volta-tatico.png` });

  // ---- nenhum programa novo ao alternar várias vezes
  for (let i = 0; i < 3; i++) { await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('follow', { view: v }); await wait(700); app.cameras.setMode('iso'); await wait(700); return 1;`); }
  out.progs1 = (await state()).progs;
  ck('alternar câmera não compila shader', out.progs1 === out.progs0, { p0: out.progs0, p1: out.progs1 });

  // ---- mestre com pré-visualização em 3ª pessoa continua com névoa
  await gm(`app.vision.mode = 'party'; app.vision.dirty = true; const v = app.scenes.view('${I.tok}'); app.cameras.setMode('follow', { view: v }); await wait(2500); return 1;`);
  out.gm = await gm(`return { mode: app.cameras.mode, fowEnabled: atm().fowEnabled.value, active: app.vision.active };`);
  ck('mestre (pré-visualização) em 3ª pessoa mantém a névoa', out.gm.mode === 'follow' && out.gm.fowEnabled === 1 && out.gm.active === true, out.gm);
  await page.screenshot({ path: `${outDir}/y9-fow-5-mestre.png` });

  const errs = msgs.filter(m => /pageerror|error|erro/i.test(m) && !/favicon|ResizeObserver|WebGL|GPU stall/i.test(m));
  ck('sem erros de página', errs.length === 0, errs.slice(0, 5));
  await P.ctx.close();
  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 10) };
};
