// Motor de áudio espacial 3D (Web Audio API) — sem dependências.
// Barramentos: master ← { music (BGM/OST), ambience (camadas globais), effects (sons pontuais,
// one-shots, passos), voice (WebRTC) }. Sub-barramento com volume próprio no mixer: fire → effects.
// A música "geral" (trilha principal + camadas simultâneas) entra em music por musicMain, que é
// abaixado (ducking) quando o ouvinte está dentro de uma "música de área" que pede isso.
// Fontes espaciais passam por:
//   fonte → gain → lowpass (oclusão) → ganho de oclusão/alcance → panner HRTF → barramento
//                                                               └→ envio de reverb (zona da FONTE)
// Música de área: igual, mas SEM panner (não tem direção) e o volume cai com a distância do "ouvido".
// Trilhas do YouTube tocam num player IFrame escondido (fora do Web Audio): volume calculado em JS.
// Posições são arrays [x,y,z] (também aceita objetos {x,y,z}).

import { segmentsIntersect } from '../shared/geometry.js';

export const SYNTH_SOUNDS = [
  { id: 'dice', label: 'Dados rolando' },
  { id: 'door-open', label: 'Porta abrindo' },
  { id: 'door-close', label: 'Porta fechando' },
  { id: 'lock', label: 'Trancar' },
  { id: 'unlock', label: 'Destrancar' },
  { id: 'trap', label: 'Armadilha disparando' },
  { id: 'explosion', label: 'Explosão' },
  { id: 'heal', label: 'Cura' },
  { id: 'lever', label: 'Alavanca' },
  { id: 'chest', label: 'Baú abrindo' },
  { id: 'footstep', label: 'Passo' },
  { id: 'ping', label: 'Ping' },
  { id: 'notify', label: 'Notificação' },
  { id: 'hit', label: 'Golpe' },
  { id: 'magic', label: 'Magia' },
  { id: 'whoosh', label: 'Deslocamento de ar' },
  { id: 'glass', label: 'Vidro quebrando' },
  { id: 'thunder', label: 'Trovão (perto)' },
  { id: 'thunder-far', label: 'Trovão (longe)' },
  { id: 'stone-hit', label: 'Impacto em pedra' },
  { id: 'wood-hit', label: 'Impacto em madeira' },
  { id: 'metal-hit', label: 'Impacto em metal' },
  { id: 'wood-break', label: 'Madeira quebrando' },
  { id: 'rubble', label: 'Desmoronamento' },
  { id: 'stone-slide', label: 'Pedra deslizando (passagem secreta)' },
  { id: 'pickup', label: 'Pegar item' },
  { id: 'bell', label: 'Sino / alarme' },
];

/** Superfícies com som de passo próprio (ver proceduralTextures.SURFACES[].footstep). */
export const FOOTSTEP_SURFACES = ['stone', 'wood', 'grass', 'dirt', 'gravel', 'sand', 'snow', 'water', 'metal', 'carpet', 'tile'];

// passo genérico parametrizado: "baque" grave + textura de ruído + detalhe agudo
function stepSynth(k, t, r, { thump = 0.35, thumpF = 85, body = 0.5, lp = 700, bp = null, bpQ = 1.2, crunch = 0, crunchF = 3000, crunchN = 0, ring = null, splash = 0, dur = 0.09 }) {
  if (thump > 0) {
    const gt = k.env(t, 0.002, thump, 0.07);
    k.osc('sine', thumpF + r() * 30, t, 0.1, gt).frequency.exponentialRampToValueAtTime(thumpF * 0.55, t + 0.08);
  }
  if (body > 0) {
    const g = k.env(t, 0.004, body, dur + r() * 0.05);
    k.noise(t, dur + 0.1, bp ? k.filt('bandpass', bp + r() * bp * 0.4, bpQ, g) : k.filt('lowpass', lp + r() * lp * 0.6, 0.8, g));
  }
  for (let i = 0; i < crunchN; i++) {
    const tt = t + 0.01 + r() * 0.09;
    const gc = k.env(tt, 0.001, crunch * (0.5 + r() * 0.5), 0.015 + r() * 0.02);
    k.noise(tt, 0.04, k.filt('bandpass', crunchF * (0.7 + r() * 0.6), 3, gc));
  }
  if (ring) k.bell(t + 0.003, ring.map(f => f * (0.95 + r() * 0.1)), [0.06, 0.035, 0.02], 0.25);
  if (splash > 0) {
    const gs = k.env(t + 0.01, 0.02, splash, 0.22);
    k.noise(t, 0.3, k.filt('bandpass', 1300 + r() * 900, 0.9, gs));
    for (let i = 0; i < 4; i++) { const tt = t + 0.05 + r() * 0.15; const gd = k.env(tt, 0.002, 0.05, 0.05); k.osc('sine', 900 + r() * 1400, tt, 0.07, gd).frequency.exponentialRampToValueAtTime(1800 + r() * 900, tt + 0.05); }
  }
  return 0.35;
}


export const REVERB_PRESETS = [
  { id: 'cave', label: 'Caverna' },
  { id: 'carpet', label: 'Sala acarpetada' },
  { id: 'metal', label: 'Corredor metálico' },
  { id: 'hall', label: 'Salão' },
  { id: 'bathroom', label: 'Banheiro / azulejos' },
  { id: 'forest', label: 'Floresta / ar livre' },
];

const BUS_NAMES = ['music', 'ambience', 'effects', 'voice'];
// sub-barramentos: volume próprio no mixer pessoal, somado dentro do barramento pai
const SUB_BUSES = { fire: 'effects' };
const DEFAULT_VOLUMES = { master: 1, music: 0.6, ambience: 0.7, effects: 0.9, voice: 1, fire: 1 };
const MAX_ONESHOTS = 48;
const MAX_PADS = 24;      // botões da soundboard tocando ao mesmo tempo
const OCCLUSION_INTERVAL_MS = 125; // ~8 Hz por fonte

// ---------------------------------------------------------------- utilidades
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clampVol = v => clamp(Number.isFinite(+v) ? +v : 1, 0, 2);

function vec3(p) {
  if (!p) return null;
  if (Array.isArray(p) || ArrayBuffer.isView(p)) {
    const x = +p[0], y = +p[1], z = +p[2];
    return [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0, Number.isFinite(z) ? z : 0];
  }
  if (typeof p === 'object' && 'x' in p) return [+p.x || 0, +p.y || 0, +p.z || 0];
  return null;
}
const len3 = v => Math.hypot(v[0], v[1], v[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function norm3(v) { const l = len3(v); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null; }
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// V8 (1.5c): oclusão fracionária. Cada parede vale 1; porta/janela abertas deixam passar parte do som (fator de
// vazamento × abertura 0..1). O corte do passa-baixas segue esta tabela (interpolação em escala log):
//   sem obstrução 20 kHz · porta aberta (~0,15) ≈ 13 kHz · 1 parede ≈ 750 Hz · 2 paredes ≈ 560 Hz · 3+ ≈ 450 Hz
const OCC_CURVE = [[0, 20000], [0.1, 16500], [0.3, 8500], [0.5, 3200], [1, 750], [2, 560], [3, 450], [6, 350]];
export function occlusionCutoff(w) {
  if (!(w > 0)) return 20000;
  const C = OCC_CURVE;
  if (w >= C[C.length - 1][0]) return C[C.length - 1][1];
  for (let i = 1; i < C.length; i++) {
    if (w <= C[i][0]) {
      const [w0, f0] = C[i - 1], [w1, f1] = C[i], t = (w - w0) / (w1 - w0);
      return Math.exp(Math.log(f0) + (Math.log(f1) - Math.log(f0)) * t);
    }
  }
  return 350;
}
/** Ganho (linear) para `w` paredes equivalentes: −8 dB por parede, até −30 dB. */
export const occlusionGain = w => Math.pow(10, Math.max(-30, -8 * w) / 20);
const _loss = { w: 0, open: 0 };
/** Perda de uma linha: soma (1 − vazamento·abertura) dos segmentos cruzados; `open` = maior abertura cruzada. */
function lineLoss(grid, portals, ax, az, bx, bz, skip, out) {
  let w = 0, open = 0;
  if (grid) {
    const idx = grid.query(ax, az, bx, bz, grid._qo || (grid._qo = []));
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j], s = grid.segs[i];
      if (s === skip) continue;
      if (!segmentsIntersect(ax, az, bx, bz, grid.ax[i], grid.az[i], grid.bx[i], grid.bz[i])) continue;
      const o = s.open > 0 ? s.open : 0;
      w += 1 - (s.leak ?? 0.85) * o;
      if (o > open) open = o;
    }
  }
  if (portals) {
    for (let j = 0; j < portals.length; j++) {
      const s = portals[j];
      if (s === skip || !(s.open > 0.001)) continue;
      if (!segmentsIntersect(ax, az, bx, bz, s.a[0], s.a[1], s.b[0], s.b[1])) continue;
      w += 1 - (s.leak ?? 0.85) * s.open;
      if (s.open > open) open = s.open;
    }
  }
  out.w = w; out.open = open;
  return w;
}
/** Quantos dos 4 lados (raio de 8 m) têm parede fechada: ≥3 = ambiente fechado ("dentro"). */
function enclosedAt(grid, x, z) {
  let n = 0;
  for (let k = 0; k < 4; k++) {
    const dx = k === 0 ? 8 : k === 1 ? -8 : 0, dz = k === 2 ? 8 : k === 3 ? -8 : 0;
    const idx = grid.query(x, z, x + dx, z + dz, grid._qe || (grid._qe = []));
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j], s = grid.segs[i];
      if (!(s.sound && !(s.open > 0.5))) continue;
      if (segmentsIntersect(x, z, x + dx, z + dz, grid.ax[i], grid.az[i], grid.bx[i], grid.bz[i])) { n++; break; }
    }
  }
  return n;
}

const _warned = new Set();
function warnOnce(key, ...msg) { if (_warned.has(key)) return; _warned.add(key); console.warn(...msg); }

// ---------------------------------------------------------------- síntese procedural
const _noiseCache = new WeakMap();
function noiseBuffer(ctx) {
  let b = _noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    _noiseCache.set(ctx, b);
  }
  return b;
}

// "Kit" de blocos de síntese ligado a um contexto/destino.
function kit(ctx, out) {
  const nb = noiseBuffer(ctx);
  const k = {
    ctx, out,
    gain(v, to) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; },
    // envelope: ataque exponencial até o pico, sustenta "hold", decai até ~silêncio
    env(t, attack, peak, decay, hold = 0, to = out) {
      const g = ctx.createGain();
      const p = Math.max(0.0002, peak);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(p, t + Math.max(0.001, attack));
      if (hold > 0) g.gain.setValueAtTime(p, t + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + Math.max(0.005, decay));
      g.connect(to);
      return g;
    },
    osc(type, f, t, dur, to) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (to) o.connect(to);
      o.start(t); o.stop(t + dur + 0.05);
      return o;
    },
    noise(t, dur, to) {
      const s = ctx.createBufferSource();
      s.buffer = nb; s.loop = true;
      s.connect(to);
      s.start(t, Math.random() * (nb.duration - 0.2));
      s.stop(t + dur + 0.05);
      return s;
    },
    filt(type, f, q, to) {
      const fl = ctx.createBiquadFilter();
      fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      if (to) fl.connect(to);
      return fl;
    },
    // sino/metal: parciais senoidais com decaimentos diferentes
    bell(t, freqs, amps, decay) {
      freqs.forEach((f, i) => {
        const g = k.env(t, 0.002, amps[i] ?? amps[amps.length - 1], decay * (1 - i * 0.15));
        k.osc('sine', f, t, decay + 0.1, g);
      });
    },
  };
  return k;
}

