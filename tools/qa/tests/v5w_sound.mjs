// Pacote W (V5, pedido 115): sons dos monstros de terror medidos no barramento de efeitos.
//  - as 19 sínteses tocam (RMS); os espaços automáticos do Açougueiro (passos, arrasto, rosnado, grito, respiração);
//  - troca pelo criador: arquivo IMPORTADO (WAV 1 kHz pelo botão 📁 do espaço "Grito") → o ▶ e o grito no mapa tocam 1 kHz;
//  - "outro som do jogo" num espaço; registro do mestre (🔊 Sons: terror.growl → arquivo) vale para a síntese;
//  - monstro grande andando arrasta corrente: pisadas + corrente a cada passada (contagem das sínteses tocadas).
import path from 'node:path';
import { joinGMdnd, ev, look, writeToneWav, METER } from './v5w_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const checks = [];
  const ok = (name, pass, info) => checks.push({ name, pass: !!pass, info });
  await joinGMdnd(page, base);
  await page.mouse.click(700, 450); // gesto do usuário (áudio)
  const st0 = await ev(page, METER);
  ok('áudio rodando', st0 === 'running', st0);
  const measure = (code, ms = 1600) => ev(page, `${code}; return await window.__meter.run(${ms});`, 60000);

  // ---------------------------------------------------------------- 19 sínteses
  const synths = await ev(page, `const { SYNTHS } = await import('/js/horror/spec.js'); return SYNTHS.map(s => s[0]);`);
  const sres = {};
  for (const s of synths) {
    sres[s] = await measure(`window.vtt.horror.playSynth(${JSON.stringify(s)}, { volume: 1 })`, s === 'wail' || s === 'roar' ? 2200 : 1300);
    await page.waitForTimeout(250);
  }
  const quiet = Object.entries(sres).filter(([, r]) => !(r?.rms > 0.004)).map(([k, r]) => [k, r?.rms]);
  ok('as 19 sínteses de terror tocam', synths.length === 19 && !quiet.length, { quiet, sres });

  // ---------------------------------------------------------------- espaços automáticos do Açougueiro
  const slots = {};
  for (const sl of ['passo', 'arrasto', 'rosnado', 'grito', 'respiracao']) {
    slots[sl] = await measure(`const app = window.vtt; const p = app.horror.PRESETS.find(x => x.id === 'acougueiro').design; const { designToRecipe } = await import('/js/horror/spec.js'); const r = designToRecipe(p); app.horror.playSlot({ ...r.horror, height: p.height }, p.sfx, ${JSON.stringify(sl)}, {})`, sl === 'grito' ? 2300 : 1500);
    await page.waitForTimeout(250);
  }
  ok('espaços automáticos tocam (passos, corrente, rosnado, urro, respiração)', Object.values(slots).every(r => r?.rms > 0.004), slots);

  // ---------------------------------------------------------------- criador: importar arquivo no espaço "Grito"
  const wav = writeToneWav(path.join(outDir, 'w_tone1k.wav'), 1000, 1.4);
  await ev(page, `await window.vtt.horror.open({ design: window.vtt.horror.PRESETS.find(x => x.id === 'acougueiro').design }); return true;`);
  await page.waitForSelector('.hx-stage canvas');
  await page.click('.hx .tabs-head button[title="Sons"]');
  await page.waitForTimeout(500);
  const before = await measure(`document.querySelector('.hx [data-test="grito"]').click()`, 2300);
  await page.setInputFiles('.hx input[data-file="grito"]', wav);
  await page.waitForTimeout(2500);
  const src = await ev(page, `return document.querySelector('.hx select[data-slot="grito"]')?.value;`);
  await page.waitForTimeout(800);
  const after = await measure(`document.querySelector('.hx [data-test="grito"]').click()`, 1800);
  await page.screenshot({ path: `${outDir}/w_sounds_tab.png` });
  ok('grito importado pelo criador (📁) troca o som: antes ≠ 1 kHz, depois 1 kHz', /^file:\/assets\//.test(src || '') && Math.abs(after.peakHz - 1000) < 30 && Math.abs(before.peakHz - 1000) > 60 && after.rms > 0.004, { src, before, after });
  // outro som do jogo no espaço "Rosnado"
  await page.selectOption('.hx select[data-slot="rosnado"]', 'game:explosion').catch(() => { });
  const game = await measure(`document.querySelector('.hx [data-test="rosnado"]').click()`, 1500);
  ok('"outro som do jogo" (explosão) num espaço toca', game.rms > 0.004, game);
  // cria no mapa e grita (som do token: arquivo, espacial)
  await page.click('.hx-actions button.primary');
  await page.waitForTimeout(4500);
  const tok = await ev(page, `const l = Object.values(window.vtt.store.scene.entities).filter(e => e.media?.recipe?.horror); const e = l[l.length - 1]; return { id: e.id, pos: e.position, grito: e.horror?.sfx?.grito?.src, rosnado: e.horror?.sfx?.rosnado?.src };`);
  await look(page, tok.pos, { yaw: 0, dist: 4, height: 1.2, wait: 1500 });
  const mapScream = await measure(`await window.vtt.horror.scream(${JSON.stringify(tok.id)})`, 2200);
  ok('monstro no mapa grita com o arquivo importado (1 kHz)', /^file:/.test(tok.grito || '') && Math.abs(mapScream.peakHz - 1000) < 30 && mapScream.rms > 0.002, { tok, mapScream });

  // ---------------------------------------------------------------- registro do mestre (🔊 Sons) vale para as sínteses
  const reg = await ev(page, `const app = window.vtt; const url = ${JSON.stringify(tok.grito)}.slice(5);
    await app.socket.request('sounds.set', { id: 'terror.growl', value: { url, volume: 1, rate: 1 } });
    await new Promise(r => setTimeout(r, 1200)); return url;`);
  const regM = await measure(`window.vtt.horror.playSynth('growl', {})`, 1800);
  await ev(page, `await window.vtt.socket.request('sounds.reset', { ids: ['terror.growl'] }); return true;`);
  ok('🔊 Sons do mestre: terror.growl trocado por arquivo', Math.abs(regM.peakHz - 1000) < 30, { reg, regM });

  // ---------------------------------------------------------------- monstro grande arrastando corrente
  const drag = await ev(page, `const app = window.vtt, st = app.store;
    const d = app.horror.PRESETS.find(x => x.id === 'acougueiro').design;
    const [id] = await app.horror.spawn(d, { position: [10, 0, 10], select: false });
    await new Promise(r => setTimeout(r, 2500));
    const spawnDiag = { isH: app.horror.isHorror(st.scene.entities[id]), hasMedia: !!st.scene.entities[id]?.media?.recipe?.horror, hx: !!app.scenes.view(id)?._hx, viewKeys: Object.keys(app.scenes.view(id) || {}).filter(k => /hx|horror|addon|tick/i.test(k)) };
    const keys = []; const orig = app.audio.playRendered.bind(app.audio);
    app.audio.playRendered = (k, ...a) => { keys.push(k); return orig(k, ...a); };
    const tl = []; const t0 = performance.now();
    window.__hxProbeView = app.scenes.view(id); const hxTrace = [];
    for (let i = 1; i <= 16; i++) { await st.updateEntity(id, { position: [10, 0, 10 + i * 0.4], facing: Math.PI / 2 }); await new Promise(r => setTimeout(r, 250)); const vv = app.scenes.view(id); hxTrace.push([i, !!vv?._hx, vv === window.__hxProbeView, app.horror.isHorror(st.scene.entities[id]), !!st.scene.entities[id]?.media?.recipe?.horror]); }
    spawnDiag.hxTrace = hxTrace;
    const moving = keys.slice(); keys.length = 0;
    await new Promise(r => setTimeout(r, 2500));
    const still = keys.slice();
    app.audio.playRendered = orig;
    const count = (l, k) => l.filter(x => x === 'terror:' + k).length;
    const vw = app.scenes.view(id); const uniq = l => l.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
    return { id, stomp: count(moving, 'stomp'), chain: count(moving, 'chain'), stillSteps: count(still, 'stomp') + count(still, 'chain'), anim: vw?.custom?.controller?.curAnim,
      diag: { spawnDiag, keysMoving: uniq(moving), keysStill: uniq(still), listener: app.audio?._listenerPos, cam: app.engine.camera.position.toArray().map(v => +v.toFixed(2)), disp: vw?.displayPos ? [vw.displayPos.x, vw.displayPos.z].map(v => +v.toFixed(2)) : null, speed: vw?._hx ? +vw._hx.speed.toFixed(3) : null, hxLast: vw?._hx?.last ? [vw._hx.last.x, vw._hx.last.z].map(v => +v.toFixed(2)) : null, hasHx: !!vw?._hx, audioState: app.audio?.ctx?.state, gateStomp: app.audio?.sfxHook ? app.audio.sfxHook('terror', 'stomp', { position: [10, 0.3, 14], volume: 1 }) : 'nohook', ctxOk: !!app.audio?.ctx, moveLog: st.__dbg || null } };`, 90000);
  await look(page, [10, 0, 16.4], { yaw: 30, dist: 6, height: 1.6, wait: 1500 });
  await page.screenshot({ path: `${outDir}/w_chain_drag.png` });
  ok('Açougueiro andando: pisadas e corrente a cada passada; parado não', drag.stomp >= 3 && drag.chain >= 3 && drag.stillSteps === 0, drag);

  const pageErrors = msgs.filter(m => m.startsWith('[pageerror]'));
  ok('sem erro de página', !pageErrors.length, pageErrors.slice(0, 5));
  return { pass: checks.every(c => c.pass), checks };
};
