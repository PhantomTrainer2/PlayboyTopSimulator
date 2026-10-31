// Pacote H (V5) — os outros ganchos do registro de sons, medidos no próprio mestre (AnalyserNode):
// passos por piso, tiro de pistola, golpe de espada, motor de veículo (tom acompanhando a rotação), buzina,
// porta de carro, celular, água, item, ação, sangue, fogo em loop, "outro som do jogo" (porta → notificação,
// habilidade → sininhos das classes), tom de som sintetizado sem arquivo, mudo, e "Original" na prévia.
import { mainEval, joinAsGM } from '../lib.mjs';

function wav(freq, dur = 0.8, sr = 22050, amp = 0.7) {
  const n = Math.round(dur * sr), buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  const fade = Math.round(sr * 0.01);
  for (let i = 0; i < n; i++) {
    const e = dur < 1.5 ? Math.min(1, i / fade, (n - i) / fade) : 1;
    buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / sr) * amp * e * 32767), 44 + i * 2);
  }
  return buf;
}

const METER = `
window.__meter = (bus, ms, targets, trigger) => new Promise(res => {
  const a = window.vtt.audio, ctx = a.ctx;
  const an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0;
  a.buses[bus].connect(an);
  const f = new Float32Array(an.frequencyBinCount), td = new Float32Array(an.fftSize), acc = new Float64Array(an.frequencyBinCount);
  let frames = 0, peak = 0; const t0 = performance.now();
  if (trigger) setTimeout(() => { try { trigger(); } catch (e) { console.error('[qa] gatilho', e); } }, 120);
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

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  const roomId = await joinAsGM(page, base);
  await mainEval(page, `await window.vtt.audio.unlock(); ${METER} return true;`);
  const session = (await mainEval(page, `return window.vtt.session;`)).r;
  const T = { passo: 1800, pistola: 2600, espada: 3100, motor: 500, buzina: 1300, portaCarro: 2200, celular: 1700, agua: 900, item: 1100, acao: 750, sangue: 600, fogo: 2400, raio: 3300 };
  const urls = {};
  for (const [k, hz] of Object.entries(T)) {
    const r = await fetch(`${base}/api/rooms/${roomId}/assets?name=x_${k}.wav&folder=QA`, { method: 'POST', headers: { 'x-session': session }, body: wav(hz, k === 'motor' || k === 'fogo' ? 2 : 0.8) });
    urls[k] = (await r.json()).url;
  }
  const set = (changes) => mainEval(page, `return await window.vtt.socket.request('sounds.set', { changes: ${JSON.stringify(changes)} }).then(() => 'ok', e => e.message);`);
  out.set = (await set({
    'passos.stone': { url: urls.passo }, 'arma.pistol': { url: urls.pistola }, 'arma.sword': { url: urls.espada },
    'veiculo.motor.car4': { url: urls.motor }, 'veiculo.buzina.car': { url: urls.buzina }, 'veiculo.door-open': { url: urls.portaCarro },
    'comms.ring': { url: urls.celular }, 'agua.splash': { url: urls.agua }, 'item.gulp': { url: urls.item }, 'acao.punch': { url: urls.acao },
    'sangue.respingo': { url: urls.sangue }, 'fogo.crepitar': { url: urls.fogo },
    'porta.wood.abrir': { synth: 'notify' }, 'classe.barbaro.furia': { synth: 'chime' },
    'objeto.alavanca': { rate: 2 }, 'mesa.ping': { mute: true },
  })).r;
  await page.waitForTimeout(2500);
  const M = (bus, ms, targets, trig) => mainEval(page, `return await window.__meter(${JSON.stringify(bus)}, ${ms}, ${JSON.stringify(targets)}, () => { const app = window.vtt; ${trig} });`, ms + 20000);
  const L = `const L = app.audio._listenerPos;`;
  const r = {};
  r.passo = (await M('effects', 1200, [T.passo], `${L} import('/js/actions/footsteps.js').then(m => m.playLayerAt(app, [L[0] + 0.5, L[1], L[2]], 'stone', 1.5));`)).r;
  r.pistola = (await M('effects', 1200, [T.pistola], `${L} app.gunSounds.play('pistol', [L[0] + 1, L[1], L[2]], { volume: 1 });`)).r;
  r.espada = (await M('effects', 1200, [T.espada], `import('/js/engine/weapons.js').then(m => m.playWeaponSound(app, 'sword', null, 1));`)).r;
  r.buzina = (await M('effects', 1200, [T.buzina], `${L} app.vehicles.manager.audio.horn('qa', L, 'car', true); setTimeout(() => app.vehicles.manager.audio.horn('qa', null, null, false), 600);`)).r;
  r.portaCarro = (await M('effects', 1200, [T.portaCarro], `${L} app.vehicles.manager.audio.clip('door-open', L);`)).r;
  r.celular = (await M('effects', 1200, [T.celular], `import('/js/comms/sounds.js').then(m => m.ringOnce(app));`)).r;
  r.agua = (await M('effects', 1200, [T.agua], `import('/js/water/sounds.js').then(m => m.playWaterSound(app, 'splash', null, 1));`)).r;
  r.item = (await M('effects', 1200, [T.item], `import('/js/items/sounds.js').then(m => m.playItemSound(app, 'gulp', { volume: 1 }));`)).r;
  r.acao = (await M('effects', 1200, [T.acao], `import('/js/actions/util.js').then(m => m.synth(app, 'punch', null, 1));`)).r;
  r.sangue = (await M('effects', 1200, [T.sangue], `import('/js/destruction/sounds.js').then(m => m.playSplat(app, null));`)).r;
  r.fogo = (await M('fire', 2000, [T.fogo], `${L} import('/js/destruction/sounds.js').then(m => { const fs = new m.FireSounds(app, 1); const f = [{ id: 'qa', pos: [L[0] + 1, L[1] - 1, L[2]], size: 2 }]; fs.sync(f); setTimeout(() => fs.sync(f), 300); setTimeout(() => fs.sync(f), 600); setTimeout(() => fs.clear(), 1900); });`)).r;
  // motor: voz do arquivo; marcha lenta = tom do arquivo (500 Hz), giro 2× → 500·2^0,8 ≈ 870 Hz
  r.motorIdle = (await M('effects', 900, [T.motor], `const ctx = app.audio.ctx, g = ctx.createGain(); g.connect(app.audio.buses.effects); const P = { idle: 820 }; const v = app.audio.sfxEngineVoice(ctx, g, 'car4'); window.__v = v; v.set(820, 0.5); v.fadeIn();`)).r;
  r.motorAlto = (await M('effects', 900, [871], `window.__v.set(1640, 0.8, app.audio.ctx.currentTime, 1, 0.02); setTimeout(() => window.__v.dispose(), 500);`)).r;
  // "outro som do jogo": porta de madeira → notificação (660 + 990 Hz); Fúria → sininhos (1320 Hz…)
  await page.waitForTimeout(800);
  r.portaNotify = (await M('effects', 1200, [660, 990], `import('/js/build/sounds.js').then(m => m.playG(app, 'door-wood-open', {}));`)).r;
  r.furiaChime = (await M('effects', 2000, [1320], `app.classes.preview('barbaro--furia');`)).r;
  // tom 2× de um som sintetizado sem arquivo (alavanca): só confere que toca (renderizado)
  r.alavanca2x = (await M('effects', 1500, [], `app.audio.playOneShot('lever', { volume: 1 });`)).r;
  r.pingMudo = (await M('effects', 1000, [], `app.audio.playOneShot('ping', { volume: 1 });`)).r;
  r.pingOriginal = (await M('effects', 1200, [880], `app.sfx.preview('mesa.ping', true);`)).r;
  r.passoOriginal = (await M('effects', 1400, [T.passo], `app.sfx.preview('passos.stone', true);`)).r;
  out.r = r;
  out.cleanup = (await mainEval(page, `return await window.vtt.socket.request('sounds.reset', {}).then(r => Object.keys(r.sounds).length);`)).r;

  const hit = (m, hz, th = 0.25) => !!m && (m.band?.[hz] ?? 0) > th;
  out.checks = {
    // passos variam o tom ±6% a cada passo (de propósito): confere o pico perto do tom do arquivo
    passo: !!r.passo && Math.abs(r.passo.hz - T.passo) < 180 && r.passo.rms > 1e-3, pistola: hit(r.pistola, T.pistola), espada: hit(r.espada, T.espada), buzina: hit(r.buzina, T.buzina),
    portaCarro: hit(r.portaCarro, T.portaCarro), celular: hit(r.celular, T.celular), agua: hit(r.agua, T.agua), item: hit(r.item, T.item),
    acao: hit(r.acao, T.acao), sangue: hit(r.sangue, T.sangue), fogo: hit(r.fogo, T.fogo),
    motor: hit(r.motorIdle, T.motor, 0.5) && hit(r.motorAlto, 871, 0.3),
    portaNotify: (r.portaNotify?.band?.[660] ?? 0) + (r.portaNotify?.band?.[990] ?? 0) > 0.3,
    furiaChime: hit(r.furiaChime, 1320, 0.1),
    alavanca2x: (r.alavanca2x?.rms ?? 0) > 0.001,
    mudo: (r.pingMudo?.rms ?? 1) < 1e-4,
    original: hit(r.pingOriginal, 880, 0.1) && Math.abs((r.passoOriginal?.hz ?? 0) - T.passo) > 180 && (r.passoOriginal?.rms ?? 0) > 1e-4,
    cleanup: out.cleanup === 0,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 25);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
