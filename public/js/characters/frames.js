// Serviço de quadros dos personagens 2.5D: gera quadros sob demanda (lazy) em Web Workers
// (OffscreenCanvas → ImageBitmap), guarda num cache LRU com orçamento de memória e entrega
// para os tokens. Sem worker disponível, pinta na thread principal com limite de tempo por quadro.
import { paintFrame, prepare, FRAME, solidify } from './painter.js';
import { makeCanvas, hashStr } from './paint/util.js';
import { normalize } from './catalog.js';
import { frameSpec, PP } from './framing.js'; // V8 (4.1a): quadro por receita/animação

/** Alturas (px) dos níveis de detalhe; largura = altura × FRAME.aspect. */
export const LODS = [128, 256, 448, 768];
/** V8 (4.1a): `aspect` = largura/altura do quadro da receita (framing.js); sem ele, o quadro padrão. */
export const lodSize = (H, aspect = FRAME.aspect) => ({ W: Math.round(H * aspect), H });
/** Ângulo θ de cada uma das 8 direções (0 = frente, 2 = lado esquerdo do personagem, 4 = costas). */
export const DIR_THETA = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);

export class FrameService {
  constructor({ budgetMB = 256, workers } = {}) {
    this.budget = budgetMB * 1048576;
    this.bytes = 0;
    this.cache = new Map();
    this.pending = new Map();
    this.queue = [];
    this.recipes = new Map();
    this.workers = [];
    this.stats = { painted: 0, paintMs: 0, hits: 0, misses: 0, evicted: 0, mainPainted: 0 };
    this._seq = 0;
    this._initWorkers(workers);
  }

