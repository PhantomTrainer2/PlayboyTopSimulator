// V9 (otimização) — PROTÓTIPO (injetado pelo teste): matriz de objeto parado não é refeita a cada quadro.
// Object3D.updateMatrixWorld igual ao do three r186, com duas diferenças: (1) com matrixAutoUpdate, a matriz local só é
// recomposta (e marca a do mundo) se posição, rotação ou escala mudaram desde a última vez; (2) mudar de pai marca a matriz
// do mundo. Quem não mudou e cujo pai não foi refeito fica com a matriz do mundo de antes (que continua certa).
// window.__mat.on liga/desliga; window.__mat.verify() refaz tudo do zero e conta as matrizes do mundo que divergem.
(function () {
  if (window.__mat) return;
  const T = window.__THREE, P = T.Object3D.prototype, orig = P.updateMatrixWorld;
  const M = window.__mat = { on: false, recomp: 0, visits: 0 };
  function fast(force) {
    M.visits++;
    if (this.matrixAutoUpdate) {
      const p = this.position, q = this.quaternion, s = this.scale; let c = this._mc;
      if (c === undefined || c[0] !== p.x || c[1] !== p.y || c[2] !== p.z || c[3] !== q._x || c[4] !== q._y || c[5] !== q._z || c[6] !== q._w || c[7] !== s.x || c[8] !== s.y || c[9] !== s.z) {
        if (c === undefined) c = this._mc = new Float64Array(10);
        c[0] = p.x; c[1] = p.y; c[2] = p.z; c[3] = q._x; c[4] = q._y; c[5] = q._z; c[6] = q._w; c[7] = s.x; c[8] = s.y; c[9] = s.z;
        this.matrix.compose(p, q, s); this.matrixWorldNeedsUpdate = true;
      }
    }
    if (this._mp !== this.parent) { this._mp = this.parent; this.matrixWorldNeedsUpdate = true; }
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate === true) { if (this.parent === null) this.matrixWorld.copy(this.matrix); else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix); }
      this.matrixWorldNeedsUpdate = false; force = true; M.recomp++;
    }
    const ch = this.children;
    for (let i = 0, l = ch.length; i < l; i++) ch[i].updateMatrixWorld(force);
  }
  M.set = on => { M.on = on; P.updateMatrixWorld = on ? fast : orig; };
  /** confere: a matriz do mundo de cada objeto da cena (com matrixWorldAutoUpdate) = pai × local recomposta agora */
  M.verify = (tol = 1e-5) => {
    const E = window.vtt.engine, w = new T.Matrix4(), l = new T.Matrix4(); let n = 0, bad = 0; const ex = [];
    const walk = (o, pw) => {
      let me = o.matrixWorld;
      if (o.matrixWorldAutoUpdate === true) {
        if (o.matrixAutoUpdate) l.compose(o.position, o.quaternion, o.scale); else l.copy(o.matrix);
        if (pw) w.multiplyMatrices(pw, l); else w.copy(l);
        n++; const a = w.elements, b = o.matrixWorld.elements; let d = 0; for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
        if (d > tol) { bad++; if (ex.length < 6) ex.push((o.name || o.type) + ' ' + (o.userData?.entityId || o.parent?.userData?.entityId || '') + ' d=' + d.toExponential(1)); }
        me = w.clone();
      }
      for (const c of o.children) walk(c, me);
    };
    for (const c of E.scene.children) walk(c, E.scene.matrixWorld);
    return { n, bad, ex };
  };
})();
