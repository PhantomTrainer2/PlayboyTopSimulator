// V7-K (G, 2ª sonda): injetada antes do jogo (addInitScript). Envolve, no PROTÓTIPO do WebGL2, todas as chamadas que
// recebem um programa (ou o consultam) e chama getError() logo depois de cada uma. Cada erro vira um registro com:
// o método, o código, o canvas dono do contexto (id/classe/tamanho: separa o renderer principal dos outros), se o
// programa foi descartado antes (deleteProgram visto por esta sonda) e a pilha curta de quem chamou.
// Guardado em window.__glErr (limite de 400 registros) e contagem por método em window.__glCount.
(() => {
  if (window.__glProbe2) return;
  window.__glProbe2 = true;
  window.__glErr = []; window.__glCount = {}; window.__glDeleted = new WeakSet(); window.__glOk = 0;
  const canvasTag = gl => { const c = gl.canvas; if (!c) return 'sem-canvas'; return (c.className || c.id || c.tagName) + ':' + c.width + 'x' + c.height + (c.isConnected ? '' : ':desligado'); };
  const cap = () => (new Error().stack || '').split('\n').slice(3, 9).map(x => x.trim().replace(/https?:\/\/[^/]+\/js\//g, '')).join(' | ');
  const METHODS = ['getProgramParameter', 'getActiveAttrib', 'getActiveUniform', 'getUniformLocation', 'getAttribLocation',
    'getUniformBlockIndex', 'getProgramInfoLog', 'linkProgram', 'useProgram', 'attachShader', 'detachShader', 'validateProgram',
    'bindAttribLocation', 'getUniformIndices', 'getActiveUniformBlockParameter', 'getActiveUniformBlockName', 'uniformBlockBinding', 'getFragDataLocation', 'deleteProgram'];
  for (const C of [typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext : null, typeof WebGLRenderingContext !== 'undefined' ? WebGLRenderingContext : null]) {
    if (!C) continue;
    for (const name of METHODS) {
      const orig = C.prototype[name];
      if (typeof orig !== 'function') continue;
      C.prototype[name] = function (...args) {
        const prog = args[0];
        if (name === 'deleteProgram') { if (prog) window.__glDeleted.add(prog); }
        const r = orig.apply(this, args);
        // getError limpa a flag: só é chamado aqui (a aplicação não o usa)
        const e = this.getError();
        if (e) {
          window.__glCount[name] = (window.__glCount[name] || 0) + 1;
          if (window.__glErr.length < 400) window.__glErr.push({
            m: name, e, canvas: canvasTag(this), delProg: !!(prog && typeof prog === 'object' && window.__glDeleted.has(prog)),
            isNullArg: prog === null, lost: this.isContextLost(), t: Math.round(performance.now()), at: cap(),
          });
        } else window.__glOk++;
        return r;
      };
    }
  }
})();