// Cada síntese recebe (kit, tempoInicial, rnd) e retorna a duração em segundos.
const SYNTHS = {
  dice(k, t, r) {
    let tt = t;
    const hits = 6 + Math.floor(r() * 5);
    for (let i = 0; i < hits; i++) {
      const amp = 0.6 * Math.pow(0.8, i) * (0.6 + 0.4 * r());
      const g = k.env(tt, 0.001, amp, 0.025 + r() * 0.04);
      k.noise(tt, 0.08, k.filt('bandpass', 1500 + r() * 3000, 2 + r() * 5, g));
      const g2 = k.env(tt, 0.001, amp * 0.35, 0.03 + r() * 0.03);
      k.osc('triangle', 2200 + r() * 2800, tt, 0.07, g2);
      tt += 0.035 + r() * 0.1 * (1 + i * 0.2);
    }
    return tt - t + 0.15;
  },

  'door-open'(k, t, r) {
    const dur = 0.9 + r() * 0.5;
    const g = k.env(t, 0.06, 0.5, dur * 0.55, dur * 0.3);
    const o = k.osc('sawtooth', 45, t, dur, k.filt('bandpass', 650 + r() * 250, 7, g));
    o.connect(k.filt('bandpass', 1500 + r() * 400, 9, g));
    o.frequency.setValueAtTime(38 + r() * 10, t);
    o.frequency.linearRampToValueAtTime(70 + r() * 25, t + dur * 0.45);
    o.frequency.linearRampToValueAtTime(50 + r() * 15, t + dur);
    const lfo = k.osc('sine', 9 + r() * 6, t, dur);
    lfo.connect(k.gain(12, o.frequency));
    const gn = k.env(t, 0.05, 0.04, dur * 0.8);
    k.noise(t, dur, k.filt('bandpass', 2500, 1.5, gn));
    return dur + 0.1;
  },

  'door-close'(k, t, r) {
    const g = k.env(t, 0.003, 0.75, 0.3);
    const o = k.osc('sine', 120 + r() * 20, t, 0.35, g);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    const gn = k.env(t, 0.002, 0.5, 0.22);
    k.noise(t, 0.3, k.filt('lowpass', 380 + r() * 120, 0.8, gn));
    for (const dt of [0.035, 0.085]) {
      const gc = k.env(t + dt, 0.001, 0.22, 0.03);
      k.noise(t + dt, 0.05, k.filt('bandpass', 3200 + r() * 800, 4, gc));
    }
    for (let i = 0; i < 4; i++) {
      const tt = t + 0.12 + i * 0.045 + r() * 0.02;
      const gr = k.env(tt, 0.001, 0.06 * (1 - i / 5), 0.03);
      k.noise(tt, 0.05, k.filt('bandpass', 1100 + r() * 500, 3, gr));
    }
    return 0.7;
  },

  lock(k, t, r) {
    [0, 0.11].forEach((dt, i) => {
      const g = k.env(t + dt, 0.001, 0.45, 0.03);
      k.noise(t + dt, 0.05, k.filt('bandpass', 2600 + i * 700 + r() * 300, 6, g));
    });
    k.bell(t + 0.11, [1950, 3170, 4400], [0.08, 0.04, 0.02], 0.25);
    return 0.5;
  },

  unlock(k, t, r) {
    [0, 0.07, 0.16].forEach((dt, i) => {
      const g = k.env(t + dt, 0.001, 0.4, 0.025);
      k.noise(t + dt, 0.05, k.filt('bandpass', 3400 - i * 500 + r() * 300, 6, g));
    });
    k.bell(t + 0.16, [2300, 3600], [0.07, 0.03], 0.2);
    return 0.5;
  },

  trap(k, t, r) {
    const gs = k.env(t, 0.001, 0.6, 0.07);
    k.noise(t, 0.1, k.filt('bandpass', 2400, 1, gs));
    const gc = k.env(t, 0.001, 0.4, 0.14);
    k.osc('sine', 1700, t, 0.2, gc).frequency.exponentialRampToValueAtTime(160, t + 0.12);
    k.bell(t + 0.02, [410 + r() * 30, 1137, 1876, 2690], [0.16, 0.1, 0.07, 0.05], 0.9);
    const gt = k.env(t + 0.01, 0.002, 0.5, 0.2);
    k.osc('sine', 90, t + 0.01, 0.25, gt).frequency.exponentialRampToValueAtTime(45, t + 0.2);
    return 1.2;
  },

  // trovão: estalo brilhante + ronco grave longo com modulação lenta
  thunder(k, t, r) {
    const crack = k.env(t, 0.004, 0.55, 0.35);
    k.noise(t, 0.45, k.filt('highpass', 1200, 0.5, crack));
    const rumble = k.env(t + 0.05, 0.25, 0.75, 4.5 + r() * 2, 0.6);
    const lp = k.filt('lowpass', 900, 0.8, rumble);
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 5);
    // pulsos irregulares do ronco
    const am = k.ctx.createGain();
    am.connect(lp);
    for (let i = 0; i < 9; i++) {
      const tt = t + 0.1 + i * (0.35 + r() * 0.45);
      am.gain.setTargetAtTime(0.35 + r() * 0.65, tt, 0.12);
    }
    k.noise(t, 7, am);
    const sub = k.env(t + 0.05, 0.3, 0.45, 4);
    k.osc('sine', 48 + r() * 10, t, 5, sub).frequency.exponentialRampToValueAtTime(30, t + 4);
    return 7.5;
  },
  'thunder-far'(k, t, r) {
    const rumble = k.env(t, 0.6, 0.35, 5 + r() * 2, 0.8);
    const lp = k.filt('lowpass', 380, 0.7, rumble);
    k.noise(t, 7.5, lp);
    return 8;
  },

  explosion(k, t, r) {
    const g = k.env(t, 0.008, 0.7, 2.2);
    const lp = k.filt('lowpass', 3500, 0.7, g);
    lp.frequency.setValueAtTime(3500, t);
    lp.frequency.exponentialRampToValueAtTime(110, t + 1.9);
    k.noise(t, 2.4, lp);
    const gs = k.env(t, 0.005, 0.55, 1.5);
    k.osc('sine', 72, t, 1.7, gs).frequency.exponentialRampToValueAtTime(26, t + 1.4);
    for (let i = 0; i < 10; i++) {
      const tt = t + r() * 0.7;
      const gc = k.env(tt, 0.001, 0.15 * r(), 0.02 + r() * 0.04);
      k.noise(tt, 0.08, k.filt('bandpass', 600 + r() * 2500, 2, gc));
    }
    return 2.5;
  },

  heal(k, t) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const tt = t + i * 0.09;
      const g = k.env(tt, 0.02, 0.16, 0.9);
      k.osc('sine', f, tt, 1, g);
      k.osc('sine', f * 1.004, tt, 1, g);
      k.osc('triangle', f * 2, tt, 0.6, k.gain(0.15, g));
    });
    const gn = k.env(t, 0.25, 0.05, 0.9);
    k.noise(t, 1.3, k.filt('highpass', 6000, 0.7, gn));
    return 1.4;
  },

  lever(k, t, r) {
    for (let i = 0; i < 5; i++) {
      const tt = t + i * 0.055 + r() * 0.01;
      const g = k.env(tt, 0.001, 0.25, 0.02);
      k.noise(tt, 0.04, k.filt('bandpass', 2000 + r() * 500, 3, g));
    }
    const tc = t + 0.3;
    const g = k.env(tc, 0.003, 0.55, 0.16);
    k.osc('sine', 150, tc, 0.2, g).frequency.exponentialRampToValueAtTime(65, tc + 0.15);
    const gn = k.env(tc, 0.002, 0.3, 0.12);
    k.noise(tc, 0.15, k.filt('lowpass', 650, 0.8, gn));
    k.bell(tc, [640, 1450], [0.07, 0.04], 0.35);
    return 0.8;
  },

  chest(k, t, r) {
    const dur = 0.55 + r() * 0.2;
    const g = k.env(t, 0.05, 0.28, dur * 0.6, dur * 0.25);
    const o = k.osc('sawtooth', 32, t, dur, k.filt('bandpass', 480 + r() * 120, 6, g));
    o.connect(k.filt('bandpass', 1050 + r() * 200, 8, g));
    o.frequency.setValueAtTime(30, t);
    o.frequency.linearRampToValueAtTime(52 + r() * 10, t + dur);
    const tt = t + dur;
    const gt = k.env(tt, 0.003, 0.6, 0.25);
    k.osc('sine', 95, tt, 0.3, gt).frequency.exponentialRampToValueAtTime(48, tt + 0.2);
    const gn = k.env(tt, 0.002, 0.35, 0.18);
    k.noise(tt, 0.2, k.filt('lowpass', 420, 0.8, gn));
    return dur + 0.4;
  },

  footstep(k, t, r) {
    const g = k.env(t, 0.004, 0.5, 0.08 + r() * 0.05);
    k.noise(t, 0.15, k.filt('lowpass', 450 + r() * 700, 0.8, g));
    const gt = k.env(t, 0.002, 0.35, 0.07);
    k.osc('sine', 85 + r() * 35, t, 0.1, gt).frequency.exponentialRampToValueAtTime(48, t + 0.08);
    const ts = t + 0.04 + r() * 0.03;
    const gs = k.env(ts, 0.01, 0.05 + r() * 0.04, 0.07);
    k.noise(ts, 0.12, k.filt('bandpass', 2200 + r() * 1200, 1.2, gs));
    return 0.25;
  },

  // passos por superfície
  'step-stone'(k, t, r) { return stepSynth(k, t, r, { thump: 0.3, body: 0.35, bp: 1800, bpQ: 1.5, crunch: 0.12, crunchN: 2, crunchF: 4200, dur: 0.05 }); },
  'step-tile'(k, t, r) { return stepSynth(k, t, r, { thump: 0.25, body: 0.3, bp: 2600, bpQ: 2, crunch: 0.18, crunchN: 1, crunchF: 5200, dur: 0.04 }); },
  'step-wood'(k, t, r) { return stepSynth(k, t, r, { thump: 0.55, thumpF: 120, body: 0.35, bp: 600, bpQ: 2.5, dur: 0.08, ring: r() < 0.25 ? [310, 520, 760] : null }); },
  'step-grass'(k, t, r) { return stepSynth(k, t, r, { thump: 0.1, body: 0.22, bp: 3500, bpQ: 0.7, crunch: 0.1, crunchN: 6, crunchF: 5000, dur: 0.16 }); },
  'step-dirt'(k, t, r) { return stepSynth(k, t, r, { thump: 0.35, thumpF: 70, body: 0.45, lp: 500, crunch: 0.05, crunchN: 3, crunchF: 2500, dur: 0.1 }); },
  'step-gravel'(k, t, r) { return stepSynth(k, t, r, { thump: 0.2, body: 0.3, bp: 2200, bpQ: 0.8, crunch: 0.22, crunchN: 10, crunchF: 3800, dur: 0.14 }); },
  'step-sand'(k, t, r) { return stepSynth(k, t, r, { thump: 0.1, body: 0.4, bp: 1600, bpQ: 0.6, crunch: 0.04, crunchN: 4, crunchF: 6000, dur: 0.18 }); },
  'step-snow'(k, t, r) { return stepSynth(k, t, r, { thump: 0.15, thumpF: 60, body: 0.35, bp: 900, bpQ: 1.2, crunch: 0.16, crunchN: 8, crunchF: 1800, dur: 0.2 }); },
  'step-water'(k, t, r) { return stepSynth(k, t, r, { thump: 0.15, body: 0.1, lp: 400, splash: 0.35, dur: 0.1 }); },
  'step-metal'(k, t, r) { return stepSynth(k, t, r, { thump: 0.3, thumpF: 140, body: 0.25, bp: 2400, bpQ: 3, dur: 0.05, ring: [430, 1170, 2210] }); },
  'step-carpet'(k, t, r) { return stepSynth(k, t, r, { thump: 0.3, thumpF: 70, body: 0.15, lp: 300, dur: 0.06 }); },

  // estruturas e objetos
  'stone-hit'(k, t, r) {
    const g = k.env(t, 0.001, 0.8, 0.25);
    k.noise(t, 0.3, k.filt('lowpass', 900 + r() * 400, 0.7, g));
    const gt = k.env(t, 0.001, 0.6, 0.18);
    k.osc('sine', 70 + r() * 20, t, 0.25, gt).frequency.exponentialRampToValueAtTime(35, t + 0.2);
    for (let i = 0; i < 6; i++) { const tt = t + 0.05 + r() * 0.35; const gc = k.env(tt, 0.001, 0.12 * r(), 0.03); k.noise(tt, 0.05, k.filt('bandpass', 2500 + r() * 2000, 4, gc)); }
    return 0.6;
  },
  'wood-hit'(k, t, r) {
    const g = k.env(t, 0.001, 0.7, 0.12);
    k.noise(t, 0.2, k.filt('bandpass', 500 + r() * 200, 2.5, g));
    const gt = k.env(t, 0.001, 0.5, 0.15);
    k.osc('triangle', 160 + r() * 40, t, 0.2, gt).frequency.exponentialRampToValueAtTime(90, t + 0.12);
    return 0.4;
  },
  'metal-hit'(k, t, r) {
    const g = k.env(t, 0.001, 0.6, 0.08);
    k.noise(t, 0.1, k.filt('bandpass', 3000, 2, g));
    k.bell(t, [320 + r() * 40, 870, 1530, 2650, 3900].map(f => f * (0.95 + r() * 0.1)), [0.3, 0.2, 0.14, 0.08, 0.05], 1.4);
    return 1.6;
  },
  'wood-break'(k, t, r) {
    for (let i = 0; i < 7; i++) {
      const tt = t + i * (0.03 + r() * 0.05);
      const g = k.env(tt, 0.001, 0.55 * (1 - i / 9), 0.06 + r() * 0.05);
      k.noise(tt, 0.12, k.filt('bandpass', 700 + r() * 1800, 2 + r() * 3, g));
    }
    const gt = k.env(t, 0.002, 0.6, 0.3);
    k.osc('sine', 90, t, 0.35, gt).frequency.exponentialRampToValueAtTime(40, t + 0.3);
    return 0.9;
  },
  rubble(k, t, r) {
    const dur = 1.6 + r() * 0.6;
    const g = k.env(t, 0.02, 0.9, dur * 0.7, dur * 0.2);
    k.noise(t, dur, k.filt('lowpass', 380, 0.7, g));
    const gt = k.env(t, 0.005, 0.8, 0.6);
    k.osc('sine', 55, t, 0.7, gt).frequency.exponentialRampToValueAtTime(28, t + 0.6);
    for (let i = 0; i < 26; i++) {
      const tt = t + r() * dur;
      const gc = k.env(tt, 0.001, 0.08 + r() * 0.2, 0.03 + r() * 0.06);
      k.noise(tt, 0.1, k.filt('bandpass', 600 + r() * 3000, 2 + r() * 4, gc));
    }
    return dur + 0.3;
  },
  'stone-slide'(k, t, r) {
    const dur = 1.8;
    const g = k.env(t, 0.15, 0.6, 0.4, dur - 0.5);
    const n = k.noise(t, dur, k.filt('lowpass', 260, 1.2, g));
    const lfo = k.osc('sine', 7 + r() * 4, t, dur);
    const lg = k.gain(0.25, g.gain);
    lfo.connect(lg);
    const gr = k.env(t, 0.2, 0.25, 0.4, dur - 0.6);
    k.osc('sawtooth', 38, t, dur, k.filt('lowpass', 160, 2, gr));
    const ge = k.env(t + dur - 0.1, 0.002, 0.7, 0.3);
    k.osc('sine', 60, t + dur - 0.1, 0.35, ge).frequency.exponentialRampToValueAtTime(30, t + dur + 0.2);
    return dur + 0.4;
  },
  pickup(k, t, r) {
    const g = k.env(t, 0.005, 0.18, 0.12);
    k.osc('triangle', 880, t, 0.15, g).frequency.exponentialRampToValueAtTime(1500, t + 0.1);
    k.bell(t + 0.07, [1760, 2640], [0.1, 0.05], 0.3);
    return 0.45;
  },
  bell(k, t, r) {
    for (let i = 0; i < 3; i++) k.bell(t + i * 0.55, [520, 1240, 1980, 2820], [0.35, 0.18, 0.1, 0.06], 1.6);
    return 2.8;
  },

  ping(k, t) {
    k.bell(t, [880, 1320, 2637], [0.32, 0.12, 0.05], 0.9);
    return 1.0;
  },

  notify(k, t) {
    const g1 = k.env(t, 0.008, 0.18, 0.35);
    k.osc('sine', 660, t, 0.4, g1);
    k.osc('triangle', 1320, t, 0.3, k.gain(0.2, g1));
    const t2 = t + 0.12;
    const g2 = k.env(t2, 0.008, 0.18, 0.45);
    k.osc('sine', 990, t2, 0.5, g2);
    k.osc('triangle', 1980, t2, 0.4, k.gain(0.2, g2));
    return 0.7;
  },

  hit(k, t, r) {
    const g = k.env(t, 0.002, 0.55, 0.08);
    k.noise(t, 0.12, k.filt('bandpass', 800 + r() * 400, 1.2, g));
    const gt = k.env(t, 0.002, 0.5, 0.15);
    k.osc('sine', 170, t, 0.2, gt).frequency.exponentialRampToValueAtTime(58, t + 0.14);
    const gc = k.env(t, 0.001, 0.18, 0.02);
    k.noise(t, 0.04, k.filt('highpass', 3000, 0.7, gc));
    return 0.35;
  },

  magic(k, t, r) {
    const dur = 1.6;
    for (let i = 0; i < 5; i++) {
      const base = 380 * (1 + i * 0.5) * (1 + r() * 0.02);
      const trem = k.gain(0.6, k.out);
      const lfo = k.osc('sine', 5 + i * 1.3, t, dur);
      lfo.connect(k.gain(0.4, trem.gain));
      const ti = t + i * 0.05;
      const g = k.env(ti, 0.18, 0.1, dur - 0.25, 0, trem);
      k.osc('sine', base, ti, dur, g).frequency.exponentialRampToValueAtTime(base * 2, t + dur);
    }
    const gn = k.env(t, 0.3, 0.18, 1.2);
    const bp = k.filt('bandpass', 800, 5, gn);
    bp.frequency.setValueAtTime(800, t);
    bp.frequency.exponentialRampToValueAtTime(5200, t + 1.4);
    k.noise(t, dur, bp);
    return dur + 0.2;
  },

  whoosh(k, t, r) {
    const g = k.env(t, 0.2, 0.45, 0.35);
    const bp = k.filt('bandpass', 300, 1.5, g);
    bp.frequency.setValueAtTime(300, t);
    bp.frequency.exponentialRampToValueAtTime(2000 + r() * 800, t + 0.22);
    bp.frequency.exponentialRampToValueAtTime(350, t + 0.55);
    k.noise(t, 0.6, bp);
    return 0.65;
  },

  glass(k, t, r) {
    const g0 = k.env(t, 0.001, 0.45, 0.25);
    k.noise(t, 0.3, k.filt('highpass', 2200, 0.7, g0));
    for (let i = 0; i < 16; i++) {
      const tt = t + r() * r() * 0.55;
      const g = k.env(tt, 0.001, 0.22 * (1 - i / 18), 0.03 + r() * 0.06);
      k.noise(tt, 0.1, k.filt('bandpass', 3000 + r() * 6000, 8, g));
    }
    for (let i = 0; i < 6; i++) k.bell(t + r() * 0.35, [2000 + r() * 4500], [0.05], 0.2 + r() * 0.3);
    return 1.0;
  },
};

