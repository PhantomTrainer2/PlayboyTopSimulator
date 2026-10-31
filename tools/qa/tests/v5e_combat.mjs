// V5 pacote E — pedido 14: animação "INÍCIO DE COMBATE" + sons (sintetizados ou importados), música de combate,
// "VITÓRIA!" automática quando os hostis caem, "FIM DO COMBATE" quando o mestre encerra, opção sem som.
// Sincronizado: a jogadora vê/ouve o mesmo que o mestre.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

// espião instalado nas duas páginas: letreiros mostrados e sons tocados
const SPY = `
  const app = window.vtt; window.__cc = { banners: [], synth: 0, files: [] };
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('cc-cine')) window.__cc.banners.push([...n.classList].filter(c => c.startsWith('cc-')).join(' ') + ' | ' + n.querySelector('.cc-main').textContent + ' | ' + (n.querySelector('.cc-sub')?.textContent || '')); }).observe(document.body, { childList: true });
  const o = app.audio.oneShotOutput.bind(app.audio); app.audio.oneShotOutput = (...a) => { window.__cc.synth++; return o(...a); };
  const lb = app.audio._loadBuffer.bind(app.audio); app.audio._loadBuffer = url => { window.__cc.files.push(url); return lb(url); };
  return app.audio.ctx?.state || 'sem ctx';`;
