// V8 (J-C) — ajudantes dos testes de Tóquio e cyberpunk: entra como mestre, gera o mapa na cena atual (como o diálogo),
// posiciona câmera, mede quadros e % de pixels quase brancos (decodifica a captura dentro da página).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export async function ev(page, code, timeout = 120000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(String(r.e).slice(0, 600));
  return r.r;
}

export async function setup(page, base, quality = 'alta') {
  await joinAsGM(page, base);
  // máquina carregada: o timeout de 15 s do socket estoura; só no harness, 120 s por padrão
  await mainEval(page, `const s = window.vtt.socket; if (!s.__slow) { const o = s.request.bind(s); s.request = (t, p = {}, to = 120000) => o(t, p, to); s.__slow = true; } return 1;`, 30000);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('${quality}'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); return 1;`, 90000);
}

/** Cria uma cena nova e gera o mapa (type = 'cyberpunk' | 'japan-modern') nela. Devolve { n, kinds, ents (resumo), bounds }. */
export async function genScene(page, type, size, seed, opts = {}) {
  return ev(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(size)}, seed: ${seed} }, ${JSON.stringify(opts)}));
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat['vision.globalLight'] = true;
    await st.updateScene(st.viewSceneId, flat);
    window.__t.map = m; window.__t.bounds = m.scene.bounds;
    const prims = {}; for (const e of m.entities) if (e.kind === 'prop') prims[e.primitive] = (prims[e.primitive] || 0) + 1;
    return { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, kinds: t.count(m.entities), bounds: m.scene.bounds, night: m.scene.environment?.timeOfDay, prims };`, 900000);
}

export const cam = (page, p, t, settle = 1500) => ev(page, `const t = window.__t; t.cam(${p.join(',')}, ${t.join(',')}); await t.sleep(${settle}); await t.frames(20); return 1;`, 120000);

/** Fração (0..1) de pixels quase brancos (todos os canais > thr) numa captura PNG (buffer), na região [x0,y0,x1,y1] em frações. */
export async function whiteFrac(page, buf, region = [0, 0, 1, 1], thr = 235) {
  const b64 = buf.toString('base64');
  return page.evaluate(async ({ b64, region, thr }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const x0 = Math.floor(region[0] * c.width), y0 = Math.floor(region[1] * c.height), w = Math.floor((region[2] - region[0]) * c.width), h = Math.floor((region[3] - region[1]) * c.height);
    const d = g.getImageData(x0, y0, w, h).data; let n = 0, lit = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += lum; if (d[i] > thr && d[i + 1] > thr && d[i + 2] > thr) n++; if (lum > 60) lit++; }
    const px = d.length / 4;
    return { white: +(n / px).toFixed(4), lit: +(lit / px).toFixed(4), mean: +(sum / px).toFixed(1) };
  }, { b64, region, thr });
}

export const errs = msgs => msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|net::ERR|WebSocket|requestfailed|Failed to load resource/i.test(m)).slice(0, 12);
