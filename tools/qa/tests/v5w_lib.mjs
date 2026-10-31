// Pacote W (V5, pedido 115): ajudantes dos testes dos monstros de terror.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
export { mainEval, joinAsPlayer } from '../lib.mjs';

/** Mesa D&D 5e (para conferir a ficha de monstro) e entra como mestre. */
export async function joinGMdnd(page, base, name = 'Mestre W') {
  const r = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Teste W', gmPassword: 'gm123', system: 'dnd5e' }) });
  const { id } = await r.json();
  await page.goto(base + '/?room=' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 15000 });
  await page.fill('.join-form input[type=text]', name);
  await page.check('.join-form input[type=checkbox]');
  await page.fill('.join-form input[type=password]:visible', 'gm123');
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
  return id;
}
export const ev = (page, code, t = 60000) => mainEval(page, code, t).then(r => (r.ok ? r.r : { error: r.e }));

/** Câmera orbital olhando para um ponto (yaw em graus, 0 = +Z). */
export function look(page, T, { yaw = 0, dist = 6, height = 1.4, wait = 1500, ty = 1.0 } = {}) {
  return ev(page, `
    const app = window.vtt, T = ${JSON.stringify(T)};
    app.cameras.setMode('orbit'); app.cameras.flight = null; app.cameras.rail = null;
    const a = ${yaw} * Math.PI / 180;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + ${ty}, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

/** WAV de tom puro (mono 16 bits) — para trocar um som do monstro por um arquivo importado. */
export function writeToneWav(file, freq = 1000, secs = 1.2, sr = 44100) {
  const n = Math.floor(secs * sr);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const env = Math.min(1, i / 2000, (n - i) / 2000); buf.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / sr) * 0.7 * env * 32767), 44 + i * 2); }
  writeFileSync(file, buf);
  return file;
}

/** Medidor no barramento de efeitos: window.__meter.run(ms) → { rms, peakHz } (maior RMS e frequência dominante). */
export const METER = `
  const app = window.vtt; app.audio.unlock?.();
  await new Promise(r => setTimeout(r, 300));
  const ctx = app.audio.ctx;
  if (!window.__meter) {
    const an = ctx.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0;
    app.audio.buses.effects.connect(an);
    const td = new Float32Array(an.fftSize), fd = new Float32Array(an.frequencyBinCount);
    window.__meter = { an, run: async ms => {
      let rms = 0, peakHz = 0, peakDb = -Infinity; const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        an.getFloatTimeDomainData(td); let s = 0; for (const v of td) s += v * v; const r = Math.sqrt(s / td.length);
        if (r > rms) { rms = r; an.getFloatFrequencyData(fd); let bi = 0; for (let i = 3; i < fd.length; i++) if (fd[i] > fd[bi]) bi = i; peakHz = bi * ctx.sampleRate / an.fftSize; peakDb = fd[bi]; }
        await new Promise(r => setTimeout(r, 40));
      }
      return { rms: +rms.toFixed(4), peakHz: Math.round(peakHz), peakDb: +peakDb.toFixed(1) };
    } };
  }
  return ctx.state;
`;
