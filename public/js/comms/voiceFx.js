// Efeitos da voz (pacote H, pedido 75): ambientes acústicos (eco/reverberação) por cenário e por zona,
// respostas de impulso próprias (inclusive ecos discretos de cânion/campo aberto), curvas de saturação
// do rádio/telefone e ruído para chiado/interferência. Tudo criado sob demanda e em cache por contexto.
import { softClip } from '../net/rtc.js';

/**
 * Ambientes de voz. ir: rt = decaimento de 60 dB (s); len = duração (s); damp = corte [início, fim] (Hz);
 * pre = atraso inicial; tail = nível da cauda; early = reflexões [t, ganho]; echoes = ecos nítidos [t, ganho];
 * comb = ressonâncias [atraso, realimentação]. eq = filtro no som direto (lp/hp). engine = preset do motor
 * de áudio equivalente (para passos e sons da zona).
 */
export const VOICE_ENVS = [
  { id: 'none', label: '— Seco (sem eco)', wet: 0, engine: 'carpet' },
  { id: 'room', label: '🛋️ Sala pequena', wet: 0.22, engine: 'carpet',
    ir: { rt: 0.45, len: 0.6, damp: [7000, 2500], pre: 0.003, tail: 0.5, early: [[0.006, 0.4], [0.011, 0.3], [0.017, 0.22], [0.024, 0.15]] } },
  { id: 'carpet', label: '🧶 Quarto acarpetado', wet: 0.15, engine: 'carpet',
    ir: { rt: 0.25, len: 0.35, damp: [3500, 900], pre: 0.003, tail: 0.5, early: [[0.006, 0.3], [0.013, 0.18]] } },
  { id: 'hall', label: '🏛️ Salão', wet: 0.35, engine: 'hall',
    ir: { rt: 2.3, len: 2.8, damp: [8000, 2000], pre: 0.025, tail: 0.85, early: [[0.03, 0.4], [0.045, 0.3], [0.07, 0.25], [0.09, 0.2]] } },
  { id: 'cathedral', label: '⛪ Igreja / catedral', wet: 0.45, engine: 'hall',
    ir: { rt: 4.8, len: 5.2, damp: [7000, 1400], pre: 0.045, tail: 0.95, early: [[0.05, 0.35], [0.08, 0.3], [0.12, 0.25], [0.17, 0.2]] } },
  { id: 'cave', label: '🕳️ Caverna', wet: 0.5, engine: 'cave',
    ir: { rt: 3.6, len: 4.2, damp: [5000, 700], pre: 0.03, tail: 0.9, early: [[0.06, 0.5], [0.11, 0.38], [0.19, 0.3], [0.31, 0.24], [0.47, 0.16]], echoes: [[0.55, 0.16], [1.1, 0.07]] } },
  { id: 'dungeon', label: '⛓️ Masmorra / calabouço', wet: 0.42, engine: 'cave',
    ir: { rt: 2.1, len: 2.6, damp: [6500, 1200], pre: 0.012, tail: 0.8, early: [[0.014, 0.5], [0.023, 0.42], [0.037, 0.33], [0.052, 0.28], [0.071, 0.22], [0.095, 0.17]] } },
  { id: 'sewer', label: '🚇 Túnel / esgoto', wet: 0.45, engine: 'metal',
    ir: { rt: 2.6, len: 3, damp: [6000, 1500], pre: 0.01, tail: 0.75, early: [[0.018, 0.45], [0.036, 0.36], [0.054, 0.3], [0.072, 0.24], [0.09, 0.2], [0.108, 0.16]], comb: [[0.009, 0.55], [0.0137, 0.5]] } },
  { id: 'metal', label: '🛢️ Corredor metálico', wet: 0.38, engine: 'metal',
    ir: { rt: 1.9, len: 2.3, damp: [12000, 5000], pre: 0.008, tail: 0.8, early: [[0.012, 0.4], [0.021, 0.3], [0.034, 0.25]], comb: [[0.0043, 0.72], [0.0067, 0.66], [0.0101, 0.6]] } },
  { id: 'bathroom', label: '🚿 Banheiro / azulejos', wet: 0.4, engine: 'bathroom',
    ir: { rt: 1.0, len: 1.3, damp: [14000, 6000], pre: 0.002, tail: 0.7, early: [[0.004, 0.5], [0.009, 0.42], [0.014, 0.36], [0.019, 0.3], [0.026, 0.26], [0.033, 0.22], [0.041, 0.18]] } },
  { id: 'forest', label: '🌲 Floresta', wet: 0.22, engine: 'forest',
    ir: { rt: 0.6, len: 1.1, damp: [5000, 1800], pre: 0.02, tail: 0.15, early: [[0.05, 0.18], [0.11, 0.12], [0.19, 0.08], [0.32, 0.05]] } },
  { id: 'open', label: '🌾 Campo aberto', wet: 0.3, engine: 'forest',
    ir: { rt: 0.25, len: 1.2, damp: [6000, 2500], pre: 0.01, tail: 0.06, early: [[0.03, 0.06]], echoes: [[0.62, 0.22], [1.0, 0.07]] } },
  { id: 'canyon', label: '🏜️ Cânion / montanhas (eco)', wet: 0.45, engine: 'forest',
    ir: { rt: 1.0, len: 2.6, damp: [7000, 2200], pre: 0.02, tail: 0.12, early: [[0.05, 0.1]], echoes: [[0.42, 0.55], [0.86, 0.34], [1.31, 0.2], [1.77, 0.11], [2.2, 0.06]] } },
  { id: 'underwater', label: '🌊 Debaixo d’água', wet: 0.35, engine: 'cave', eq: { lp: 480, hp: 90 },
    ir: { rt: 1.4, len: 1.8, damp: [900, 300], pre: 0.01, tail: 0.9, early: [[0.02, 0.4], [0.05, 0.3]] } },
  { id: 'vehicle', label: '🚗 Dentro de veículo', wet: 0.12, engine: 'carpet', eq: { lp: 5200, hp: 110 },
    ir: { rt: 0.18, len: 0.25, damp: [4000, 1500], pre: 0.002, tail: 0.5, early: [[0.003, 0.4], [0.006, 0.3]] } },
  { id: 'closet', label: '🚪 Armário / espaço apertado', wet: 0.18, engine: 'carpet', eq: { lp: 3800 },
    ir: { rt: 0.15, len: 0.2, damp: [3000, 1200], pre: 0.001, tail: 0.6, early: [[0.002, 0.5], [0.004, 0.35]] } },
];
export const VOICE_ENV = Object.fromEntries(VOICE_ENVS.map(e => [e.id, e]));