export const isSynthSound = name => Object.prototype.hasOwnProperty.call(SYNTHS, name);

/** Sintetiza um som nomeado em qualquer BaseAudioContext. Retorna a duração (s) ou 0. */
export function synthesize(ctx, name, destination, when = ctx.currentTime, rnd = Math.random) {
  const fn = SYNTHS[name];
  if (!fn) return 0;
  return fn(kit(ctx, destination), when, rnd);
}

// ---------------------------------------------------------------- respostas de impulso (reverb)
// rt = tempo de decaimento de 60 dB; damp = corte do lowpass no início → fim da cauda.
const IR_DEFS = {
  cave: { rt: 3.6, len: 4.2, damp: [5000, 700], pre: 0.03, tail: 0.9, out: 1.0,
    early: [[0.06, 0.5], [0.11, 0.38], [0.19, 0.3], [0.31, 0.24], [0.47, 0.16]] },
  carpet: { rt: 0.25, len: 0.35, damp: [3500, 900], pre: 0.003, tail: 0.6, out: 0.6,
    early: [[0.006, 0.35], [0.013, 0.2]] },
  metal: { rt: 1.9, len: 2.3, damp: [12000, 5000], pre: 0.008, tail: 0.8, out: 0.75,
    early: [[0.012, 0.4], [0.021, 0.3], [0.034, 0.25]],
    comb: [[0.0043, 0.72], [0.0067, 0.66], [0.0101, 0.6]] },
  hall: { rt: 2.4, len: 2.9, damp: [8000, 2000], pre: 0.025, tail: 0.85, out: 0.9,
    early: [[0.03, 0.4], [0.045, 0.3], [0.07, 0.25], [0.09, 0.2]] },
  bathroom: { rt: 1.0, len: 1.3, damp: [14000, 6000], pre: 0.002, tail: 0.7, out: 0.8,
    early: [[0.004, 0.5], [0.009, 0.42], [0.014, 0.36], [0.019, 0.3], [0.026, 0.26], [0.033, 0.22], [0.041, 0.18]] },
  forest: { rt: 0.5, len: 0.9, damp: [5000, 1800], pre: 0.02, tail: 0.12, out: 0.55,
    early: [[0.05, 0.18], [0.11, 0.12], [0.19, 0.08], [0.32, 0.05]] },
};

/** Gera uma resposta de impulso estéreo (ruído × decaimento exponencial filtrado) para o preset. */
export function buildImpulseResponse(ctx, preset) {
  const def = IR_DEFS[preset] || IR_DEFS.hall;
  const sr = ctx.sampleRate;
  const n = Math.max(2, Math.floor(def.len * sr));
  const buf = ctx.createBuffer(2, n, sr);
  const pre = Math.floor(def.pre * sr);
  const decayPerSample = Math.pow(10, -3 / (def.rt * sr));
  const lnRatio = Math.log(def.damp[1] / def.damp[0]);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    // cauda difusa (canais com ruído independente = descorrelação estéreo)
    let amp = def.tail, y = 0;
    const fadeLen = 0.008 * sr;
    for (let i = pre; i < n; i++) {
      const j = i - pre;
      const x = (Math.random() * 2 - 1) * amp * Math.min(1, j / fadeLen);
      amp *= decayPerSample;
      const fc = def.damp[0] * Math.exp(lnRatio * Math.min(1, j / n));
      const a = 1 - Math.exp(-2 * Math.PI * fc / sr);
      y += a * (x - y);
      d[i] = y;
    }
    // reflexões iniciais (pequenas rajadas, levemente diferentes por canal)
    for (const [time, g] of def.early) {
      const tt = def.pre + time * (ch ? 1.07 : 1) + (Math.random() - 0.5) * 0.0015;
      const idx = Math.floor(tt * sr);
      const sign = Math.random() < 0.5 ? -1 : 1;
      for (let j = 0; j < 48 && idx + j < n; j++) d[idx + j] += sign * g * Math.exp(-j / 8) * (j % 2 ? -0.6 : 1);
    }
    // ressonâncias metálicas: filtros pente em paralelo + bloqueio de DC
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
      for (let i = 0; i < n; i++) {
        const x = orig[i] * 0.4 + sum[i] * 0.6;
        py = x - px + 0.995 * py; px = x;
        d[i] = py;
      }
    }
    // fade-out final evita clique
    const fo = Math.min(n, Math.floor(0.05 * sr));
    for (let i = 0; i < fo; i++) d[n - 1 - i] *= i / fo;
  }
  return buf;
}

// ---------------------------------------------------------------- trilha de mídia (streaming)
// HTMLAudioElement + MediaElementSource: baixo uso de memória e sincronia via currentTime.
class MediaTrack {
  constructor(engine, url, dest) {
    this.engine = engine;
    this.url = url;
    this.dead = false;
    this.key = null;
    this.state = null;
    this.loop = true;
    this._pauseTimer = 0;
    const el = this.el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    el.src = url;
    this.gain = engine.ctx.createGain();
    this.gain.gain.value = 0;
    try {
      this.source = engine.ctx.createMediaElementSource(el);
      this.source.connect(this.gain);
    } catch (e) {
      console.warn('[áudio] falha ao criar fonte de mídia:', url, e);
    }
    this.gain.connect(dest);
    this.ready = new Promise(resolve => {
      if (el.readyState >= 1) return resolve(true);
      const cleanup = () => { el.removeEventListener('loadedmetadata', ok); el.removeEventListener('error', bad); };
      const ok = () => { cleanup(); resolve(true); };
      const bad = () => { cleanup(); console.warn(`[áudio] não foi possível carregar "${url}"`); resolve(false); };
      el.addEventListener('loadedmetadata', ok);
      el.addEventListener('error', bad);
    });
  }

  get duration() { return this.el.duration; }
  get currentTime() { return this.el.currentTime; }
  refreshVolume() { /* volume já está no grafo do Web Audio */ }

  /** Posição esperada (s) a partir do relógio do servidor; null = já terminou (sem loop). */
  expectedPosition() {
    const s = this.state || {};
    let pos = +s.offset || 0;
    if (s.startedAt) pos += (this.engine._serverNow() - s.startedAt) / 1000;
    if (pos < 0) pos = 0;
    const d = this.duration;
    if (Number.isFinite(d) && d > 0) {
      if (this.loop) pos %= d;
      else if (pos >= d - 0.05) return null;
    }
    return pos;
  }

  apply(s, fade = 0.5) {
    if (this.dead) return;
    this.state = s;
    const playing = s.playing !== false;
    this.loop = s.loop !== false;
    this.el.loop = this.loop;
    const vol = clampVol(s.volume ?? 1);
    const key = `${playing}|${s.startedAt ?? ''}|${s.offset ?? 0}`;
    const changed = key !== this.key;
    this.key = key;
    clearTimeout(this._pauseTimer);

    if (!playing) {
      const f = Math.min(fade, 0.4);
      this.engine._fade(this.gain.gain, 0, f);
      this._pauseTimer = setTimeout(() => { if (!this.dead && this.state === s) this.el.pause(); }, f * 1000 + 60);
      return;
    }
    if (changed || this.el.paused) {
      this.ready.then(ok => {
        if (!ok || this.dead || this.state !== s) return;
        const pos = this.expectedPosition();
        if (pos == null) { this.engine._fade(this.gain.gain, 0, 0.2); this.el.pause(); return; }
        if (changed) { try { this.el.currentTime = pos; } catch { /* sem seek */ } }
        const p = this.el.play();
        if (p && p.catch) p.catch(e => {
          if (e && e.name !== 'AbortError') console.warn('[áudio] reprodução bloqueada/falhou:', this.url, e.name || e);
        });
        this.engine._fade(this.gain.gain, vol, fade);
      });
    } else {
      this.engine._fade(this.gain.gain, vol, clamp(fade, 0.05, 0.5));
    }
  }

  /** Corrige deriva em relação ao relógio do servidor. */
  resync() {
    const s = this.state;
    if (this.dead || !s || s.playing === false || !s.startedAt || this.el.paused || this.el.seeking) return;
    const exp = this.expectedPosition();
    if (exp == null) return;
    const d = this.el.duration;
    let diff = Math.abs(this.el.currentTime - exp);
    if (this.loop && Number.isFinite(d) && d > 0) diff = Math.min(diff, d - diff);
    if (diff > 0.35) { try { this.el.currentTime = exp; } catch { /* ignora */ } }
  }

  stop(fade = 1) {
    if (this.dead) return;
    this.dead = true;
    clearTimeout(this._pauseTimer);
    this.engine._fade(this.gain.gain, 0, fade);
    setTimeout(() => {
      try { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); } catch { /* ignora */ }
      try { this.source?.disconnect(); this.gain.disconnect(); } catch { /* ignora */ }
    }, fade * 1000 + 80);
  }
}

// ---------------------------------------------------------------- YouTube (player IFrame escondido)
/** Lê um link do YouTube (watch, youtu.be, shorts, embed, music, ou só o ID) → { id, start } ou null. */
export function parseYouTube(link) {
  const s = String(link || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s, start: 0 };
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else id = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname)?.[1] || null;
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  // ?t=90 | ?t=1m30s | ?start=90
  const t = u.searchParams.get('t') || u.searchParams.get('start') || '';
  let start = 0;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  if (t && m) start = (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return { id, start };
}

let _ytApi = null, _ytFailAt = 0;
/** Carrega a API IFrame do YouTube uma vez → Promise<YT|null> (null = sem internet/bloqueado). */
export function loadYouTubeAPI(timeout = 12000) {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (_ytApi) return _ytApi;
  if (Date.now() - _ytFailAt < 20000) return Promise.resolve(null); // falhou há pouco: não insiste a cada faixa
  _ytApi = new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => finish(null), timeout);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch { /* ignora */ } finish(window.YT || null); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => finish(null);
    document.head.appendChild(s);
  }).then(yt => {
    if (!yt) { _ytApi = null; _ytFailAt = Date.now(); }
    return yt;
  });
  return _ytApi;
}

const YT_ERRORS = { 2: 'link inválido', 5: 'o player não conseguiu tocar', 100: 'vídeo não encontrado ou privado', 101: 'o dono do vídeo não permite tocar fora do YouTube', 150: 'o dono do vídeo não permite tocar fora do YouTube' };

