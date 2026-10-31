// Processadores de áudio da voz (AudioWorklet — roda na thread de áudio, sem imports):
//   vtt-relay-capture  microfone → 16 kHz, quadros de 40 ms em µ-law (relé de voz pelo servidor)
//   vtt-relay-player   quadros µ-law recebidos → buffer anti-oscilação → taxa do contexto
//   vtt-pitch          muda o tom da voz (duas leituras de uma linha de atraso com crossfade)
const RATE = 16000;
const FRAME = 640; // 40 ms a 16 kHz

function muEncode(x) {
  let s = (Math.max(-1, Math.min(1, x)) * 32635) | 0;
  const sign = s < 0 ? 0x80 : 0;
  if (sign) s = -s;
  s += 132;
  let exp = 7;
  for (let m = 0x4000; (s & m) === 0 && exp > 0; m >>= 1) exp--;
  const man = (s >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | man) & 0xff;
}
const MU_DEC = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
  const s = (((man << 3) + 132) << exp) - 132;
  MU_DEC[i] = (sign ? -s : s) / 32768;
}

class RelayCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / RATE;
    this.pos = 0; this.sum = 0; this.cnt = 0;
    this.buf = new Uint8Array(FRAME); this.n = 0; this.e = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.cnt++;
      if (++this.pos >= this.ratio) {
        this.pos -= this.ratio;
        const v = this.sum / this.cnt;
        this.sum = 0; this.cnt = 0;
        this.e += v * v;
        this.buf[this.n++] = muEncode(v);
        if (this.n === FRAME) {
          this.port.postMessage({ rms: Math.sqrt(this.e / FRAME), data: this.buf }, [this.buf.buffer]);
          this.buf = new Uint8Array(FRAME); this.n = 0; this.e = 0;
        }
      }
    }
    return true;
  }
}

class RelayPlayer extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = RATE * 2;
    this.ring = new Float32Array(this.size);
    this.w = 0; this.r = 0; this.count = 0;
    this.target = Math.round(RATE * 0.12); // 120 ms de folga contra a oscilação da rede (adaptativa)
    this.playing = false;
    this.under = 0; this.calm = 0;
    this.step = RATE / sampleRate;
    this.frac = 0;
    this.port.onmessage = ev => {
      const d = ev.data;
      if (!(d instanceof Uint8Array)) return;
      for (let i = 0; i < d.length; i++) {
        this.ring[this.w] = MU_DEC[d[i]];
        this.w = (this.w + 1) % this.size;
      }
      this.count = Math.min(this.size, this.count + d.length);
      // faltou áudio no meio da fala: aumenta a folga (rede/thread oscilando)
      if (this.gapAt != null) {
        if (currentFrame - this.gapAt < sampleRate * 0.3) {
          this.under++; this.calm = 0;
          this.target = Math.min(Math.round(RATE * 0.32), this.target + Math.round(RATE * 0.04));
        }
        this.gapAt = null;
      }
      // atrasou demais (rajada): descarta o excesso e volta para a folga alvo
      if (this.count > this.target * 4) { const drop = this.count - this.target; this.r = (this.r + drop) % this.size; this.count -= drop; }
    };
  }
  process(_in, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    if (!this.playing && this.count >= this.target) this.playing = true;
    if (!this.playing) { out.fill(0); return true; }
    this.calm += out.length;
    // 6 s sem faltar áudio: diminui a folga (menos atraso)
    if (this.calm > sampleRate * 6 && this.target > RATE * 0.1) { this.target -= Math.round(RATE * 0.02); this.calm = 0; }
    for (let i = 0; i < out.length; i++) {
      if (this.count < 2) {
        this.playing = false; out.fill(0, i);
        this.gapAt = currentFrame; // se chegar mais áudio logo, foi um buraco (não o fim da fala)
        break;
      }
      const a = this.ring[this.r], b = this.ring[(this.r + 1) % this.size];
      out[i] = a + (b - a) * this.frac;
      this.frac += this.step;
      while (this.frac >= 1) { this.frac -= 1; this.r = (this.r + 1) % this.size; this.count--; }
    }
    return true;
  }
}

class Pitch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.win = Math.round(sampleRate * 0.045);
    this.len = this.win * 2 + 8;
    this.buf = new Float32Array(this.len);
    this.w = 0; this.ph = 0; this.ratio = 1;
    this.port.onmessage = ev => { const r = Number(ev.data && ev.data.ratio); if (r > 0.25 && r < 4) this.ratio = r; };
  }
  tap(d) {
    let p = this.w - 1 - d;
    while (p < 0) p += this.len;
    const i = Math.floor(p), f = p - i;
    return this.buf[i % this.len] * (1 - f) + this.buf[(i + 1) % this.len] * f;
  }
  process(inputs, outputs) {
    const inp = inputs[0] && inputs[0][0], out = outputs[0][0];
    if (!out) return true;
    if (!inp) { out.fill(0); return true; }
    const inc = (1 - this.ratio) / this.win;
    for (let i = 0; i < out.length; i++) {
      this.buf[this.w] = inp[i];
      this.w = (this.w + 1) % this.len;
      if (this.ratio === 1) { out[i] = inp[i]; continue; }
      this.ph += inc;
      if (this.ph >= 1) this.ph -= 1; else if (this.ph < 0) this.ph += 1;
      const p2 = (this.ph + 0.5) % 1;
      const s1 = Math.sin(Math.PI * this.ph), s2 = Math.sin(Math.PI * p2);
      out[i] = this.tap(this.ph * this.win) * s1 * s1 + this.tap(p2 * this.win) * s2 * s2;
    }
    return true;
  }
}

registerProcessor('vtt-relay-capture', RelayCapture);
registerProcessor('vtt-relay-player', RelayPlayer);
registerProcessor('vtt-pitch', Pitch);
