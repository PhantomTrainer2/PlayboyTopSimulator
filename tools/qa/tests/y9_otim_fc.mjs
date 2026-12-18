// V9 (otimização) — conferência QUADRO A QUADRO do recorte por oclusão real (app.occlusion), para y9_otim_check e y9_otim_moveR.
// Instala window.__fc: depois de cada quadro desenhado ('rendered'), compara as malhas recortadas NAQUELE quadro (occ.hiddenSet, preenchido
// pelo módulo) com um buffer de identificação 1600×900 da mesma câmera (malhas opacas do passe principal + recortadas, sem recorte).
// Violação = malha recortada com pelo menos 1 pixel no buffer. Precisa de window.__y (Y_HELPERS) e window.__t.
// fc.start(watch = [], every = 1): começa; watch = ids de entidade a acompanhar (maior nº de pixels e quadros recortados). fc.stop(): resultado.
export const FC = `
(() => {
  if (window.__fc) return;
  const app = window.vtt, E = app.engine, R = E.renderer, P = E.postfx, occ = app.occlusion, cam = E.camera;
  const Y = new Proxy({}, { get: (_, k) => window.__y[k], set: (_, k, v) => { window.__y[k] = v; return true; } }); // __y é refeito a cada mapa aberto
  const main = () => { const t = R.getRenderTarget(); return t === P.scenePass?.rt || t === P.ssrPass?.beautyRenderTarget; };
  const ent = o => { for (let p = o; p; p = p.parent) if (p.userData?.entityId) return p.userData.entityId; return null; };
  let on = false, drawn = new Set(), rec = true, res = null, watch = new Set(), every = 1, k = 0;
  const o0 = R.renderBufferDirect;
  R.renderBufferDirect = function (c, s, g, m, o) { if (on && rec && c === cam && main()) drawn.add(o); return o0.apply(this, arguments); };
  E.preRender.unshift(() => { if (!on) return; drawn = new Set(); occ.hiddenSet = new Set(); });
  E.on('rendered', () => {
    if (!on) return; res.quadros++; if (k++ % every) return; rec = false;
    try {
      if (Y.W !== 1600) { Y.W = 1600; Y.H = 900; Y.rt.setSize(1600, 900); Y.bufT = new Uint8Array(1600 * 900 * 4); }
      const hid = occ.hiddenSet || new Set(), list = [], idx = []; Y.xr.r = 0;
      for (const o of new Set([...drawn, ...hid])) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry?.attributes?.position || m.transparent || m.alphaTest > 0 || m.colorWrite === false) continue; const id = idx.push(o); list.push(Y.ghost(o, id, m.side ?? 0, false, false)); }
      Y.draw(list, Y.bufT); const px = new Map(), b = Y.bufT; for (let i = 0; i < b.length; i += 4) { const t = b[i] | b[i + 1] << 8 | b[i + 2] << 16; if (t) px.set(t, (px.get(t) || 0) + 1); }
      res.conferidos++; res.recortadas += hid.size;
      const seen = new Map();
      idx.forEach((o, i) => {
        const n = px.get(i + 1) || 0, id = ent(o);
        if (id && watch.has(id)) { const w = seen.get(id) || { px: 0, hid: 0 }; w.px += n; if (hid.has(o)) w.hid++; seen.set(id, w); }
        if (n && hid.has(o)) { res.violacoes++; res.violPx += n; if (res.ex.length < 6) res.ex.push((id || '?') + ' ' + n + 'px @' + [cam.position.x, cam.position.y, cam.position.z].map(v => v.toFixed(1)).join(',')); }
      });
      for (const [id, w] of seen) { const q = res.watch[id] ||= { pxMax: 0, quadrosRecortada: 0, quadros: 0 }; q.quadros++; if (w.px > q.pxMax) q.pxMax = w.px; if (w.hid) q.quadrosRecortada++; }
    } finally { rec = true; }
  });
  window.__fc = {
    start(w = [], ev = 1) { watch = new Set(w); every = ev; k = 0; res = { quadros: 0, conferidos: 0, violacoes: 0, violPx: 0, recortadas: 0, ex: [], watch: {} }; on = true; },
    stop() { on = false; occ.hiddenSet = null; return res; },
  };
})();
`;
