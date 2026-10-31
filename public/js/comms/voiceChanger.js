// Filtros de voz (V5): o microfone de quem fala passa por esta cadeia ANTES de sair (P2P e relé pelo
// servidor), então todos ouvem o efeito. O mestre define o filtro de cada pessoa (aba 📡 Comunicação);
// os jogadores escolhem o próprio quando o mestre libera.
//   microfone → corta-graves → tom (worklet) → robô (modulação em anel) → distorção → abafar → tremor
//             → volume → saída  (+ envio de eco e de reverberação)
export const VOICE_FX_PRESETS = {
  none: { label: 'Sem filtro' },
  deep: { label: '🗿 Grave', pitch: -5 },
  high: { label: '🐿️ Agudo', pitch: 6 },
  robot: { label: '🤖 Robô', robot: 0.9, robotHz: 55, dist: 0.2 },
  demon: { label: '😈 Demônio', pitch: -9, dist: 0.55, lp: 2600, reverb: 0.35 },
  monster: { label: '👹 Monstro', pitch: -6, dist: 0.4, lp: 3200, trem: 0.15 },
  giant: { label: '🏔️ Gigante', pitch: -7, reverb: 0.3, lp: 4000 },
  ghost: { label: '👻 Fantasma', pitch: 2, reverb: 0.75, hp: 400, trem: 0.35, tremHz: 5 },
  fairy: { label: '🧚 Fada', pitch: 9, reverb: 0.4, hp: 300 },
  alien: { label: '👽 Alienígena', pitch: 4, robot: 0.5, robotHz: 30, trem: 0.25, tremHz: 9 },
  radio: { label: '📻 Rádio', hp: 450, lp: 2800, dist: 0.35 },
  phone: { label: '☎️ Telefone', hp: 350, lp: 3200, dist: 0.15 },
  megaphone: { label: '📢 Megafone', hp: 700, lp: 4000, dist: 0.6 },
  cave: { label: '🕳️ Caverna', reverb: 0.6, echo: 0.35, echoMs: 280 },
  echo: { label: '🔁 Eco', echo: 0.5, echoMs: 380 },
  underwater: { label: '🌊 Debaixo d’água', pitch: -1, lp: 650, trem: 0.3, tremHz: 3 },
};

/** Campos editáveis: [chave, rótulo, mín, máx, passo]. */
export const VOICE_FX_FIELDS = [
  ['pitch', 'Tom (semitons)', -12, 12, 1],
  ['robot', 'Robô', 0, 1, 0.05],
  ['robotHz', 'Robô: frequência (Hz)', 10, 200, 1],
  ['dist', 'Distorção', 0, 1, 0.05],
  ['lp', 'Abafar (corta agudos, Hz)', 300, 20000, 50],
  ['hp', 'Corta graves (Hz)', 20, 2000, 10],
  ['echo', 'Eco', 0, 0.85, 0.05],
  ['echoMs', 'Eco: atraso (ms)', 60, 900, 10],
  ['reverb', 'Reverberação', 0, 1, 0.05],
  ['trem', 'Tremor', 0, 1, 0.05],
  ['tremHz', 'Tremor: velocidade (Hz)', 1, 20, 0.5],
  ['gain', 'Volume', 0.2, 2, 0.05],
];

const BASE = { pitch: 0, robot: 0, robotHz: 50, dist: 0, lp: 20000, hp: 20, echo: 0, echoMs: 320, reverb: 0, trem: 0, tremHz: 6, gain: 1 };

/** Parâmetros completos de um filtro salvo ({ preset, ...ajustes }). */
export function resolveVoiceFx(fx) {
  const out = { ...BASE, ...(VOICE_FX_PRESETS[fx?.preset] || {}) };
  delete out.label;
  for (const [k, , a, b] of VOICE_FX_FIELDS) {
    if (fx && Number.isFinite(+fx[k])) out[k] = +fx[k];
    out[k] = Math.min(b, Math.max(a, out[k]));
  }
  return out;
}

/** O filtro faz alguma coisa? (sem filtro = a voz sai sem passar pela cadeia) */
export function voiceFxActive(fx) {
  if (!fx) return false;
  const p = resolveVoiceFx(fx);
  return Object.keys(BASE).some(k => !['robotHz', 'echoMs', 'tremHz'].includes(k) && Math.abs(p[k] - BASE[k]) > 1e-6);
}

/** Carrega os processadores (pitch, relé) uma vez por AudioContext. */
export function loadVoiceWorklets(ctx) {
  if (!ctx?.audioWorklet) return Promise.resolve(false);
  return (ctx._vttVoiceWl ||= ctx.audioWorklet.addModule('/js/comms/voiceWorklets.js').then(() => true).catch(e => { console.warn('[voz] worklets', e); return false; }));
}

function reverbIR(ctx) {
  if (ctx._vttVoiceIR) return ctx._vttVoiceIR;
  const len = Math.round(ctx.sampleRate * 1.8);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return (ctx._vttVoiceIR = b);
}

