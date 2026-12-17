// Sons sintetizados (WebAudio) do pacote: respingos e poças de sangue, fogo (estalos em loop),
// ignição, chiado de pavio, rangido de estrutura e o "boom" grave das explosões.
// Saem pela cadeia espacial do AudioEngine (HRTF + oclusão por paredes + reverb da sala, como as armas);
// os do fogo vão no sub-barramento "fire" (slider "Fogo" do mixer pessoal).

let _noise = null;
function noiseBuf(ctx) {
  if (_noise && _noise.sampleRate === ctx.sampleRate) return _noise;
  const len = ctx.sampleRate * 2;
  _noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = _noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return _noise;
}

function out(app, position, volume = 1, ref = 2, bus = 'effects', key = null) {
  const audio = app.audio;
  const ctx = audio?.context;
  if (!ctx || ctx.state !== 'running') return null;
  // registro de sons do mestre (V5): arquivo importado no lugar da síntese, volume ou mudo
  if (key && audio.sfxHook) {
    const k = audio.sfxHook('destr', key, { position: position || undefined, volume, bus, refDistance: ref, maxDistance: 80 });
    if (!k) return null;
    volume *= k;
  }
  // cadeia do motor: posição [x,y,z] de verdade, oclusão e reverb; libera tudo depois de 6 s
  if (typeof audio.oneShotOutput === 'function') {
    try {
      const o = audio.oneShotOutput({ position: position || undefined, volume, bus }, { refDistance: ref, maxDistance: 80 });
      o.done(6);
      return { ctx, g: o.node, t: ctx.currentTime + 0.01 };
    } catch { /* cai no panner simples */ }
  }
  const g = ctx.createGain();
  g.gain.value = volume;
  const dest = audio.buses?.effects || ctx.destination;
  if (position) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = 80; p.rolloffFactor = 1;
    if (p.positionX) { p.positionX.value = position[0]; p.positionY.value = position[1]; p.positionZ.value = position[2]; }
    else p.setPosition(position[0], position[1], position[2]);
    g.connect(p); p.connect(dest);
    g._panner = p;
  } else g.connect(dest);
  setTimeout(() => { try { g.disconnect(); g._panner?.disconnect(); } catch { /* ignora */ } }, 6000);
  return { ctx, g, t: ctx.currentTime + 0.01 };
}

function burst(o, { at = 0, len = 0.1, type = 'bandpass', f0 = 1000, f1 = null, q = 1, gain = 0.5, attack = 0.002 }) {
  const { ctx, g, t } = o;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx);
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t + at);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + at + len);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t + at);
  e.gain.exponentialRampToValueAtTime(gain, t + at + attack);
  e.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
  s.connect(f); f.connect(e); e.connect(g);
  s.start(t + at, Math.random() * 1.5); s.stop(t + at + len + 0.05);
}
function tone(o, { at = 0, len = 0.1, type = 'sine', f0 = 200, f1 = null, gain = 0.4 }) {
  const { ctx, g, t } = o;
  const s = ctx.createOscillator(); s.type = type;
  s.frequency.setValueAtTime(f0, t + at);
  if (f1) s.frequency.exponentialRampToValueAtTime(f1, t + at + len);
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t + at);
  e.gain.exponentialRampToValueAtTime(gain, t + at + 0.004);
  e.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
  s.connect(e); e.connect(g);
  s.start(t + at); s.stop(t + at + len + 0.05);
}

/** Respingo de sangue (golpe/tiro em carne): estalo úmido + jato + gotas caindo. */
export function playSplat(app, pos, n = 1) {
  const o = out(app, pos, 0.8, 2, 'effects', 'splat');
  if (!o) return;
  burst(o, { len: 0.09, f0: 900, f1: 300, q: 1.4, gain: 0.7 * Math.min(1.3, n) });
  burst(o, { at: 0.004, len: 0.16, type: 'lowpass', f0: 1400, f1: 350, q: 2.5, gain: 0.35 * Math.min(1.5, n) }); // "squish" úmido
  tone(o, { len: 0.12, f0: 140, f1: 55, gain: 0.45 });
  burst(o, { at: 0.02, len: 0.22, type: 'highpass', f0: 2500, q: 0.7, gain: 0.12 * n });
  const drops = 3 + Math.round(4 * Math.min(2, n));
  for (let i = 0; i < drops; i++) {
    const at = 0.18 + Math.random() * 0.45;
    tone(o, { at, len: 0.035, f0: 900 + Math.random() * 900, f1: 280, gain: 0.08 + Math.random() * 0.08 });
    burst(o, { at, len: 0.03, f0: 1800, q: 3, gain: 0.06 });
  }
}

