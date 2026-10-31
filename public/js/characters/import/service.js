// Personagem a partir de PNG (pacote P): serviço da thread principal. Fala com o worker (monta os bonecos e
// desenha quadros em WebGL2/OffscreenCanvas), guarda os quadros prontos num cache LRU com orçamento de memória
// e libera da GPU do worker os bonecos que ninguém usa. Sem worker com WebGL2: roda o mesmo motor aqui
// (com aviso), em pedaços.
import { hashStr } from './geom.js';

const BUDGET_MB = 64; // quadros custam ~2 ms para refazer: cache pequeno basta

/** Chave do boneco (o que muda a malha/atlas). */
export function modelKey(media) {
  const m = media || {};
  const j = JSON.stringify([m.src, m.joints, m.hem ?? null, m.shape || null, m.back || null, m.backFlip ?? true, m.maxBodyPx || 0, m.strokes || null, m.side || null, !!m.sideFlip]);
  return 'p' + hashStr(j).toString(36) + j.length.toString(36);
}
/** Spec que vai para o worker. */
export function specOf(media, extra = {}) {
  return { src: media.src, joints: media.joints, hem: media.hem ?? null, shape: media.shape || null, back: media.back || null, backFlip: media.backFlip ?? true, maxBodyPx: media.maxBodyPx || 900, strokes: media.strokes || null, side: media.side || null, sideFlip: !!media.sideFlip, ...extra };
}

export class PuppetService {
  constructor() {
    this.models = new Map();   // chave → { state, rig, info, refs, last, waiters[] }
    this.cache = new Map();    // chave do quadro → { img, w, h, bytes }
    this.bytes = 0;
    this.budget = BUDGET_MB * 1048576;
    this.queue = [];
    this.pending = new Map();  // id → job
    this.byKey = new Map();    // chave do quadro → job
    this.inflight = 0;
    this.seq = 0;
    this.stats = { frames: 0, ms: 0, loads: 0, loadMs: 0 };
    this.local = null;
    this._ready = this._start();
    this._gc = setInterval(() => this._collect(), 20000);
  }

  _start() {
    return new Promise(resolve => {
      let done = false;
      const fallback = async why => {
        if (done) return; done = true;
        console.warn('[png→personagem] sem worker com WebGL2 (' + why + '); desenhando na thread principal');
        try { const { PuppetEngine } = await import('./engine.js'); this.local = new PuppetEngine(); } catch (err) { console.error('[png→personagem] sem WebGL2', err); }
        resolve();
      };
      try {
        const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        this.worker = w;
        w.onmessage = ev => {
          const m = ev.data;
          if (m.t === 'ready') { if (!m.gl) { w.terminate(); this.worker = null; fallback(m.err || 'gl'); } else { done = true; resolve(); } return; }
          this._onMsg(m);
        };
        w.onerror = err => { if (!done) { this.worker = null; fallback(err?.message || 'erro'); } else console.warn('[png→personagem] worker', err?.message || err); };
        setTimeout(() => { if (!done) { try { w.terminate(); } catch { } this.worker = null; fallback('tempo esgotado'); } }, 15000);
      } catch (err) { fallback(err?.message || err); }
    });
  }

  // ---------------------------------------------------------------- bonecos
  /** Garante o boneco carregado; devolve a entrada (com .promise). */
  acquire(media, extra) {
    const key = modelKey(media);
    let M = this.models.get(key);
    if (!M) {
      M = { key, state: 'loading', refs: 0, last: performance.now(), rig: null, info: null };
      this.models.set(key, M);
      M.promise = this._load(M, specOf(media, extra));
    }
    M.refs++;
    M.last = performance.now();
    return M;
  }
  release(key) { const M = this.models.get(key); if (M) { M.refs = Math.max(0, M.refs - 1); M.last = performance.now(); } }

  async _load(M, spec) {
    await this._ready;
    const t0 = performance.now();
    try {
      let r;
      if (this.worker) r = await this._call({ t: 'load', key: M.key, spec }, 'loaded');
      else if (this.local) r = await this.local.load(M.key, spec);
      else throw new Error('sem WebGL2');
      M.rig = r.rig; M.info = r.info; M.labels = r.labels || null; M.state = 'ready';
      this.stats.loads++; this.stats.loadMs += performance.now() - t0;
      return M;
    } catch (err) {
      M.state = 'error'; M.error = String(err?.message || err);
      console.warn('[png→personagem] não consegui montar o boneco', M.error);
      throw err;
    }
  }

  /** Remonta (ex.: edição no assistente) — descarta quadros antigos dessa chave. */
  drop(key) {
    this.models.delete(key);
    for (const k of [...this.cache.keys()]) if (k.startsWith(key + '|')) { const e = this.cache.get(k); this.bytes -= e.bytes; e.img.close?.(); this.cache.delete(k); }
    if (this.worker) this.worker.postMessage({ t: 'drop', key }); else this.local?.drop(key);
  }

  _collect() {
    const now = performance.now();
    for (const M of [...this.models.values()]) if (M.refs <= 0 && now - M.last > 120000 && M.state !== 'loading') this.drop(M.key);
  }

