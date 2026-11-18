// K3 (item 4): sonda leve de WebGL, opt-in: `?glprobe=1` na URL ou `app.settings.glProbe`.
// Envolve as chamadas que costumam gerar GL_INVALID_VALUE em programas (getProgramParameter, linkProgram, useProgram,
// deleteProgram, getShaderParameter). Depois de cada chamada lê getError(): registra a PRIMEIRA ocorrência de cada
// (método, erro, contexto) com a pilha, e identifica o contexto (id, canvas, tamanho, se é o do renderer principal).
// Sem a flag, nada é instalado (custo zero). Não troca shader nem material: só observa.
const TRACKED = ['getProgramParameter', 'linkProgram', 'useProgram', 'deleteProgram', 'getShaderParameter', 'getProgramInfoLog'];
const ctxIds = new WeakMap();
let nextCtx = 1;
let installed = false;
const seen = new Set();
/** Registro público: window.__glProbe.events (primeira ocorrência de cada chave), contadores e contextos. */
const store = { events: [], counts: {}, contexts: {}, enabled: false };

function ctxLabel(gl) {
  if (!ctxIds.has(gl)) {
    const id = nextCtx++;
    ctxIds.set(gl, id);
    const c = gl.canvas;
    store.contexts[id] = {
      tag: c?.tagName || (typeof OffscreenCanvas !== 'undefined' && c instanceof OffscreenCanvas ? 'OffscreenCanvas' : '?'),
      id: c?.id || '', cls: (c?.className && String(c.className)) || '', w: c?.width, h: c?.height,
      inDom: !!(c && c.isConnected),
    };
  }
  return ctxIds.get(gl);
}

/** Instala a sonda (idempotente). Deve rodar DEPOIS que os contextos existem para ver chamadas; os prototipos são compartilhados. */
export function installGlProbe() {
  if (installed || typeof WebGL2RenderingContext === 'undefined') return false;
  installed = true;
  store.enabled = true;
  if (typeof window !== 'undefined') window.__glProbe = store;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  // marca cada contexto com a pilha de quem o criou (um contexto extra explica avisos de outro renderer)
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = origGetContext.call(this, type, ...rest);
    if (ctx && (type === 'webgl2' || type === 'webgl')) {
      const id = ctxLabel(ctx);
      store.contexts[id].createdBy = new Error().stack.split('\n').slice(2, 5).map(s => s.trim()).join(' | ');
    }
    return ctx;
  };
  for (const P of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
    for (const name of TRACKED) {
      const orig = P[name];
      if (typeof orig !== 'function') continue;
      P[name] = function (...args) {
        const r = orig.apply(this, args);
        let err = 0;
        try { err = this.getError(); } catch { /* contexto perdido */ }
        if (err) {
          const id = ctxLabel(this);
          const key = `${name}|${err}|${id}`;
          store.counts[key] = (store.counts[key] || 0) + 1;
          if (!seen.has(key)) {
            seen.add(key);
            store.events.push({ method: name, err, ctx: id, t: Math.round(performance.now()),
              stack: new Error().stack.split('\n').slice(2, 10).map(s => s.trim()) });
          }
        }
        return r;
      };
    }
  }
  return true;
}

/** Ativa se a URL tem ?glprobe=1 ou se app.settings.glProbe for verdadeiro. Chamado pelo main.js (opcional). */
export function maybeInstallGlProbe(settings = null) {
  let q = typeof location !== 'undefined' && /[?&]glprobe=1\b/.test(location.search);
  try { q = q || localStorage.getItem('vtt:glProbe') === '1'; } catch { /* storage bloqueado */ }
  if (q || settings?.glProbe) return installGlProbe();
  return false;
}
