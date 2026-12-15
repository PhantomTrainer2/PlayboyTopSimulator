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
import { xrayVariant } from './xray.js';

const OVERLAY_DELAY_MS = 300;   // a tela só aparece se o aquecimento demorar mais que isso (cena vazia nem pisca)
const OVERLAY_MAX_MS = 20000;   // depois disso libera o jogador e continua em segundo plano
const SETTLE_MS = 2000;         // contagem de programas parada por 2 s (e fila vazia) = assentou (K3)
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
    this._stableSince = null;
    this._lastPrograms = -1;
    this._overlay = null;
    this._showT = 0;
    this._capT = 0;
    this._runId = 0;
    this._dirtyT = 0;
    this._seenCount = -1;          // K6: contagem de programas vista por isSettled()
    this._changedAt = performance.now();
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
    if (!this.enabled) { this.stats.skipped++; this.sm._warmTokenTemplate(); this.sm._warmStatic(); for (const fn of this.sm.warmers?.values() || []) Promise.resolve().then(fn).catch(() => { }); this._publish(); return Promise.resolve(); } // preWarm desligado: caminho antigo
    const id = ++this._runId;
    this.collect();
    this.total = this.done + this.q.filter(j => !j.bg).length;
    if (overlay) return this._runOverlay(id, reason === 'graphics');
    this.start();
    return Promise.resolve();
  }

  /** Enfileira: tela do token-modelo, auxiliares (gizmo) e todos os andares escondidos conhecidos. */
  collect() {
    const sm = this.sm;
    this.enqueue('token', () => sm.warmTokenNow?.());
    this.enqueue('auxiliares', () => sm.warmStaticNow?.(), true); // K7: gizmo só ao selecionar: segundo plano
    for (const [name, fn] of sm.warmers || []) this.enqueue('mod:' + name, fn); // V8 (P5): aquecedores de módulos (sceneManager.addWarmer), refeitos a cada troca de qualidade
    this.scanDetached();
  }

  /**
   * Andares/props que o LOD tirou da cena (destacados) ou escondeu por camada, e que ainda não foram aquecidos
   * (senão a 1ª visita trava). K7: além dos materiais normais, a variante da bolha (engine/xray.js) de cada um:
   * ela só é compilada quando o token passa atrás do objeto (era a causa dos 1-2 programas de 0,7–1,8 s).
   * A variante vai para a fila de segundo plano (bg): não alonga o overlay.
   */
  scanDetached() {
    for (const v of this.sm.views.values()) {
      const root = v?.root;
      if (!root || !(v._lodDetached || v._lodHidden) || this.seenDetached.has(root)) continue;
      this.seenDetached.add(root);
      // K7: andar escondido não aparece na entrada: fica em segundo plano (fora do overlay)
      this.enqueue('andar-oculto', () => this.sm.warmObject(root), true);
      this.enqueue('bolha-oculto', () => this.warmXray(root), true);
    }
  }

  /** K7: compila a variante com recorte (bolha) de cada material do objeto, uma vez por material (e tipo de malha). */
  async warmXray(root) {
    const grp = new THREE.Group();
    const seen = new Set();
    root.traverse(o => {
      const m = o.material;
      if (!o.isMesh || o.userData?.helper || !m || Array.isArray(m) || m.userData?.xray) return;
      if (m.transparent && m.opacity < 0.6) return; // a bolha não troca vidro quase transparente (xray.js)
      const k = m.uuid + (o.isSkinnedMesh ? 's' : '') + (o.isInstancedMesh ? 'i' : '');
      if (seen.has(k)) return;
      seen.add(k);
      const g = Object.create(o); // fantasma (mesma geometria/ossos), como warmObject faz
      g.children = [];
      g.material = xrayVariant(m);
      grp.children.push(g);
    });
    if (grp.children.length) await this.sm.warmObject(grp);
  }

  enqueue(name, fn, bg = false) {
    this.q.push({ name, fn, bg });
    if (!bg) this.total++;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._drain().finally(() => { this.running = false; this._publish(); });
  }

  /** Drena a fila. Em modo overlay roda direto; em segundo plano, uma tarefa por quadro ocioso. */
  async _drain() {
    for (;;) {
      // K7: no overlay só entram tarefas de primeiro plano (bg espera o fim do overlay)
      const i = this.overlayMode ? this.q.findIndex(j => !j.bg) : (this.q.length ? 0 : -1);
      if (i < 0) break;
      if (!this.overlayMode) {
        // ocioso: quadro anterior até 30 ms, sem arrasto/combate (o flag do sm, se houver)
        while ((this.lastDt * 1000 > BG_FRAME_MS) || this.sm.warmPaused?.()) await frame();
        await frame();
      }
      const [job] = this.q.splice(i, 1);
      const t0 = performance.now();
      try { await job.fn(); } catch { /* falha de uma tarefa não para as outras */ }
      // K7: tempo por tipo de tarefa (diagnóstico do overlay: o que domina a espera)
      const jm = (this.stats.jobMs ||= {});
      jm[job.name] = Math.round((jm[job.name] || 0) + performance.now() - t0);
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
    this.stats.capped = false;
    this._capT = setTimeout(() => { if (id !== this._runId) return; capped = true; this.stats.capped = true; this._hide(); }, OVERLAY_MAX_MS);
    this.start();
    while (this.running || this.q.some(j => !j.bg)) {
      if (capped || id !== this._runId) break;
      await frame();
    }
    this.stats.queueDoneMs = Math.round(performance.now() - t0); // K7: diagnóstico (fim da fila de 1º plano)
    // assentar: fila vazia, todos os programas prontos (isReady: a compilação paralela terminou) e a contagem parada
    // por SETTLE_MS (ou teto). Um overlay mais novo (outro id) assume a tela: este não mexe nela.
    const cnt = () => this.engine.renderer.info.programs.length;
    const ready = () => this.engine.renderer.info.programs.every(p => !p.isReady || p.isReady());
    this._stableSince = null; this._lastPrograms = -1;
    while (!capped && id === this._runId) {
      const n = cnt(), now = performance.now(); this._settleN = (this._settleN || 0) + 1; if (n !== this._lastPrograms) this._settleChg = (this._settleChg || 0) + 1; // K7: diagnóstico
      if (n === this._lastPrograms && !this.q.some(j => !j.bg) && !this.running && ready()) { this._stableSince ??= now; if (now - this._stableSince >= SETTLE_MS) break; }
      else this._stableSince = null;
      this._lastPrograms = n;
      await frame();
    }
    this.stats.notReadyAtEnd = this.engine.renderer.info.programs.filter(p => p.isReady && !p.isReady()).length; // K7: diagnóstico
    this.stats.settleLoops = this._settleN; 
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

  /**
   * K6: "assentou" = fila vazia, nenhuma tarefa rodando, todos os programas prontos e a contagem parada por SETTLE_MS.
   * É o mesmo critério do fim do overlay, mas sem depender de quadros (funciona com a aba parada e nos testes).
   */
  isSettled() {
    const now = performance.now();
    const n = this.engine.renderer.info.programs.length;
    if (n !== this._seenCount) { this._seenCount = n; this._changedAt = now; }
    if (this.overlayMode || this.running || this.q.length) return false;
    if (now - this._changedAt < SETTLE_MS) return false;
    return this.engine.renderer.info.programs.every(p => !p.isReady || p.isReady());
  }

  /** K6: espera o assentamento (até maxMs). Devolve { settled, waitedMs, programs }. Usado pelos testes de travada. */
  async settle(maxMs = 60000) {
    const t0 = performance.now();
    this.start(); // garante que a fila pendente está andando (em segundo plano ou no overlay)
    while (!this.isSettled() && performance.now() - t0 < maxMs) await new Promise(r => setTimeout(r, 100));
    return { settled: this.isSettled(), waitedMs: Math.round(performance.now() - t0), programs: this.engine.renderer.info.programs.length };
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
