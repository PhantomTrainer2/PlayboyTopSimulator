// Pacote K: aquecimento progressivo de shaders.
// Antes, a troca de gráficos (ou o carregamento da cena) disparava ~115 compilações que continuavam por ~30 s; o 1º token
// e o 1º andar oculto caíam dentro dessa fila e travavam (até 3,7 s). Aqui a cena é aquecida ANTES de o jogador agir,
// atrás de um overlay "Preparando gráficos… N%" (com tempo máximo e opção de pular). Depois, o que sobrar é drenado em
// quadros ociosos (andares ocultos pelo LOD, objetos novos). Não cria materiais nem luzes próprias: cada tarefa usa o
// núcleo de sceneManager (warmObject, _lightProxy, _warmRT), então a chave do programa é a mesma da cena real.
//
// Limites conhecidos (ver tools/qa/v7/fechamento.md, Pacote K): as passagens de pós-processamento só compilam quando
// o quadro as usa (não são forçadas aqui); os moldes de VFX/sangue (destruction/warm.js) seguem pelo caminho antigo.
import * as THREE from 'three';

const OVERLAY_DELAY_MS = 300;   // a tela só aparece se o aquecimento demorar mais que isso (cena vazia nem pisca)
const OVERLAY_MAX_MS = 20000;   // depois disso libera o jogador e continua em segundo plano
const SETTLE_FRAMES = 2;        // programas parados por N quadros = assentou
const BG_FRAME_MS = 30;         // quadro anterior acima disto: não agenda trabalho de fundo
const WARM_GATE_OVERLAY = 4;    // lotes de compilação em paralelo durante o overlay (fora dele: 2)

const frame = () => new Promise(r => requestAnimationFrame(() => r()));

export class ProgressiveWarm {
  /** @param sm SceneManager (usa engine, views, warmObject, _warmTokenTemplate-equivalente) */
  constructor(sm) {
    this.sm = sm;
    this.engine = sm.engine;
    this.q = [];
    this.total = 0;
    this.done = 0;
    this.running = false;
    this.overlayMode = false;
    this.lastDt = 0;
    this.seenDetached = new WeakSet();
    this.stats = { requests: 0, skipped: 0, overlayMs: null, lastRequest: '', programsAtDone: 0 };
    this._stableFrames = 0;
    this._lastPrograms = -1;
    this._overlay = null;
    this._showT = 0;
    this._capT = 0;
    this._runId = 0;
    this._dirtyT = 0;
    // varredura de 1 Hz: andares escondidos pelo LOD que nunca foram compilados (1ª visita)
    this.engine.onUpdate((dt) => {
      this.lastDt = dt;
      if ((this._dirtyT += dt) < 1) return;
      this._dirtyT = 0;
      this.scanDetached();
      if (!this.running && this.q.length) this.start();
    }, 50);
    this._publish();
  }

  get enabled() { return this.engine.settings?.preWarm !== false; }

  /** Pede um aquecimento. reason: 'scene' | 'graphics'. Com overlay=true, mostra a tela de espera. */
  request(reason, { overlay = true } = {}) {
    this.stats.requests++;
    this.stats.lastRequest = reason;
    if (!this.enabled) { this.stats.skipped++; this._publish(); return Promise.resolve(); }
    const id = ++this._runId;
    this.collect();
    this.total = this.done + this.q.length;
    if (overlay) return this._runOverlay(id, reason === 'graphics');
    this.start();
    return Promise.resolve();
  }

  /** Enfileira: tela do token-modelo, auxiliares (gizmo) e todos os andares escondidos conhecidos. */
  collect() {
    const sm = this.sm;
    this.enqueue('token', () => sm.warmTokenNow?.());
    this.enqueue('auxiliares', () => sm.warmStaticNow?.());
    this.scanDetached();
  }

  /** Andares/props que o LOD tirou da cena e que ainda não foram aquecidos (senão a 1ª visita trava). */
  scanDetached() {
    for (const v of this.sm.views.values()) {
      const root = v?.root;
      if (!root || !v._lodDetached || this.seenDetached.has(root)) continue;
      this.seenDetached.add(root);
      this.enqueue('andar-oculto', () => this.sm.warmObject(root));
    }
  }

  enqueue(name, fn) {
    this.q.push({ name, fn });
    this.total++;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._drain().finally(() => { this.running = false; this._publish(); });
  }

