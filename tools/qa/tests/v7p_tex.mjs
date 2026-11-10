// V7 pacote P (diagnóstico): quem sobe textura (texSubImage2D/texImage2D) a cada quadro enquanto a jogadora anda?
// Conta por tamanho e guarda uma pilha de exemplo. MAP=village SIZE=small
import { mainEval, P_HELPERS, setupRoom, walkThird } from './v7p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  let out0 = null;
  const R = await setupRoom({ page, browser, base, msgs, map: process.env.MAP || 'village', size: process.env.SIZE || 'small' });
  const P = R.P;
  const arm = `
    const proto = WebGL2RenderingContext.prototype;
    window.__tex = {};
    for (const fn of ['texSubImage2D', 'texImage2D', 'texSubImage3D']) {
      const o = proto[fn];
      proto[fn] = function (...a) {
        const src = a[a.length - 1];
        const k = fn + ' ' + (src?.constructor?.name || typeof src) + ' ' + (src?.width ?? a[4]) + 'x' + (src?.height ?? a[5]);
        if (src && src.constructor?.name === 'HTMLCanvasElement' && !src.__qaId) src.__qaId = (window.__qaN = (window.__qaN || 0) + 1);
        const r = (window.__tex[k] ||= { n: 0, stack: (new Error().stack || '').split('\\n').slice(2, 12).map(s => s.trim().replace(/^at /, '').replace(/https?:\\/\\/[^/]+\\/js\\//, '')).join(' < ') });
        r.n++; if (src?.__qaId) (r.ids ||= {})[src.__qaId] = 1;
        return o.apply(this, a);
      };
    }
    return 1;`;
  await mainEval(P.page, arm);
  await walkThird(P.page, R.tokenId, 4000);
  // quem é dono das texturas de canvas sobem todo quadro: procura nos materiais da cena
  out0 = (await mainEval(P.page, `
    const app = window.vtt, res = [];
    app.engine.scene.traverse(o => { const ms = [].concat(o.material || []); for (const m of ms) for (const k of ['map', 'alphaMap', 'emissiveMap']) { const t = m?.[k]; const img = t?.image; if (img?.__qaId) { let p = o, id = null; while (p && !id) { id = p.userData?.entityId; p = p.parent; } res.push({ canvas: img.__qaId, w: img.width, h: img.height, mesh: o.name || o.type, mat: m.type, ent: id && app.store.entity(id)?.name, kind: id && app.store.entity(id)?.kind, media: id && app.store.entity(id)?.media?.type }); } } });
    return res.slice(0, 20);`)).r;
  const out = { owners: out0, walk: (await mainEval(P.page, `return Object.entries(window.__tex).sort((a, b) => b[1].n - a[1].n).slice(0, 8);`)).r };
  await mainEval(P.page, `window.__tex = {}; return 1;`);
  await P.page.waitForTimeout(4000);
  out.idle = (await mainEval(P.page, `return Object.entries(window.__tex).sort((a, b) => b[1].n - a[1].n).slice(0, 8);`)).r;
  await P.ctx.close();
  return out;
};
