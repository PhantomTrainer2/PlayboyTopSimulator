// Sons das armas no jogo (pedido 57): os sons são sintetizados por gunsynth.js num Web Worker (sem travar
// quadros), guardados como AudioBuffer (3 variações por tiro e por ambiente) e tocados pela cadeia
// espacial do motor de áudio (oclusão por paredes, zona de reverb, HRTF). Tiros longe ficam abafados;
// dentro de construções a cauda é de sala, fora é eco de campo aberto/rua.
import { renderSound, RELOAD_KIND } from './gunsynth.js';

const VARIANTS = 3;
const SHOT_SOUNDS = new Set(['pistol', 'revolver', 'rifle', 'smg', 'shotgun', 'sniper', 'launcher', 'explosion', 'explosion-big']);
/** Sons antigos (fx.sound das armas salvas) → perfil novo. */
const ALIAS = { pistola: 'pistol', fuzil: 'rifle', escopeta: 'shotgun', arco: 'bow', besta: 'crossbow', submetralhadora: 'smg', bazuca: 'launcher' };
export const GUN_SOUNDS = ['pistol', 'revolver', 'rifle', 'smg', 'shotgun', 'sniper', 'bow', 'crossbow', 'launcher', 'throw'];

export function installGunSounds(app) {
  const bufs = new Map();     // chave → AudioBuffer
  const pending = new Map();  // chave → Promise
  const waiters = new Map();  // id → resolve
  let worker = null, nextId = 1, workerBroken = false;
  try {
    worker = new Worker(new URL('./gunworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => { const w = waiters.get(e.data.id); waiters.delete(e.data.id); w?.(e.data); };
    worker.onerror = () => { workerBroken = true; for (const w of waiters.values()) w({ error: 'worker' }); waiters.clear(); };
  } catch { workerBroken = true; }

  const ctx = () => app.audio?.context;
  const sr = () => ctx()?.sampleRate || 48000;

  /** Amostras (Float32Array) de um som — no worker; sem worker, em fatia ociosa da thread principal. */
  function samples(name, opts) {
    if (worker && !workerBroken) {
      return new Promise(res => {
        const id = nextId++;
        waiters.set(id, m => res(m.d || null));
        worker.postMessage({ id, name, opts });
      });
    }
    return new Promise(res => (window.requestIdleCallback || setTimeout)(() => { try { res(renderSound(name, opts)); } catch { res(null); } }));
  }

  const keyOf = (name, o) => `${name}|${o.env || 'out'}|${o.seed || 1}|${o.dur ? o.dur.toFixed(1) : ''}|${o.empty ? 1 : 0}|${o.rounds || ''}`;
  function load(name, o = {}) {
    const k = keyOf(name, o);
    if (bufs.has(k)) return Promise.resolve(bufs.get(k));
    if (pending.has(k)) return pending.get(k);
    const p = samples(name, { ...o, sr: sr() }).then(d => {
      pending.delete(k);
      const c = ctx();
      if (!d || !c) return null;
      const b = c.createBuffer(1, d.length, sr());
      b.copyToChannel(d, 0);
      bufs.set(k, b);
      return b;
    });
    pending.set(k, p);
    return p;
  }

  // ------------------------------------------------------------ ambiente (dentro/fora) do ponto
  const envCache = new Map();
  function envAt(pos) {
    const k = `${Math.round(pos[0] / 2)}|${Math.round(pos[1])}|${Math.round(pos[2] / 2)}`;
    const now = performance.now();
    const c = envCache.get(k);
    if (c && now - c.t < 4000) return c.env;
    let env = 'out';
    try {
      const z = app.audio?.zoneAt?.(pos);
      if (z) env = z.preset === 'cave' || z.preset === 'metal' ? 'tunnel' : z.preset === 'forest' ? 'out' : 'in';
      else {
        const top = app.scenes?.surfaceHeightAt?.(pos[0], pos[2], pos[1] + 8);
        if (typeof top === 'number' && top > pos[1] + 1.2) env = 'in'; // teto/andar de cima/telhado
      }
    } catch { /* ignora */ }
    if (envCache.size > 400) envCache.clear();
    envCache.set(k, { env, t: now });
    return env;
  }

  // ------------------------------------------------------------ tocar
  function output(pos, volume, ref, max) {
    const a = app.audio, c = ctx();
    if (pos && typeof a?._oneShotOutput === 'function') {
      try { return a._oneShotOutput({ position: pos, volume }, { refDistance: ref, maxDistance: max }); } catch { /* cai no simples */ }
    }
    const g = c.createGain();
    g.gain.value = volume;
    let p = null;
    if (pos) {
      p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = max;
      if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; }
      g.connect(p); p.connect(a.buses?.effects || c.destination);
    } else g.connect(a.buses?.effects || c.destination);
    return { node: g, done: s => setTimeout(() => { try { g.disconnect(); p?.disconnect(); } catch { } }, s * 1000 + 300) };
  }

  function playBuffer(buf, pos, { volume = 1, rate = 1, offset = 0, ref = 3, max = 260, muffle = true } = {}) {
    const c = ctx();
    if (!c || c.state !== 'running' || !buf) return;
    const out = output(pos, volume, ref, max);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    let head = src;
    if (pos && muffle) {
      // longe: o ar come os agudos (além do que o panner atenua)
      const cam = app.engine?.camera?.position;
      const d = cam ? Math.hypot(cam.x - pos[0], cam.y - pos[1], cam.z - pos[2]) : 0;
      if (d > 25) {
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = Math.max(700, 18000 / (1 + (d - 25) / 22)); lp.Q.value = 0.5;
        src.connect(lp); head = lp;
      }
    }
    head.connect(out.node);
    src.start(c.currentTime + 0.005, Math.max(0, offset));
    out.done(buf.duration / rate);
  }

  /**
   * Toca um som de arma. name: pistol|revolver|rifle|smg|shotgun|sniper|bow|crossbow|launcher|throw|pin|dry|explosion|explosion-big
   * Se o buffer ainda não existe, renderiza e toca assim que ficar pronto (até 180 ms de atraso).
   */
  function play(name, pos, { volume = 1, env = null, seed = null } = {}) {
    name = ALIAS[name] || name;
    // registro de sons do mestre (V5): arquivo importado, volume, tom ou mudo (sem alocar no caminho normal)
    let rk = 1;
    const rec = app.audio?.sfxAt?.('arma', name);
    if (rec) {
      const big = name.startsWith('explosion'), shotR = SHOT_SOUNDS.has(name);
      const k = app.audio.sfxRoute(rec, { position: pos || undefined, volume, refDistance: shotR ? (big ? 8 : 4) : 1.5, maxDistance: shotR ? 320 : 50 });
      if (!k) return true;
      volume *= k; rk = rec.rate;
    }
    const shot = SHOT_SOUNDS.has(name);
    const e = shot && pos ? (env || envAt(pos)) : 'out';
    const o = { env: e, seed: seed ?? 1 + Math.floor(Math.random() * VARIANTS) };
    const k = keyOf(name, o);
    const rate = (0.97 + Math.random() * 0.06) * rk;
    const opts = { volume, rate, ref: shot ? (name.startsWith('explosion') ? 8 : 4) : 1.5, max: shot ? 320 : 50 };
    const b = bufs.get(k);
    if (b) { playBuffer(b, pos, opts); return true; }
    const t0 = performance.now();
    load(name, o).then(buf => { const late = (performance.now() - t0) / 1000; if (buf && late < 0.18) playBuffer(buf, pos, { ...opts, offset: late }); });
    return false;
  }

  /** Recarga sincronizada com a animação (dur s). empty = puxa o ferrolho; rounds = cartuchos inseridos. */
  function reload(def, pos, { dur = 1.5, empty = true, rounds = 6, volume = 0.9 } = {}) {
    const kind = RELOAD_KIND[def?.base] || (def?.kind === 'bow' ? 'bow' : def?.kind === 'launcher' ? 'launcher' : def?.kind === 'throwable' ? 'throwable' : 'pistol');
    // registro de sons do mestre (V5)
    let rate = 1;
    const rec = app.audio?.sfxAt?.('recarga', kind);
    if (rec) {
      const k = app.audio.sfxRoute(rec, { position: pos || undefined, volume, refDistance: 1.5, maxDistance: 30 });
      if (!k) return;
      volume *= k; rate = rec.rate;
    }
    const o = { dur: Math.max(0.3, dur), empty: !!empty, rounds: Math.max(1, Math.min(8, rounds | 0)), seed: 1 };
    const k = keyOf('reload:' + kind, o);
    const b = bufs.get(k);
    if (b) { playBuffer(b, pos, { volume, rate, ref: 1.5, max: 30, muffle: false }); return; }
    const t0 = performance.now();
    load('reload:' + kind, o).then(buf => { const late = (performance.now() - t0) / 1000; if (buf && late < dur * 0.5) playBuffer(buf, pos, { volume, rate, ref: 1.5, max: 30, muffle: false, offset: late }); });
  }

  /** Pré-renderiza (no worker) os sons das armas em uso: o 1º tiro já sai pronto. */
  function prewarm(names = GUN_SOUNDS, envs = ['out', 'in']) {
    if (!ctx()) return;
    let chain = Promise.resolve();
    for (const n of names) {
      const nm = ALIAS[n] || n;
      for (const e of SHOT_SOUNDS.has(nm) ? envs : ['out']) for (let s = 1; s <= VARIANTS; s++) chain = chain.then(() => load(nm, { env: e, seed: s }));
    }
    return chain;
  }
  function prewarmReload(def) {
    if (!ctx() || !def?.magazine) return;
    const kind = RELOAD_KIND[def.base] || 'pistol';
    const dur = Math.max(0.3, def.reloadTime || 1.5);
    for (const empty of [true, false]) load('reload:' + kind, { dur, empty, rounds: Math.min(8, def.magazine.size || 6), seed: 1 });
  }

  const api = { play, reload, prewarm, prewarmReload, envAt, load, ready: (name, env = 'out') => bufs.has(keyOf(ALIAS[name] || name, { env, seed: 1 })), _bufs: bufs };
  app.gunSounds = api;

  // aquecimento: quando o áudio destrava, os sons das armas equipadas + explosões
  let warmed = new Set(), tw = 0;
  app.frameHooks.push(dt => {
    if ((tw += dt) < 2) return;
    tw = 0;
    if (ctx()?.state !== 'running' || !app.store.state) return;
    if (!warmed.has('_base')) { warmed.add('_base'); load('fire-crackle', {}); prewarm(['explosion', 'explosion-big', 'throw', 'pin', 'dry'], ['out']); }
    for (const v of app.scenes.tokens()) {
      const id = v.e.equipped?.weaponId;
      if (!id || warmed.has(id)) continue;
      warmed.add(id);
      const def = app.arms?.resolve?.(id);
      const snd = ALIAS[def?.fx?.sound] || def?.fx?.sound;
      if (snd && GUN_SOUNDS.includes(snd)) prewarm([snd]);
      prewarmReload(def);
    }
  });
  return api;
}
