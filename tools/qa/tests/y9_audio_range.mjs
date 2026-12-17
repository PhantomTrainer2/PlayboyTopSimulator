// V9 (A, 1.5c) — fogo e ar-condicionado com áudio LOCAL: alcance curto, silêncio fora dele, poucas vozes, soma limitada.
// Mede o RMS REAL no barramento (AnalyserNode: 'fire' para o crepitar, 'effects' para o ar-condicionado) com o ouvinte congelado em
// (0, 1,6, 0) e o ouvido em (0,0,0), a 2, 8, 15, 25 e 60 m, com 1 e com 30 fogos/aparelhos (30 = anel de raio d). Conta as vozes ativas.
// Uso: cd tools/qa && node run.mjs http://localhost:3400 tests/y9_audio_range.mjs out/y9audio
//   OLD=1 → serve destruction/sounds.js e temperature/ui.js do último commit (mostra o defeito); sem OLD → versão nova.
import { joinGMsys, T2, ev } from './x5_d2_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

const DISTS = [2, 8, 15, 25, 60];

export default async ({ page, base, msgs, outDir }) => {
  const OLD = process.env.OLD === '1';
  const out = { variant: OLD ? 'ANTIGO (HEAD)' : 'NOVO' };
  if (OLD) out.swapped = await routeSwap(page, {}, ['destruction/sounds.js', 'temperature/ui.js']);
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2);
  await page.mouse.click(640, 360).catch(() => {});
  out.audio = await ev(page, `
    const app = window.vtt, a = app.audio;
    await a.unlock(); await a.resumeNow?.();
    for (let i = 0; i < 20 && a.ctx?.state !== 'running'; i++) await new Promise(r => setTimeout(r, 200));
    // congela ouvinte, ouvido e foco da câmera: o teste os conduz
    a.setListener = () => {}; a.setEar = () => {};
    a._listenerPos = [0, 1.6, 0]; a._earPos = [0, 0, 0]; a._applyListener(true);
    app.cameras.target.set(0, 0, 0);
    // medidor RMS nos barramentos
    window.__rms = (bus, ms = 1800) => new Promise(res => {
      const an = a.ctx.createAnalyser(); an.fftSize = 2048; a.buses[bus].connect(an);
      const td = new Float32Array(an.fftSize); let s = 0, n = 0;
      const iv = setInterval(() => { an.getFloatTimeDomainData(td); for (let i = 0; i < td.length; i++) s += td[i] * td[i]; n += td.length; }, 60);
      setTimeout(() => { clearInterval(iv); try { a.buses[bus].disconnect(an); } catch {} res(Math.sqrt(s / Math.max(1, n))); }, ms);
    });
    return { state: a.ctx?.state, sampleRate: a.ctx?.sampleRate };`, 60000);
  const KIND = {
    fire: n => `{ kind: 'prop', primitive: 'pack:campfire', interact: { type: 'fire', state: 'on', cook: true } }`,
    ac: n => `{ kind: 'prop', primitive: 'pack:ac-split', interact: { type: 'climate', device: 'ac', state: 'on', mode: 'cool', set: 22, remote: false } }`,
  };
  const measure = async (kind, d, n, listener = null) => ev(page, `
    const app = window.vtt, st = app.store, a = app.audio;
    const old = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'prop').map(e => e.id);
    if (old.length) await st.deleteEntities(old);
    ${listener ? `a._listenerPos = ${JSON.stringify(listener)}; a._applyListener(true);` : `a._listenerPos = [0, 1.6, 0]; a._applyListener(true);`}
    const proto = ${KIND[kind]()};
    const list = [];
    for (let i = 0; i < ${n}; i++) {
      const ang = ${n} === 1 ? 0 : (i / ${n}) * Math.PI * 2;
      list.push({ ...proto, name: '${kind}' + i, position: [Math.cos(ang) * ${d}, 0, Math.sin(ang) * ${d}] });
    }
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 3500));            // ganhos assentam (0,4 s) e os laços de 0,25/0,5 s rodam
    const bus = '${kind === 'fire' ? 'fire' : 'effects'}';
    const rms = await window.__rms(bus, 1800);
    let voices = 0;
    if ('${kind}' === 'fire') {
      voices = (app.fires?.sounds?.slots?.size || 0) + (app.destruction?._fire?.sounds?.slots?.size || 0);
    } else {
      for (const k of a._spots.keys()) if (String(k).startsWith('tmploop-')) voices++;
    }
    return { rms: +rms.toFixed(5), db: +(20 * Math.log10(Math.max(1e-6, rms))).toFixed(1), voices };`, 90000);

  out.fire = {}; out.ac = {};
  for (const kind of ['fire', 'ac']) {
    for (const n of [1, 30]) {
      const row = {};
      for (const d of DISTS) row[d + 'm'] = await measure(kind, d, n);
      out[kind][n === 1 ? 'um' : 'trinta'] = row;
    }
  }
  // modo tático: câmera ALTA (ouvinte a 13 m de altura, 12 m de recuo) mas o ouvido no foco: o fogo a 8 m do foco precisa continuar audível
  out.tactical = {
    fire8: await measure('fire', 8, 1, [0, 13, 12]),
    fire25: await measure('fire', 25, 1, [0, 13, 12]),
  };
  await ev(page, `const st = window.vtt.store; const ids = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'prop').map(e => e.id); if (ids.length) await st.deleteEntities(ids); return 1;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  const q = x => x.rms < 1e-4;       // silêncio (≈ −80 dBFS)
  const f = out.fire, c = out.ac;
  out.checks = {
    fogoSilencioFora: q(f.um['25m']) && q(f.um['60m']) && q(f.trinta['25m']) && q(f.trinta['60m']),
    fogoAudivelPerto: f.um['2m'].rms > 1e-3 && f.um['8m'].rms > 5e-4,
    fogoVozes: f.trinta['2m'].voices <= 4 && f.trinta['8m'].voices <= 4,
    fogoSomaLimitada: f.trinta['8m'].rms <= 2.2 * Math.max(f.um['8m'].rms, 1e-6),
    acSilencioFora: q(c.um['15m']) && q(c.um['25m']) && q(c.um['60m']) && q(c.trinta['15m']) && q(c.trinta['25m']) && q(c.trinta['60m']),
    acAudivelPerto: c.um['2m'].rms > 5e-4,
    acVozes: c.trinta['2m'].voices <= 4 && c.trinta['8m'].voices <= 4,
    taticoAudivel: out.tactical.fire8.rms > 2e-4 && q(out.tactical.fire25),
  };
  out.pass = Object.values(out.checks).every(Boolean) && out.errors.length === 0;
  return out;
};