/** Mapeia os presets do motor (zona `reverb` comum) para o ambiente de voz equivalente. */
export const ENGINE_TO_VOICE = { cave: 'cave', carpet: 'carpet', metal: 'metal', hall: 'hall', bathroom: 'bathroom', forest: 'forest' };

/** Resposta de impulso estéreo para um ambiente de voz. */
export function buildVoiceIR(ctx, id) {
  const def = VOICE_ENV[id]?.ir || VOICE_ENV.room.ir;
  const sr = ctx.sampleRate;
  const n = Math.max(2, Math.floor(def.len * sr));
  const buf = ctx.createBuffer(2, n, sr);
  const pre = Math.floor(def.pre * sr);
  const decay = Math.pow(10, -3 / (def.rt * sr));
  const lnRatio = Math.log(def.damp[1] / def.damp[0]);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let amp = def.tail, y = 0;
    const fadeLen = 0.008 * sr;
    for (let i = pre; i < n; i++) {
      const j = i - pre;
      const x = (Math.random() * 2 - 1) * amp * Math.min(1, j / fadeLen);
      amp *= decay;
      const fc = def.damp[0] * Math.exp(lnRatio * Math.min(1, j / n));
      y += (1 - Math.exp(-2 * Math.PI * fc / sr)) * (x - y);
      d[i] = y;
    }
    const burst = (time, g, len = 48, spread = 8) => {
      const idx = Math.floor((def.pre + time * (ch ? 1.06 : 1) + (Math.random() - 0.5) * 0.0015) * sr);
      const sign = Math.random() < 0.5 ? -1 : 1;
      for (let j = 0; j < len && idx + j < n; j++) d[idx + j] += sign * g * Math.exp(-j / spread) * (j % 2 ? -0.6 : 1);
    };
    for (const [t, g] of def.early || []) burst(t, g);
    // ecos nítidos (cânion, campo aberto): rajadas mais longas e abafadas, como a voz voltando
    for (const [t, g] of def.echoes || []) burst(t, g, Math.floor(0.012 * sr), 0.0035 * sr);
    if (def.comb) {
      const orig = Float32Array.from(d);
      const sum = new Float32Array(n);
      for (const [delay, fb] of def.comb) {
        const D = Math.max(1, Math.floor(delay * sr * (ch ? 1.03 : 1)));
        const yc = new Float32Array(n);
        for (let i = 0; i < n; i++) yc[i] = orig[i] + (i >= D ? fb * yc[i - D] : 0);
        for (let i = 0; i < n; i++) sum[i] += yc[i] / def.comb.length;
      }
      let px = 0, py = 0;
      for (let i = 0; i < n; i++) { const x = orig[i] * 0.4 + sum[i] * 0.6; py = x - px + 0.995 * py; px = x; d[i] = py; }
    }
    const fo = Math.min(n, Math.floor(0.05 * sr));
    for (let i = 0; i < fo; i++) d[n - 1 - i] *= i / fo;
  }
  return buf;
}

/**
 * Recursos compartilhados de um AudioContext: convolvers por ambiente (saída no barramento de voz),
 * ruído branco e curvas. Passado ao rtc.attachAudio(engine, fx).
 */
export function createVoiceFx(engine) {
  const convs = new Map();
  let noise = null;
  const curves = {};
  return {
    convolver(preset) {
      const ctx = engine.ctx;
      if (!ctx || !VOICE_ENV[preset]?.ir) return null;
      let c = convs.get(preset);
      if (!c) {
        c = ctx.createConvolver();
        c.normalize = true;
        c.buffer = buildVoiceIR(ctx, preset);
        const ret = ctx.createGain();
        ret.gain.value = 0.9;
        c.connect(ret);
        ret.connect(engine.buses.voice);
        convs.set(preset, c);
      }
      return c;
    },
    noiseBuffer() {
      const ctx = engine.ctx;
      if (!noise) {
        noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noise.getChannelData(0);
        // ruído com "estalos" (crepitação de rádio)
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.002 ? 3 : 1);
      }
      return noise;
    },
    curve(kind) { return (curves[kind] ||= softClip(kind === 'radio' ? 4.5 : 1.8)); },
    dispose() { for (const c of convs.values()) { try { c.disconnect(); } catch { /* ignora */ } } convs.clear(); },
  };
}