/** Desmembramento: estalo de osso + rasgo úmido + jorro. head = mais grave (decapitação). */
export function playDismember(app, pos, head = false) {
  const o = out(app, pos, 0.95, 2.5, 'effects', 'dismember');
  if (!o) return;
  burst(o, { len: 0.05, type: 'highpass', f0: 2600, q: 0.8, gain: 0.55, attack: 0.001 });          // osso estalando
  burst(o, { at: 0.006, len: 0.03, f0: 1800, q: 6, gain: 0.35, attack: 0.001 });
  tone(o, { at: 0.004, len: 0.09, f0: head ? 120 : 170, f1: 60, gain: 0.5 });                      // pancada surda
  burst(o, { at: 0.02, len: 0.32, f0: 900, f1: 260, q: 1.2, gain: 0.55, attack: 0.01 });          // carne rasgando
  burst(o, { at: 0.05, len: 0.6, type: 'lowpass', f0: 700, f1: 200, q: 1.5, gain: 0.3, attack: 0.04 }); // jorro
  for (let i = 0; i < 9; i++) { const at = 0.15 + Math.random() * 0.7; tone(o, { at, len: 0.05, f0: 500 + Math.random() * 600, f1: 220, gain: 0.08 }); burst(o, { at, len: 0.035, f0: 1500, q: 3, gain: 0.06 }); }
}

/** Poça se espalhando (morte): borbulhar grave e úmido. */
export function playPool(app, pos) {
  const o = out(app, pos, 0.7, 2, 'effects', 'pool');
  if (!o) return;
  burst(o, { len: 1.6, type: 'lowpass', f0: 500, f1: 180, q: 2, gain: 0.25, attack: 0.3 });
  for (let i = 0; i < 9; i++) tone(o, { at: 0.2 + Math.random() * 1.6, len: 0.07, f0: 260 + Math.random() * 200, f1: 650 + Math.random() * 300, gain: 0.07 });
}

/** Fogo pegando (whoosh). */
export function playIgnite(app, pos) {
  const o = out(app, pos, 0.8, 2, 'fire', 'ignite');
  if (!o) return;
  burst(o, { len: 0.8, f0: 260, f1: 1800, q: 0.8, gain: 0.45, attack: 0.12 });
  burst(o, { len: 0.5, type: 'lowpass', f0: 300, q: 0.7, gain: 0.3, attack: 0.05 });
}

/** Chiado de pavio / gás vazando. */
export function playHiss(app, pos, dur = 2) {
  const o = out(app, pos, 0.5, 2, 'fire', 'hiss');
  if (!o) return;
  burst(o, { len: dur, type: 'highpass', f0: 4200, q: 0.5, gain: 0.22, attack: 0.15 });
}

/** Estrondo grave (camada extra das explosões e do desabamento). */
export function playBoom(app, pos, power = 1) {
  const o = out(app, pos, Math.min(1.4, 0.6 + power * 0.4), 6, 'effects', 'boom');
  if (!o) return;
  tone(o, { len: 1.6, f0: 70, f1: 24, gain: 0.8 });
  burst(o, { len: 2.4, type: 'lowpass', f0: 900, f1: 80, q: 0.7, gain: 0.6, attack: 0.01 });
  for (let i = 0; i < 14; i++) burst(o, { at: 0.3 + Math.random() * 1.8, len: 0.06, f0: 1200 + Math.random() * 2500, q: 4, gain: 0.05 + Math.random() * 0.08 }); // destroços caindo
}

/** Rangido/estalo de estrutura cedendo (antes do desabamento). */
export function playCreak(app, pos) {
  const o = out(app, pos, 0.8, 5, 'effects', 'creak');
  if (!o) return;
  for (let i = 0; i < 3; i++) {
    const at = i * 0.38 + Math.random() * 0.15;
    burst(o, { at, len: 0.45, f0: 220 + Math.random() * 120, f1: 120, q: 9, gain: 0.35, attack: 0.05 });
    tone(o, { at, len: 0.4, type: 'sawtooth', f0: 70 + Math.random() * 40, f1: 45, gain: 0.08 });
  }
  burst(o, { at: 1.05, len: 0.25, f0: 2200, f1: 600, q: 1, gain: 0.5 }); // estalo da viga
}

