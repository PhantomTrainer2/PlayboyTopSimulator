// Síntese dos sons dos veículos (WebAudio puro, sem AudioWorklet: funciona também fora de HTTPS).
//
// Motor = modelo fonte-filtro:
//  • fonte: um OscillatorNode com uma PeriodicWave que é UM ciclo completo do motor (720° no 4 tempos)
//    com um pulso de combustão por cilindro — cada cilindro com amplitude e momento levemente
//    diferentes (é isso que dá o "ronco" irregular: V8 borbulha, 3 cilindros "trepida", V2 faz "potato");
//  • ruído de combustão modulado no ritmo das explosões (outro oscilador com o envelope dos pulsos);
//  • banco FIXO de ressonadores (escapamento, carroceria, admissão): os formantes não sobem com a
//    rotação, como num motor de verdade — só a frequência das explosões sobe;
//  • carga (acelerador) abre o filtro e aumenta o ruído; aliviando, o som fica abafado e borbulhante;
//  • turbo/câmbio: assobio proporcional à rotação; batida do diesel: ruído agudo e seco em cada pulso.
// Partida (motor de arranque girando, compressões, "pega" com subida de giro) e desligamento
// (giro caindo e tremida final) são agendados no próprio grafo. Tudo recebe (ctx, destino), então
// funciona com AudioContext ou OfflineAudioContext (análise do áudio renderizado nos testes).

const TAU = Math.PI * 2;
const CACHE = new WeakMap();
const store = ctx => { let m = CACHE.get(ctx); if (!m) CACHE.set(ctx, m = new Map()); return m; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ perfis de motor
// cyl: nº de pulsos por ciclo · fire: posição de cada pulso no ciclo (0..1) · amp/tim: variação por
// cilindro · w: largura do pulso (fração do intervalo entre explosões) · idle/red: rotação de marcha
// lenta e de corte · res: ressonadores [freq, Q, ganho] · two: 2 tempos (ciclo = 1 volta)
export const ENGINES = {
  car4: { norm: 0.5, label: '4 cilindros (gasolina)', cyl: 4, fire: [0, 0.25, 0.5, 0.75], amp: [1, 0.93, 1.05, 0.97], tim: [0, 0.006, -0.004, 0.003], w: 0.14,
    idle: 820, red: 6600, res: [[92, 2.2, 1], [210, 2.4, 0.55], [480, 2.2, 0.32], [1350, 2, 0.16], [3100, 2.5, 0.05]], low: 0.9, noise: 0.28, knock: 0, whine: { k: 11, g: 0.012 }, gain: 0.85, jitter: 6 },
  car3: { norm: 0.52, label: '3 cilindros', cyl: 3, fire: [0, 1 / 3, 2 / 3], amp: [1, 0.88, 1.08], tim: [0, 0.012, -0.008], w: 0.12,
    idle: 860, red: 6300, res: [[88, 2.4, 1], [260, 2.4, 0.6], [560, 2, 0.32], [1500, 2, 0.15]], low: 1, noise: 0.3, knock: 0, whine: { k: 9, g: 0.01 }, gain: 0.85, jitter: 9 },
  v6: { norm: 0.45, label: 'V6', cyl: 6, fire: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6], amp: [1, 0.94, 1.04, 0.97, 1.02, 0.95], tim: [0, 0.008, -0.004, 0.006, -0.007, 0.003], w: 0.15,
    idle: 720, red: 6400, res: [[80, 2.2, 1], [190, 2.2, 0.6], [420, 2, 0.35], [1100, 2, 0.15], [2600, 2.5, 0.05]], low: 1, noise: 0.25, knock: 0, whine: { k: 13, g: 0.012 }, gain: 0.9, jitter: 5 },
  v8: { norm: 0.38, label: 'V8 (ronco grave)', cyl: 8, fire: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875], amp: [1.12, 0.84, 1.06, 0.9, 1.15, 0.82, 1.02, 0.94], tim: [0, 0.022, -0.014, 0.028, -0.02, 0.012, -0.018, 0.024], w: 0.16,
    idle: 680, red: 6800, res: [[68, 2, 1], [150, 2.4, 0.7], [330, 2, 0.4], [900, 2, 0.18], [2300, 2.5, 0.05]], low: 1.2, noise: 0.3, knock: 0, whine: { k: 10, g: 0.008 }, gain: 1, jitter: 7 },
  sport: { norm: 0.42, label: 'Esportivo (giro alto)', cyl: 8, fire: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875], amp: [1, 0.95, 1.04, 0.97, 1.02, 0.96, 1.03, 0.98], tim: [0, 0.006, -0.004, 0.005, -0.006, 0.004, -0.003, 0.005], w: 0.12,
    idle: 980, red: 8200, res: [[110, 2.2, 1], [290, 2.6, 0.65], [640, 2.4, 0.45], [1700, 2.2, 0.22], [3600, 2.5, 0.07]], low: 0.8, noise: 0.32, knock: 0, whine: { k: 16, g: 0.018 }, gain: 1, crackle: 0.6, jitter: 4 },
  diesel4: { norm: 0.42, label: 'Diesel 4 cilindros', cyl: 4, fire: [0, 0.25, 0.5, 0.75], amp: [1, 0.95, 1.03, 0.98], tim: [0, 0.005, -0.004, 0.004], w: 0.11,
    idle: 760, red: 4300, res: [[78, 2.2, 1], [200, 2.4, 0.5], [520, 2, 0.3], [1400, 2, 0.14]], low: 1, noise: 0.3, knock: 0.55, whine: { k: 30, g: 0.02, turbo: true }, gain: 0.9, jitter: 5 },
  diesel6: { norm: 0.3, label: 'Diesel 6 cilindros (caminhão)', cyl: 6, fire: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6], amp: [1, 0.96, 1.03, 0.97, 1.02, 0.98], tim: [0, 0.005, -0.004, 0.004, -0.005, 0.003], w: 0.12,
    idle: 620, red: 2500, res: [[58, 2, 1], [125, 2.4, 0.7], [300, 2, 0.4], [820, 2, 0.2], [2100, 2.5, 0.06]], low: 1.3, noise: 0.32, knock: 0.75, whine: { k: 46, g: 0.03, turbo: true }, gain: 1.1, jitter: 5 },
  twin: { norm: 0.62, label: 'Moto V2', cyl: 2, fire: [0, 0.4375], amp: [1.05, 0.95], tim: [0, 0.006], w: 0.08,
    idle: 1050, red: 8800, res: [[120, 2.6, 1], [360, 2.6, 0.55], [820, 2.4, 0.35], [2300, 2.2, 0.15]], low: 0.8, noise: 0.36, knock: 0, whine: { k: 8, g: 0.008 }, gain: 0.9, crackle: 0.4, jitter: 10 },
  prop: { norm: 0.45, label: 'Avião (motor + hélice)', cyl: 4, fire: [0, 0.25, 0.5, 0.75], amp: [1, 0.96, 1.03, 0.97], tim: [0, 0.004, -0.004, 0.003], w: 0.13,
    idle: 700, red: 2700, res: [[96, 2, 1], [230, 2.2, 0.6], [600, 2, 0.4], [1600, 2, 0.2]], low: 1, noise: 0.45, knock: 0, whine: { k: 1, g: 0 }, gain: 1, blades: 2, jitter: 5 },
  outboard: { norm: 0.6, label: 'Motor de popa', cyl: 3, two: true, fire: [0, 1 / 3, 2 / 3], amp: [1, 0.94, 1.05], tim: [0, 0.006, -0.005], w: 0.13,
    idle: 900, red: 5800, res: [[140, 2.4, 1], [420, 2.4, 0.6], [1050, 2.2, 0.35], [2600, 2.2, 0.12]], low: 0.8, noise: 0.45, knock: 0, whine: { k: 6, g: 0.01 }, gain: 0.85, water: true, jitter: 8 },
  rotor: { norm: 0.42, label: 'Rotor de helicóptero', cyl: 2, two: true, fire: [0, 0.5], amp: [1, 0.97], tim: [0, 0.003], w: 0.2,
    idle: 260, red: 400, res: [[55, 1.6, 1], [130, 1.8, 0.7], [340, 1.6, 0.4], [1100, 1.4, 0.18]], low: 1.4, noise: 0.8, knock: 0, whine: { k: 330, g: 0.025, turbine: true }, gain: 1.2, jitter: 2 },
};