  /** Drena a fila. Em modo overlay roda direto; em segundo plano, uma tarefa por quadro ocioso. */
  async _drain() {
    while (this.q.length) {
      if (!this.overlayMode) {
        // ocioso: quadro anterior até 30 ms, sem arrasto/combate (o flag do sm, se houver)
        while ((this.lastDt * 1000 > BG_FRAME_MS) || this.sm.warmPaused?.()) await frame();
        await frame();
      }
      const job = this.q.shift();
      try { await job.fn(); } catch { /* falha de uma tarefa não para as outras */ }
      this.done++;
      this._publish();
    }
  }

  /** Overlay: espera a fila esvaziar e os programas assentarem (2 quadros sem programa novo), com teto de 20 s. */
  async _runOverlay(id, immediate = false) {
    const t0 = performance.now();
    this.overlayMode = true;
    this.sm._gateMax = WARM_GATE_OVERLAY;
    clearTimeout(this._showT); clearTimeout(this._capT);
    // troca de qualidade sempre tem trabalho pesado: a tela aparece já (um temporizador de 300 ms não dispararia
    // enquanto a compilação síncrona segura o processo). Carregamento de cena espera 300 ms (cena vazia não pisca).
    if (immediate) this._show();
    else this._showT = setTimeout(() => { if (id === this._runId) this._show(); }, OVERLAY_DELAY_MS);
    let capped = false;
    this._capT = setTimeout(() => { if (id !== this._runId) return; capped = true; this._hide(); }, OVERLAY_MAX_MS);
    this.start();
    while (this.running || this.q.length) {
      if (capped || id !== this._runId) break;
      await frame();
    }
    // assentar: fila vazia, todos os programas prontos (isReady: a compilação paralela terminou) e a contagem parada
    // por SETTLE_FRAMES quadros (ou teto). Um overlay mais novo (outro id) assume a tela: este não mexe nela.
    const cnt = () => this.engine.renderer.info.programs.length;
    const ready = () => this.engine.renderer.info.programs.every(p => !p.isReady || p.isReady());
    this._stableFrames = 0; this._lastPrograms = -1;
    while (!capped && id === this._runId) {
      const n = cnt();
      if (n === this._lastPrograms && !this.q.length && !this.running && ready()) this._stableFrames++;
      else this._stableFrames = 0;
      this._lastPrograms = n;
      if (this._stableFrames >= SETTLE_FRAMES) break;
      await frame();
    }
    if (id !== this._runId) return; // outro aquecimento assumiu: não limpa o overlay nem os temporizadores dele
    this.overlayMode = false;
    this.sm._gateMax = 2;
    this.stats.overlayMs = Math.round(performance.now() - t0);
    this.stats.programsAtDone = cnt();
    clearTimeout(this._showT); clearTimeout(this._capT);
    this._hide();
    this._publish();
    if (this.q.length) this.start(); // o que sobrou segue em segundo plano
  }

  // ------------------------------------------------------------ overlay (DOM próprio: o app não tinha um)
  _show() {
    if (this._overlay || !this.overlayMode) return;
    const box = this.engine.container;
    const el = document.createElement('div');
    el.className = 'warm-overlay';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(8,10,14,.72);color:#eef;font:14px system-ui,sans-serif;padding:16px;text-align:center';
    el.innerHTML = '<div class="warm-label">Preparando gráficos… 0%</div>'
      + '<div style="width:min(320px,80%);height:6px;background:#334;border-radius:3px;overflow:hidden"><div class="warm-bar" style="height:100%;width:0%;background:#8cf;transition:width .15s"></div></div>'
      + '<button type="button" class="warm-skip" style="margin-top:6px;padding:4px 12px">Pular</button>';
    el.querySelector('.warm-skip').onclick = () => this._hide();
    box.appendChild(el);
    this._overlay = el;
    this._paint();
  }

  _paint() {
    const el = this._overlay;
    if (!el) return;
    const pct = this.total ? Math.min(100, Math.round(100 * this.done / this.total)) : 100;
    el.querySelector('.warm-label').textContent = `Preparando gráficos… ${pct}%`;
    el.querySelector('.warm-bar').style.width = pct + '%';
  }

  _hide() {
    this._overlay?.remove();
    this._overlay = null;
  }

  _publish() {
    this._paint();
    if (typeof window !== 'undefined') {
      window.__vttWarm = {
        mode: this.overlayMode ? 'overlay' : (this.running ? 'bg' : 'idle'),
        pending: this.q.length, done: this.done, total: this.total,
        programs: this.engine.renderer.info.programs.length,
        ...this.stats,
      };
    }
  }
}