/** Trilha do YouTube com a mesma interface de MediaTrack (apply/resync/stop/expectedPosition). */
class YTTrack {
  constructor(engine, videoId) {
    this.engine = engine;
    this.yt = videoId;
    this.url = 'yt:' + videoId;
    this.dead = false;
    this.failed = false;
    this.key = null;
    this.state = null;
    this.loop = true;
    this.title = '';
    this.player = null;
    this._env = 0;          // envelope de fade (0..1)
    this._pct = -1;
    this._fadeT = 0;
    this._pauseTimer = 0;
    const el = this.el = document.createElement('div');
    engine._ytHost().appendChild(el);
    this.ready = loadYouTubeAPI().then(YT => new Promise(resolve => {
      if (this.dead) return resolve(false);
      if (!YT) { this.failed = true; engine._warn('yt-api', '⚠️ Não foi possível carregar o player do YouTube (sem internet ou bloqueado pela rede). As músicas de arquivo continuam funcionando.'); return resolve(false); }
      const giveUp = setTimeout(() => { this.failed = true; resolve(false); }, 20000);
      try {
        this.player = new YT.Player(el, {
          videoId, width: 200, height: 200,
          playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => { clearTimeout(giveUp); this._pct = -1; this.refreshVolume(); try { this.title = this.player.getVideoData?.().title || ''; } catch { /* ignora */ } resolve(true); },
            onError: e => {
              clearTimeout(giveUp);
              this.failed = true;
              engine._warn('yt-err:' + videoId, `⚠️ YouTube: ${YT_ERRORS[e?.data] || 'erro ' + e?.data} (${videoId}).`);
              resolve(false);
            },
            onStateChange: e => this._onState(e.data),
          },
        });
      } catch (e) { clearTimeout(giveUp); this.failed = true; console.warn('[áudio] YouTube:', e); resolve(false); }
    }));
  }

  get duration() { try { const d = this.player?.getDuration?.(); return d > 0 ? d : NaN; } catch { return NaN; } }
  get currentTime() { try { return this.player?.getCurrentTime?.() ?? NaN; } catch { return NaN; } }

  expectedPosition() { return MediaTrack.prototype.expectedPosition.call(this); }

  _onState(st) {
    if (this.dead) return;
    if (st === 1 && !this.title) { try { this.title = this.player.getVideoData?.().title || ''; } catch { /* ignora */ } }
    // 0 = terminou: com repetição, volta para a posição esperada (o YouTube não repete sozinho)
    if (st === 0 && this.loop && this.state?.playing !== false) this._kick(true);
  }

  /** (Re)começa a tocar na posição esperada. */
  _kick(seek) {
    const p = this.player;
    if (!p?.playVideo || this.dead) return;
    const pos = this.expectedPosition();
    if (pos == null) { try { p.pauseVideo(); } catch { /* ignora */ } return; }
    try {
      if (seek) p.seekTo(pos, true);
      p.playVideo();
    } catch { /* ignora */ }
    // autoplay bloqueado pelo navegador: avisa e tenta de novo no próximo clique
    clearTimeout(this._blockT);
    this._blockT = setTimeout(() => {
      if (this.dead || this.state?.playing === false) return;
      let s = -1;
      try { s = p.getPlayerState(); } catch { /* ignora */ }
      if (s !== 1 && s !== 3) this.engine._ytBlocked(this);
    }, 3500);
  }

  apply(s, fade = 0.5) {
    if (this.dead) return;
    this.state = s;
    const playing = s.playing !== false;
    this.loop = s.loop !== false;
    const key = `${playing}|${s.startedAt ?? ''}|${s.offset ?? 0}`;
    const changed = key !== this.key;
    this.key = key;
    clearTimeout(this._pauseTimer);
    if (!playing) {
      const f = Math.min(fade, 0.4);
      this._fadeTo(0, f);
      this._pauseTimer = setTimeout(() => { if (!this.dead && this.state === s) { try { this.player?.pauseVideo(); } catch { /* ignora */ } } }, f * 1000 + 60);
      return;
    }
    this.ready.then(ok => {
      if (!ok || this.dead || this.state !== s) return;
      let st = -1;
      try { st = this.player.getPlayerState(); } catch { /* ignora */ }
      if (changed || st !== 1) this._kick(changed || st === 0 || st === 5 || st === -1);
      this._fadeTo(1, changed ? fade : clamp(fade, 0.05, 0.5));
    });
  }

  /** Volume efetivo = fade × volume da faixa × (Geral × Música × ducking) do mixer. */
  refreshVolume() {
    const p = this.player;
    if (!p?.setVolume) return;
    const v = this._env * clampVol(this.state?.volume ?? 1) * this.engine._musicMainGain();
    const pct = Math.round(clamp(v, 0, 1) * 100);
    if (pct === this._pct) return;
    this._pct = pct;
    try { p.setVolume(pct); if (pct > 0 && p.isMuted?.()) p.unMute(); } catch { /* ignora */ }
  }

  _fadeTo(v, dur, done) {
    clearInterval(this._fadeT);
    const from = this._env, t0 = performance.now(), ms = Math.max(0, dur * 1000);
    if (ms < 30) { this._env = v; this.refreshVolume(); done?.(); return; }
    this._fadeT = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      this._env = from + (v - from) * k;
      this.refreshVolume();
      if (k >= 1) { clearInterval(this._fadeT); done?.(); }
    }, 50);
  }

  resync() {
    const s = this.state;
    if (this.dead || !s || s.playing === false || !this.player?.getPlayerState) return;
    let st = -1;
    try { st = this.player.getPlayerState(); } catch { return; }
    if (st !== 1) { if (st === 2 || st === 5 || st === -1) this._kick(true); return; }
    const exp = this.expectedPosition();
    if (exp == null) return;
    const d = this.duration;
    let diff = Math.abs(this.currentTime - exp);
    if (this.loop && Number.isFinite(d) && d > 0) diff = Math.min(diff, d - diff);
    if (diff > 1.0) { try { this.player.seekTo(exp, true); } catch { /* ignora */ } }
  }

  stop(fade = 1) {
    if (this.dead) return;
    this.dead = true;
    clearTimeout(this._pauseTimer);
    clearTimeout(this._blockT);
    this._fadeTo(0, fade, () => {
      try { this.player?.destroy?.(); } catch { /* ignora */ }
      this.el.remove();
    });
  }
}

// ---------------------------------------------------------------- soundboard: efeitos por botão
/** Curva de saturação tanh normalizada (pico ±1); k 0..1 → "drive" 1..25. */
const driveOf = k => 1 + 24 * k;
function distortionCurve(k) {
  const n = 1024, c = new Float32Array(n), d = driveOf(k), norm = Math.tanh(d);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(d * x) / norm; }
  return c;
}
const padFxKey = p => JSON.stringify([p.url, +p.rate || 1, p.fx || {}]);