// ------------------------------------------------------------------ utilidades
export function noiseBuffer(ctx, kind = 'white') {
  const m = store(ctx), key = 'noise:' + kind;
  if (m.has(key)) return m.get(key);
  const n = Math.floor(ctx.sampleRate * 2.5);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let s = 12345, b0 = 0, b1 = 0, b2 = 0, last = 0;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  for (let i = 0; i < n; i++) {
    const w = rnd();
    if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
    else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else d[i] = w * 0.6;
  }
  // emenda suave do laço
  const f = Math.min(2000, n >> 4);
  for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
  m.set(key, b);
  return b;
}
function noiseSrc(ctx, kind = 'white', offset = 0) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx, kind);
  s.loop = true;
  s._offset = offset;
  return s;
}
/** PeriodicWave a partir de UM período amostrado: fn(θ ∈ [0,1)) → amostra. */
function waveFromCycle(ctx, key, fn, K = 160, M = 2048) {
  const m = store(ctx);
  if (m.has(key)) return m.get(key);
  const x = new Float32Array(M);
  let mean = 0;
  for (let j = 0; j < M; j++) { x[j] = fn(j / M); mean += x[j] / M; }
  const re = new Float32Array(K + 1), im = new Float32Array(K + 1);
  for (let k = 1; k <= K; k++) {
    let a = 0, b = 0;
    const w = TAU * k / M;
    for (let j = 0; j < M; j++) { const v = x[j] - mean; a += v * Math.cos(w * j); b += v * Math.sin(w * j); }
    re[k] = (2 / M) * a; im[k] = (2 / M) * b;
  }
  const wave = ctx.createPeriodicWave(re, im, { disableNormalization: false });
  m.set(key, wave);
  return wave;
}
/** Pulso assimétrico (subida rápida, queda exponencial) com x em "intervalos entre explosões". */
const pulse = (x, w) => (x <= 0 ? 0 : (x / w) * Math.exp(1 - x / w));
/** Forma de UM ciclo do motor (um pulso por cilindro, com variações). */
function engineCycle(P, sharp = 1) {
  const n = P.cyl;
  return th => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      let x = (th - P.fire[i] - (P.tim?.[i] || 0)) % 1;
      if (x < 0) x += 1;
      v += (P.amp?.[i] ?? 1) * pulse(x * n, P.w * sharp);
    }
    return v;
  };
}
function softClip(ctx, k = 2.5) {
  const m = store(ctx), key = 'clip' + k;
  let curve = m.get(key);
  if (!curve) {
    curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k); }
    m.set(key, curve);
  }
  const ws = ctx.createWaveShaper();
  ws.curve = curve;
  ws.oversample = '2x';
  return ws;
}
const biq = (ctx, type, f, Q = 1, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; if (g) b.gain.value = g; return b; };
const gainNode = (ctx, v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const setT = (p, v, t, tc) => { try { p.setTargetAtTime(v, t, tc); } catch { p.value = v; } };

// ------------------------------------------------------------------ voz do motor
/**
 * Cria a voz contínua de um motor ligada a `dest`. Retorna {
 *   set(rpm, load, t, k?) — rotação REAL (rpm), carga 0..1, tempo e fator Doppler;
 *   start(t) / starter(t) → duração da partida / shutdown(t) → duração / dispose(t) }.
 */
export function createEngineVoice(ctx, dest, profileId = 'car4') {
  const P = ENGINES[profileId] || ENGINES.car4;
  const nodes = [];
  const out = gainNode(ctx, 0);
  out.connect(dest);
  const comb = gainNode(ctx, 1);               // "combustão ligada" (partida/desligamento)
  const master = gainNode(ctx, 0.0001);
  master.connect(out);
  comb.connect(master);

  // fonte: ciclo do motor
  const osc = ctx.createOscillator();
  osc.setPeriodicWave(waveFromCycle(ctx, 'eng:' + profileId, engineCycle(P)));
  // corpo grave (baixas frequências direto)
  const lowLp = biq(ctx, 'lowpass', 140, 0.7);
  const lowG = gainNode(ctx, 0.5 * (P.low ?? 1));
  osc.connect(lowLp); lowLp.connect(lowG); lowG.connect(comb);
  // banco de ressonadores fixos
  const bank = gainNode(ctx, 1);
  for (const [f, Q, g] of P.res) {
    const b = biq(ctx, 'bandpass', f, Q);
    const bg = gainNode(ctx, g * 2.2);
    osc.connect(b); b.connect(bg); bg.connect(bank);
  }
  const tone = biq(ctx, 'lowpass', 1800, 0.6);     // brilho pela carga
  bank.connect(tone); tone.connect(comb);

  // ruído de combustão no ritmo das explosões
  const am = ctx.createOscillator();
  am.setPeriodicWave(waveFromCycle(ctx, 'am:' + profileId, engineCycle(P, 1.6)));
  const nz = noiseSrc(ctx, 'white');
  const nBp = biq(ctx, 'bandpass', P.two ? 1600 : 1100, 0.6);
  const nVca = gainNode(ctx, 0);
  const amDepth = gainNode(ctx, 0);
  am.connect(amDepth); amDepth.connect(nVca.gain);
  const nGain = gainNode(ctx, P.noise);
  nz.connect(nBp); nBp.connect(nVca); nVca.connect(nGain); nGain.connect(tone);
  // batida do diesel (estalo seco agudo por explosão)
  let knock = null;
  if (P.knock) {
    const kn = noiseSrc(ctx, 'white', 1.91);
    const hp = biq(ctx, 'highpass', 2200, 0.8), pk = biq(ctx, 'peaking', 3400, 1.5, 5);
    const vca = gainNode(ctx, 0);
    const kam = ctx.createOscillator();
    kam.setPeriodicWave(waveFromCycle(ctx, 'knock:' + profileId, engineCycle(P, 0.45)));
    const depth = gainNode(ctx, P.knock * 0.5);
    kam.connect(depth); depth.connect(vca.gain);
    const kg = gainNode(ctx, P.knock * 0.12);
    kn.connect(hp); hp.connect(pk); pk.connect(vca); vca.connect(kg); kg.connect(comb);
    knock = { kam, kg };
    nodes.push(kn, kam);
  }
  // assobio (turbo, câmbio, turbina)
  const wh = ctx.createOscillator();
  wh.type = P.whine?.turbine ? 'sawtooth' : 'sine';
  const whLp = biq(ctx, P.whine?.turbine ? 'bandpass' : 'lowpass', P.whine?.turbine ? 2400 : 6000, P.whine?.turbine ? 2 : 0.7);
  const whG = gainNode(ctx, 0);
  wh.connect(whLp); whLp.connect(whG); whG.connect(master); // o turbo assobia mesmo cortando a combustão
  // hélice (avião): pulsos das pás
  let blade = null;
  if (P.blades) {
    const bo = ctx.createOscillator();
    bo.type = 'sawtooth';
    const bl = biq(ctx, 'lowpass', 700, 0.8);
    const bgain = gainNode(ctx, 0.25);
    bo.connect(bl); bl.connect(bgain); bgain.connect(tone);
    blade = { bo, bl };
    nodes.push(bo);
  }
  // água (barco)
  let water = null;
  if (P.water) {
    const wn = noiseSrc(ctx, 'pink');
    const wl = biq(ctx, 'lowpass', 900, 0.5);
    const wg = gainNode(ctx, 0);
    wn.connect(wl); wl.connect(wg); wg.connect(out);
    water = { wg, wl };
    nodes.push(wn);
  }
  // tremida irregular da marcha lenta (desafinação lenta e aleatória, igual nos dois osciladores)
  const jit = noiseSrc(ctx, 'white', 0.73);
  const jLp = biq(ctx, 'lowpass', 4, 0.5);
  const jG = gainNode(ctx, (P.jitter || 5) * 9);
  jit.connect(jLp); jLp.connect(jG); jG.connect(osc.detune); jG.connect(am.detune);
  // combustão irregular ciclo a ciclo (aspereza): ruído lento somado ao ganho da combustão
  const rough = noiseSrc(ctx, 'white', 1.37);
  const rLp = biq(ctx, 'lowpass', 22, 0.6);
  const rG = gainNode(ctx, 0.22 * (P.rough ?? 1));
  rough.connect(rLp); rLp.connect(rG); rG.connect(comb.gain);
  nodes.push(rough);
  if (knock) jG.connect(knock.kam.detune);

  // motor de arranque (só durante a partida)
  const stG = gainNode(ctx, 0);
  const stM = ctx.createOscillator(); stM.type = 'sawtooth'; stM.frequency.value = 52;
  const stW = ctx.createOscillator(); stW.type = 'triangle'; stW.frequency.value = 780;
  const stBp = biq(ctx, 'bandpass', 950, 0.9);
  const stWg = gainNode(ctx, 0.35);
  const stPuls = gainNode(ctx, 0.55);          // compressões puxando o motor de arranque
  const stLfo = ctx.createOscillator(); stLfo.type = 'sine'; stLfo.frequency.value = 7;
  const stLd = gainNode(ctx, 0.45);
  stLfo.connect(stLd); stLd.connect(stPuls.gain);
  stM.connect(stBp); stBp.connect(stPuls); stW.connect(stWg); stWg.connect(stPuls); stPuls.connect(stG); stG.connect(out);

  nodes.push(osc, am, nz, wh, jit, stM, stW, stLfo);
  for (const n of nodes) { try { if (n.buffer) n.start(ctx.currentTime, n._offset || 0); else n.start(ctx.currentTime); } catch { } }

  const two = P.two ? 60 : 120;
  const v = {
    profile: P, id: profileId, out, master,
    rpm: P.idle, load: 0,
    /** rpm real, carga 0..1, tempo; k = fator Doppler (1 = parado). */
    set(rpm, load, t = ctx.currentTime, k = 1, tc = 0.05) {
      rpm = Math.max(0, rpm); load = clamp(load, 0, 1);
      v.rpm = rpm; v.load = load;
      const f = Math.max(0.5, rpm / two) * k;
      setT(osc.frequency, f, t, tc); setT(am.frequency, f, t, tc);
      if (knock) setT(knock.kam.frequency, f, t, tc);
      const r = clamp((rpm - P.idle * 0.5) / (P.red - P.idle * 0.5), 0, 1.1);
      // volume: marcha lenta baixa, carga e giro sobem; aliviando a carga, cai
      const g = (0.3 + 0.36 * r + 0.36 * load * (0.5 + r)) * P.gain * (P.norm ?? 0.5);
      setT(master.gain, g, t, 0.06);
      setT(tone.frequency, (650 + 2600 * load + 2200 * r) * (k > 0 ? 1 : 1), t, 0.06);
      setT(amDepth.gain, 0.6 + 0.6 * load, t, 0.06);
      setT(nGain.gain, P.noise * (0.45 + 0.9 * load + 0.4 * r), t, 0.06);
      setT(lowG.gain, 0.5 * (P.low ?? 1) * (0.7 + 0.6 * load), t, 0.08);
      if (knock) setT(knock.kg.gain, P.knock * 0.12 * (1.05 - 0.4 * r + 0.25 * load), t, 0.08);
      const wk = P.whine?.k || 10, wg = P.whine?.g || 0;
      setT(wh.frequency, Math.max(20, rpm / 60 * wk) * k, t, P.whine?.turbo ? 0.35 : 0.05);
      setT(whG.gain, wg * (P.whine?.turbo ? r * r * (0.3 + load) * 1.6 : P.whine?.turbine ? 0.6 + 0.4 * r : r * (0.4 + load)), t, P.whine?.turbo ? 0.4 : 0.1);
      if (blade) { setT(blade.bo.frequency, Math.max(1, rpm / 60 * P.blades) * k, t, tc); setT(blade.bl.frequency, 300 + 900 * r, t, 0.1); }
      return v;
    },
    /** Som da água/vento conforme a velocidade (barco). */
    setSpeed(speed, t = ctx.currentTime) {
      if (water) { setT(water.wg.gain, clamp(Math.abs(speed) / 18, 0, 1) * 0.5, t, 0.2); setT(water.wl.frequency, 500 + Math.abs(speed) * 60, t, 0.2); }
    },
    fadeIn(t = ctx.currentTime, d = 0.15) { setT(out.gain, 1, t, d / 3); return v; },
    /** Partida: arranque gira (0,6–1,3 s), o motor "pega", sobe o giro e assenta na marcha lenta. */
    starter(t = ctx.currentTime, crank = 0.75 + Math.random() * 0.45) {
      setT(out.gain, 1, t, 0.01);
      comb.gain.cancelScheduledValues(t); comb.gain.setValueAtTime(0, t);
      stG.gain.cancelScheduledValues(t);
      stG.gain.setValueAtTime(0, t); stG.gain.linearRampToValueAtTime(0.55, t + 0.06);
      stG.gain.setValueAtTime(0.55, t + crank - 0.05); stG.gain.linearRampToValueAtTime(0, t + crank + 0.12);
      stM.frequency.setValueAtTime(38, t); stM.frequency.linearRampToValueAtTime(58, t + crank);
      stW.frequency.setValueAtTime(560, t); stW.frequency.linearRampToValueAtTime(860, t + crank);
      stLfo.frequency.setValueAtTime(5.5 * P.cyl / 4, t); stLfo.frequency.linearRampToValueAtTime(8 * P.cyl / 4, t + crank);
      // durante o arranque, o motor gira devagar e sem explosões; depois pega
      const crankRpm = P.idle * 0.28;
      v.set(crankRpm, 0, t, 1, 0.02);
      comb.gain.setValueAtTime(0, t + crank - 0.08);
      comb.gain.linearRampToValueAtTime(1, t + crank + 0.04);
      const flare = Math.min(P.red * 0.5, P.idle * 1.9);
      v.set(flare, 0.55, t + crank, 1, 0.07);
      v.set(P.idle * 1.15, 0.12, t + crank + 0.45, 1, 0.25);
      v.set(P.idle, 0, t + crank + 1.1, 1, 0.3);
      return crank + 1.6;
    },
    /** Desliga: giro cai, explosões falham, tremida final. */
    shutdown(t = ctx.currentTime) {
      const d = 0.75;
      v.set(P.idle * 0.92, 0, t, 1, 0.05);
      v.set(P.idle * 0.35, 0, t + 0.12, 1, 0.22);
      comb.gain.cancelScheduledValues(t);
      comb.gain.setValueAtTime(1, t);
      comb.gain.linearRampToValueAtTime(0.85, t + 0.25);
      comb.gain.linearRampToValueAtTime(0.35, t + d - 0.2);
      comb.gain.linearRampToValueAtTime(0.6, t + d - 0.12); // tranco final
      comb.gain.linearRampToValueAtTime(0, t + d);
      setT(whG.gain, 0, t, 0.3);
      setT(out.gain, 0, t + d + 0.05, 0.08);
      return d + 0.3;
    },
    dispose(t = ctx.currentTime, fade = 0.12) {
      setT(out.gain, 0, t, fade / 3);
      const end = t + fade + 0.05;
      for (const n of nodes) { try { n.stop(end); } catch { } }
      setTimeout(() => { try { out.disconnect(); } catch { } }, Math.max(50, (end - ctx.currentTime) * 1000 + 80));
    },
  };
  return v;
}

// ------------------------------------------------------------------ zumbido psíquico (elefante que flutua)
export function createDroneVoice(ctx, dest) {
  const out = gainNode(ctx, 0); out.connect(dest);
  const nodes = [];
  const mix = gainNode(ctx, 0.5);
  const lp = biq(ctx, 'lowpass', 1400, 0.7);
  mix.connect(lp); lp.connect(out);
  const base = [55, 110.4, 164.6, 221.2, 331];
  const oscs = base.map((f, i) => {
    const o = ctx.createOscillator(); o.type = i === 0 ? 'sine' : 'triangle'; o.frequency.value = f;
    const g = gainNode(ctx, [0.5, 0.28, 0.16, 0.1, 0.05][i]);
    const vib = ctx.createOscillator(); vib.frequency.value = 0.18 + i * 0.07; const vd = gainNode(ctx, 3 + i * 2);
    vib.connect(vd); vd.connect(o.detune);
    o.connect(g); g.connect(mix); nodes.push(o, vib);
    return o;
  });
  const sh = noiseSrc(ctx, 'pink'); const shBp = biq(ctx, 'bandpass', 2600, 3); const shG = gainNode(ctx, 0.06);
  const trem = ctx.createOscillator(); trem.frequency.value = 5.3; const tD = gainNode(ctx, 0.04); trem.connect(tD); tD.connect(shG.gain);
  sh.connect(shBp); shBp.connect(shG); shG.connect(out); nodes.push(sh, trem);
  for (const n of nodes) n.start();
  return {
    set(intensity, speed, t = ctx.currentTime) {
      setT(out.gain, 0.25 + 0.35 * intensity, t, 0.2);
      setT(lp.frequency, 900 + Math.abs(speed) * 120, t, 0.2);
      oscs.forEach((o, i) => setT(o.frequency, base[i] * (1 + Math.min(0.15, Math.abs(speed) * 0.01)), t, 0.3));
    },
    dispose(t = ctx.currentTime) { setT(out.gain, 0, t, 0.08); for (const n of nodes) { try { n.stop(t + 0.4); } catch { } } setTimeout(() => { try { out.disconnect(); } catch { } }, 600); },
  };
}

// ------------------------------------------------------------------ rolamento (skate) e pneu cantando
export function createRollVoice(ctx, dest, kind = 'skate') {
  const out = gainNode(ctx, 0); out.connect(dest);
  const n = noiseSrc(ctx, kind === 'skate' ? 'white' : 'pink');
  const bp = biq(ctx, 'bandpass', kind === 'skate' ? 900 : 1300, kind === 'skate' ? 0.7 : 3.5);
  const pk = biq(ctx, 'peaking', kind === 'skate' ? 2300 : 2600, 2, kind === 'skate' ? 6 : 9);
  n.connect(bp); bp.connect(pk); pk.connect(out); n.start();
  // pneu cantando: dois tons instáveis por cima do ruído
  let tones = null;
  if (kind === 'skid') {
    tones = [1150, 1730].map(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const ob = biq(ctx, 'bandpass', f, 6); const og = gainNode(ctx, 0.12); const w = noiseSrc(ctx, 'white'); const wl = biq(ctx, 'lowpass', 18, 0.5); const wg = gainNode(ctx, f * 0.03); w.connect(wl); wl.connect(wg); wg.connect(o.frequency); o.connect(ob); ob.connect(og); og.connect(out); o.start(); w.start(); return { o, w }; });
  }
  return {
    set(amount, t = ctx.currentTime, k = 1) {
      setT(out.gain, clamp(amount, 0, 1) * (kind === 'skate' ? 0.55 : 0.5), t, 0.05);
      if (kind === 'skate') setT(bp.frequency, (500 + amount * 900) * k, t, 0.1);
    },
    dispose(t = ctx.currentTime) {
      setT(out.gain, 0, t, 0.05);
      try { n.stop(t + 0.3); } catch { }
      for (const x of tones || []) { try { x.o.stop(t + 0.3); x.w.stop(t + 0.3); } catch { } }
      setTimeout(() => { try { out.disconnect(); } catch { } }, 500);
    },
  };
}

