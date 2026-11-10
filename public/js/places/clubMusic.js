// V7 (W2i, 38) — música ambiente da boate, sintetizada no WebAudio (sem arquivos grandes).
// Toca só com o show de luzes ligado (SHOW.on) e só para quem deixou ligado no próprio menu (localStorage por
// visualizador, com try/catch). Agendador com lookahead: um timer de 50 ms agenda ~0,2 s à frente; nada roda por
// quadro. Sai pelo barramento de música (o controle geral "Música" do Áudio manda nele) e tem volume e desligar
// próprios. Batida de 4 por 4 (kick, palmas, chimbal), baixo em colcheias e acordes de pad em 4 compassos (Am F C G).
import { SHOW } from './show.js';
import { clubCfg } from './showCfg.js';
import { logLimited } from '../core/util.js';

const KEY = 'vtt.clubMusic';
const LEVELS = [0.25, 0.5, 0.75, 1];
const BASE_GAIN = 0.32;
// acordes (Am, F, C, G) em Hz: pad e a nota do baixo (raiz)
const CHORDS = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
const ROOTS = [55, 43.65, 65.41, 49];

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return { on: v?.on !== false, lvl: Math.min(3, Math.max(0, Number(v?.lvl ?? 2) | 0)) }; }
  catch { return { on: true, lvl: 2 }; }
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento: vale só nesta sessão */ } }

/** Instala a música da boate: retorna { menu() } para o menu de contexto dos objetos do show. */
export function installClubMusic(app) {
  const st = load();
  let live = null; // { ac, master, noise, timer, nextT, step }

  function noiseBuf(ac) {
    if (!live.noise) {
      const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      live.noise = b;
    }
    return live.noise;
  }
  const env = (g, t, peak, decay) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + decay); };
  function kick(t) {
    const ac = live.ac, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    env(g, t, 0.9, 0.38); o.connect(g).connect(live.master); o.start(t); o.stop(t + 0.4);
  }
  function hat(t) {
    const ac = live.ac, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf(ac); f.type = 'highpass'; f.frequency.value = 7000;
    env(g, t, 0.14, 0.05); s.connect(f).connect(g).connect(live.master); s.start(t, Math.random() * 0.5); s.stop(t + 0.07);
  }
  function clap(t) {
    const ac = live.ac, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf(ac); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
    env(g, t, 0.22, 0.14); s.connect(f).connect(g).connect(live.master); s.start(t, Math.random() * 0.5); s.stop(t + 0.16);
  }
  function bass(t, hz, dur) {
    const ac = live.ac, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.value = hz; f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(live.master); o.start(t); o.stop(t + dur + 0.02);
  }
  function pad(t, chord, dur) {
    const ac = live.ac, f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'lowpass'; f.frequency.value = 1300;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.35); g.gain.setValueAtTime(0.09, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.2);
    f.connect(g).connect(live.master);
    for (const hz of chord) for (const det of [-4, 4]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.25);
    }
  }
  function schedule(s, t, spb) {
    const bar = (s >> 4) & 3, k = s & 15;
    if (k === 0) pad(t, CHORDS[bar], 16 * spb);
    if (k % 4 === 0) kick(t);
    if (k % 4 === 2) hat(t);
    if (k === 4 || k === 12) clap(t);
    if (k % 2 === 0) bass(t, k % 4 === 0 ? ROOTS[bar] : ROOTS[bar] * 2, spb * 1.7);
  }
  function tick() {
    const ac = live.ac, spb = 60 / (clubCfg(app.store.scene).bpm || 128) / 4;
    try {
      while (live.nextT < ac.currentTime + 0.2) { schedule(live.step, live.nextT, spb); live.nextT += spb; live.step = (live.step + 1) & 63; }
    } catch (e) { logLimited('warn', 'club-music-tick', e); stop(); }
  }
  function start() {
    const ac = app.audio?.ctx;
    if (!ac || ac.state !== 'running' || !app.audio.buses?.music) return;
    const master = ac.createGain();
    master.gain.value = 0; master.connect(app.audio.buses.music);
    live = { ac, master, noise: null, timer: null, nextT: ac.currentTime + 0.12, step: 0 };
    master.gain.setTargetAtTime(BASE_GAIN * LEVELS[st.lvl], ac.currentTime, 0.4);
    live.timer = setInterval(tick, 50);
    tick();
  }
  function stop() {
    if (!live) return;
    const { ac, master, timer } = live;
    clearInterval(timer);
    master.gain.setTargetAtTime(0, ac.currentTime, 0.25);
    setTimeout(() => { try { master.disconnect(); } catch { /* já desligado */ } }, 1500);
    live = null;
  }
  // a cada 250 ms (fora do quadro): liga/desliga conforme o show e a escolha deste visualizador
  setInterval(() => {
    const want = st.on && SHOW.on && app.audio?.ctx?.state === 'running';
    if (want && !live) start();
    else if (!want && live) stop();
    else if (live) live.master.gain.setTargetAtTime(BASE_GAIN * LEVELS[st.lvl], live.ac.currentTime, 0.2);
  }, 250);

  return {
    menu() {
      return [
        { icon: '🎵', label: st.on ? 'Música da boate: desligar' : 'Música da boate: ligar', action: () => { st.on = !st.on; save(st); } },
        { icon: '🔊', label: `Volume da música da boate: ${Math.round(LEVELS[st.lvl] * 100)}% (trocar)`, action: () => { st.lvl = (st.lvl + 1) % LEVELS.length; save(st); } },
      ];
    },
    /** Só para teste: estado atual (ligada, volume, tocando). */
    state: () => ({ on: st.on, level: LEVELS[st.lvl], playing: !!live }),
  };
}