// ---------------------------------------------------------------- motor
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.buses = {};
    this._volumes = { ...DEFAULT_VOLUMES };
    this._serverOffset = 0;
    this._listenerPos = [0, 1.6, 0];
    this._listenerFwd = [0, 0, -1];
    this._listenerUp = null;
    this._occlusionFn = null;
    this._zones = [];
    this._irCache = new Map();      // preset → AudioBuffer
    this._convolvers = new Map();   // `${bus}:${preset}` → ConvolverNode
    this._buffers = new Map();      // url → Promise<AudioBuffer|null>
    this._chains = new Set();       // cadeias espaciais com atualização periódica
    this._oneShots = 0;
    this._lastDrift = 0;
    // estado desejado (aplicado quando o contexto existir)
    this._bgmState = null;
    this._bgm = null;
    this._ambState = [];
    this._amb = new Map();
    this._spotStates = new Map();
    this._spots = new Map();        // id → { chain, track }
    this._voiceStreams = new Map(); // userId → { stream, local }
    this._voiceCfg = new Map();     // userId → { volume, position, posOpts }
    this._voices = new Map();       // userId → runtime
    this._retryStreams = new WeakSet();
    // música: camadas simultâneas, soundboard, ducking por música de área
    this._layerState = [];
    this._layers = new Map();       // id → MediaTrack | YTTrack
    this._padState = new Map();     // id → definição do botão (estado salvo da mesa)
    this._padLoops = new Map();     // id → reprodução em loop (sincronizada pelo estado)
    this._padShots = new Map();     // id → Set(reproduções avulsas)
    this._padCount = 0;
    this._duck = 0;
    this._duckNext = 0;
    this._earPos = null;            // "ouvido" das músicas de área (null = posição do ouvinte)
    this._indoor = 0;               // 0..1: abafamento da chuva/vento (dentro de construção)
    this.onWarn = null;             // fn(texto): avisos amigáveis para a interface (ex.: YouTube sem internet)
    // registro de sons do mestre (V5): sobreposições por id — arquivo importado, volume, tom, mudo
    this._sfx = new Map();          // id → { url, name, volume, rate, mute, synth, mode }
    this._sfxKeys = new Map();      // ns → Map(chave interna do módulo → id): ganchos sem alocar
    this._sfxBufs = new Map();      // url → AudioBuffer decodificado (1× por arquivo)
    this._sfxFail = new Map();      // url → hora da última falha (não insiste a cada passo)
    this._sfxVer = 0;
    this._sfxListeners = new Set();
    this._synthVars = new Map();    // nome → Promise<AudioBuffer[]> (síntese renderizada, para mudar o tom)
    this._thunderBufs = new Map();  // V9 (1.2b): 'thunder' | 'thunder-far' → AudioBuffer[] já renderizados (toca sem montar o grafo de ~7 s na hora)
    this._thunderWant = false; this._thunderWarm = false;
    this.sfxFallback = null;        // fn(nome, opts): toca um som "do jogo" que o motor não sintetiza (classes)
  }

  /** Aviso amigável (uma vez por chave) — a interface mostra como toast. */
  _warn(key, text) {
    if (_warned.has(key)) return;
    _warned.add(key);
    console.warn('[áudio]', text);
    try { this.onWarn?.(text); } catch { /* ignora */ }
  }

  get unlocked() { return !!this.ctx && this.ctx.state === 'running'; }
  get context() { return this.ctx; }

  /** Cria/retoma o AudioContext. Chame dentro de um gesto do usuário (clique). */
  unlock() {
    try {
      if (!this.ctx) {
        if (!this._build()) return Promise.resolve(false);
        this._syncAll();
      }
      // V8 (1.5a): retoma de qualquer estado que não seja "running"/"closed" (inclui 'interrupted' do Safari/iOS e o
      // que o navegador/sistema suspende ao abrir o microfone)
      if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') {
        return this.ctx.resume().then(() => { this._syncAll(); return this.ctx.state === 'running'; }).catch(() => false);
      }
      return Promise.resolve(this.ctx.state === 'running');
    } catch (e) {
      console.warn('[áudio] unlock falhou:', e);
      return Promise.resolve(false);
    }
  }

  /**
   * V8 (1.5a): tenta retomar o contexto sem gesto (depois de getUserMedia, em statechange e ao voltar à aba). Se o
   * navegador recusar (sem gesto), arma uma tentativa única no próximo clique/tecla. Nunca cria outro contexto.
   */
  resumeNow() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return Promise.resolve(!!ctx && ctx.state === 'running');
    return ctx.resume().then(() => { this._syncAll(); return true; }).catch(() => {
      if (!this._resumeArmed) {
        this._resumeArmed = true;
        const retry = () => {
          window.removeEventListener('pointerdown', retry, true);
          window.removeEventListener('keydown', retry, true);
          this._resumeArmed = false;
          this.resumeNow();
        };
        window.addEventListener('pointerdown', retry, true);
        window.addEventListener('keydown', retry, true);
      }
      return false;
    });
  }

  _build() {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) { warnOnce('noac', '[áudio] Web Audio API não suportada neste navegador.'); return false; }
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = ctx.createGain();
    // limitador de picos no master (V8: antes -4 dB/12:1 "bombeava" a mix com música + efeitos + voz; agora só pega
    // os picos perto do 0 dBFS — abaixo disso o sinal passa intacto)
    const lim = this.limiter = ctx.createDynamicsCompressor();
    lim.threshold.value = -1.5; lim.knee.value = 2; lim.ratio.value = 20;
    lim.attack.value = 0.002; lim.release.value = 0.25;
    this.master.connect(lim);
    lim.connect(ctx.destination);
    for (const name of BUS_NAMES) {
      const g = ctx.createGain();
      g.connect(this.master);
      this.buses[name] = g;
    }
    for (const [name, parent] of Object.entries(SUB_BUSES)) {
      const g = ctx.createGain();
      g.connect(this.buses[parent]);
      this.buses[name] = g;
    }
    // música geral (trilha + camadas): passa pelo ganho de ducking das músicas de área
    this.musicMain = ctx.createGain();
    this.musicMain.connect(this.buses.music);
    ctx.onstatechange = () => {
      if (ctx.state === 'running') this._syncAll();
      else if (ctx.state === 'suspended' || ctx.state === 'interrupted') this.resumeNow(); // V8 (1.5a)
    };
    if (typeof document !== 'undefined' && !this._visBound) {
      this._visBound = true;
      // V8 (1.5a): ao voltar para a aba (ou depois de trocar de fone/dispositivo) o contexto é retomado
      this._visFn = () => { if (!document.hidden) this.resumeNow(); };
      document.addEventListener('visibilitychange', this._visFn);
    }
    return true;
  }

  /** Volume (0..1+) que a música geral recebe do mixer — usado pelo player do YouTube (fora do Web Audio). */
  _musicMainGain() {
    const v = this._volumes;
    return v.master * v.music * (1 - this._duck);
  }

  _ytHost() {
    let el = this._ytEl;
    if (!el || !el.isConnected) {
      el = this._ytEl = document.createElement('div');
      el.id = 'yt-audio-host';
      el.setAttribute('aria-hidden', 'true');
      // o player precisa existir no DOM (≥200 px) mas fica invisível e sem cliques
      Object.assign(el.style, { position: 'fixed', left: '0', bottom: '0', width: '200px', height: '200px', opacity: '0', pointerEvents: 'none', zIndex: '-1', overflow: 'hidden' });
      document.body.appendChild(el);
    }
    return el;
  }

  /** O navegador segurou o play do YouTube (sem gesto): avisa e tenta de novo no próximo clique. */
  _ytBlocked() {
    this._warn('yt-block', '🔇 O navegador segurou a música do YouTube — clique em qualquer lugar da mesa para liberar.');
    if (this._ytRetryArmed) return;
    this._ytRetryArmed = true;
    const retry = () => {
      window.removeEventListener('pointerdown', retry, true);
      window.removeEventListener('keydown', retry, true);
      this._ytRetryArmed = false;
      for (const tr of this._musicTracks()) if (tr.yt && tr.state?.playing !== false) tr._kick(true);
    };
    window.addEventListener('pointerdown', retry, true);
    window.addEventListener('keydown', retry, true);
  }

  /** Trilhas de música ativas (principal + camadas). */
  *_musicTracks() {
    if (this._bgm) yield this._bgm;
    yield* this._layers.values();
  }

  /** Som de clima procedural: chuva e vento (0..1), em loop no barramento de ambiência. */
  setWeatherSound({ rain = 0, wind = 0 } = {}) {
    this._weather = { rain: Math.max(0, Math.min(1, rain)), wind: Math.max(0, Math.min(1, wind)) };
    this._syncWeather();
  }

  _syncWeather() {
    const ctx = this.ctx;
    if (!ctx || !this._weather) return;
    if (!this._wx) {
      const nb = noiseBuffer(ctx);
      const mk = () => { const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true; s.start(0, Math.random() * 1.5); return s; };
      // chuva: ruído branco filtrado (chiado agudo) + camada média
      // saída comum: abafamento quando o ouvido está dentro de construção (2 passa-baixas = 24 dB/oitava)
      const m1 = ctx.createBiquadFilter(); m1.type = 'lowpass'; m1.frequency.value = 20000; m1.Q.value = 0.5;
      const m2 = ctx.createBiquadFilter(); m2.type = 'lowpass'; m2.frequency.value = 20000; m2.Q.value = 0.6;
      const inG = ctx.createGain();
      m1.connect(m2); m2.connect(inG); inG.connect(this.buses.ambience);
      const rainGain = ctx.createGain(); rainGain.gain.value = 0;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 8000;
      mk().connect(hp); hp.connect(lp); lp.connect(rainGain); rainGain.connect(m1);
      // vento: banda grave com frequência e volume oscilando (LFOs)
      const windGain = ctx.createGain(); windGain.gain.value = 0;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 0.9;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
      const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 180;
      lfo.connect(lfoAmt); lfoAmt.connect(bp.frequency); lfo.start();
      const am = ctx.createGain(); am.gain.value = 0.7;
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.13;
      const lfo2Amt = ctx.createGain(); lfo2Amt.gain.value = 0.3;
      lfo2.connect(lfo2Amt); lfo2Amt.connect(am.gain); lfo2.start();
      mk().connect(bp); bp.connect(am); am.connect(windGain); windGain.connect(m1);
      // "tamborilar" no telhado: só aparece dentro de casa (ruído grave pulsando com a chuva)
      const roofGain = ctx.createGain(); roofGain.gain.value = 0;
      const rbp = ctx.createBiquadFilter(); rbp.type = 'bandpass'; rbp.frequency.value = 260; rbp.Q.value = 0.8;
      mk().connect(rbp); rbp.connect(roofGain); roofGain.connect(inG);
      // registro de sons (V5): a síntese de cada camada passa por um ganho "syn" que zera quando o mestre
      // troca a camada por um arquivo em loop (ligado no mesmo ganho de volume/abafamento)
      const syn = {};
      for (const [k, from, to] of [['rain', lp, rainGain], ['wind', am, windGain], ['roof', rbp, roofGain]]) {
        const g = ctx.createGain();
        from.disconnect(to); from.connect(g); g.connect(to);
        syn[k] = g;
      }
      this._wx = { rainGain, windGain, roofGain, m1, m2, inG, syn, file: {}, roofK: 0.12 };
    }
    const kr = this._wxLayer('rain', 'clima.chuva');
    const kw = this._wxLayer('wind', 'clima.vento');
    this._wx.roofK = this._wxLayer('roof', 'clima.chuva.telhado');
    this._target(this._wx.rainGain.gain, this._weather.rain * kr, 0.8);
    this._target(this._wx.windGain.gain, this._weather.wind * kw, 1.2);
    this._syncIndoor();
  }

  /**
   * Camada do clima (chuva, vento, telhado): síntese ou o arquivo do mestre em loop. Devolve o ganho base da
   * camada (multiplicado pela intensidade do clima); 0 = mudo.
   */
  _wxLayer(layer, id) {
    const w = this._wx, ctx = this.ctx;
    const rec = this.sfxOf(id);
    // sem chuva/vento agora: não baixa/decodifica o arquivo ainda (só quando a camada for tocar)
    const amount = layer === 'wind' ? this._weather.wind : this._weather.rain;
    const buf = rec && !rec.mute && rec.url && (amount > 0 || this._sfxBufs.has(rec.url)) ? this.sfxBuffer(rec) : null;
    let f = w.file[layer];
    if (f && f.buf !== buf) {
      const old = f;
      this._fade(old.g.gain, 0, 0.4);
      setTimeout(() => { try { old.src.stop(); old.g.disconnect(); } catch { /* ignora */ } }, 600);
      f = w.file[layer] = null;
    }
    if (buf && !f) {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(g); g.connect(layer === 'rain' ? w.rainGain : layer === 'wind' ? w.windGain : w.roofGain);
      src.start(0, Math.random() * Math.max(0, buf.duration - 0.1));
      this._fade(g.gain, 1, 0.6);
      f = w.file[layer] = { src, g, buf };
    }
    if (f) f.src.playbackRate.value = rec.rate;
    this._target(w.syn[layer].gain, buf ? 0 : 1, 0.25);
    const base = layer === 'rain' ? 0.22 : layer === 'wind' ? 0.35 : 0.12;
    const fileLvl = layer === 'rain' ? 0.5 : layer === 'wind' ? 0.6 : 0.3;
    if (!rec) return base;
    if (rec.mute) return 0;
    return (buf ? fileLvl : base) * rec.volume;
  }

  /**
   * Abafamento do clima (chuva/vento/trovão de fora): k 0 = ao ar livre, 1 = dentro de construção fechada.
   * Transição suave (passa-baixas + ganho menor).
   */
  setIndoor(k) {
    const v = clamp(Number(k) || 0, 0, 1);
    if (Math.abs(v - this._indoor) < 0.01) return;
    this._indoor = v;
    this._syncIndoor();
  }

  _syncIndoor(immediate = false) {
    const w = this._wx;
    if (!w || !this.ctx) return;
    const k = this._indoor;
    // 20 kHz → ~700 Hz (escala exponencial); ganho 1 → 0,55
    const f = 20000 * Math.pow(700 / 20000, k);
    this._target(w.m1.frequency, f, 0.35, immediate);
    this._target(w.m2.frequency, Math.min(20000, f * 1.6), 0.35, immediate);
    this._target(w.inG.gain, 1 - 0.45 * k, 0.35, immediate);
    this._target(w.roofGain.gain, (this._weather?.rain || 0) * (w.roofK ?? 0.12) * k, 0.5, immediate);
  }

  _syncAll() {
    if (!this.ctx) return;
    this._sfxWarm();
    this._syncWeather();
    this._applyVolumes(true);
    this._applyListener(true);
    this._syncBGM();
    this._syncLayers();
    this._syncAmbience();
    this._syncPadLoops();
    for (const id of this._spotStates.keys()) this._syncSpot(id);
    for (const id of this._voiceStreams.keys()) this._syncVoice(id);
    if (this._thunderWant && !this._thunderWarm) this.prewarmThunder(); // V9 (1.2b): a cena de tempestade pediu antes de o áudio existir
  }

  /**
   * V9 (1.2b): pré-renderiza o trovão (perto e longe) em AudioBuffer, de forma assíncrona e em tempo ocioso. A síntese ao vivo montava um grafo
   * de ~7 s (ruído + filtros + 9 pulsos) no instante do raio. Reaproveita o cache de playRendered/_playSynthAt (chave 'sfx:<nome>').
   * Sem buffer pronto, playOneShot mantém o caminho antigo (síntese na hora). Idempotente.
   */
  prewarmThunder() {
    this._thunderWant = true;
    if (!this.ctx || this._thunderWarm) return;
    this._thunderWarm = true;
    const idle = fn => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200));
    const one = name => this._renderVariants('sfx:' + name, (c, d, t) => synthesize(c, name, d, t)).then(l => { if (l.length) this._thunderBufs.set(name, l); else this._thunderWarm = false; /* falhou: tenta de novo no próximo raio */ });
    idle(() => { one('thunder').then(() => idle(() => one('thunder-far'))).catch(() => { this._thunderWarm = false; }); });
  }

  /** V9 (1.2b): trovão pronto para tocar? (testes) */
  get thunderReady() { return this._thunderBufs.has('thunder') && this._thunderBufs.has('thunder-far'); }

  /** V9 (1.2b): toca o trovão pré-renderizado (mesma saída: posição/volume, abafado dentro de casa). false = ainda não está pronto. */
  _playThunderBuf(name, opts) {
    const list = this._thunderBufs.get(name);
    if (!list?.length) { this.prewarmThunder(); return false; }
    this._bufferOneShot(list[Math.floor(Math.random() * list.length)], opts, 1, true);
    return true;
  }

  // ------------------------------------------------ automação de parâmetros
  _fade(param, value, dur) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
      else { const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
      if (dur <= 0.001) param.setValueAtTime(value, t);
      else param.linearRampToValueAtTime(value, t + dur);
    } catch { try { param.value = value; } catch { /* ignora */ } }
  }

  _target(param, value, tc = 0.1, immediate = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      if (immediate) { param.cancelScheduledValues(t); param.setValueAtTime(value, t); }
      else param.setTargetAtTime(value, t, tc);
    } catch { try { param.value = value; } catch { /* ignora */ } }
  }

  _serverNow() { return Date.now() + this._serverOffset; }

  // ------------------------------------------------ volumes e tempo
  setVolumes(v = {}) {
    for (const k of ['master', ...BUS_NAMES, ...Object.keys(SUB_BUSES)]) if (v[k] != null) this._volumes[k] = clampVol(v[k]);
    if (this.ctx) this._applyVolumes(false);
  }

  getVolumes() { return { ...this._volumes }; }

  _applyVolumes(immediate) {
    this._target(this.master.gain, this._volumes.master, 0.05, immediate);
    for (const name of [...BUS_NAMES, ...Object.keys(SUB_BUSES)]) this._target(this.buses[name].gain, this._volumes[name], 0.05, immediate);
    for (const tr of this._musicTracks()) tr.refreshVolume();
  }

  /** offsetMs = relógioServidor − relógioLocal. */
  setServerTimeOffset(ms) {
    this._serverOffset = Number.isFinite(+ms) ? +ms : 0;
    this._lastDrift = 0; // força resincronização no próximo update
  }

  // ------------------------------------------------ ouvinte
  /** forward: direção do olhar; up (opcional): "cima" da câmera no mundo (útil em vista de topo). */
  setListener(position, forward, up) {
    const p = vec3(position);
    if (p) this._listenerPos = p;
    const f = norm3(vec3(forward) || [0, 0, 0]);
    if (f) this._listenerFwd = f;
    if (up !== undefined) this._listenerUp = up ? norm3(vec3(up)) : null;
    if (this.ctx) this._applyListener(false);
  }

  /**
   * "Ouvido" das músicas de área (onde a pessoa está na cena: foco da câmera, 1ª pessoa ou o token).
   * null = usa a posição do ouvinte. Não mexe na orientação/HRTF.
   */
  setEar(position) {
    const p = position ? vec3(position) : null;
    if (!p) { this._earPos = null; return; }
    if (!this._earPos) this._earPos = p;
    else { this._earPos[0] = p[0]; this._earPos[1] = p[1]; this._earPos[2] = p[2]; }
  }

  get earPosition() { return this._earPos || this._listenerPos; }

  _applyListener(immediate) {
    const L = this.ctx.listener;
    const [x, y, z] = this._listenerPos;
    const f = this._listenerFwd;
    // ortogonaliza o vetor "cima" em relação ao forward
    let u = this._listenerUp || [0, 1, 0];
    let d = u[0] * f[0] + u[1] * f[1] + u[2] * f[2];
    let uo = norm3([u[0] - d * f[0], u[1] - d * f[1], u[2] - d * f[2]]);
    if (!uo) {
      u = Math.abs(f[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
      d = u[0] * f[0] + u[1] * f[1] + u[2] * f[2];
      uo = norm3([u[0] - d * f[0], u[1] - d * f[1], u[2] - d * f[2]]) || [0, 1, 0];
    }
    if (L.positionX) {
      const s = (param, v) => this._target(param, v, 0.03, immediate);
      s(L.positionX, x); s(L.positionY, y); s(L.positionZ, z);
      s(L.forwardX, f[0]); s(L.forwardY, f[1]); s(L.forwardZ, f[2]);
      s(L.upX, uo[0]); s(L.upY, uo[1]); s(L.upZ, uo[2]);
    } else {
      try {
        L.setPosition(x, y, z);
        L.setOrientation(f[0], f[1], f[2], uo[0], uo[1], uo[2]);
      } catch { /* ignora */ }
    }
  }

  // ------------------------------------------------ oclusão e zonas de reverb
  /** fn(from:[x,y,z], to:[x,y,z]) → número de paredes/portas fechadas entre os pontos. */
  setOcclusionFn(fn) {
    this._occlusionFn = typeof fn === 'function' ? fn : null;
    for (const c of this._chains) c.nextCheck = 0;
  }

  /**
   * V8 (1.5c): oclusão fracionária entre dois pontos [x,y,z] pela grade de segmentos de som (`grid`: SegGrid) e pela
   * lista de aberturas abertas (`portals`: portas abertas, fora da grade). Devolve "paredes equivalentes" (0 = livre).
   * Porta/janela aberta vale pouco (1 − vazamento·abertura); se a linha reta bate em parede mas há uma abertura
   * perto de quem fala/ouve, também vale o caminho PELA abertura (min dos dois) — o som sai pela porta aberta.
   * info.open (saída) = abertura (0..1) que decidiu o resultado (para aumentar o alcance perto dela);
   * info.inA/info.inB = ambiente fechado na origem/destino (para a noção dentro/fora).
   */
  occlusionAcross(grid, portals, a, b, info = null) {
    const ax = a[0], az = a[2], bx = b[0], bz = b[2];
    const L = _loss;
    let w = lineLoss(grid, portals, ax, az, bx, bz, null, L);
    let open = L.open;
    if (w > 0.6 && grid) {
      // caminho por aberturas próximas (até 4 candidatas, a menos de 8 m de uma ponta)
      const direct = Math.hypot(bx - ax, bz - az);
      let best = w, bestOpen = open, tries = 0;
      const tryOpening = s => {
        const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2;
        const d1 = Math.hypot(mx - ax, mz - az), d2 = Math.hypot(bx - mx, bz - mz);
        if (Math.min(d1, d2) > 8 || d1 + d2 > direct * 2 + 8) return;
        tries++;
        lineLoss(grid, portals, ax, az, mx, mz, s, L); const w1 = L.w;
        lineLoss(grid, portals, mx, mz, bx, bz, s, L); const w2 = L.w;
        const via = w1 + w2 + 0.1 + (1 - (s.leak ?? 0.85) * s.open) + 0.01 * Math.max(0, d1 + d2 - direct);
        if (via < best) { best = via; bestOpen = s.open; }
      };
      if (portals) for (let j = 0; j < portals.length && tries < 4; j++) if (portals[j].open > 0.3) tryOpening(portals[j]);
      if (tries < 4) {
        const r = 8;
        for (const [px, pz] of [[ax, az], [bx, bz]]) {
          const idx = grid.query(px - r, pz - r, px + r, pz + r, grid._qw || (grid._qw = []));
          for (let j = 0; j < idx.length && tries < 4; j++) { const s = grid.segs[idx[j]]; if (s.open > 0.3 && s.window) tryOpening(s); }
        }
      }
      if (best < w) { w = best; open = bestOpen; }
    }
    // dentro × fora: ambientes fechados diferentes valem pelo menos uma parede (mesmo sem parede na linha reta)
    if (grid && w < 0.8 && Math.hypot(bx - ax, bz - az) > 2) {
      const ea = enclosedAt(grid, ax, az) >= 3, eb = enclosedAt(grid, bx, bz) >= 3;
      if (ea !== eb) w = Math.max(w, 0.8 * (1 - 0.7 * open));
    }
    if (info) info.open = open;
    return w;
  }

  setReverbZones(zones = []) {
    const known = new Set(Object.keys(IR_DEFS));
    this._zones = (zones || []).map(z => {
      const center = vec3(z.center) || [0, 0, 0];
      const size = (vec3(z.size) || [10, 4, 10]).map(Math.abs);
      return {
        id: z.id, center, size,
        preset: known.has(z.preset) ? z.preset : 'hall',
        wet: clamp(z.wet ?? 0.45, 0, 1),
        volume: size[0] * size[1] * size[2],
      };
    });
    for (const c of this._chains) c.nextCheck = 0;
  }

  /** Zona de reverb que contém o ponto (a menor, se houver sobreposição) ou null. */
  zoneAt(position) {
    const p = vec3(position);
    if (!p) return null;
    let best = null;
    for (const z of this._zones) {
      if (Math.abs(p[0] - z.center[0]) <= z.size[0] / 2 &&
          Math.abs(p[1] - z.center[1]) <= z.size[1] / 2 &&
          Math.abs(p[2] - z.center[2]) <= z.size[2] / 2 &&
          (!best || z.volume < best.volume)) best = z;
    }
    return best;
  }

  _getIR(preset) {
    let b = this._irCache.get(preset);
    if (!b) { b = buildImpulseResponse(this.ctx, preset); this._irCache.set(preset, b); }
    return b;
  }

  _getConvolver(busName, preset) {
    const key = `${busName}:${preset}`;
    let c = this._convolvers.get(key);
    if (!c) {
      c = this.ctx.createConvolver();
      c.normalize = true;
      c.buffer = this._getIR(preset);
      const ret = this.ctx.createGain();
      ret.gain.value = (IR_DEFS[preset] || IR_DEFS.hall).out;
      c.connect(ret);
      ret.connect(this.buses[busName]);
      this._convolvers.set(key, c);
    }
    return c;
  }

  // ------------------------------------------------ cadeias espaciais
  _createChain(busName, opts = {}) {
    const ctx = this.ctx;
    const c = {
      busName, position: null, posInit: false, sends: new Map(), preset: null, nextCheck: 0,
      occlusion: opts.occlusion !== false, rangeFade: opts.rangeFade !== false,
      area: !!opts.area, radius: 12, inner: 3, presence: 0,
    };
    c.input = ctx.createGain();
    c.filter = ctx.createBiquadFilter();
    c.filter.type = 'lowpass';
    c.filter.frequency.value = 20000;
    c.filter.Q.value = 0.4;
    c.occ = ctx.createGain();
    c.input.connect(c.filter);
    c.filter.connect(c.occ);
    if (c.area) {
      // música de área: sem direção (sem panner); o volume vem da distância do "ouvido" (ver _refreshChain)
      c.panner = null;
      c.occ.gain.value = 0;
      c.post = c.occ;
    } else {
      c.panner = ctx.createPanner();
      c.panner.panningModel = opts.panningModel || 'HRTF';
      c.occ.connect(c.panner);
      c.post = c.panner;
    }
    c.post.connect(this.buses[busName]);
    this._configurePanner(c, opts);
    return c;
  }

  _configurePanner(c, o = {}) {
    const p = c.panner;
    if (p) {
      if (['linear', 'inverse', 'exponential'].includes(o.distanceModel)) p.distanceModel = o.distanceModel;
      const ref = o.refDistance;
      const max = o.maxDistance;
      const roll = o.rolloff ?? o.rolloffFactor;
      try {
        if (max != null && Number.isFinite(+max)) p.maxDistance = Math.max(0.1, +max);
        if (ref != null && Number.isFinite(+ref)) p.refDistance = Math.min(Math.max(0.01, +ref), p.maxDistance);
        if (roll != null && Number.isFinite(+roll)) {
          p.rolloffFactor = p.distanceModel === 'linear' ? clamp(+roll, 0, 1) : Math.max(0, +roll);
        }
      } catch (e) { warnOnce('panner', '[áudio] parâmetro de panner inválido', e); }
    }
    if (o.radius != null && Number.isFinite(+o.radius)) c.radius = Math.max(0.5, +o.radius);
    if (o.inner != null && Number.isFinite(+o.inner)) c.inner = Math.max(0, +o.inner);
    if (o.rangeFade !== undefined) c.rangeFade = !!o.rangeFade;
    if (o.occlusion !== undefined) c.occlusion = o.occlusion !== false;
  }

  _setChainPosition(c, pos, immediate = false) {
    const p = vec3(pos);
    if (!p) return;
    c.position = p;
    const imm = immediate || !c.posInit;
    c.posInit = true;
    const P = c.panner;
    if (!P) return;
    if (P.positionX) {
      this._target(P.positionX, p[0], 0.04, imm);
      this._target(P.positionY, p[1], 0.04, imm);
      this._target(P.positionZ, p[2], 0.04, imm);
    } else {
      try { P.setPosition(p[0], p[1], p[2]); } catch { /* ignora */ }
    }
  }

  /** Recalcula oclusão, fade de alcance e zona de reverb de uma cadeia. */
  _refreshChain(c, immediate = false) {
    if (!c.position) return;
    const lp = c.area ? this.earPosition : this._listenerPos;
    // V8 (1.5c): oclusão fracionária (porta/janela aberta vaza parte do som); info.open amplia o alcance perto da abertura
    let walls = 0;
    const info = this._occInfo || (this._occInfo = { open: 0 });
    info.open = 0;
    if (c.occlusion && this._occlusionFn) {
      try { walls = Math.max(0, Number(this._occlusionFn(c.position, lp, info)) || 0); }
      catch (e) { warnOnce('occfn', '[áudio] função de oclusão lançou erro:', e); }
    }
    // rampas suaves (setTargetAtTime em _target): sem clique ao abrir/fechar porta
    const cutoff = occlusionCutoff(walls);
    let g = occlusionGain(walls);
    const reach = 1 + 0.5 * info.open * (1 - clamp(walls, 0, 1)); // porta/janela aberta: alcance até 50% maior
    if (c.area) {
      // volume cheio até "inner", cai suave até zero na borda do raio
      const inner = Math.min(c.inner, c.radius * 0.95) * reach, radius = c.radius * reach;
      c.presence = 1 - smoothstep(inner, radius, dist3(c.position, lp));
      g *= c.presence;
    } else if (c.rangeFade) {
      const m = c.panner.maxDistance * reach;
      if (Number.isFinite(m) && m < 1e4) g *= 1 - smoothstep(m * 0.8, m, dist3(c.position, lp));
    }
    this._target(c.filter.frequency, cutoff, 0.12, immediate);
    this._target(c.occ.gain, g, 0.12, immediate);
    const z = this.zoneAt(c.position);
    this._setChainReverb(c, z ? z.preset : null, z ? z.wet : 0, immediate);
  }

  _setChainReverb(c, preset, wet, immediate) {
    if (preset && !c.sends.has(preset)) {
      const s = this.ctx.createGain();
      s.gain.value = 0;
      c.post.connect(s);
      s.connect(this._getConvolver(c.busName, preset));
      c.sends.set(preset, s);
    }
    for (const [p, s] of c.sends) this._target(s.gain, p === preset ? wet : 0, 0.25, immediate && p === preset);
    c.preset = preset;
  }

  _disposeChain(c) {
    if (!c) return;
    this._chains.delete(c);
    for (const n of [c.input, c.filter, c.occ, c.panner, ...c.sends.values()]) {
      try { n?.disconnect(); } catch { /* ignora */ }
    }
    c.sends.clear();
  }

  /**
   * Fonte 3D persistente para módulos (fogo, máquinas...): passa pela mesma cadeia dos sons pontuais
   * (oclusão por paredes, zona de reverb, fade de alcance, HRTF). bus: 'effects' | 'fire' | 'music'...
   * → { input, setPosition([x,y,z]), dispose() } ou null sem contexto de áudio.
   */
  spatialSource(busName = 'effects', opts = {}) {
    if (!this.ctx) return null;
    const bus = this.buses[busName] ? busName : 'effects';
    const c = this._createChain(bus, { distanceModel: 'inverse', refDistance: 2, maxDistance: 60, rolloff: 1, ...opts });
    this._chains.add(c);
    return {
      input: c.input,
      chain: c,
      setPosition: (pos, immediate = false) => {
        const first = !c.posInit;
        this._setChainPosition(c, pos, immediate);
        if (first) this._refreshChain(c, true);
      },
      dispose: () => { this._chains.delete(c); this._disposeChain(c); },
    };
  }

  // ------------------------------------------------ BGM / OST
  /** state: { url | yt, playing, startedAt, offset, volume, loop } (yt = ID do vídeo do YouTube). */
  setBGM(state) {
    this._bgmState = state && (state.url || state.yt) ? { ...state } : null;
    if (this.ctx) this._syncBGM();
  }

  _trackKey(s) { return s.yt ? 'yt:' + s.yt : s.url; }
  _makeTrack(s, dest) { return s.yt ? new YTTrack(this, s.yt) : new MediaTrack(this, s.url, dest); }

  _syncBGM() {
    const s = this._bgmState;
    const cur = this._bgm;
    if (!s) { if (cur) { cur.stop(1.5); this._bgm = null; } return; }
    if (!cur || cur.url !== this._trackKey(s)) {
      if (cur) cur.stop(2); // crossfade
      this._bgm = this._makeTrack(s, this.musicMain);
      this._bgm.apply(s, 2);
    } else {
      cur.apply(s, 0.5);
    }
  }

  /** Duração/posição de uma trilha de música ('bgm' ou id da camada) — para a interface e o avanço automático. */
  getTrackInfo(which = 'bgm') {
    const tr = which === 'bgm' ? this._bgm : this._layers.get(String(which));
    if (!tr) return null;
    const d = tr.duration;
    return { duration: Number.isFinite(d) ? d : NaN, position: tr.currentTime, yt: !!tr.yt, failed: !!tr.failed, title: tr.title || '' };
  }

  // ------------------------------------------------ camadas de música simultâneas
  /** list: [{ id, url | yt, playing, startedAt, offset, volume, loop }] — tocam juntas no barramento de música. */
  setMusicLayers(list = []) {
    this._layerState = (Array.isArray(list) ? list : []).filter(l => l && (l.url || l.yt))
      .map(l => ({ ...l, id: String(l.id ?? l.url ?? l.yt) }));
    if (this.ctx) this._syncLayers();
  }

  _syncLayers() {
    const want = new Map(this._layerState.map(l => [l.id, l]));
    for (const [id, tr] of this._layers) {
      const w = want.get(id);
      if (!w || this._trackKey(w) !== tr.url) { tr.stop(1.2); this._layers.delete(id); }
    }
    for (const [id, l] of want) {
      let tr = this._layers.get(id);
      const isNew = !tr;
      if (!tr) { tr = this._makeTrack(l, this.musicMain); this._layers.set(id, tr); }
      tr.apply(l, isNew ? 1.2 : 0.4);
    }
  }

  // ------------------------------------------------ ambiência (camadas)
  setAmbience(list = []) {
    this._ambState = (Array.isArray(list) ? list : []).filter(a => a && a.url)
      .map(a => ({ ...a, id: String(a.id ?? a.url) }));
    if (this.ctx) this._syncAmbience();
  }

  _syncAmbience() {
    const want = new Map(this._ambState.map(a => [a.id, a]));
    for (const [id, tr] of this._amb) {
      const w = want.get(id);
      if (!w || w.url !== tr.url) { tr.stop(1.5); this._amb.delete(id); }
    }
    for (const [id, a] of want) {
      let tr = this._amb.get(id);
      const isNew = !tr;
      if (!tr) { tr = new MediaTrack(this, a.url, this.buses.ambience); this._amb.set(id, tr); }
      tr.apply(a, isNew ? 1.5 : 0.6);
    }
  }

  // ------------------------------------------------ sons pontuais espacializados
  addSpot(id, opts = {}) {
    this._spotStates.set(id, { ...opts });
    if (this.ctx) this._syncSpot(id);
  }

  updateSpot(id, partial = {}) {
    const cur = this._spotStates.get(id);
    if (!cur) return this.addSpot(id, partial);
    this._spotStates.set(id, { ...cur, ...partial });
    if (this.ctx) this._syncSpot(id);
  }

  removeSpot(id) {
    this._spotStates.delete(id);
    const rt = this._spots.get(id);
    if (!rt) return;
    this._spots.delete(id);
    rt.track?.stop(0.4);
    this._chains.delete(rt.chain);
    setTimeout(() => this._disposeChain(rt.chain), 600);
  }

  clearSpots() { for (const id of [...this._spotStates.keys()]) this.removeSpot(id); }

  _syncSpot(id) {
    const s = this._spotStates.get(id);
    if (!s) return;
    let rt = this._spots.get(id);
    try {
      // música de área / canal do mixer: mudou → refaz a cadeia (com ou sem panner, outro barramento)
      const area = !!s.area;
      const bus = s.bus === 'music' || (s.bus == null && area) ? 'music' : 'effects';
      if (rt && (rt.chain.area !== area || rt.chain.busName !== bus)) {
        rt.track?.stop(0.3);
        const old = rt.chain;
        this._chains.delete(old);
        setTimeout(() => this._disposeChain(old), 500);
        this._spots.delete(id);
        rt = null;
      }
      if (!rt) {
        const chain = this._createChain(bus, {
          distanceModel: 'inverse', refDistance: 1, maxDistance: 30, rolloff: 1, ...s, area,
        });
        rt = { chain, track: null };
        this._spots.set(id, rt);
        this._chains.add(chain);
      } else {
        this._configurePanner(rt.chain, s);
      }
      if (s.position) this._setChainPosition(rt.chain, s.position);
      // registro de sons do mestre (s.sid, ex.: motor do gerador): arquivo, volume, tom e mudo valem para loops
      let url = s.url, volume = s.volume, rate = 1;
      const rec = s.sid ? this.sfxOf(s.sid) : null;
      if (rec) {
        if (rec.mute) volume = 0;
        else { volume = (volume ?? 1) * rec.volume; rate = rec.rate; if (rec.url) url = rec.url; }
      }
      if (rt.track && rt.track.url !== url) { rt.track.stop(0.4); rt.track = null; }
      if (url && !rt.track) {
        rt.track = new MediaTrack(this, url, rt.chain.input);
        rt.chain.nextCheck = 0;
        this._refreshChain(rt.chain, true);
      }
      const el = rt.track?.el;
      if (el && (rate !== 1 || el.playbackRate !== 1)) { el.preservesPitch = false; el.playbackRate = rate; }
      rt.track?.apply({ ...s, url, volume, playing: s.playing !== false, loop: s.loop !== false }, 0.4);
    } catch (e) {
      console.warn('[áudio] falha ao sincronizar som pontual', id, e);
    }
  }

  /** Ducking: a música geral abaixa quando o ouvido está dentro de uma música de área que pede isso. */
  _updateDuck() {
    let duck = 0;
    for (const [id, rt] of this._spots) {
      if (!rt.chain.area || !rt.track) continue;
      const s = this._spotStates.get(id);
      if (!s || !(s.duck > 0) || s.playing === false) continue;
      duck = Math.max(duck, clamp(+s.duck, 0, 1) * (rt.chain.presence || 0));
    }
    if (Math.abs(duck - this._duck) < 0.004) return;
    this._duck = duck;
    this._target(this.musicMain.gain, 1 - duck, 0.25);
    for (const tr of this._musicTracks()) tr.refreshVolume();
  }

  /** Quanto a música geral está abaixada agora (0..1) — para a interface/testes. */
  get duckLevel() { return this._duck; }

  // ------------------------------------------------ one-shots
  /** Toca um som sintetizado (ver SYNTH_SOUNDS) ou uma URL. opts: { position?, volume?, rate?, refDistance?, maxDistance? } */
  playOneShot(nameOrUrl, opts = {}) {
    try {
      if (!this.ctx || this.ctx.state !== 'running' || !nameOrUrl) return;
      if (this._oneShots >= MAX_ONESHOTS) return;
      const synth = isSynthSound(nameOrUrl);
      if (this._sfx.size && !this._sfxBypass) {
        // registro de sons do mestre: id do chamador (opts.sid) ou, para os sintetizados, o próprio nome
        const rec = (opts.sid && this._sfx.get(opts.sid)) || (synth ? this.sfxAt('sfx', nameOrUrl) : null);
        if (rec) {
          const thunder = synth && nameOrUrl.startsWith('thunder');
          const k = this.sfxRoute(rec, thunder ? { ...opts, indoor: true } : opts);
          if (!k) return;
          opts = { ...opts, volume: (opts.volume ?? 1) * k, rate: (+opts.rate || 1) * rec.rate };
        }
      }
      if (synth) {
        const r = +opts.rate || 1;
        if (Math.abs(r - 1) > 0.01) this._playSynthAt(nameOrUrl, opts, r); // tom/velocidade: síntese renderizada
        else if (nameOrUrl.startsWith('thunder') && this._playThunderBuf(nameOrUrl, opts)) { /* V9 (1.2b): buffer pré-renderizado */ }
        else this._playSynth(nameOrUrl, opts);
        return;
      }
      this._loadBuffer(nameOrUrl).then(buf => {
        if (!buf || !this.ctx || this.ctx.state !== 'running') return;
        const out = this._oneShotOutput(opts, { refDistance: 1.5, maxDistance: 40 });
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const rate = clamp(+opts.rate || 1, 0.1, 4);
        src.playbackRate.value = rate;
        src.connect(out.node);
        src.start();
        out.done(buf.duration / rate);
      }).catch(e => console.warn('[áudio] one-shot falhou:', nameOrUrl, e));
    } catch (e) {
      console.warn('[áudio] one-shot falhou:', nameOrUrl, e);
    }
  }

  /** Passo sintetizado, espacializado e sensível à zona de reverb. */
  playFootstep(position, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this._oneShots >= MAX_ONESHOTS) return;
    const name = opts.surface && SYNTHS['step-' + opts.surface] ? 'step-' + opts.surface : 'footstep';
    if (this._sfx.size) { this.playOneShot(name, { volume: 0.6, refDistance: 1, maxDistance: 25, ...opts, position }); return; } // registro do mestre
    this._playSynth(name, { volume: 0.6, refDistance: 1, maxDistance: 25, ...opts, position });
  }

  _playSynth(name, opts) {
    const out = this._oneShotOutput(opts, { refDistance: 1.5, maxDistance: 40 });
    let dest = out.node;
    // trovão ouvido de dentro de casa: abafado como a chuva
    if (!opts.position && this._indoor > 0.02 && name.startsWith('thunder')) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 20000 * Math.pow(400 / 20000, this._indoor);
      lp.connect(out.node);
      dest = lp;
    }
    const dur = synthesize(this.ctx, name, dest, this.ctx.currentTime + 0.01);
    out.done(dur + 0.05);
  }

  /** Saída 3D para sons de módulos (oclusão por paredes + reverb da sala): devolve { node, done(s) }. */
  oneShotOutput(opts, defaults = { refDistance: 1.5, maxDistance: 40 }) { return this._oneShotOutput(opts, defaults); }

  _oneShotOutput(opts, defaults) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = clampVol(opts.volume ?? 1);
    const pos = vec3(opts.position);
    const bus = opts.bus && this.buses[opts.bus] ? opts.bus : 'effects';
    this._oneShots++;
    let chain = null;
    if (pos) {
      chain = this._createChain(bus, { distanceModel: 'inverse', rolloff: 1, ...defaults, ...opts, area: false, panningModel: opts.panningModel || 'HRTF' });
      this._setChainPosition(chain, pos, true);
      this._refreshChain(chain, true);
      this._chains.add(chain);
      g.connect(chain.input);
    } else {
      g.connect(this.buses[bus]);
    }
    let finished = false;
    return {
      node: g,
      done: sec => {
        setTimeout(() => {
          if (finished) return;
          finished = true;
          this._oneShots = Math.max(0, this._oneShots - 1);
          try { g.disconnect(); } catch { /* ignora */ }
          if (chain) this._disposeChain(chain);
        }, Math.max(0, sec) * 1000 + 300);
      },
    };
  }

  _loadBuffer(url) {
    let p = this._buffers.get(url);
    if (!p) {
      p = fetch(url)
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
        .then(ab => new Promise((res, rej) => {
          const r = this.ctx.decodeAudioData(ab, res, rej);
          if (r && r.then) r.then(res, rej);
        }))
        .catch(e => {
          console.warn(`[áudio] não foi possível carregar/decodificar "${url}":`, e?.message || e);
          this._buffers.delete(url); // permite nova tentativa depois
          return null;
        });
      this._buffers.set(url, p);
    }
    return p;
  }

  // ------------------------------------------------ registro de sons do mestre (V5)
  // Cada som do jogo tem um id estável (public/js/sounds/catalog.js). O mestre pode trocar por um arquivo,
  // mudar volume/tom ou silenciar; o estado vem da mesa (room.state.sounds) via sfxSet. Os pontos que tocam
  // som consultam aqui: playOneShot (sintetizados pelo nome ou opts.sid), spots com `sid` (loops), clima, e
  // os ganchos dos módulos com síntese própria (sfxAt/sfxHook por "ns" + chave interna: 2 Map.get, sem alocar).
  /** Liga ids do registro às chaves internas dos módulos: [{ id, ns, key }]. */
  sfxDefine(list = []) {
    for (const d of list) {
      if (!d?.id || !d.ns || d.key == null) continue;
      let m = this._sfxKeys.get(d.ns);
      if (!m) this._sfxKeys.set(d.ns, m = new Map());
      m.set(String(d.key), d.id);
    }
  }

  /** Sobreposições do mestre (estado da mesa): { id: { url?, name?, volume?, rate?, mute?, synth?, mode? } }. */
  sfxSet(map = {}) {
    const next = new Map();
    for (const [id, r] of Object.entries(map || {})) {
      if (!r || typeof r !== 'object') continue;
      const rec = {
        id,
        url: typeof r.url === 'string' && r.url ? r.url : null,
        name: typeof r.name === 'string' ? r.name : '',
        volume: clamp(Number.isFinite(+r.volume) ? +r.volume : 1, 0, 3),
        rate: clamp(Number.isFinite(+r.rate) && +r.rate > 0 ? +r.rate : 1, 0.25, 4),
        mute: !!r.mute,
        synth: typeof r.synth === 'string' && r.synth ? r.synth : null,
        mode: typeof r.mode === 'string' ? r.mode : null,
        big: !!r.big, // arquivo grande: decodifica só no 1º uso
      };
      // igual ao original (sem arquivo, volume e tom 1): nem entra — o som original toca sem custo
      if (!rec.url && !rec.mute && !rec.synth && rec.volume === 1 && rec.rate === 1) continue;
      next.set(id, rec);
    }
    this._sfx = next;
    this._sfxVer++;
    if (this.ctx) this._sfxWarm();
    this._sfxChanged();
  }

  /** Sobreposição pelo id (null = som original). */
  sfxOf(id) { return this._sfx.size && !this._sfxBypass ? this._sfx.get(id) || null : null; }

  /** Sobreposição pelo gancho do módulo (ns + chave interna), sem alocar. */
  sfxAt(ns, key) {
    if (!this._sfx.size || this._sfxBypass) return null;
    const m = this._sfxKeys.get(ns);
    const id = m && m.get(key);
    return id ? this._sfx.get(id) || null : null;
  }

  /** Roda fn ouvindo os sons ORIGINAIS (prévia do mestre): o registro fica de fora durante a chamada. */
  sfxOriginal(fn) {
    this._sfxBypass = (this._sfxBypass || 0) + 1;
    try { return fn(); } finally { this._sfxBypass--; }
  }

  /** Versão do registro (muda a cada alteração e a cada arquivo decodificado) — para loops dos módulos. */
  get sfxVersion() { return this._sfxVer; }

  /** fn(versão) a cada mudança do registro → devolve a função que desliga. */
  onSfxChange(fn) { this._sfxListeners.add(fn); return () => this._sfxListeners.delete(fn); }

  /** AudioBuffer do arquivo do mestre (null se não tem ou ainda está carregando — começa a carregar). */
  sfxBuffer(rec) {
    if (!rec?.url) return null;
    const b = this._sfxBufs.get(rec.url);
    if (b) return b;
    if (this.ctx) this._sfxLoad(rec.url);
    return null;
  }

  /**
   * Aplica a sobreposição de um som pontual. Devolve o multiplicador de volume para tocar o ORIGINAL (1 = sem
   * ajuste) ou 0 = não toque o original (mudo, ou o arquivo / outro som do jogo já foi tocado aqui).
   * opts: os mesmos do playOneShot ({ position, volume, bus, refDistance, maxDistance, rate, indoor }).
   */
  sfxRoute(rec, opts = {}) {
    if (!rec) return 1;
    if (rec.mute || rec.volume <= 0) return 0;
    if (rec.url) { this._sfxPlayFile(rec, opts); return 0; }
    if (rec.synth) {
      const o = { ...opts, volume: (opts.volume ?? 1) * rec.volume, sid: null };
      if (isSynthSound(rec.synth)) this._playSynthAt(rec.synth, o, (+opts.rate || 1) * rec.rate);
      else if (this.sfxFallback) { try { this.sfxFallback(rec.synth, o); } catch (e) { warnOnce('sfxfb', '[áudio] som de substituição falhou:', e); } }
      return 0;
    }
    return rec.volume;
  }

  /** Atalho dos ganchos: (ns, chave) → multiplicador do original (0 = já tratado/mudo). */
  sfxHook(ns, key, opts) { return this._sfx.size && !this._sfxBypass ? this.sfxRoute(this.sfxAt(ns, key), opts || {}) : 1; }

  /** Igual ao sfxHook, pelo id do registro. */
  sfxHookId(id, opts) { return this._sfx.size && !this._sfxBypass ? this.sfxRoute(this.sfxOf(id), opts || {}) : 1; }

  _sfxWarm() { for (const rec of this._sfx.values()) if (rec.url && !rec.big) this._sfxLoad(rec.url); }

  _sfxLoad(url) {
    const have = this._sfxBufs.get(url);
    if (have) return Promise.resolve(have);
    if (Date.now() - (this._sfxFail.get(url) || 0) < 15000) return Promise.resolve(null);
    if (!this.ctx) return Promise.resolve(null);
    return this._loadBuffer(url).then(b => {
      if (!b) { this._sfxFail.set(url, Date.now()); return null; }
      if (!this._sfxBufs.has(url)) {
        this._sfxBufs.set(url, b);
        this._sfxVer++;
        this._sfxChanged();
      }
      return b;
    });
  }

  _sfxChanged() {
    if (this.ctx) {
      if (this._weather) this._syncWeather();
      for (const [id, s] of this._spotStates) if (s.sid) this._syncSpot(id);
    }
    for (const fn of this._sfxListeners) {
      try { fn(this._sfxVer); } catch (e) { warnOnce('sfxl', '[áudio] ouvinte do registro de sons falhou:', e); }
    }
  }

  /** Toca o arquivo do mestre no lugar do som original (mesma posição/oclusão/reverb). */
  _sfxPlayFile(rec, opts) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const go = buf => {
      if (!buf) return;
      const o = rec.volume === 1 ? opts : { ...opts, volume: (opts.volume ?? 1) * rec.volume };
      this._bufferOneShot(buf, o, (+opts.rate || 1) * rec.rate, !!opts.indoor);
    };
    const b = this._sfxBufs.get(rec.url);
    if (b) go(b); else this._sfxLoad(rec.url).then(go);
  }

  /** Um AudioBuffer como som pontual (espacial se opts.position); indoor = abafa como a chuva dentro de casa. */
  _bufferOneShot(buf, opts, rate = 1, indoor = false) {
    if (!buf || !this.ctx || this.ctx.state !== 'running' || this._oneShots >= MAX_ONESHOTS) return;
    const out = this._oneShotOutput(opts, { refDistance: 1.5, maxDistance: 40 });
    let dest = out.node;
    if (indoor && !opts.position && this._indoor > 0.02) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 20000 * Math.pow(400 / 20000, this._indoor);
      lp.connect(out.node);
      dest = lp;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const r = clamp(rate || 1, 0.1, 4);
    src.playbackRate.value = r;
    src.connect(dest);
    src.start();
    out.done(buf.duration / r);
  }

  /** Som sintetizado com tom/velocidade: renderiza (1× por nome, 3 variações) e toca o buffer acelerado. */
  _playSynthAt(name, opts, rate = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (Math.abs(rate - 1) < 0.01) { this._playSynth(name, opts); return; }
    this.playRendered('sfx:' + name, (c, d, t) => synthesize(c, name, d, t), opts, rate, name.startsWith('thunder'));
  }

  /**
   * Toca uma síntese de módulo com tom/velocidade: fn(ctx, destino, t) → duração (s) é renderizada 1× por chave
   * (3 variações, OfflineAudioContext) e tocada como buffer acelerado/desacelerado.
   */
  playRendered(key, fn, opts = {}, rate = 1, indoor = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this._renderVariants(key, fn).then(list => {
      if (list.length) this._bufferOneShot(list[Math.floor(Math.random() * list.length)], opts, rate, indoor);
    });
  }

  _renderVariants(key, fn) {
    let p = this._synthVars.get(key);
    if (p) return p;
    const OAC = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!OAC || !this.ctx) return Promise.resolve([]);
    const sr = this.ctx.sampleRate;
    p = Promise.all([0, 1, 2].map(async () => {
      const off = new OAC(1, Math.ceil(sr * 9), sr);
      const dur = fn(off, off.destination, 0.005);
      if (!dur) return null;
      const buf = await off.startRendering();
      // corta o silêncio do fim (o contexto offline tem 9 s)
      const d = buf.getChannelData(0);
      let end = Math.min(d.length, Math.ceil((dur + 0.1) * sr));
      while (end > 1 && Math.abs(d[end - 1]) < 1e-4) end--;
      const out = this.ctx.createBuffer(1, Math.max(1, end), sr);
      out.copyToChannel(d.subarray(0, Math.max(1, end)), 0);
      return out;
    })).then(l => l.filter(Boolean)).catch(e => { console.warn('[áudio] renderização do som', key, e); this._synthVars.delete(key); return []; });
    this._synthVars.set(key, p);
    return p;
  }

  // ------------------------------------------------ soundboard (botões do mestre)
  /**
   * Definições dos botões (estado salvo da mesa): { id, url, volume, rate, loop, playing, startedAt,
   * fx: { echo, reverb, reverbPreset, muffle, radio, distort } }. Os que estão em loop tocando seguem o estado.
   */
  setPads(list = []) {
    this._padState = new Map((Array.isArray(list) ? list : []).filter(p => p && p.id && p.url).map(p => [String(p.id), { ...p }]));
    if (this.ctx) this._syncPadLoops();
  }

  _syncPadLoops() {
    for (const [id, h] of this._padLoops) {
      const p = this._padState.get(id);
      if (!p || !p.loop || !p.playing || p.startedAt !== h.startedAt || padFxKey(p) !== h.fxKey) { h.stop(0.3); this._padLoops.delete(id); }
      else this._target(h.vol.gain, clampVol(p.volume ?? 1), 0.08);
    }
    for (const [id, p] of this._padState) {
      // pré-carrega os botões curtos (o 1º clique já sai na hora); arquivos grandes carregam no 1º uso
      if (!(p.size > 4e6)) this._loadBuffer(p.url);
      if (p.loop && p.playing && !this._padLoops.has(id) && this._padCount < MAX_PADS) this._padLoops.set(id, this._startPad(p, { at: p.startedAt, loop: true }));
    }
  }

  /** Toca um botão uma vez (at = hora do servidor do disparo: quem recebeu atrasado entra alinhado). */
  playPad(pad, { at = null } = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || !pad?.url) return null;
    if (this._padCount >= MAX_PADS) return null;
    const id = String(pad.id || pad.url);
    const h = this._startPad(pad, { at, loop: false });
    let set = this._padShots.get(id);
    if (!set) this._padShots.set(id, set = new Set());
    set.add(h);
    h.onEnd = () => { set.delete(h); if (!set.size && this._padShots.get(id) === set) this._padShots.delete(id); };
    return h;
  }

  stopPad(id, fade = 0.15) {
    const set = this._padShots.get(String(id));
    if (set) for (const h of [...set]) h.stop(fade);
  }

  stopAllPads(fade = 0.2) { for (const set of [...this._padShots.values()]) for (const h of [...set]) h.stop(fade); }

  isPadPlaying(id) { return !!this._padShots.get(String(id))?.size || this._padLoops.has(String(id)); }

  /**
   * Uma reprodução de botão:
   *   fonte (velocidade/tom) → distorção → rádio/telefone → abafado → volume → efeitos
   *                                                                     ├→ eco (delay com realimentação)
   *                                                                     └→ reverb (convolver compartilhado, mesmas IRs das zonas)
   */
  _startPad(p, { at = null, loop = false } = {}) {
    const ctx = this.ctx;
    const fx = p.fx || {};
    const nodes = [];
    const mk = n => { nodes.push(n); return n; };
    const input = mk(ctx.createGain());
    let head = input;
    const distort = clamp(+fx.distort || 0, 0, 1);
    if (distort > 0) {
      const ws = mk(ctx.createWaveShaper());
      ws.curve = distortionCurve(distort);
      ws.oversample = '2x';
      const makeup = mk(ctx.createGain()); // compensa o ganho da saturação (volume parecido com o original)
      makeup.gain.value = 1 / Math.pow(driveOf(distort), 0.6);
      head.connect(ws); ws.connect(makeup); head = makeup;
    }
    const radio = clamp(+fx.radio || 0, 0, 1);
    if (radio > 0) {
      const hp = mk(ctx.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = 30 + 450 * radio; hp.Q.value = 0.9;
      const lp = mk(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 20000 * Math.pow(3200 / 20000, radio); lp.Q.value = 0.9;
      const pk = mk(ctx.createBiquadFilter()); pk.type = 'peaking'; pk.frequency.value = 1700; pk.Q.value = 1.2; pk.gain.value = 7 * radio;
      const ws = mk(ctx.createWaveShaper()); ws.curve = distortionCurve(0.03 * radio);
      const makeup = mk(ctx.createGain()); makeup.gain.value = 1 - 0.45 * radio;
      head.connect(hp); hp.connect(lp); lp.connect(pk); pk.connect(ws); ws.connect(makeup); head = makeup;
    }
    const muffle = clamp(+fx.muffle || 0, 0, 1);
    if (muffle > 0) {
      const lp = mk(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = 20000 * Math.pow(320 / 20000, muffle); lp.Q.value = 0.7;
      head.connect(lp); head = lp;
    }
    const vol = mk(ctx.createGain());
    vol.gain.value = clampVol(p.volume ?? 1);
    head.connect(vol);
    // saída comum (som + eco): "parar" faz o fade aqui e corta também a cauda do eco
    const outG = mk(ctx.createGain());
    vol.connect(outG);
    outG.connect(this.buses.effects);
    let tail = 0.1;
    const echo = clamp(+fx.echo || 0, 0, 1);
    if (echo > 0) {
      const d = mk(ctx.createDelay(2)); d.delayTime.value = 0.16 + 0.26 * echo;
      const fb = mk(ctx.createGain()); fb.gain.value = 0.22 + 0.43 * echo;
      const send = mk(ctx.createGain()); send.gain.value = 0.3 + 0.4 * echo;
      vol.connect(send); send.connect(d); d.connect(fb); fb.connect(d); d.connect(outG);
      tail = d.delayTime.value * Math.log(0.001) / Math.log(fb.gain.value);
    }
    const rev = clamp(+fx.reverb || 0, 0, 1);
    if (rev > 0) {
      const send = mk(ctx.createGain());
      send.gain.value = rev * 1.2;
      vol.connect(send);
      send.connect(this._getConvolver('effects', IR_DEFS[fx.reverbPreset] ? fx.reverbPreset : 'hall'));
      tail = Math.max(tail, 0.2); // a cauda fica no convolver compartilhado
    }
    const h = { startedAt: p.startedAt, fxKey: padFxKey(p), vol, dead: false, src: null, onEnd: null };
    this._padCount++;
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      this._padCount = Math.max(0, this._padCount - 1);
      try { h.src?.disconnect(); } catch { /* ignora */ }
      for (const n of nodes) { try { n.disconnect(); } catch { /* ignora */ } }
      h.onEnd?.();
    };
    // dead = não vai mais tocar (parado ou falhou); ended = a fonte acabou mas a cauda do eco ainda soa
    h.stop = (fade = 0.15) => {
      if (cleaned || h.stopping) return;
      h.stopping = h.dead = true;
      this._fade(outG.gain, 0, fade);
      this._fade(vol.gain, 0, fade);
      setTimeout(() => { try { h.src?.stop(); } catch { /* ignora */ } cleanup(); }, fade * 1000 + 80);
    };
    this._loadBuffer(p.url).then(buf => {
      if (h.dead) return;
      if (!buf || !this.ctx) { h.dead = true; cleanup(); return; }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = !!loop;
      const rate = clamp(+p.rate || 1, 0.25, 4);
      src.playbackRate.value = rate;
      src.connect(input);
      const late = at ? Math.max(0, (this._serverNow() - at) / 1000) * rate : 0;
      let off = late;
      if (loop) off %= buf.duration;
      else if (late > 0.35 && buf.duration < 8) off = 0; // efeito curto que chegou atrasado: toca inteiro
      else if (off >= buf.duration - 0.05) { h.dead = true; cleanup(); return; }
      src.start(ctx.currentTime + 0.01, off);
      h.src = src;
      if (!loop) src.onended = () => { h.ended = true; setTimeout(cleanup, tail * 1000 + 200); };
    });
    return h;
  }

  // ------------------------------------------------ voz (WebRTC)
  /** opts.local = true: só mede o nível (indicador de fala), sem reproduzir (evita eco). */
  attachVoice(userId, mediaStream, opts = {}) {
    if (!mediaStream) return;
    this._voiceStreams.set(userId, { stream: mediaStream, local: !!opts.local });
    if (this.ctx) this._syncVoice(userId);
  }

  /** pos = [x,y,z] para voz espacial (posição do token de quem fala) ou null para voz direta. */
  setVoicePosition(userId, pos, opts) {
    const cfg = this._voiceCfg.get(userId) || {};
    cfg.position = pos ? vec3(pos) : null;
    if (opts) cfg.posOpts = { ...(cfg.posOpts || {}), ...opts };
    this._voiceCfg.set(userId, cfg);
    if (this.ctx && this._voices.has(userId)) this._syncVoice(userId);
  }

  setVoiceVolume(userId, v) {
    const cfg = this._voiceCfg.get(userId) || {};
    cfg.volume = clampVol(v);
    this._voiceCfg.set(userId, cfg);
    const rt = this._voices.get(userId);
    if (rt && rt.gain) this._fade(rt.gain.gain, cfg.volume, 0.1);
  }

  removeVoice(userId) {
    this._voiceStreams.delete(userId);
    const cfg = this._voiceCfg.get(userId);
    if (cfg) cfg.position = null;
    this._disposeVoice(userId);
  }

  /** Nível RMS instantâneo 0..1 (para indicador de quem está falando). */
  getVoiceLevel(userId) {
    const rt = this._voices.get(userId);
    if (!rt || !rt.analyser) return 0;
    try {
      rt.analyser.getFloatTimeDomainData(rt.buf);
      let sum = 0;
      for (let i = 0; i < rt.buf.length; i++) sum += rt.buf[i] * rt.buf[i];
      return Math.min(1, Math.sqrt(sum / rt.buf.length) * 6);
    } catch { return 0; }
  }

  _createVoice(userId, entry) {
    const ctx = this.ctx;
    const rt = { stream: entry.stream, local: entry.local };
    try {
      if (!entry.local) {
        // Chrome: stream remoto precisa estar "consumido" por um elemento de mídia (mudo)
        const el = new Audio();
        el.muted = true;
        el.autoplay = true;
        el.srcObject = entry.stream;
        const p = el.play?.();
        if (p && p.catch) p.catch(() => {});
        rt.el = el;
      }
      rt.source = ctx.createMediaStreamSource(entry.stream);
    } catch (e) {
      if (rt.el) { try { rt.el.pause(); rt.el.srcObject = null; } catch { /* ignora */ } }
      // stream ainda sem trilha de áudio: tenta de novo quando ela chegar
      const stream = entry.stream;
      if (stream.addEventListener && !this._retryStreams.has(stream)) {
        this._retryStreams.add(stream);
        const onAdd = () => {
          stream.removeEventListener('addtrack', onAdd);
          this._retryStreams.delete(stream);
          if (this._voiceStreams.get(userId)?.stream === stream) this._syncVoice(userId);
        };
        stream.addEventListener('addtrack', onAdd);
      }
      warnOnce('voice:' + userId, '[áudio] voz sem trilha de áudio ainda:', userId, e?.name || e);
      return null;
    }
    rt.analyser = ctx.createAnalyser();
    rt.analyser.fftSize = 512;
    rt.analyser.smoothingTimeConstant = 0.3;
    rt.buf = new Float32Array(rt.analyser.fftSize);
    rt.source.connect(rt.analyser);
    if (!entry.local) {
      rt.gain = ctx.createGain();
      rt.direct = ctx.createGain();
      rt.analyser.connect(rt.gain);
      rt.gain.connect(rt.direct);
      rt.direct.connect(this.buses.voice);
    }
    this._voices.set(userId, rt);
    return rt;
  }

  _syncVoice(userId) {
    const entry = this._voiceStreams.get(userId);
    let rt = this._voices.get(userId);
    if (!entry) { if (rt) this._disposeVoice(userId); return; }
    if (rt && (rt.stream !== entry.stream || rt.local !== entry.local)) { this._disposeVoice(userId); rt = null; }
    if (!rt) rt = this._createVoice(userId, entry);
    if (!rt || rt.local) return;
    const cfg = this._voiceCfg.get(userId) || {};
    this._fade(rt.gain.gain, clampVol(cfg.volume ?? 1), 0.1);
    if (cfg.position) {
      if (!rt.chain) {
        rt.chain = this._createChain('voice', {
          distanceModel: 'inverse', refDistance: 2, maxDistance: 60, rolloff: 1, rangeFade: false, ...(cfg.posOpts || {}),
        });
        rt.chain.input.gain.value = 0;
        rt.gain.connect(rt.chain.input);
        this._chains.add(rt.chain);
      } else if (cfg.posOpts) {
        this._configurePanner(rt.chain, cfg.posOpts);
      }
      this._setChainPosition(rt.chain, cfg.position);
      this._fade(rt.chain.input.gain, 1, 0.25);
      this._fade(rt.direct.gain, 0, 0.25);
    } else {
      this._fade(rt.direct.gain, 1, 0.25);
      if (rt.chain) this._fade(rt.chain.input.gain, 0, 0.25);
    }
  }

  _disposeVoice(userId) {
    const rt = this._voices.get(userId);
    if (!rt) return;
    this._voices.delete(userId);
    for (const n of [rt.source, rt.analyser, rt.gain, rt.direct]) {
      try { n?.disconnect(); } catch { /* ignora */ }
    }
    if (rt.chain) this._disposeChain(rt.chain);
    if (rt.el) { try { rt.el.pause(); rt.el.srcObject = null; } catch { /* ignora */ } }
  }

  // ------------------------------------------------ laço por quadro
  update(dt = 0.016) { // eslint-disable-line no-unused-vars
    if (!this.ctx) return;
    const now = performance.now();
    for (const c of this._chains) {
      if (c.position && now >= c.nextCheck) {
        c.nextCheck = now + OCCLUSION_INTERVAL_MS * (0.85 + Math.random() * 0.3);
        this._refreshChain(c, false);
      }
    }
    if (now >= this._duckNext) { this._duckNext = now + 120; this._updateDuck(); }
    if (now - this._lastDrift > 4000) {
      this._lastDrift = now;
      this._bgm?.resync();
      for (const tr of this._layers.values()) tr.resync();
      for (const tr of this._amb.values()) tr.resync();
      for (const rt of this._spots.values()) rt.track?.resync();
    }
  }

  dispose() {
    if (this._visFn) { try { document.removeEventListener('visibilitychange', this._visFn); } catch { /* ignora */ } this._visFn = null; this._visBound = false; }
    try {
      this._bgm?.stop(0);
      for (const tr of this._layers.values()) tr.stop(0);
      for (const h of this._padLoops.values()) h.stop(0);
      this.stopAllPads(0);
      for (const tr of this._amb.values()) tr.stop(0);
      for (const id of [...this._spots.keys()]) this.removeSpot(id);
      for (const id of [...this._voices.keys()]) this._disposeVoice(id);
      for (const c of [...this._chains]) this._disposeChain(c);
    } catch { /* ignora */ }
    this._bgm = null;
    this._layers.clear();
    this._padLoops.clear();
    this._amb.clear();
    this._spotStates.clear();
    this._voiceStreams.clear();
    this._convolvers.clear();
    this._buffers.clear();
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) ctx.close().catch(() => {});
  }
}

export default AudioEngine;