// ------------------------------------------------------------------ buzinas
export const HORNS = {
  car: { label: 'Carro (dupla, padrão)', type: 'disc', f: [415, 520] },
  'car-hi': { label: 'Carro esportivo (aguda)', type: 'disc', f: [500, 630] },
  'car-lo': { label: 'Carro grande (grave)', type: 'disc', f: [345, 435] },
  compact: { label: 'Compacto (fina)', type: 'disc', f: [480], thin: true },
  moto: { label: 'Moto', type: 'disc', f: [440], thin: true, moto: true },
  truck: { label: 'Caminhão (elétrica, grave)', type: 'disc', f: [290, 365] },
  air: { label: 'Buzina a ar (caminhão)', type: 'air', f: [233, 277, 349] },
  train: { label: 'Apito de trem (5 tons)', type: 'air', f: [262, 311, 370, 440, 523], soft: true },
  ship: { label: 'Apito de navio', type: 'ship', f: [86, 129] },
  'ship-small': { label: 'Buzina náutica (lancha)', type: 'ship', f: [175, 262] },
  bell: { label: 'Campainha de bicicleta', type: 'bell' },
  ahooga: { label: 'Klaxon antigo (a-uu-ga)', type: 'ahooga' },
  cucaracha: { label: 'Musical (La Cucaracha)', type: 'melody' },
  clown: { label: 'Fonfom de palhaço', type: 'clown' },
};

