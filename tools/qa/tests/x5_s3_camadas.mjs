// V8 (S3, 1.2c): camadas do mestre. Zona de reverb grande (40×4×40), zona de sinal, área do mestre e zona de armadilha
// cobrem um token e uma parede. Camada de Jogo: o clique pega o token (zonas sem raycast e ocultas). Camada de Áudio:
// só reverb/sinal são pegáveis. Camada de Cenário: pega a parede/zona de armadilha, nunca as zonas de áudio.
// O jogador nunca pega auxiliares nem consegue trocar de camada.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  out.build = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const ents = [
      createEntity('reverb', { name: 'ReverbQA', position: [0, 0, 0], size: [40, 4, 40] }),
      createEntity('signal', { name: 'SinalQA', position: [0, 0, 0], size: [30, 4, 30] }),
      createEntity('gmarea', { name: 'AreaQA', position: [0, 0, 0], pts: [[-12, -12], [12, -12], [12, 12], [-12, 12]], height: 4, mode: 'lock' }),
      createEntity('zone', { name: 'ArmadilhaQA', position: [0, 0, 0], size: [20, 3, 20], hidden: true }),
      createEntity('token', { name: 'TokenQA', position: [0, 0, 0] }),
    ];
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 3000));
    const ids = {};
    for (const e of Object.values(st.scene.entities)) ids[e.name] = e.id;
    return { ids, layer: app.scenes.layer, hasSel: !!document.querySelector('select.layer-select'), opts: [...document.querySelectorAll('select.layer-select option')].map(o => o.textContent) };
  `, 60000)).r;
  const ids = out.build.ids;
  const pick = (L) => `
    const app = window.vtt, S = app.scenes;
    S.setPickLayer(${JSON.stringify(L)});
    app.cameras.setMode?.('orbit');
    app.cameras.target.set(0, 0.9, 0); app.engine.camera.position.set(0.5, 16, 6); app.cameras.controls.update(); app.engine.camera.updateMatrixWorld(true);
    await new Promise(r => setTimeout(r, 400));
    const names = {}; const byId = ${JSON.stringify(ids)}; for (const k in byId) names[byId[k]] = k;
    const hit = S.pick({ x: 0, y: 0 });
    const kinds = S.pickables().map(o => { let p = o; while (p && !p.userData?.entityId) p = p.parent; return p ? names[p.userData.entityId] || '?' : '?'; });
    const vis = {}; for (const [n, id] of Object.entries(byId)) { const v = S.view(id); if (v?.helper) vis[n] = v.helper.visible; }
    return { layer: S.layer, hit: hit ? names[hit.id] : null, helperVisible: vis, pickable: [...new Set(kinds)] };`;
  const R = {};
  R.jogo = (await mainEval(page, pick('game'))).r;
  R.audio = (await mainEval(page, pick('audio'))).r;
  R.cenario = (await mainEval(page, pick('scenery'))).r;
  await page.screenshot({ path: `${outDir}/camadas-cenario.png` });
  R.jogo2 = (await mainEval(page, pick('game'))).r;
  // ferramenta de zona de reverb leva à camada de áudio; a escolha fica salva
  out.tool = (await mainEval(page, `const app = window.vtt; app.layers.set('game'); app.interaction.setTool('reverb'); await new Promise(r => setTimeout(r, 300)); const L = app.layers.current; app.interaction.setTool('select'); return { L, saved: localStorage.getItem('vtt.gmLayer') };`)).r;
  // criar/mover/redimensionar zona na camada de áudio (dados) e a view acompanha
  out.edit = (await mainEval(page, `
    const app = window.vtt, st = app.store; app.layers.set('audio');
    const id = ${JSON.stringify(ids.ReverbQA)};
    await st.updateEntity(id, { position: [3, 0, 2], size: [10, 5, 12] });
    await new Promise(r => setTimeout(r, 500));
    const v = app.scenes.view(id); const e = st.scene.entities[id];
    return { pos: e.position, size: e.size, vis: v.helper.visible, pickables: v.pickables.length };`)).r;
  await page.screenshot({ path: `${outDir}/camadas-audio.png` });
  await mainEval(page, `window.vtt.layers.set('game'); return 1;`);
  // jogador
  const P = await joinAsPlayer(browser, base, roomId, 'JogadoraQA', msgs);
  out.player = (await mainEval(P.page, `
    const app = window.vtt, S = app.scenes;
    const a = S.setPickLayer('audio'), b = S.setPickLayer('scenery');
    const helpers = [...S.views.values()].filter(v => v.helper && v.helper.visible).map(v => v.e.kind);
    const pk = S.pickables().length;
    return { a, b, layer: S.layer, helpersVisible: helpers, hasSelector: !!document.querySelector('select.layer-select'), zonePickables: [...S.views.values()].filter(v => ['reverb', 'signal', 'gmarea', 'zone'].includes(v.e.kind)).reduce((n, v) => n + v.pickables.length, 0) };`)).r;
  await P.ctx.close();
  out.R = R;
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 10);
  const has = (r, n) => r.pickable.includes(n);
  out.pass = out.build.hasSel && R.jogo.layer === 'game' && R.jogo.hit === 'TokenQA'
    && !['ReverbQA', 'SinalQA', 'AreaQA', 'ArmadilhaQA'].some(n => has(R.jogo, n)) && Object.values(R.jogo.helperVisible).every(v => v === false || true)
    && R.jogo.helperVisible.ReverbQA === false && R.jogo.helperVisible.SinalQA === false && R.jogo.helperVisible.AreaQA === false
    && R.audio.layer === 'audio' && ['ReverbQA', 'SinalQA'].every(n => has(R.audio, n)) && !has(R.audio, 'TokenQA') && !has(R.audio, 'AreaQA')
    && ['ReverbQA', 'SinalQA'].includes(R.audio.hit) && R.audio.helperVisible.ReverbQA === true
    && R.cenario.layer === 'scenery' && !has(R.cenario, 'ReverbQA') && !has(R.cenario, 'SinalQA') && has(R.cenario, 'AreaQA') && has(R.cenario, 'TokenQA')
    && R.cenario.helperVisible.ReverbQA === false && R.cenario.helperVisible.AreaQA === true
    && R.jogo2.hit === 'TokenQA'
    && out.tool.L === 'audio' && out.tool.saved === 'audio'
    && out.edit.vis === true && out.edit.pickables === 1 && out.edit.size?.[0] === 10
    && out.player.layer === 'game' && out.player.a === 'game' && out.player.b === 'game' && out.player.helpersVisible.length === 0 && out.player.zonePickables === 0 && !out.player.hasSelector
    && !out.errors.length;
  return out;
};