// ---------------------------------------------------------------- fogo em loop (até N fontes)
let _crackle = null;
function crackleBuf(ctx) {
  if (_crackle && _crackle.sampleRate === ctx.sampleRate) return _crackle;
  const sr = ctx.sampleRate, len = sr * 4;
  const b = ctx.createBuffer(1, len, sr);
  const d = b.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < len; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.02; d[i] = lp * 0.9; } // ronco grave
  for (let k = 0; k < 420; k++) {
    const at = Math.floor(Math.random() * (len - sr * 0.05));
    const amp = Math.pow(Math.random(), 2.2) * 0.9;
    const dec = 0.002 + Math.random() * 0.012;
    const n = Math.floor(sr * dec * 5);
    for (let i = 0; i < n; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (sr * dec));
  }
  const fade = sr * 0.05; // costura suave do loop
  for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
  return (_crackle = b);
}

// Bug antigo (itens 5/54): sync() lia f.position, mas o FireSystem manda { pos } → o panner ficava parado na
// origem do mundo (0,0,0) e o fogo "vinha" sempre do centro do mapa (lado trocado/errado no fone) — e o
// TypeError ainda interrompia o resto do quadro do módulo. Agora a posição é a do incêndio e o som passa
// pela cadeia do motor (HRTF + paredes + reverb da sala) no sub-barramento "fire".
//
// V9 (1.5c): o crepitar é LOCAL. Antes: referência 2,5 m e alcance 60 m (3D até a CÂMERA), e fogueiras (mods/fires.js) + incêndios
// (destruction/fire.js) tinham 3 vozes CADA (+ a prévia) → fogo "estourado" pelo mapa. Agora:
//   - alcance por tamanho do fogo (fogueira/lareira ≈ 14 m, braseiro/lareira pequena ≈ 8–11 m, incêndio grande até 36 m), medido do "ouvido"
//     (foco da câmera/token) OU da câmera, o que estiver mais perto, com penalidade de andar (diferença de altura pesa o dobro);
//   - silêncio total além do alcance (o ganho cai a 0 e a voz é parada: não gasta fonte nem CPU);
//   - orçamento COMPARTILHADO entre todas as FireSounds: no máx. MAX_FIRE_VOICES vozes (as mais próximas) e soma de ganhos ≤ TOTAL_FIRE_GAIN.
export const MAX_FIRE_VOICES = 4;
export const TOTAL_FIRE_GAIN = 0.9;
const _fireReg = new Map(); // FireSounds → { t, c: [{ id, d, v }] } (candidatos de cada instância, ver _budget)
/** Alcance do crepitar (m) pelo tamanho do fogo: 8…14 m para fogos de cena, mais para incêndio grande (muitas árvores/prédio). */
export function fireRange(f) {
  if (f?.range > 0) return f.range;
  const s = f?.size || 1;
  return s <= 2.5 ? Math.min(14, Math.max(8, 7 + s * 5)) : Math.min(36, 14 + (s - 2.5) * 5);
}
/** Distância "de ouvido" até o fogo: mais perto entre o ouvido e a câmera; andares pesam o dobro (nada de ouvir o fogo do andar de baixo). */
export function earDist(audio, p) {
  const e = audio.earPosition || audio._listenerPos, l = audio._listenerPos || e;
  const one = q => { const dx = q[0] - p[0], dz = q[2] - p[2], dy = Math.max(0, Math.abs(q[1] - p[1]) - 1); return Math.hypot(dx, dz, dy * 2); };
  return Math.min(one(e), one(l));
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class FireSounds {
  constructor(app, max = 3) { this.app = app; this.max = max; this.slots = new Map(); }
  /**
   * V9 (1.5c): escolhe, entre TODAS as instâncias, as MAX_FIRE_VOICES vozes mais próximas e o fator que limita a soma dos ganhos.
   * → { allow: Set(ids desta instância), k }.
   */
  _budget(cand) {
    const now = performance.now();
    _fireReg.set(this, { t: now, c: cand });
    const all = [];
    for (const [inst, r] of _fireReg) {
      if (now - r.t > 2500) { _fireReg.delete(inst); continue; }
      for (const c of r.c) all.push({ inst, c });
    }
    all.sort((a, b) => a.c.d - b.c.d);
    const top = all.slice(0, MAX_FIRE_VOICES);
    const allow = new Set();
    let sum = 0;
    for (const { inst, c } of top) { sum += c.v; if (inst === this) allow.add(c.id); }
    return { allow, k: sum > TOTAL_FIRE_GAIN ? TOTAL_FIRE_GAIN / sum : 1 };
  }
  /** fires: [{ id, pos:[x,y,z] (ou position), size, range? }] já ordenados por proximidade. */
  sync(fires) {
    const audio = this.app.audio, ctx = audio?.context;
    if (!ctx || ctx.state !== 'running') return;
    // registro de sons do mestre (V5): crepitar trocado por um arquivo em loop, volume, tom ou mudo
    const ver = audio.sfxVersion || 0;
    if (ver !== this._ver) { this._ver = ver; this._rec = audio.sfxOf?.('fogo.crepitar') || null; if (this.slots.size) this.clear(); }
    const rec = this._rec;
    if (rec && (rec.mute || rec.volume <= 0)) return;
    const fileBuf = rec ? audio.sfxBuffer(rec) : null;
    // buffer dos estalos: sintetizado no worker (gunsounds); sem ele, aqui mesmo
    if (!this._buf) {
      if (this.app.gunSounds?.load) { if (!this._loading) { this._loading = true; this.app.gunSounds.load('fire-crackle', {}).then(b => { this._buf = b || crackleBuf(ctx); }); } return; }
      this._buf = crackleBuf(ctx);
    }
    // V9 (1.5c): candidatos = fogos dentro do alcance (ganho de alcance > 0); só os mais próximos (orçamento compartilhado) tocam
    const cand = [], by = new Map();
    for (const f of fires) {
      const p = f && (f.pos || f.position);
      if (!p) continue;
      const d = earDist(audio, p), range = fireRange(f);
      const rg = 1 - smooth(range * 0.55, range, d);
      if (rg < 0.01) continue;
      const base = Math.min(1, 0.35 + (f.size || 1) * 0.25) * (rec ? rec.volume : 1);
      cand.push({ id: f.id, d, v: base * rg });
      by.set(f.id, { f, rg, range });
    }
    cand.sort((a, b) => a.d - b.d);
    const { allow, k } = this._budget(cand);
    const want = new Map();
    for (const c of cand) { if (want.size >= this.max) break; if (allow.has(c.id)) want.set(c.id, by.get(c.id)); }
    for (const [id, s] of this.slots) if (!want.has(id)) { this._stop(s); this.slots.delete(id); }
    for (const [id, { f, rg, range }] of want) {
      const p = f.pos || f.position;
      let s = this.slots.get(id);
      if (!s) {
        const src = ctx.createBufferSource(); src.buffer = fileBuf || this._buf; src.loop = true;
        if (rec) src.playbackRate.value = rec.rate;
        const g = ctx.createGain(); g.gain.value = 0.0001;
        src.connect(g);
        // V9 (1.5c): a cadeia espacial cuida da direção/oclusão/reverb; o ALCANCE vem do ganho por distância de ouvido (abaixo).
        // maxDistance folgado (câmera alta no modo tático): o fade de alcance da cadeia só entra bem depois do corte local.
        const maxD = Math.min(90, Math.max(30, range * 2.2));
        const out = audio.spatialSource?.('fire', { refDistance: 2, maxDistance: maxD, rolloff: 1 });
        let pan = null;
        if (out) g.connect(out.input);
        else { // motor antigo: panner simples
          pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 2; pan.maxDistance = maxD;
          g.connect(pan); pan.connect(audio.buses?.fire || audio.buses?.effects || ctx.destination);
        }
        src.start(ctx.currentTime, Math.random() * 3);
        s = { src, g, out, pan, key: '' };
        this.slots.set(id, s);
      }
      // centro das chamas, um pouco acima (de onde o crepitar sai)
      const key = `${p[0].toFixed(2)},${p[1].toFixed(2)},${p[2].toFixed(2)}`;
      if (key !== s.key) {
        s.key = key;
        const y = p[1] + 0.3;
        if (s.out) s.out.setPosition([p[0], y, p[2]]);
        else if (s.pan.positionX) { s.pan.positionX.value = p[0]; s.pan.positionY.value = y; s.pan.positionZ.value = p[2]; }
      }
      // V9 (1.5c): volume do fogo × ganho de alcance (0 fora do alcance) × limite da soma entre todos os fogos
      const v = Math.min(1, 0.35 + (f.size || 1) * 0.25) * (rec ? rec.volume : 1) * rg * k;
      s.g.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.4);
    }
  }
  _stop(s) {
    try {
      const ctx = this.app.audio.context;
      s.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3);
      setTimeout(() => { try { s.src.stop(); s.g.disconnect(); s.pan?.disconnect(); s.out?.dispose(); } catch { /* ignora */ } }, 1200);
    } catch { /* ignora */ }
  }
  clear() { for (const s of this.slots.values()) this._stop(s); this.slots.clear(); _fireReg.delete(this); }
}