/** Onda de "disco vibrando" (buzina elétrica): muitos harmônicos, ímpares mais fortes. */
function discWave(ctx) {
  return waveFromCycle(ctx, 'hornDisc', th => {
    // diafragma batendo: onda quase quadrada com cantos arredondados + estalo
    const s = Math.sin(TAU * th);
    return Math.tanh(4.5 * s) + 0.35 * Math.sin(TAU * 2 * th + 0.4) + 0.25 * Math.exp(-((th % 0.5) / 0.03)) ;
  }, 96);
}
function brassWave(ctx) {
  return waveFromCycle(ctx, 'brass', th => {
    let v = 0;
    for (let k = 1; k <= 40; k++) v += Math.sin(TAU * k * th) / Math.pow(k, 0.85);
    return v;
  }, 64);
}

/**
 * Toca uma buzina contínua até stop(t). kind: id de HORNS. Retorna { stop(t) }.
 * Para áudio importado use playBuffer (cuidado de quem chama).
 */
export function startHorn(ctx, dest, kind = 'car', t = ctx.currentTime) {
  const H = HORNS[kind] || HORNS.car;
  const out = gainNode(ctx, 0);
  out.connect(dest);
  const nodes = [];
  const stopAll = (when) => { for (const n of nodes) { try { n.stop(when); } catch { } } setTimeout(() => { try { out.disconnect(); } catch { } }, Math.max(100, (when - ctx.currentTime) * 1000 + 200)); };
  if (H.type === 'disc') {
    const hp = biq(ctx, 'highpass', H.thin ? 330 : 240, 0.7);
    const flare = biq(ctx, 'peaking', H.thin ? 2900 : 2300, 1.4, 7);
    const flare2 = biq(ctx, 'peaking', H.thin ? 1500 : 1100, 1.2, 4);
    const lp = biq(ctx, 'lowpass', H.thin ? 6500 : 5200, 0.7);
    const clip = softClip(ctx, 1.8);
    hp.connect(flare); flare.connect(flare2); flare2.connect(clip); clip.connect(lp); lp.connect(out);
    for (const f of H.f) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(discWave(ctx));
      // "scoop" do início: o diafragma começa um pouco grave
      o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
      const buzz = ctx.createOscillator(); buzz.frequency.value = 27 + Math.random() * 8; const bd = gainNode(ctx, f * 0.006);
      buzz.connect(bd); bd.connect(o.frequency);
      const g = gainNode(ctx, 0.42 / H.f.length);
      o.connect(g); g.connect(hp);
      nodes.push(o, buzz);
    }
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(H.moto ? 0.55 : 0.75, t + 0.012);
  } else if (H.type === 'air') {
    const f1 = biq(ctx, 'peaking', 650, 1.2, 6), f2 = biq(ctx, 'peaking', 1300, 1.4, 5), f3 = biq(ctx, 'peaking', 2600, 1.6, 3);
    const lp = biq(ctx, 'lowpass', H.soft ? 3200 : 4500, 0.7);
    const clip = softClip(ctx, H.soft ? 1.4 : 2.6);
    f1.connect(f2); f2.connect(f3); f3.connect(clip); clip.connect(lp); lp.connect(out);
    for (const f of H.f) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(brassWave(ctx));
      // pressão do ar subindo: afina para cima durante o ataque
      o.frequency.setValueAtTime(f * 0.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
      const wob = ctx.createOscillator(); wob.frequency.value = 4 + Math.random() * 2; const wd = gainNode(ctx, f * 0.004);
      wob.connect(wd); wd.connect(o.frequency);
      const g = gainNode(ctx, 0.5 / H.f.length);
      o.connect(g); g.connect(f1);
      nodes.push(o, wob);
    }
    // sopro do ar
    const n = noiseSrc(ctx, 'white'); const nb = biq(ctx, 'bandpass', 1800, 0.8); const ng = gainNode(ctx, 0.05);
    n.connect(nb); nb.connect(ng); ng.connect(out); nodes.push(n);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(H.soft ? 0.7 : 0.68, t + 0.09);
  } else if (H.type === 'ship') {
    const lp = biq(ctx, 'lowpass', 900, 0.8), pk = biq(ctx, 'peaking', 240, 1.2, 6);
    pk.connect(lp); lp.connect(out);
    for (const f of H.f) {
      const o = ctx.createOscillator(); o.setPeriodicWave(brassWave(ctx));
      o.frequency.setValueAtTime(f * 0.92, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.4);
      const g = gainNode(ctx, 0.5); o.connect(g); g.connect(pk); nodes.push(o);
    }
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.7, t + 0.35);
  } else if (H.type === 'bell') {
    // campainha: parciais inarmônicos, batidas rápidas do badalo (trrrim-trrrim)
    const parts = [[1650, 1], [2510, 0.6], [4010, 0.35], [5280, 0.2]];
    const strikes = [0, 0.045, 0.09, 0.135, 0.18, 0.4, 0.445, 0.49, 0.535, 0.58];
    for (const s of strikes) for (const [f, a] of parts) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      const g = ctx.createGain(); const t0 = t + s;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.09 * a, t0 + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.9 - a * 0.2);
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 1); nodes.push(o);
    }
    out.gain.setValueAtTime(1, t);
    return { stop: () => { }, dur: 1.5 };
  } else if (H.type === 'ahooga') {
    const o = ctx.createOscillator(); o.setPeriodicWave(brassWave(ctx));
    o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.14); o.frequency.exponentialRampToValueAtTime(520, t + 0.42); o.frequency.setValueAtTime(520, t + 0.62); o.frequency.exponentialRampToValueAtTime(330, t + 0.9);
    const f1 = biq(ctx, 'bandpass', 700, 2.5), f2 = biq(ctx, 'bandpass', 1200, 3);
    f1.frequency.setValueAtTime(800, t); f1.frequency.linearRampToValueAtTime(380, t + 0.45); f1.frequency.linearRampToValueAtTime(760, t + 0.85);
    const clip = softClip(ctx, 3);
    const g1 = gainNode(ctx, 1.4), g2 = gainNode(ctx, 0.6);
    o.connect(f1); o.connect(f2); f1.connect(g1); f2.connect(g2); g1.connect(clip); g2.connect(clip); clip.connect(out);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.7, t + 0.05); out.gain.setValueAtTime(0.7, t + 0.82); out.gain.linearRampToValueAtTime(0, t + 0.98);
    o.start(t); o.stop(t + 1.05); nodes.push(o);
    return { stop: () => { }, dur: 1.1 };
  } else if (H.type === 'melody') {
    // La Cucaracha (frase de abertura) com timbre de buzina
    const N = { C4: 261.6, F4: 349.2, A4: 440, E4: 329.6, D4: 293.7 };
    const seq = [['C4', 0.12], ['C4', 0.12], ['C4', 0.12], ['F4', 0.3], ['A4', 0.36], ['C4', 0.12], ['C4', 0.12], ['C4', 0.12], ['F4', 0.3], ['A4', 0.5]];
    let tt = t;
    const hp = biq(ctx, 'highpass', 260, 0.7), pk = biq(ctx, 'peaking', 2300, 1.4, 7); const clip = softClip(ctx, 1.8);
    hp.connect(pk); pk.connect(clip); clip.connect(out);
    for (const [n, d] of seq) {
      for (const k of [1, 1.26]) {
        const o = ctx.createOscillator(); o.setPeriodicWave(discWave(ctx)); o.frequency.value = N[n] * 1.6 * k;
        const g = ctx.createGain(); g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.25, tt + 0.01); g.gain.setValueAtTime(0.25, tt + d - 0.03); g.gain.linearRampToValueAtTime(0, tt + d - 0.005);
        o.connect(g); g.connect(hp); o.start(tt); o.stop(tt + d); nodes.push(o);
      }
      tt += d + 0.035;
    }
    out.gain.setValueAtTime(0.8, t);
    return { stop: () => { }, dur: tt - t + 0.2 };
  } else if (H.type === 'clown') {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(290, t); o.frequency.exponentialRampToValueAtTime(380, t + 0.08); o.frequency.exponentialRampToValueAtTime(300, t + 0.32);
    const f1 = biq(ctx, 'bandpass', 900, 3), f2 = biq(ctx, 'bandpass', 2200, 4); const g1 = gainNode(ctx, 1.2), g2 = gainNode(ctx, 0.5);
    o.connect(f1); o.connect(f2); f1.connect(g1); f2.connect(g2); g1.connect(out); g2.connect(out);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.9, t + 0.02); out.gain.setValueAtTime(0.9, t + 0.28); out.gain.linearRampToValueAtTime(0, t + 0.36);
    o.start(t); o.stop(t + 0.4); nodes.push(o);
    return { stop: () => { }, dur: 0.45 };
  }
  for (const n of nodes) { try { n.start(t); } catch { } }
  const rel = H.type === 'air' ? 0.16 : H.type === 'ship' ? 0.45 : 0.04;
  return {
    dur: null,
    stop(when = ctx.currentTime) {
      when = Math.max(when, t + (H.type === 'ship' ? 0.6 : H.type === 'air' ? 0.25 : 0.14));
      out.gain.cancelScheduledValues(when);
      out.gain.setValueAtTime(out.gain.value || 0.7, when);
      out.gain.linearRampToValueAtTime(0, when + rel);
      if (H.type === 'air') for (const n of nodes) if (n.frequency && n.type !== 'sine') { try { n.frequency.setTargetAtTime(n.frequency.value * 0.93, when, rel / 2); } catch { } }
      stopAll(when + rel + 0.05);
    },
  };
}

