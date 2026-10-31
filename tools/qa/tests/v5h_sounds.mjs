// Pacote H (V5, pedidos 2 e 42): sons editáveis pelo mestre.
// Mestre troca por arquivos de teste (WAV de tom puro gerados aqui) os sons de porta, gerador (partida e
// motor em loop), chuva, trovão, raio e de uma habilidade de classe (Fúria do bárbaro); a jogadora mede no
// barramento certo (AnalyserNode) que ouve o tom novo; "voltar ao original" restaura; tom/velocidade dobra a
// frequência; jogadora tentando gravar pelo console → servidor recusa. Prints do painel e da aba de classes.
import { writeFileSync } from 'node:fs';
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

/** WAV mono 16 bits de um tom puro (loop sem emenda: ciclos inteiros). */
function wav(freq, dur = 0.8, sr = 22050, amp = 0.7) {
  const n = Math.round(dur * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  const fade = Math.round(sr * 0.01);
  for (let i = 0; i < n; i++) {
    const e = dur < 1.5 ? Math.min(1, i / fade, (n - i) / fade) : 1; // one-shot com fade; loop sem
    buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / sr) * amp * e * 32767), 44 + i * 2);
  }
  return buf;
}

// medidor no barramento: frequência dominante e fração da energia perto do tom esperado
const METER = `
window.__meter = (bus, ms, targets, trigger) => new Promise(res => {
  const a = window.vtt.audio, ctx = a.ctx;
  const an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0;
  a.buses[bus].connect(an);
  const f = new Float32Array(an.frequencyBinCount), td = new Float32Array(an.fftSize), acc = new Float64Array(an.frequencyBinCount);
  let frames = 0, peak = 0; const t0 = performance.now();
  if (trigger) setTimeout(trigger, 150);
  const iv = setInterval(() => {
    an.getFloatTimeDomainData(td); let s = 0; for (let i = 0; i < td.length; i++) s += td[i] * td[i];
    const rms = Math.sqrt(s / td.length); peak = Math.max(peak, rms);
    if (rms > 2e-5) { an.getFloatFrequencyData(f); for (let i = 0; i < f.length; i++) acc[i] += Math.pow(10, f[i] / 10); frames++; }
    if (performance.now() - t0 < ms) return;
    clearInterval(iv); try { a.buses[bus].disconnect(an); } catch {}
    const binHz = ctx.sampleRate / an.fftSize;
    let bi = 1, tot = 0; const near = {};
    for (const t of targets) near[t] = 0;
    for (let i = 1; i < acc.length; i++) { tot += acc[i]; if (acc[i] > acc[bi]) bi = i; for (const t of targets) if (Math.abs(i * binHz - t) < 40) near[t] += acc[i]; }
    const band = {}; for (const t of targets) band[t] = tot ? +(near[t] / tot).toFixed(3) : 0;
    res({ hz: Math.round(bi * binHz), band, rms: +peak.toFixed(5), frames });
  }, 20);
});`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const files = { porta: wav(1000), ligar: wav(1200, 1.2), motor: wav(300, 2), chuva: wav(2000, 2), trovao: wav(1500, 1.2), raio: wav(2500, 0.5), furia: wav(3600, 1.2), botao: wav(850) };
  for (const [k, b] of Object.entries(files)) writeFileSync(`${outDir}/h_${k}.wav`, b);

  const roomId = await joinAsGM(page, base);
  out.roomId = roomId;
  out.gmInit = (await mainEval(page, `
    const app = window.vtt; await app.audio.unlock();
    return { sfx: !!app.sfx, defs: app.sfx?.defs.length, hooks: [...app.audio._sfxKeys.values()].reduce((s, m) => s + m.size, 0), state: app.audio.ctx?.state };`)).r;

  // envia os WAVs como assets da mesa (mesmo caminho do botão "Importar")
  const session = (await mainEval(page, `return window.vtt.session;`)).r;
  const up = async (k) => {
    const r = await fetch(`${base}/api/rooms/${roomId}/assets?name=h_${k}.wav&folder=${encodeURIComponent('Sons da mesa')}`, { method: 'POST', headers: { 'x-session': session }, body: files[k] });
    return (await r.json()).url;
  };
  const urls = {};
  for (const k of Object.keys(files)) if (k !== 'botao') urls[k] = await up(k);
  out.urls = Object.keys(urls).length;

  // ---- interface do mestre: aba 🔊 Sons, categoria Portas, editor e importação pelo botão de verdade
  await page.evaluate(() => [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Sons' || /🔊/.test(b.textContent))?.click());
  await page.waitForTimeout(500);
  out.panel = (await mainEval(page, `
    const det = [...document.querySelectorAll('.sfx-cat')]; const portas = det.find(d => /Portas/.test(d.textContent));
    portas.open = true; await new Promise(r => setTimeout(r, 200));
    const row = [...portas.querySelectorAll('.sfx-row')].find(r => r.dataset.sfxRow === 'porta.metal.abrir');
    row?.querySelectorAll('button')[1]?.click(); await new Promise(r => setTimeout(r, 200));
    return { cats: det.length, rows: portas.querySelectorAll('.sfx-row').length, editor: !!document.querySelector('.sfx-panel .sfx-ed') };`)).r;
  // botão "📁 Importar arquivo…" → seletor de arquivo do navegador
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.evaluate(() => [...document.querySelectorAll('.sfx-panel .sfx-ed button')].find(b => /Importar/.test(b.textContent))?.click()),
  ]);
  await chooser.setFiles(`${outDir}/h_botao.wav`);
  await page.waitForTimeout(2500);
  out.uiImport = (await mainEval(page, `const r = window.vtt.store.state.sounds['porta.metal.abrir']; return r ? { url: r.url, name: r.name } : null;`)).r;
  await page.screenshot({ path: `${outDir}/h_panel.png` });

  // ---- jogadora entra; tudo o que vai tocar fica perto do ouvido dela
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pg = P.page;
  await mainEval(pg, `await window.vtt.audio.unlock(); ${METER} return true;`);
  const L = (await mainEval(pg, `const a = window.vtt.audio; return { pos: a._listenerPos, st: a.ctx.state, n: Object.keys(window.vtt.store.state.sounds || {}).length };`)).r;
  out.playerAudio = L;
  const lx = L.pos[0], lz = L.pos[2];

  // cria porta e quadro de luz (sem cilindros: liga direto) ao lado da jogadora
  out.made = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const door = createEntity('door', { name: 'Porta QA', a: [${lx} - 0.6, ${lz} + 1.5], b: [${lx} + 0.6, ${lz} + 1.5], doorType: 'wood', state: 'closed' });
    const brk = createEntity('prop', { name: 'Quadro QA', primitive: 'box', position: [${lx} + 1.5, 0, ${lz}], interact: { type: 'breaker', state: 'off', fuses: 0, circuits: {} } });
    await st.createEntities([door, brk]);
    await new Promise(r => setTimeout(r, 800));
    const all = Object.values(st.scene.entities);
    window.__qa = { door: all.find(e => e.name === 'Porta QA')?.id, brk: all.find(e => e.name === 'Quadro QA')?.id };
    return window.__qa;`)).r;
  await page.waitForTimeout(2500);

  const gm = (code) => mainEval(page, code);
  const setSnd = (id, value) => gm(`return await window.vtt.socket.request('sounds.set', { id: ${JSON.stringify(id)}, value: ${JSON.stringify(value)} }).then(() => 'ok', e => e.message);`);
  const meter = (bus, ms, ...targets) => mainEval(pg, `return await window.__meter(${JSON.stringify(bus)}, ${ms}, ${JSON.stringify(targets)});`, ms + 20000);
  const door = (state) => gm(`await window.vtt.socket.request('entity.update', { sceneId: window.vtt.store.viewSceneId, id: window.__qa.door, changes: { state: ${JSON.stringify(state)} } }); return true;`);
  const brk = (state) => gm(`await window.vtt.socket.request('entity.update', { sceneId: window.vtt.store.viewSceneId, id: window.__qa.brk, changes: { 'interact.state': ${JSON.stringify(state)} } }); return true;`);
  const cast = () => gm(`const app = window.vtt; const c = [${lx}, 0, ${lz} + 2]; const P2 = app.classes.params((await import('/js/classes/catalog.js')).abilityByKey('barbaro--furia'));
    app.playFx({ type: 'class.fx', anim: P2.anim, shape: P2.shape, ab: 'barbaro--furia', caster: null, from: c, h: 1.7, targets: [], assign: [0], point: c, dir: [1, 0], dest: null, points: [], seed: 3, P: P2 }); return true;`);
  const weather = (type) => gm(`await window.vtt.socket.request('scene.update', { id: window.vtt.store.viewSceneId, changes: { 'weather.type': ${JSON.stringify(type)}, 'weather.intensity': 1 } }); return true;`);
  // o relâmpago é local (cada cliente sorteia o seu): disparado dentro do próprio medidor
  const thunderMeter = (ms, ...targets) => mainEval(pg, `return await window.__meter('effects', ${ms}, ${JSON.stringify(targets)}, () => window.vtt.engine.emit('lightning', { near: true, delay: 0 }));`, ms + 20000);

  // ---------- 1) ORIGINAL (antes de trocar): referência
  const before = {};
  { const m = meter('effects', 1600, 1000); await pg.waitForTimeout(200); await door('open'); before.porta = (await m).r; }
  { const m = meter('effects', 2200, 3600); await pg.waitForTimeout(200); await cast(); before.furia = (await m).r; }
  await door('closed'); await page.waitForTimeout(800);

  // ---------- 2) mestre troca os sons
  out.set = {
    porta: (await setSnd('porta.wood.abrir', { url: urls.porta, name: 'porta QA' })).r,
    ligar: (await setSnd('gerador.ligar', { url: urls.ligar, name: 'ligar QA' })).r,
    motor: (await setSnd('gerador.motor', { url: urls.motor, name: 'motor QA' })).r,
    chuva: (await setSnd('clima.chuva', { url: urls.chuva, name: 'chuva QA' })).r,
    trovao: (await setSnd('clima.trovao', { url: urls.trovao, name: 'trovão QA' })).r,
    raio: (await setSnd('clima.raio', { url: urls.raio, name: 'raio QA' })).r,
    furia: (await setSnd('classe.barbaro.furia', { url: urls.furia, name: 'fúria QA' })).r,
  };
  await pg.waitForTimeout(2500); // jogadora recebe e decodifica os arquivos
  out.playerSees = (await mainEval(pg, `const a = window.vtt.audio; return { n: a._sfx.size, bufs: a._sfxBufs.size, ids: [...a._sfx.keys()] };`)).r;

  const after = {};
  { const m = meter('effects', 1600, 1000); await pg.waitForTimeout(200); await door('open'); after.porta = (await m).r; }
  { const m = meter('effects', 1800, 1200); await pg.waitForTimeout(200); await brk('on'); after.ligar = (await m).r; }
  await pg.waitForTimeout(2600);
  after.motor = (await meter('effects', 1500, 300)).r;
  { const m = meter('effects', 2200, 3600); await pg.waitForTimeout(200); await cast(); after.furia = (await m).r; }
  await weather('rain'); await pg.waitForTimeout(2500);
  after.chuva = (await meter('ambience', 1500, 2000)).r;
  await weather('none'); await pg.waitForTimeout(1500);
  after.trovao = (await thunderMeter(1500, 1500, 2500)).r;
  // tom/velocidade 2× na porta: 1000 Hz → ~2000 Hz
  await door('closed'); await setSnd('porta.wood.abrir', { url: urls.porta, name: 'porta QA', rate: 2 }); await pg.waitForTimeout(800);
  { const m = meter('effects', 1400, 2000); await pg.waitForTimeout(200); await door('open'); after.portaTom2 = (await m).r; }
  // volume 0 = mudo
  await door('closed'); await setSnd('porta.wood.abrir', { url: urls.porta, mute: true }); await pg.waitForTimeout(800);
  { const m = meter('effects', 1400, 1000); await pg.waitForTimeout(200); await door('open'); after.portaMuda = (await m).r; }
  await page.screenshot({ path: `${outDir}/h_gm_after.png` });

  // ---------- 3) jogadora tenta gravar pelo console → servidor recusa
  out.playerRefused = (await mainEval(pg, `
    const s = window.vtt.socket; const r = [];
    for (const m of [['sounds.set', { id: 'porta.wood.abrir', value: { volume: 2 } }], ['sounds.set', { changes: { 'clima.chuva': null } }], ['sounds.reset', {}]])
      r.push(await s.request(m[0], m[1]).then(() => 'ACEITO', e => e.message));
    return r;`)).r;
  out.badUrl = (await setSnd('porta.wood.fechar', { url: 'https://exemplo.com/x.mp3' })).r;

  // ---------- 4) voltar ao original
  out.resetOne = (await gm(`return await window.vtt.socket.request('sounds.set', { id: 'gerador.motor', value: null }).then(() => 'ok', e => e.message);`)).r;
  out.resetAll = (await gm(`return await window.vtt.socket.request('sounds.reset', {}).then(r => Object.keys(r.sounds).length, e => e.message);`)).r;
  await pg.waitForTimeout(1500);
  const reset = {};
  reset.n = (await mainEval(pg, `return window.vtt.audio._sfx.size;`)).r;
  await door('closed'); await pg.waitForTimeout(900);
  { const m = meter('effects', 1600, 1000); await pg.waitForTimeout(200); await door('open'); reset.porta = (await m).r; }
  reset.motor = (await meter('effects', 1500, 300)).r;
  { const m = meter('effects', 2200, 3600); await pg.waitForTimeout(200); await cast(); reset.furia = (await m).r; }
  reset.trovao = (await thunderMeter(1500, 1500, 2500)).r;

  // ---------- 5) menu do botão direito na porta: "🔊 Sons deste objeto…"
  out.ctxMenu = (await mainEval(page, `
    const app = window.vtt; const e = app.store.entity(window.__qa.door);
    const items = app.contextMenuProviders.map(f => { try { return f({ entity: e }); } catch { return null; } }).flat().filter(Boolean);
    const it = items.find(i => /Sons deste objeto/.test(i.label || ''));
    it?.action(); await new Promise(r => setTimeout(r, 400));
    return { found: !!it, eds: document.querySelectorAll('.sfx-win .sfx-ed').length };`)).r;
  await page.screenshot({ path: `${outDir}/h_door.png` });
  await mainEval(page, `document.querySelectorAll('.window .win-close, .window [title=Fechar]').forEach(b => b.click()); return true;`);

  // ---------- 6) aba de classes (mestre): botões 🔊 e editor da habilidade
  out.classUI = (await mainEval(page, `
    const app = window.vtt;
    [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Classes' || /🎭/.test(b.textContent))?.click();
    await new Promise(r => setTimeout(r, 500));
    const btns = [...document.querySelectorAll('.cls-tree button')].filter(b => b.textContent.includes('🔊'));
    // abre D&D → Bárbaro para o print mostrar os botões 🔊 de cada habilidade
    const dets = [...document.querySelectorAll('.cls-tree details')];
    if (dets[0]) dets[0].open = true;
    const barb = dets.find(d => /Bárbaro/.test(d.querySelector('summary')?.textContent || '')); if (barb) barb.open = true;
    app.sfx.openAbility('barbaro--furia');
    await new Promise(r => setTimeout(r, 300));
    return { soundButtons: btns.length, win: !!document.querySelector('.sfx-win .sfx-ed') };`)).r;
  await page.screenshot({ path: `${outDir}/h_classes.png` });
  await P.page.screenshot({ path: `${outDir}/h_player.png` });
  await P.ctx.close();

  out.before = before; out.after = after; out.reset = reset;
  // ouviu o tom: energia relevante perto da frequência do arquivo (≥ 25%) e o pico do espectro nela
  const hit = (m, hz) => !!m && (m.band?.[hz] ?? 0) > 0.25 && Math.abs(m.hz - hz) < 40;
  const miss = (m, hz) => !m || (m.band?.[hz] ?? 0) < 0.1;
  out.checks = {
    ui: out.panel?.editor && !!out.uiImport?.url,
    porta: miss(before.porta, 1000) && hit(after.porta, 1000) && miss(reset.porta, 1000),
    ligar: hit(after.ligar, 1200),
    motor: hit(after.motor, 300) && miss(reset.motor, 300),
    chuva: hit(after.chuva, 2000),
    trovao: (after.trovao?.band?.[1500] ?? 0) + (after.trovao?.band?.[2500] ?? 0) > 0.5 && (after.trovao?.band?.[1500] ?? 0) > 0.1 && (after.trovao?.band?.[2500] ?? 0) > 0.05 && miss(reset.trovao, 1500) && miss(reset.trovao, 2500),
    furia: miss(before.furia, 3600) && hit(after.furia, 3600) && miss(reset.furia, 3600),
    tom: hit(after.portaTom2, 2000),
    mudo: miss(after.portaMuda, 1000),
    recusa: Array.isArray(out.playerRefused) && out.playerRefused.every(x => x !== 'ACEITO') && out.badUrl !== 'ok',
    classUI: out.classUI?.soundButtons > 100 && out.classUI?.win,
    ctxMenu: out.ctxMenu?.found && out.ctxMenu?.eds === 4,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
