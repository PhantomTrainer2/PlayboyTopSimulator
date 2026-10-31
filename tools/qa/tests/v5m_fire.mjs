// V5 pacote M — item 47: fogo que se espalha. Arbusto pega fogo → grama → arbustos/árvores vizinhos (vento a favor),
// a parte queimada fica preta (chão/grama carvão; árvore vira tronco preto sem folhas). Outro cliente (jogadora) vê
// o mesmo incêndio. Chuva apaga; propagação desligada pelo mestre não espalha; "apagar tudo" e "limpar o queimado";
// jogadora não consegue atear fogo pelo console. Prints: fire_*.png (sequência) e fire_player.png.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { setup, showcase, shot, ev, sleep } from './v5m_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const Q = process.env.Q || 'alta';
  await setup(page, { Q, hour: 16 });
  const ids = await showcase(page, { size: 140 });
  // mais árvores entre os arbustos e os pinheiros (floresta pequena)
  await ev(page, `
    const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js');
    const T = (x, z, sp, h, s) => createEntity('prop', { name: 'Árvore extra', primitive: 'tree', collider: 'none', surface: 'grass', position: [x, 0, z], rotation: [0, s, 0], noCompanions: true, params: { species: sp, height: h, seed: s, wind: 0.6, season: '' } });
    await st.createEntities([T(-4, -1, 'pine', 8, 51), T(1.5, -2, 'oak', 5.5, 52), T(6, -1.5, 'pine', 8.5, 53), T(-8, -5, 'birch', 7, 54), T(8, -8, 'pine', 9, 55)]);
    await st.updateScene(st.viewSceneId, { weather: { ...(st.scene.weather || {}), type: 'none', intensity: 0, wind: [0.25, -1.3], gust: 0.4 } });
    return 1;`);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(3000);
  const out = { seq: [] };
  const S = n => `${outDir}/fire_${Q}_${n}.png`;
  const cam = [[4, 6.5, 13], [-1, 0.5, -3]];
  const state = async (reg = '') => ev(page, `const app = window.vtt; const s = await app.wildfire.state(${reg || '{}'}); const ents = Object.values(app.store.scene.entities); return { ...s, grid: !!s.grid, treesBurning: ents.filter(e => e.burn && /^tree|pack:bush/.test(e.primitive)).length, burnt: s.burnt, vegBurnt: ents.filter(e => e.wreck?.s === 'burnt').length, dbg: app.wildfire.debug() };`);
  // 1) um arbusto pega fogo
  const bush = ids['Arbusto'][2];
  out.ignite = await ev(page, `return await window.vtt.destruction.ignite('${bush}', true);`);
  for (const [tag, wait] of [['03s', 3000], ['12s', 9000], ['25s', 13000], ['45s', 20000], ['70s', 25000]]) {
    await sleep(wait);
    const s = await state();
    out.seq.push({ tag, ...s });
    await shot(page, S(tag), ...cam, 300);
  }
  // jogadora vê o mesmo incêndio (mesmas células, mesmo carvão, mesmas árvores queimando)
  out.player = await ev(P.page, `const app = window.vtt; const d = app.wildfire.debug(); const ents = Object.values(app.store.scene.entities); return { ...d, treesBurning: ents.filter(e => e.burn && /^tree|pack:bush/.test(e.primitive)).length, vegBurnt: ents.filter(e => e.wreck?.s === 'burnt').length, char: [app.wildfire.charAt(0.3, 1.5), app.wildfire.charAt(0.3, -1), app.wildfire.charAt(-3, -3)] };`);
  out.gmChar = await ev(page, `const app = window.vtt; return [app.wildfire.charAt(0.3, 1.5), app.wildfire.charAt(0.3, -1), app.wildfire.charAt(-3, -3)];`);
  await ev(P.page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(4, 6.5, 13); app.cameras.controls.target.set(-1, 0.5, -3); app.cameras.controls.update(); return 1;`);
  await sleep(800);
  await P.page.screenshot({ path: S('player') });
  out.playerRefused = await ev(P.page, `try { await window.vtt.socket.request('wildfire.ignite', { sceneId: window.vtt.store.viewSceneId, x: 10, z: 10, r: 3 }); return 'ACEITOU'; } catch (e) { return 'recusado: ' + e.message; }`);
  // 2) resultado carbonizado (espera as árvores terminarem)
  await sleep(30000);
  out.after = await state();
  await shot(page, S('carbonizado'), [6, 4.5, 9], [-1, 2, -4], 400);
  await shot(page, S('carbonizado_cima'), [2, 26, 12], [-1, 0, -3], 400);
  // 3) chuva apaga: novo foco na grama longe do queimado, depois chuva forte
  await ev(page, `await window.vtt.wildfire.ignite(-45, 45, 3); return 1;`);
  await sleep(9000);
  out.rainBefore = (await state('{ x: -45, z: 45, r: 25 }')).burning;
  await shot(page, S('antes_da_chuva'), [-37, 8, 57], [-45, 0, 45], 300);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { weather: { ...(st.scene.weather || {}), type: 'rain', intensity: 1 } }); return 1;`);
  await sleep(12000);
  out.rainAfter = (await state('{ x: -45, z: 45, r: 25 }')).burning;
  await shot(page, S('chuva'), [-37, 8, 57], [-45, 0, 45], 300);
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { weather: { ...(st.scene.weather || {}), type: 'none', intensity: 0, wetGround: null } }); return 1;`);
  // 4) propagação desligada pelo mestre: o foco não cresce
  await ev(page, `await window.vtt.socket.request('destr.cfg', { sceneId: window.vtt.store.viewSceneId, changes: { 'fire.spread': false } }); return 1;`);
  await sleep(1500);
  await ev(page, `await window.vtt.wildfire.ignite(45, 45, 1.2); return 1;`);
  await sleep(1500);
  const off0 = await state('{ x: 45, z: 45, r: 12 }');
  await sleep(8000);
  const off1 = await state('{ x: 45, z: 45, r: 12 }');
  out.spreadOff = { first: off0.burnt, later: off1.burnt };
  await shot(page, S('sem_propagacao'), [51, 7, 54], [45, 0, 45], 300);
  await ev(page, `await window.vtt.socket.request('destr.cfg', { sceneId: window.vtt.store.viewSceneId, changes: { 'fire.spread': true } }); return 1;`);
  // 5) apagar tudo e limpar o queimado
  await ev(page, `await window.vtt.wildfire.ignite(0, 55, 2.5); return 1;`);
  await sleep(4000);
  out.beforeExt = (await state('{ x: 0, z: 55, r: 15 }')).burning;
  await ev(page, `await window.vtt.destruction.extinguish('all'); return 1;`);
  await sleep(2500);
  out.afterExt = await state();
  out.clear = await ev(page, `return await window.vtt.wildfire.clear();`);
  await sleep(2500);
  out.afterClear = await state();
  out.playerAfterClear = await ev(P.page, `const app = window.vtt; return { ...app.wildfire.debug(), char: app.wildfire.charAt(0.3, 1.5), vegBurnt: Object.values(app.store.scene.entities).filter(e => e.wreck?.s === 'burnt' || e.charred).length };`);
  await shot(page, S('limpo'), ...cam, 600);
  await P.ctx.close();
  const peak = Math.max(...out.seq.map(s => s.burning));
  const last = out.seq[out.seq.length - 1];
  out.checks = {
    combustivel: out.seq[1].fuel && out.seq[1].fuelCells > 500,
    espalhou_grama: out.seq[2].burnt > out.seq[0].burnt + 20 && peak > 10,
    pegou_arvores: out.seq.some(s => s.treesBurning >= 2) || out.after.vegBurnt >= 2,
    limite: peak <= 2500,
    carbonizou: out.after.vegBurnt >= 1 && out.after.burnt > 50,
    jogadora_ve: out.player.burning > 0 && Math.abs(out.player.char[0] - out.gmChar[0]) < 0.12 && out.player.treesBurning + out.player.vegBurnt > 0,
    jogadora_recusada: /recusado/.test(out.playerRefused),
    chuva_apaga: out.rainBefore > 5 && out.rainAfter <= Math.max(2, out.rainBefore * 0.15),
    sem_propagacao: out.spreadOff.first > 0 && out.spreadOff.later <= out.spreadOff.first + 1,
    apagar_tudo: out.beforeExt > 0 && out.afterExt.burning === 0 && out.afterExt.treesBurning === 0,
    limpar: out.afterClear.burnt === 0 && out.afterClear.vegBurnt === 0 && out.playerAfterClear.char === 0 && out.playerAfterClear.vegBurnt === 0,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 15);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