// ------------------------------------------------------------------ sirene
export function createSiren(ctx, dest, mode = 'wail') {
  const out = gainNode(ctx, 0); out.connect(dest);
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  const o2 = ctx.createOscillator(); o2.type = 'square';
  const g2 = gainNode(ctx, 0.25);
  const bp = biq(ctx, 'bandpass', 1300, 0.6), hp = biq(ctx, 'highpass', 420, 0.7);
  const clip = softClip(ctx, 2.2);
  o.connect(bp); o2.connect(g2); g2.connect(bp); bp.connect(hp); hp.connect(clip); clip.connect(out);
  o.start(); o2.start();
  let cur = null, timer = 0;
  const s = {
    mode,
    /** Agenda o padrão para os próximos segundos (chamar periodicamente). */
    tick(t = ctx.currentTime, k = 1) {
      if (t < timer - 0.5 && cur === s.mode) return;
      cur = s.mode;
      const lo = 640 * k, hi = 1480 * k;
      const fset = (time, f) => { o.frequency.setValueAtTime(f, time); o2.frequency.setValueAtTime(f * 1.003, time); };
      const fexp = (time, f) => { o.frequency.exponentialRampToValueAtTime(f, time); o2.frequency.exponentialRampToValueAtTime(f * 1.003, time); };
      const from = Math.max(t, timer);
      o.frequency.cancelScheduledValues(from); o2.frequency.cancelScheduledValues(from);
      let tt = from;
      if (s.mode === 'yelp') { for (let i = 0; i < 6; i++) { fset(tt, lo); fexp(tt + 0.17, hi); fexp(tt + 0.33, lo); tt += 0.33; } }
      else if (s.mode === 'hilo') { for (let i = 0; i < 3; i++) { fset(tt, 600 * k); fset(tt + 0.48, 820 * k); tt += 0.96; } }
      else { fset(tt, lo); fexp(tt + 1.9, hi); fexp(tt + 4.0, lo); tt += 4.0; }
      timer = tt;
    },
    on(t = ctx.currentTime) { setT(out.gain, 0.5, t, 0.05); s.tick(t); },
    dispose(t = ctx.currentTime) { setT(out.gain, 0, t, 0.06); try { o.stop(t + 0.3); o2.stop(t + 0.3); } catch { } setTimeout(() => { try { out.disconnect(); } catch { } }, 500); },
  };
  return s;
}