function shaperCurve(amount) {
  const k = 1 + amount * 14, n = 1024, c = new Float32Array(n), norm = Math.tanh(k);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / norm; }
  return c;
}

export class VoiceChanger {
  /** @param audio motor de áudio (app.audio) — usa o mesmo AudioContext */
  constructor(audio) {
    this.audio = audio;
    this.fx = null;
    this.src = null;
    this.dest = null;
    this.nodes = [];
    this.oscs = [];
    this.wlReady = false;
  }

  get ctx() { return this.audio?.ctx || null; }

  /**
   * Liga o microfone cru à cadeia e devolve o stream processado (que vai para os pares).
   * Retorna null se não houver AudioContext (a voz sai crua, como antes).
   */
  attach(raw) {
    try { this.audio?.unlock?.(); } catch { /* ignora */ }
    const ctx = this.ctx;
    if (!ctx || !raw?.getAudioTracks?.().length) return null;
    this.detach();
    this.src = ctx.createMediaStreamSource(raw);
    this.dest = ctx.createMediaStreamDestination();
    this._rebuild();
    loadVoiceWorklets(ctx).then(ok => { this.wlReady = ok; if (ok && this.src) this._rebuild(); });
    return this.dest.stream;
  }

  detach() {
    this._teardown();
    try { this.src?.disconnect(); } catch { /* ignora */ }
    this.src = null;
    this.dest = null;
  }

  setFx(fx) {
    const key = JSON.stringify(fx || null);
    if (key === this._key) return;
    this._key = key;
    this.fx = fx || null;
    if (this.src) this._rebuild();
  }

  _teardown() {
    for (const o of this.oscs) { try { o.stop(); } catch { /* ignora */ } }
    for (const n of this.nodes) { try { n.disconnect(); } catch { /* ignora */ } }
    try { this.src?.disconnect(); } catch { /* ignora */ }
    this.nodes = []; this.oscs = [];
  }

  _rebuild() {
    const ctx = this.ctx;
    if (!ctx || !this.src || !this.dest) return;
    this._teardown();
    const N = n => { this.nodes.push(n); return n; };
    if (!voiceFxActive(this.fx)) { this.src.connect(this.dest); return; }
    const p = resolveVoiceFx(this.fx);
    let cur = this.src;
    const link = n => { cur.connect(n); cur = n; return n; };
    const hp = N(ctx.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = p.hp; hp.Q.value = 0.7; link(hp);
    if (p.pitch && this.wlReady) {
      try {
        const ps = N(new AudioWorkletNode(ctx, 'vtt-pitch'));
        ps.port.postMessage({ ratio: Math.pow(2, p.pitch / 12) });
        link(ps);
      } catch (e) { console.warn('[voz] tom', e); }
    }
    if (p.robot > 0.01) {
      const sum = N(ctx.createGain());
      const dry = N(ctx.createGain()); dry.gain.value = 1 - p.robot;
      const ring = N(ctx.createGain()); ring.gain.value = 0;
      const osc = N(ctx.createOscillator()); osc.type = 'sine'; osc.frequency.value = p.robotHz;
      const amt = N(ctx.createGain()); amt.gain.value = p.robot * 1.6;
      osc.connect(amt); amt.connect(ring.gain); osc.start(); this.oscs.push(osc);
      cur.connect(dry); cur.connect(ring); dry.connect(sum); ring.connect(sum);
      cur = sum;
    }
    if (p.dist > 0.01) {
      const sh = N(ctx.createWaveShaper()); sh.curve = shaperCurve(p.dist); sh.oversample = '2x'; link(sh);
      const mk = N(ctx.createGain()); mk.gain.value = 1 / (1 + p.dist * 0.8); link(mk);
    }
    if (p.lp < 19999) {
      const lp = N(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = p.lp; lp.Q.value = 0.8; link(lp);
    }
    if (p.trem > 0.01) {
      const tg = N(ctx.createGain()); tg.gain.value = 1 - p.trem / 2;
      const lfo = N(ctx.createOscillator()); lfo.frequency.value = p.tremHz;
      const depth = N(ctx.createGain()); depth.gain.value = p.trem / 2;
      lfo.connect(depth); depth.connect(tg.gain); lfo.start(); this.oscs.push(lfo);
      link(tg);
    }
    const out = N(ctx.createGain()); out.gain.value = p.gain; link(out);
    out.connect(this.dest);
    if (p.echo > 0.01) {
      const dl = N(ctx.createDelay(1.5)); dl.delayTime.value = p.echoMs / 1000;
      const fb = N(ctx.createGain()); fb.gain.value = p.echo * 0.85;
      const wet = N(ctx.createGain()); wet.gain.value = p.echo;
      out.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(this.dest);
    }
    if (p.reverb > 0.01) {
      const cv = N(ctx.createConvolver()); cv.buffer = reverbIR(ctx);
      const wet = N(ctx.createGain()); wet.gain.value = p.reverb * 0.9;
      out.connect(cv); cv.connect(wet); wet.connect(this.dest);
    }
  }
}
