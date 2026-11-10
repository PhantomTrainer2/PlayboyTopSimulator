// Worker do "personagem a partir de PNG": monta os bonecos e desenha os quadros (WebGL2 em OffscreenCanvas).
// Mensagens: load {key, spec} · frame {id, key, theta, pose, W, H, adjust, layout} · drop {key}
//            cutout {id, img, opts} (recorte do fundo + esqueleto) · detect {id, img}
import { PuppetEngine, cutoutAndDetect } from './engine.js';
import { detectSkeleton } from './analyze.js';

let eng = null;
let glErr = null;
try { eng = new PuppetEngine(); } catch (err) { glErr = String(err?.message || err); }
postMessage({ t: 'ready', gl: !!eng, err: glErr });

const loading = new Map();
onmessage = async ev => {
  const m = ev.data;
  try {
    if (m.t === 'load') {
      if (!eng) throw new Error(glErr || 'sem WebGL2 no worker');
      const p = (async () => eng.load(m.key, m.spec))();
      loading.set(m.key, p);
      const r = await p;
      loading.delete(m.key);
      const tr = r.labels ? [r.labels.L.buffer] : [];
      if (r.atlas) tr.push(r.atlas.data.buffer);
      postMessage({ t: 'loaded', key: m.key, id: m.id, rig: r.rig, info: r.info, labels: r.labels, atlas: r.atlas }, tr);
    } else if (m.t === 'frame') {
      if (loading.has(m.key)) { try { await loading.get(m.key); } catch { } }
      if (m.acc?.length) { try { await eng.ensureAcc(m.acc); } catch (err) { console.warn('[png→personagem] acessórios', err); } }
      const t0 = performance.now();
      const bmp = eng?.frame(m.key, m);
      if (!bmp) { postMessage({ t: 'miss', id: m.id, key: m.key }); return; }
      postMessage({ t: 'frame', id: m.id, key: m.key, bmp, ms: performance.now() - t0 }, [bmp]);
    } else if (m.t === 'drop') {
      eng?.drop(m.key);
    } else if (m.t === 'cutout') {
      const r = cutoutAndDetect(m.img, m.opts || {});
      postMessage({ t: 'cutout', id: m.id, img: r.img, det: r.det, hadAlpha: r.hadAlpha, tol: r.tol, smart: r.smart, vignette: r.vignette }, [r.img.data.buffer]);
    } else if (m.t === 'detect') {
      postMessage({ t: 'detect', id: m.id, det: detectSkeleton(m.img) });
    }
  } catch (err) {
    loading.delete(m.key);
    postMessage({ t: 'err', id: m.id, key: m.key, req: m.t, msg: String(err?.stack || err?.message || err) });
  }
};
