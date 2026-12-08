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
// V8 (1.5b): a música sai das caixas de som/pista (fonte espacial de música de área: volume cheio perto, cai até ZERO no
// raio). Antes ia direto para o barramento de música e tocava no mapa inteiro.
const SRC_RE = /^pack:(club-speaker|speaker-stack|dj-booth|dj-stage-big|dance-floor)$/;
const AUDIBLE_RADIUS = 24, FULL_RADIUS = 5;
// V8 (U-C, 16): com a boate delimitada pelas paredes do mesmo grupo, o volume cheio cobre o salão inteiro (inner = distância
// da caixa ao canto mais longe, no máx. 22 m) e a queda para zero começa SÓ depois da parede (radius = inner + FADE_OUT). Dentro: cheio;
// na porta: abafado pela parede (−8 dB, corte ~750 Hz); a ~10 m da porta: ainda mais baixo pela distância.
const FADE_OUT = 12, INNER_MIN = 5, INNER_MAX = 22;

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return { on: v?.on !== false, lvl: Math.min(3, Math.max(0, Number(v?.lvl ?? 2) | 0)) }; }
  catch { return { on: true, lvl: 2 }; }
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sem armazenamento: vale só nesta sessão */ } }

/** Instala a música da boate: retorna { menu() } para o menu de contexto dos objetos do show. */
export function installClubMusic(app) {
  const st = load();
  let live = null; // { ac, master, src, noise, timer, nextT, step }
  let areaInner = FULL_RADIUS, areaRadius = AUDIBLE_RADIUS;
  let srcList = [], srcAt = -1e9, bounds = new Map(); // bounds: groupId → { x0, x1, z0, z1 } das paredes do prédio
  /** Caixas/pista da cena (lista recalculada a cada 2 s) → posição da mais próxima do "ouvido" (ou null). */
  function nearestSource() {
    const now = performance.now();
    if (now - srcAt > 2000) {
      srcAt = now; srcList = []; bounds = new Map();
      for (const e of Object.values(app.store.scene?.entities || {})) {
        if (e?.kind === 'prop' && SRC_RE.test(e.primitive || '') && e.position) srcList.push({ speaker: e.primitive !== 'pack:dance-floor', p: e.position, g: e.groupId || null });
        else if (e?.kind === 'wall' && e.groupId && e.a && e.b && !(e.level > 0)) {
          let b = bounds.get(e.groupId);
          if (!b) bounds.set(e.groupId, b = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
          b.x0 = Math.min(b.x0, e.a[0], e.b[0]); b.x1 = Math.max(b.x1, e.a[0], e.b[0]);
          b.z0 = Math.min(b.z0, e.a[1], e.b[1]); b.z1 = Math.max(b.z1, e.a[1], e.b[1]);
        }
      }
    }
    if (!srcList.length) return null;
    const ear = app.audio.earPosition || [0, 0, 0];
    let best = null, bd = Infinity;
    for (const c of srcList) {
      const d = Math.hypot(c.p[0] - ear[0], c.p[2] - ear[2]) - (c.speaker ? 3 : 0); // caixas pesam mais que a pista
      if (d < bd) { bd = d; best = c; }
    }
    if (!best) return null;
    // raio da fonte pela caixa do prédio (sem paredes conhecidas: valores de antes)
    const bb = best.g ? bounds.get(best.g) : null;
    if (bb && bb.x1 > bb.x0) {
      const p = best.p;
      const far = Math.max(Math.hypot(p[0] - bb.x0, p[2] - bb.z0), Math.hypot(p[0] - bb.x1, p[2] - bb.z0), Math.hypot(p[0] - bb.x0, p[2] - bb.z1), Math.hypot(p[0] - bb.x1, p[2] - bb.z1));
      areaInner = Math.min(INNER_MAX, Math.max(INNER_MIN, far)); areaRadius = areaInner + FADE_OUT;
    } else { areaInner = FULL_RADIUS; areaRadius = AUDIBLE_RADIUS; }
    return [best.p[0], best.p[1] + 1, best.p[2]];
  }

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
    master.gain.value = 0;
    // fonte espacial (sem direção; volume pela distância do ouvido, 0 fora do raio; paredes/portas abafam)
    const pos = nearestSource();
    const src = pos ? app.audio.spatialSource('music', { area: true, radius: areaRadius, inner: areaInner }) : null;
    if (src) { master.connect(src.input); src.setPosition(pos, true); } else master.connect(app.audio.buses.music);
    live = { ac, master, src, noise: null, timer: null, nextT: ac.currentTime + 0.12, step: 0 };
    master.gain.setTargetAtTime(BASE_GAIN * LEVELS[st.lvl], ac.currentTime, 0.4);
    live.timer = setInterval(tick, 50);
    tick();
  }
  function stop() {
    if (!live) return;
    const { ac, master, timer, src } = live;
    clearInterval(timer);
    master.gain.setTargetAtTime(0, ac.currentTime, 0.25);
    setTimeout(() => { try { master.disconnect(); } catch { /* já desligado */ } try { src?.dispose(); } catch { /* já solto */ } }, 1500);
    live = null;
  }
  // a cada 250 ms (fora do quadro): liga/desliga conforme o show e a escolha deste visualizador
  setInterval(() => {
    const want = st.on && SHOW.on && app.audio?.ctx?.state === 'running';
    if (want && !live) start();
    else if (!want && live) stop();
    else if (live) {
      live.master.gain.setTargetAtTime(BASE_GAIN * LEVELS[st.lvl], live.ac.currentTime, 0.2);
      if (live.src) {
        const p = nearestSource();
        if (p) { live.src.chain.inner = areaInner; live.src.chain.radius = areaRadius; live.src.setPosition(p, true); }
      }
    }
  }, 250);

  return {
    menu() {
      return [
        { icon: '🎵', label: st.on ? 'Música da boate: desligar' : 'Música da boate: ligar', action: () => { st.on = !st.on; save(st); } },
        { icon: '🔊', label: `Volume da música da boate: ${Math.round(LEVELS[st.lvl] * 100)}% (trocar)`, action: () => { st.lvl = (st.lvl + 1) % LEVELS.length; save(st); } },
      ];
    },
    /** Só para teste: estado atual (ligada, volume, tocando). */
    state: () => {
      const c = live?.src?.chain;
      return { on: st.on, level: LEVELS[st.lvl], playing: !!live, spatial: !!live?.src,
        // V8 (U-C): estado da cadeia espacial (corte do passa-baixas, ganho de oclusão, presença 0..1, raios) para o teste de áudio
        cutoff: c ? c.filter.frequency.value : null, occGain: c ? c.occ.gain.value : null, presence: c ? c.presence : null, inner: c ? c.inner : null, radius: c ? c.radius : null };
    },
  };
}