const READ = `const r = window.__cc; const out = { banners: r.banners.slice(), synth: r.synth, files: r.files.slice() }; r.banners.length = 0; r.synth = 0; r.files.length = 0; return out;`;

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir; const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid], disposition: 'friendly' }), createEntity('token', { name: 'Goblin A', position: [3, 0, 1], disposition: 'hostile' }), createEntity('token', { name: 'Goblin B', position: [4, 0, -1], disposition: 'hostile' })]);
    // seção de configuração na aba ⚔️
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Combate'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 300));
    const sec = document.querySelector('.cc-settings'); if (sec) sec.open = true;
    return { ids: r.ids, section: !!sec };`)).r;
  out.audioGM = (await mainEval(page, SPY)).r;
  out.audioP = (await mainEval(P.page, SPY)).r;
  // 1) início com tambores, tema carmesim e texto próprio
  await mainEval(page, `const app = window.vtt; await app.combat.setSettings({ cine: { ...app.combatCine.config(), theme: 'crimson', startText: 'BATALHA!', startSound: 'drums' } }); await app.combat.addTokens(${JSON.stringify(out.setup.ids)}); await app.combat.start(true); return 1;`);
  await P.page.waitForTimeout(1300);
  await P.page.screenshot({ path: `${outDir}/v5e-combat-start-player.png` });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/v5e-combat-start-gm.png` });
  await page.waitForTimeout(2500);
  out.start = { gm: (await mainEval(page, READ)).r, p: (await mainEval(P.page, READ)).r };
  // 2) o mestre encerra sem vitória → "FIM DO COMBATE"
  await mainEval(page, `await window.vtt.combat.end(); return 1;`);
  await page.waitForTimeout(1500);
  out.end = { gm: (await mainEval(page, READ)).r, p: (await mainEval(P.page, READ)).r };
  // 3) importa um áudio pelo botão 📁 (arquivo gerado aqui) como som do início e outro como música de combate
  out.upload = (await mainEval(page, `
    const app = window.vtt;
    const wav = (sec, f) => { const sr = 22050, n = sr * sec, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / sr * f * 6.283) * 8000, true); return b; };
    const send = async (label, name, sec, f) => {
      const row = [...document.querySelectorAll('.cc-settings .cc-filerow')].find(r => r.textContent.includes(label));
      const inp = row.querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([wav(sec, f)], name, { type: 'audio/wav' })); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
      for (let i = 0; i < 40 && !JSON.stringify(app.combatCine.config()).includes(name); i++) await new Promise(r => setTimeout(r, 150));
    };
    await send('Arquivo do início', 'grito-de-guerra.wav', 2, 440);
    await new Promise(r => setTimeout(r, 400));
    await send('Música durante o combate', 'tema-de-batalha.wav', 4, 330);
    const k = app.combatCine.config();
    return { startSound: k.startSound, startName: k.startName, musicName: k.musicName, folder: app.store.state.assets.filter(a => a.folder === 'Combate').map(a => a.name) };`, 30000)).r;
  // trilha principal antes do combate (para ver se volta depois)
  await mainEval(page, `await window.vtt.socket.request('audio.update', { changes: { bgm: { url: window.vtt.combatCine.config().startUrl, name: 'Taverna', playing: true, startedAt: Date.now(), offset: 0, volume: 0.5, loop: true } } }); return 1;`);
  await mainEval(page, `const app = window.vtt; await app.combat.addTokens(${JSON.stringify(out.setup.ids)}); await app.combat.start(true); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await page.waitForTimeout(800);
  out.music = (await mainEval(P.page, `const a = window.vtt.store.state.audio; return { bgm: a.bgm?.name, combat: !!a.bgm?.combat, prev: a.combatPrev?.name };`)).r;
  out.start2 = { gm: (await mainEval(page, READ)).r, p: (await mainEval(P.page, READ)).r };
  // 4) derrota os dois goblins → vitória automática (host do mestre), música volta
  await mainEval(page, `const app = window.vtt; const c = app.store.state.combat; for (const cb of c.combatants.filter(x => x.name.startsWith('Goblin'))) await app.combat.patchCombatant(cb.id, { defeated: true }); return 1;`);
  await P.page.waitForTimeout(1300);
  await P.page.screenshot({ path: `${outDir}/v5e-combat-victory-player.png` });
  await page.waitForTimeout(2500);
  out.victory = { gm: (await mainEval(page, READ)).r, p: (await mainEval(P.page, READ)).r, victoryAt: (await mainEval(page, 'return !!window.vtt.store.state.combat.victoryAt;')).r, bgm: (await mainEval(P.page, `const a = window.vtt.store.state.audio; return { bgm: a.bgm?.name, combat: !!a.bgm?.combat, prev: a.combatPrev || null };`)).r };
  // encerrar depois da vitória: sem letreiro repetido
  await mainEval(page, `await window.vtt.combat.end(); return 1;`);
  await page.waitForTimeout(1200);
  out.endAfterVictory = { p: (await mainEval(P.page, READ)).r };
  // 5) sem som: início e fim silenciosos (o letreiro continua)
  await mainEval(page, `const app = window.vtt; await app.combat.setSettings({ cine: { ...app.combatCine.config(), startSound: 'none', endSound: 'none', musicUrl: '' } }); await app.combat.addTokens(${JSON.stringify(out.setup.ids)}); await app.combat.start(true); await new Promise(r => setTimeout(r, 800)); await app.combat.end(); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.silent = { p: (await mainEval(P.page, READ)).r };
  // jogadora não altera a configuração (servidor)
  out.playerCfg = (await mainEval(P.page, `try { await window.vtt.socket.request('combat.update', { changes: { 'settings.cine.startText': 'HACK' } }); return 'OK'; } catch (e) { return 'ERRO ' + e.message; }`)).r;
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  const has = (r, s) => r.banners.some(b => b.includes(s));
  out.checks = {
    secao: out.setup.section,
    inicio_sincronizado: has(out.start.gm, 'BATALHA!') && has(out.start.p, 'BATALHA!') && has(out.start.p, 'cc-crimson') && out.start.p.synth > 0,
    fim_pelo_mestre: has(out.end.p, 'FIM DO COMBATE') && out.end.p.synth > 0,
    importou: out.upload.startSound === 'file' && out.upload.startName === 'grito-de-guerra.wav' && out.upload.musicName === 'tema-de-batalha.wav' && out.upload.folder.length >= 2,
    arquivo_tocou: out.start2.p.files.some(u => /grito/.test(u)) || out.start2.p.files.length > 0,
    musica_de_combate: out.music.bgm === 'tema-de-batalha.wav' && out.music.combat && out.music.prev === 'Taverna',
    vitoria: out.victory.victoryAt && has(out.victory.p, 'VITÓRIA!') && has(out.victory.gm, 'VITÓRIA!') && out.victory.bgm.bgm === 'Taverna' && !out.victory.bgm.combat,
    sem_repetir: out.endAfterVictory.p.banners.length === 0,
    sem_som: out.silent.p.banners.length === 2 && out.silent.p.synth === 0 && out.silent.p.files.length === 0,
    jogadora_nao_configura: String(out.playerCfg).startsWith('ERRO'),
    sem_erros: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