  _call(msg, want, transfer) {
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject, want });
      this.worker.postMessage({ ...msg, id }, transfer || []);
    });
  }

  /** Boneco da prévia do assistente (spec com ImageBitmap; não entra no cache de quadros). */
  async loadPreview(key, spec) {
    await this._ready;
    const tr = [spec.src, spec.back, spec.side].filter(b => b && typeof b === 'object' && 'close' in b);
    if (this.worker) return this._call({ t: 'load', key, spec }, 'loaded', tr);
    if (this.local) return this.local.load(key, spec);
    throw new Error('sem WebGL2');
  }
  dropPreview(key) { if (this.worker) this.worker.postMessage({ t: 'drop', key }); else this.local?.drop(key); }

  _onMsg(m) {
    const p = this.pending.get(m.id);
    if (p?.resolve) {
      // chamada direta (carregar, recortar, quadro avulso da prévia)
      this.pending.delete(m.id);
      if (m.t === 'err') p.reject(new Error(m.msg));
      else if (m.t === 'miss') p.resolve({ bmp: null });
      else p.resolve(m);
      return;
    }
    if (m.t === 'frame' || m.t === 'miss' || (m.t === 'err' && m.req === 'frame')) {
      this.inflight = Math.max(0, this.inflight - 1);
      const job = p?.job;
      this.pending.delete(m.id);
      if (job) this.byKey.delete(job.key);
      if (m.t === 'frame') {
        this.stats.frames++; this.stats.ms += m.ms || 0;
        if (job) this._store(job.key, m.bmp, m.bmp.width, m.bmp.height); else m.bmp.close?.();
      } else if (m.t === 'err') console.warn('[png→personagem] quadro', m.msg);
      this.pump();
      return;
    }
    if (!p) return;
    this.pending.delete(m.id);
    if (m.t === 'err') p.reject(new Error(m.msg));
    else p.resolve(m);
  }

  // ---------------------------------------------------------------- quadros
  static frameKey(model, dir, anim, frame, lod, flags) { return `${model}|${dir}|${anim}|${frame}|${lod}|${flags}`; }
  get(key) { const e = this.cache.get(key); if (!e) return null; this.cache.delete(key); this.cache.set(key, e); return e; }
  has(key) { return this.cache.has(key); }

  /** job: { key, model, theta, pose, W, H, adjust, hide } · prio 0 = agora, 1+ = pré-carregamento */
  request(job, prio = 0) {
    if (this.cache.has(job.key)) return;
    const p = this.byKey.get(job.key);
    if (p) { if (prio < p.prio) p.prio = prio; p.t = performance.now(); return; }
    job.prio = prio; job.t = performance.now();
    this.byKey.set(job.key, job);
    this.queue.push(job);
    if (this.queue.length > 300) { this.queue.sort((a, b) => a.prio - b.prio || b.t - a.t); for (const j of this.queue.splice(200)) this.byKey.delete(j.key); }
  }

  /** Despacha a fila (1× por quadro). */
  pump() {
    if (!this.queue.length) return;
    const now = performance.now();
    this.queue = this.queue.filter(j => { if (j.prio > 0 && now - j.t > 2500) { this.byKey.delete(j.key); return false; } return true; });
    this.queue.sort((a, b) => a.prio - b.prio || b.t - a.t);
    if (this.worker) {
      while (this.inflight < 3 && this.queue.length) {
        const job = this.queue.shift();
        const M = this.models.get(job.model);
        if (!M || M.state !== 'ready') { this.byKey.delete(job.key); continue; }
        const id = ++this.seq;
        this.pending.set(id, { job });
        this.inflight++;
        this.worker.postMessage({ t: 'frame', id, key: job.model, theta: job.theta, pose: job.pose, W: job.W, H: job.H, adjust: job.adjust, hide: job.hide, acc: job.acc });
      }
    } else if (this.local) {
      const t0 = performance.now();
      while (this.queue.length && performance.now() - t0 < 3) {
        const job = this.queue.shift();
        this.byKey.delete(job.key);
        const M = this.models.get(job.model);
        if (!M || M.state !== 'ready') continue;
        const c = this.local.frame(job.model, job);
        if (c) this._store(job.key, c, c.width, c.height);
      }
    }
  }

  _store(key, img, w, h) {
    const old = this.cache.get(key);
    if (old) { this.bytes -= old.bytes; old.img.close?.(); }
    const e = { img, w, h, bytes: w * h * 4 };
    this.cache.set(key, e);
    this.bytes += e.bytes;
    while (this.bytes > this.budget && this.cache.size > 1) {
      const k = this.cache.keys().next().value;
      const x = this.cache.get(k);
      this.cache.delete(k); this.bytes -= x.bytes; x.img.close?.();
    }
  }

  /** Quadro avulso (prévia do assistente) — Promise<ImageBitmap|canvas>, fora do cache. */
  async frameOnce(model, req) {
    await this._ready;
    if (this.worker) { const m = await this._call({ t: 'frame', key: model, ...req }, 'frame'); return m.bmp || null; }
    return this.local?.frame(model, req) || null;
  }

  // ---------------------------------------------------------------- análise (assistente)
  async cutout(img, opts) {
    await this._ready;
    if (this.worker) { const m = await this._call({ t: 'cutout', img, opts }, 'cutout'); return m; }
    const { cutoutAndDetect } = await import('./engine.js');
    return cutoutAndDetect(img, opts);
  }
  async detect(img) {
    await this._ready;
    if (this.worker) return (await this._call({ t: 'detect', img }, 'detect')).det;
    const { detectSkeleton } = await import('./analyze.js');
    return detectSkeleton(img);
  }

  info() {
    return { models: this.models.size, frames: this.cache.size, MB: +(this.bytes / 1048576).toFixed(1), worker: !!this.worker, local: !!this.local, avgFrameMs: this.stats.frames ? +(this.stats.ms / this.stats.frames).toFixed(2) : 0, loads: this.stats.loads, avgLoadMs: this.stats.loads ? Math.round(this.stats.loadMs / this.stats.loads) : 0, queue: this.queue.length };
  }
}

let _svc = null;
export function puppetService() { if (!_svc) _svc = new PuppetService(); return _svc; }
/** O serviço só existe depois do primeiro boneco (não cria worker à toa). */
export function peekService() { return _svc; }
