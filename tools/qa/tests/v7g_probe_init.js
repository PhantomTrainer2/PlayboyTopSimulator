// V7 (G): sonda de programas WebGL (injetada antes do jogo, via addInitScript). Envolve deleteProgram, linkProgram,
// getProgramParameter, useProgram e getProgramInfoLog: guarda quem DESCARTOU cada programa e registra cada consulta
// a um programa já descartado (ou nulo), com a pilha de quem consultou.
(() => {
  if (window.__glProbe) return;
  window.__glProbe = true;
  window.__bad = []; window.__del = new WeakMap(); window.__stat = { del: 0, q: 0, link: 0, use: 0 };
  // identifica o programa do three (info.programs) a partir do objeto GL
  const who = p => { const R = window.vtt && window.vtt.engine && window.vtt.engine.renderer; if (!R || !p) return null; const x = R.info.programs.find(q => q.program === p); return x ? { id: x.id, name: x.name, ck: String(x.cacheKey).slice(0, 90), used: x.usedTimes } : 'nao-vivo'; };
  const cap = () => (new Error().stack || '').split('\n').slice(3, 10).map(x => x.trim().replace(/https?:\/\/[^/]+\/js\//g, '')).join(' | ');
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) {
    if (!C) continue;
    const P = C.prototype;
    const oDel = P.deleteProgram, oGP = P.getProgramParameter, oLink = P.linkProgram, oUse = P.useProgram, oLog = P.getProgramInfoLog;
    const bad = (kind, p, extra) => window.__bad.push(Object.assign({ kind, null: !p, type: p ? (p.constructor && p.constructor.name) : String(p), delAt: p ? window.__del.get(p) || null : null, at: cap(), t: Math.round(performance.now()) }, extra || {}));
    const notProg = p => !p || !(typeof WebGLProgram !== 'undefined' && p instanceof WebGLProgram) || window.__del.has(p);
    P.deleteProgram = function (p) { window.__stat.del++; if (p) window.__del.set(p, { at: cap(), t: Math.round(performance.now()), who: who(p) }); window.__lastDel = { at: cap(), t: Math.round(performance.now()), who: who(p) }; return oDel.call(this, p); };
    P.getProgramParameter = function (p, pn) {
      window.__stat.q++;
      if (notProg(p)) bad('getProgramParameter', p, { pname: pn, lost: this.isContextLost() });
      const r = oGP.call(this, p, pn);
      const e = this.getError();
      if (e) { window.__stat.err = (window.__stat.err || 0) + 1; bad('error-after-getProgramParameter', p, { pname: pn, err: e, isProgram: this.isProgram(p), isLinked: oGP.call(this, p, 35714),  who: who(p), prevDel: window.__lastDel || null, sameAsPrevDel: !!(window.__lastDel && window.__lastDel.who && who(p) && who(p).id === window.__lastDel.who.id) }); }
      return r;
    };
    P.linkProgram = function (p) { window.__stat.link++; if (notProg(p)) bad('linkProgram', p); return oLink.call(this, p); };
    P.useProgram = function (p) { window.__stat.use++; if (p && notProg(p)) bad('useProgram', p); return oUse.call(this, p); };
    P.getProgramInfoLog = function (p) { if (notProg(p)) bad('getProgramInfoLog', p); return oLog.call(this, p); };
  }
})();
// A/B (NOCHECK=1 no glprobe): desliga a verificação de erro de shader do three (onFirstUse → glGetProgramiv)
if (window.__NOCHECK) {
  const iv = setInterval(() => { const R = window.vtt && window.vtt.engine && window.vtt.engine.renderer; if (R) { R.debug.checkShaderErrors = false; window.__noCheckSet = true; clearInterval(iv); } }, 2);
}