// ------------------------------------------------------------------ bip de ré (caminhão)
export function createBeeper(ctx, dest) {
  const out = gainNode(ctx, 0); out.connect(dest);
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 1180;
  const bp = biq(ctx, 'bandpass', 1180, 1.6); const lp = biq(ctx, 'lowpass', 5000, 0.7);
  const g = gainNode(ctx, 0);
  o.connect(bp); bp.connect(lp); lp.connect(g); g.connect(out); o.start();
  let until = 0;
  return {
    on: false,
    tick(on, t = ctx.currentTime) {
      if (on && !this.on) { until = t; setT(out.gain, 0.6, t, 0.01); }
      if (!on && this.on) { g.gain.cancelScheduledValues(t); setT(g.gain, 0, t, 0.01); }
      this.on = on;
      if (!on) return;
      // agenda os bipes (0,45 s ligado / 0,45 s desligado) com 1,8 s de antecedência
      while (until < t + 1.8) {
        const t0 = Math.max(until, t);
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.008); g.gain.setValueAtTime(1, t0 + 0.44); g.gain.linearRampToValueAtTime(0, t0 + 0.45);
        until = t0 + 0.9;
      }
    },
    dispose(t = ctx.currentTime) { setT(out.gain, 0, t, 0.02); try { o.stop(t + 0.2); } catch { } setTimeout(() => { try { out.disconnect(); } catch { } }, 400); },
  };
}