  _initWorkers(n) {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return;
    const want = n ?? Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < want; i++) {
      try {
        const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        const W = { w, busy: 0, known: new Set(), ok: true };
        w.onmessage = e => this._onMsg(W, e.data);
        w.onerror = err => { console.warn('[personagens] worker de pintura falhou; usando a thread principal', err?.message || err); this._dropWorker(W); };
        this.workers.push(W);
      } catch (err) { console.warn('[personagens] sem worker', err); }
    }
  }
  _dropWorker(W) {
    W.ok = false;
    try { W.w.terminate(); } catch { }
    this.workers = this.workers.filter(x => x !== W);
    // pedidos em andamento nesse worker voltam para a fila
    for (const [k, job] of this.pending) if (job.worker === W) { this.pending.delete(k); job.worker = null; this.queue.push(job); }
  }

  setBudget(mb) { this.budget = Math.max(32, mb) * 1048576; this._evict(); }

  /** Registra a receita (normalizada) e devolve sua chave curta. */
  register(recipe) {
    const json = JSON.stringify(normalize(recipe));
    const rk = 'r' + hashStr(json).toString(36) + json.length.toString(36);
    if (!this.recipes.has(rk)) {
      this.recipes.set(rk, json);
      if (this.recipes.size > 200) { const old = this.recipes.keys().next().value; this.recipes.delete(old); for (const W of this.workers) { W.known.delete(old); W.w.postMessage({ t: 'forget', rk: old }); } }
    }
    return rk;
  }
  prep(rk) { const j = this.recipes.get(rk); return j ? prepare(j) : null; }
  /** V8 (4.1a): largura/altura do quadro do pedido (depende da receita e da animação). */
  aspectOf(job) { const P = this.prep(job.rk); return P ? frameSpec(P, job.anim).aspect : FRAME.aspect; }

  static key(rk, dir, anim, frame, expr, lod, flags) { return `${rk}|${dir}|${anim}|${frame}|${expr}|${lod}|${flags}`; }

  /** Quadro pronto (ou null). Atualiza a ordem LRU. */
  get(key) {
    const e = this.cache.get(key);
    if (!e) { this.stats.misses++; return null; }
    this.cache.delete(key); this.cache.set(key, e);
    this.stats.hits++;
    return e;
  }
  has(key) { return this.cache.has(key); }

  /**
   * Pede um quadro. job: { key, rk, theta, anim, frame, expr, lod, armed, noWeapons }.
   * prio 0 = necessário agora; 1+ = pré-carregamento.
   */
  request(job, prio = 0) {
    if (this.cache.has(job.key)) return;
    const p = this.pending.get(job.key);
    if (p) { if (prio < p.prio) p.prio = prio; p.t = performance.now(); return; }
    job.prio = prio; job.t = performance.now(); job.id = ++this._seq;
    this.pending.set(job.key, job);
    this.queue.push(job);
    if (this.queue.length > 400) {
      // descarta pré-carregamentos antigos
      this.queue.sort((a, b) => a.prio - b.prio || b.t - a.t);
      for (const j of this.queue.splice(300)) this.pending.delete(j.key);
    }
  }

  /** Despacha a fila (chamar 1× por quadro). budgetMs = tempo máximo pintando na thread principal. */
  pump(budgetMs = 4) {
    if (!this.queue.length) return;
    const now = performance.now();
    // pré-carregamentos velhos perdem a vez
    this.queue = this.queue.filter(j => { if (j.prio > 0 && now - j.t > 2500) { this.pending.delete(j.key); return false; } return true; });
    this.queue.sort((a, b) => a.prio - b.prio || b.t - a.t);
    if (this.workers.length) {
      for (const W of this.workers) this._dispatch(W);
      return;
    }
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < budgetMs) {
      const job = this.queue.shift();
      this._paintMain(job);
    }
  }

  _dispatch(W) {
    while (W.ok && W.busy < 2 && this.queue.length) this._send(W, this.queue.shift());
  }

  _send(W, job) {
    const json = this.recipes.get(job.rk);
    if (!json) { this.pending.delete(job.key); return; }
    if (!W.known.has(job.rk)) { W.w.postMessage({ t: 'recipe', rk: job.rk, recipe: json }); W.known.add(job.rk); }
    const { W: w, H: h } = lodSize(job.lod, this.aspectOf(job));
    W.busy++;
    job.worker = W;
    W.w.postMessage({ t: 'frame', id: job.id, rk: job.rk, theta: job.theta, anim: job.anim, frame: job.frame, expr: job.expr, W: w, H: h, armed: job.armed, noWeapons: job.noWeapons, limbs: job.limbs || '', flash: job.flash || '', aim: job.aim || '', held: job.held || '', shadow: PP.tokenShadow });
  }

  _onMsg(W, m) {
    let job = null;
    for (const [k, j] of this.pending) if (j.id === m.id) { job = j; this.pending.delete(k); break; }
    if (m.t === 'frame' || m.t === 'err' || m.t === 'miss') W.busy = Math.max(0, W.busy - 1);
    if (m.t === 'frame') {
      this.stats.painted++; this.stats.paintMs += m.ms || 0;
      if (!job) { m.bmp.close?.(); return; }
      this._store(job.key, m.bmp, m.bmp.width, m.bmp.height);
    } else if (m.t === 'miss' && job) {
      W.known.delete(job.rk);
      this.request(job, job.prio);
    } else if (m.t === 'err') console.warn('[personagens] erro ao pintar quadro', m.msg);
    // já manda o próximo (não depende da taxa de quadros da cena)
    if (this.queue.length) { this.queue.sort((a, b) => a.prio - b.prio || b.t - a.t); this._dispatch(W); }
  }

  _paintMain(job) {
    this.pending.delete(job.key);
    const P = this.prep(job.rk);
    if (!P) return;
    const { W, H } = lodSize(job.lod, P ? frameSpec(P, job.anim).aspect : FRAME.aspect);
    const cv = makeCanvas(W, H);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const t0 = performance.now();
    paintFrame(ctx, P, { theta: job.theta, anim: job.anim, frame: job.frame, expr: job.expr, W, H, armed: job.armed, noWeapons: job.noWeapons, limbs: job.limbs || '', flash: job.flash || '', aim: job.aim || '', held: job.held || '', auto: true, shadow: PP.tokenShadow }); // V8 (4.1a): quadro por receita
    solidify(ctx, cv);
    this.stats.mainPainted++; this.stats.paintMs += performance.now() - t0;
    this._store(job.key, cv, W, H);
  }

  _store(key, img, w, h) {
    const old = this.cache.get(key);
    if (old) { this.bytes -= old.bytes; old.img.close?.(); }
    const e = { img, w, h, bytes: w * h * 4 };
    this.cache.set(key, e);
    this.bytes += e.bytes;
    this._evict();
  }

  _evict() {
    while (this.bytes > this.budget && this.cache.size > 1) {
      const k = this.cache.keys().next().value;
      const e = this.cache.get(k);
      this.cache.delete(k);
      this.bytes -= e.bytes;
      e.img.close?.();
      this.stats.evicted++;
    }
  }

  /** Desenha um quadro de forma síncrona (fallback imediato / retratos). */
  paintNow(job) {
    if (!this.cache.has(job.key)) this._paintMain(job);
    return this.cache.get(job.key) || null;
  }

  info() {
    return { frames: this.cache.size, MB: +(this.bytes / 1048576).toFixed(1), budgetMB: Math.round(this.budget / 1048576), queue: this.queue.length, pending: this.pending.size, workers: this.workers.length, ...this.stats, avgPaintMs: this.stats.painted + this.stats.mainPainted ? +(this.stats.paintMs / (this.stats.painted + this.stats.mainPainted)).toFixed(2) : 0 };
  }

  clear() { for (const e of this.cache.values()) e.img.close?.(); this.cache.clear(); this.bytes = 0; }
  dispose() { this.clear(); for (const W of this.workers) try { W.w.terminate(); } catch { } this.workers = []; }
}