// ------------------------------------------------------------------ sons pontuais
/** Sons curtos: 'door-open','door-close','trunk','lock','unlock','key','airbrake','laser','ignition-fail','gear'. Retorna a duração. */
export function playClip(ctx, dest, kind, t = ctx.currentTime, opts = {}) {
  const out = gainNode(ctx, opts.volume ?? 1); out.connect(dest);
  const nodes = [];
  const end = d => { for (const n of nodes) { try { n.stop(t + d); } catch { } } setTimeout(() => { try { out.disconnect(); } catch { } }, d * 1000 + 300); return d; };
  const burst = (t0, d, f, Q, gain, type = 'bandpass', kindN = 'white') => {
    const n = noiseSrc(ctx, kindN); const b = biq(ctx, type, f, Q); const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.002); g.gain.exponentialRampToValueAtTime(0.0008, t0 + d);
    n.connect(b); b.connect(g); g.connect(out); n.start(t0); nodes.push(n);
  };
  const thump = (t0, f, d, gain) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f * 1.6, t0); o.frequency.exponentialRampToValueAtTime(f, t0 + 0.03);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t0 + d);
    o.connect(g); g.connect(out); o.start(t0); nodes.push(o);
  };
  const ping = (t0, f, d, gain) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t0 + d);
    o.connect(g); g.connect(out); o.start(t0); nodes.push(o);
  };
  switch (kind) {
    case 'door-open': burst(t, 0.05, 2400, 1.5, 1.4); burst(t + 0.012, 0.09, 900, 2, 1.1); thump(t + 0.01, 150, 0.06, 0.35); ping(t + 0.01, 1850, 0.08, 0.12); burst(t + 0.08, 0.35, 450, 1.2, 0.15, 'bandpass', 'pink'); return end(0.5);
    case 'door-close': thump(t, 72, 0.32, 0.9); burst(t, 0.12, 380, 1, 0.55, 'lowpass'); burst(t + 0.004, 0.04, 2600, 2, 0.35); ping(t + 0.01, 1420, 0.12, 0.05); return end(0.45);
    case 'trunk': thump(t, 60, 0.4, 0.8); burst(t, 0.15, 300, 1, 0.5, 'lowpass'); burst(t + 0.01, 0.05, 2200, 2, 0.3); return end(0.5);
    case 'lock': case 'unlock': {
      const beeps = kind === 'lock' ? [0] : [0, 0.16];
      for (const b of beeps) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 2350; const bp = biq(ctx, 'bandpass', 2350, 3); const g = ctx.createGain(); g.gain.setValueAtTime(0, t + b); g.gain.linearRampToValueAtTime(0.3, t + b + 0.005); g.gain.setValueAtTime(0.3, t + b + 0.09); g.gain.linearRampToValueAtTime(0, t + b + 0.1); o.connect(bp); bp.connect(g); g.connect(out); o.start(t + b); nodes.push(o); }
      burst(t + 0.02, 0.06, 1500, 2, 0.4); thump(t + 0.02, 160, 0.08, 0.3);
      return end(0.5);
    }
    case 'key': burst(t, 0.03, 4200, 3, 0.3); burst(t + 0.05, 0.03, 3600, 3, 0.25); ping(t + 0.05, 5200, 0.06, 0.03); return end(0.2);
    case 'airbrake': { // "pssssht" do freio a ar
      const n = noiseSrc(ctx, 'white'); const hp = biq(ctx, 'highpass', 2600, 0.7); const pk = biq(ctx, 'peaking', 5200, 1, 6); const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.45, t + 0.02); g.gain.setTargetAtTime(0.0005, t + 0.12, 0.18);
      n.connect(hp); hp.connect(pk); pk.connect(g); g.connect(out); n.start(t); nodes.push(n);
      thump(t, 90, 0.12, 0.3);
      return end(1.1);
    }
    case 'laser': { // feixe psíquico: dois osciladores descendo com FM + brilho
      for (const [f0, f1, typ, gg] of [[1900, 240, 'sawtooth', 0.22], [1430, 180, 'square', 0.12]]) {
        const o = ctx.createOscillator(); o.type = typ; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.38);
        const fm = ctx.createOscillator(); fm.frequency.value = 38; const fd = gainNode(ctx, 140); fm.connect(fd); fd.connect(o.frequency);
        const bp = biq(ctx, 'bandpass', 1400, 0.8); bp.frequency.setValueAtTime(2400, t); bp.frequency.exponentialRampToValueAtTime(500, t + 0.38);
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gg, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
        o.connect(bp); bp.connect(g); g.connect(out); o.start(t); fm.start(t); nodes.push(o, fm);
      }
      burst(t, 0.25, 6000, 1, 0.12, 'highpass');
      return end(0.6);
    }
    case 'ignition-fail': { // arranque girando e o motor não pega (sem chave: só o "clique")
      ping(t, 900, 0.05, 0.08); burst(t, 0.03, 3000, 2, 0.3); return end(0.2);
    }
    case 'gear': burst(t, 0.03, 1800, 2, 0.12); thump(t, 120, 0.06, 0.12); return end(0.15);
    case 'pop': burst(t, 0.06, 700, 0.8, 0.9, 'bandpass'); thump(t, 110, 0.09, 0.6); return end(0.2);
    case 'clack': burst(t, 0.05, 1200, 1.2, 0.7); thump(t, 140, 0.06, 0.5); return end(0.15);
    default: return end(0.05);
  }
}

/** Rotação (rpm reais) a partir da rotação normalizada 0..1 do simulador. */
export function realRpm(profileId, r01, on = true) {
  const P = ENGINES[profileId] || ENGINES.car4;
  if (!on) return 0;
  return P.idle + Math.max(0, r01) * (P.red - P.idle);
}
