// V9 (1.3, NPCs borrados): instrumentos para medir a nitidez dos bonecos 2.5D.
// O que foi REALMENTE desenhado no canvas do token (altura do quadro de origem) é anotado em ctl.__src no _draw; o que a tela pede vem da
// mesma conta de pixels do DollController._chooseLod (altura do buffer de desenho: já leva devicePixelRatio e pixelRatio do preset).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = rel => readFileSync(path.join(ROOT, 'public/js', rel), 'utf8').split('\r\n').join('\n');

// acrescentado ao FIM de dollMedia.js (só no navegador do teste)
const PROBE = `
;(() => {
  const G = globalThis, P = DollController.prototype;
  G.__y9 = { DollController, service, LODS, lodSize, prefs, QUALITY_MAX, evicts: 0 };
  const d0 = P._draw, t0 = P.tick;
  P._draw = function (e, flip) { this.__src = e.h; this.__srcAt = performance.now(); return d0.call(this, e, flip); };
  P.tick = function (view, dt, t, cam) { this.__view = view; this.__ticks = (this.__ticks || 0) + 1; const r = t0.call(this, view, dt, t, cam); this.__tickAt = performance.now(); return r; };
})();
`;

/** Lê um patch em trocas exatas (y9_npc_fix/patch.txt): { 'characters/frames.js': [[antigo, novo], …] }. */
export function loadPatch(file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'y9_npc_fix', 'patch.txt')) {
  const out = {}; let rel = null;
  for (const part of readFileSync(file, 'utf8').split('\r\n').join('\n').split(/^(?==== |<<<<$)/m)) {
    if (part.startsWith('=== ')) rel = part.split('\n')[0].slice(4).trim();
    const m = part.match(/<<<<\n([\s\S]*?)\n====\n([\s\S]*?)\n>>>>/); if (m) (out[rel] ||= []).push([m[1], m[2]]);
  }
  return out;
}
/** Aplica o patch a todos os arquivos: { rel: conteúdo novo } (lança se algum trecho não existir exatamente 1 vez). */
export function applyPatch(patches = loadPatch()) {
  const out = {};
  for (const [rel, list] of Object.entries(patches)) { let s = src(rel); for (const [a, b] of list) { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`y9: trecho aparece ${n}x em ${rel}: ${a.slice(0, 90)}`); s = s.split(a).join(b); } out[rel] = s; }
  return out;
}

/**
 * Serve dollMedia.js com a sonda (e, se pedido, com trechos trocados: patches = { 'characters/frames.js': [[de, para], …] }).
 * files = { rel: conteúdo } substitui o arquivo inteiro (ex.: a versão do último commit).
 */
export async function routeProbe(page, patches = {}, files = {}, off = '') {
  await page.unroute('**/js/**').catch(() => { });
  const bodies = new Map();
  const rels = new Set(['characters/dollMedia.js', ...Object.keys(patches), ...Object.keys(files)]);
  for (const rel of rels) {
    let s = files[rel] != null ? files[rel].split('\r\n').join('\n') : src(rel);
    for (const [a, b] of patches[rel] || []) { if (!s.includes(a)) throw new Error('y9: trecho não encontrado em ' + rel + ': ' + a.slice(0, 80)); s = s.split(a).join(b); }
    if (rel === 'characters/dollMedia.js') s += PROBE;
    if (off && rel === 'characters/frames.js') s = `globalThis.__y9off = ${JSON.stringify(off)};\n` + s; // interruptores do patch (A/B)
    bodies.set(rel, s);
  }
  await page.route('**/js/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
}

/** JS da página: window.__n (amostras). */
export const N_HELPERS = T_HELPERS + `
  window.__n = {
    S: null,
    /** contadores do serviço (mensagens do worker, pedidos, despejos). */
    hook() {
      if (this.S) return; const svc = window.__y9.service(); const S = this.S = { miss: 0, painted: 0, stale: 0, dropped: 0, req0: 0, req1: 0, first: new Map(), t0: performance.now() };
      const om = svc._onMsg.bind(svc);
      svc._onMsg = (W, m) => { if (m.t === 'miss') S.miss++; if (m.t === 'frame') { S.painted++; } return om(W, m); };
      const se = svc._send.bind(svc);
      svc._send = (W, job) => { if (!svc.recipes.get(job.rk)) S.dropped++; return se(W, job); };
      const rq = svc.request.bind(svc);
      svc.request = (job, prio = 0) => { if (!svc.cache.has(job.key) && !svc.pending.has(job.key)) { if (prio === 0) S.req0++; else S.req1++; } return rq(job, prio); };
      S.last = { ...svc.stats, miss: 0, painted: 0, t: performance.now() };
    },
    rates() {
      const svc = window.__y9.service(), S = this.S, now = performance.now(), L = S.last, dt = (now - L.t) / 1000;
      const cur = { evicted: svc.stats.evicted, misses: svc.stats.misses, hits: svc.stats.hits, mainPainted: svc.stats.mainPainted, paintMs: svc.stats.paintMs, miss: S.miss, painted: S.painted, dropped: S.dropped, req0: S.req0, req1: S.req1, t: now };
      const r = {}; for (const k of ['evicted', 'mainPainted', 'miss', 'painted', 'dropped', 'req0', 'req1']) r[k + '_s'] = +(((cur[k] || 0) - (L[k] || 0)) / dt).toFixed(1);
      r.avgMs = +(((cur.paintMs - L.paintMs) || 0) / Math.max(1, cur.painted - (L.painted || 0))).toFixed(1);
      S.last = cur;
      const i = svc.info(); return { ...r, queue: i.queue, q0: svc.queue.filter(j => j.prio === 0).length, pending: i.pending, MB: i.MB, frames: i.frames, workers: i.workers, recipes: svc.recipes.size };
    },
    px(view, ctl, cam) {
      const FR = 1.25, h = (view.e.size?.[1] || 2.2) * (ctl.spec.u / FR), vh = window.vtt.engine.renderer.domElement.height;
      const d = Math.max(0.3, cam.position.distanceTo(view.displayPos));
      return { d, px: h / (2 * d * Math.tan(cam.fov * Math.PI / 360)) * vh };
    },
    /** Bonecos na tela (frustum, dentro da cena): distância, px, LOD desejado/atual/mostrado. */
    list(maxD = 1e9) {
      const app = window.vtt, cam = app.engine.camera, Y = window.__y9, svc = Y.service(), T = window.__THREE_Y9;
      const out = [];
      const V = this._v ||= app.engine.camera.position.clone();
      for (const v of app.scenes.viewsOf('token')) {
        const ctl = v.custom?.controller; if (!ctl?.isDoll || !v.mesh) continue;
        if (!v.root.parent || v._lodHidden || !v.root.visible || !v.mesh.visible) continue;
        V.set(v.displayPos.x, v.displayPos.y + 0.9, v.displayPos.z).project(cam);
        if (V.z > 1 || Math.abs(V.x) > 1.02 || Math.abs(V.y) > 1.1) continue;
        const { d, px } = this.px(v, ctl, cam); if (d > maxD) continue;
        const cap = Y.QUALITY_MAX[Y.prefs.quality] || 768;
        let want = Y.LODS[Y.LODS.length - 1]; for (const L of Y.LODS) if (L >= px * 1.05) { want = L; break; } want = Math.min(want, cap);
        const shown = ctl.__src || 0;
        const orphan = !!ctl.rk && !svc.recipes.has(ctl.rk);
        const age = ctl.__srcAt ? performance.now() - ctl.__srcAt : -1;
        out.push({ id: v.e.id, name: v.e.name, d: +d.toFixed(1), px: Math.round(px), want, lod: ctl.lod, shown, ratio: +(Math.min(shown, cap) / px).toFixed(2), orphan, fb: !ctl.drawnKey, anim: ctl.curAnim, sleep: !!v._lodSleep, sx: +((V.x * 0.5 + 0.5)).toFixed(3), sy: +((-V.y * 0.5 + 0.5)).toFixed(3), age: Math.round(age), born: ctl.__born });
      }
      return out.sort((a, b) => a.d - b.d);
    },
    cls(x) { return !x.shown ? 'vazio' : x.shown >= x.want ? (x.px > x.want * 1.0 ? 'teto' : 'nitido') : x.orphan ? 'orfao' : x.shown >= x.want * 0.55 ? 'fila_1nivel' : 'fila_2niveis'; },
    sum(maxD = 1e9) {
      const L = this.list(maxD), c = {}; for (const x of L) { const k = this.cls(x); c[k] = (c[k] || 0) + 1; }
      return { n: L.length, ...c, worst: L.filter(x => x.shown < x.want).slice(0, 6) };
    },
    /** acompanha por ms: para cada boneco visto, quanto tempo ficou na tela abaixo do LOD pedido. */
    async track(ms, maxD = 40) {
      const seen = new Map(), t0 = performance.now(), st = window.__y9.service().stats, p0 = st.painted + st.mainPainted; let last = t0, allAt = -1, paints = -1; const tl = []; let nextT = 0, gap = 0, gapAt = 0, frozen = 0;
      while (performance.now() - t0 < ms) {
        await new Promise(r => requestAnimationFrame(r)); const now = performance.now(), dt = now - last; last = now; if (dt > gap) { gap = Math.round(dt); gapAt = Math.round(now - t0); } if (dt > 100) frozen += dt;
        const L = this.list(maxD); let bad = 0, half = 0;
        for (const x of L) {
          let s = seen.get(x.id); if (!s) seen.set(x.id, s = { id: x.id, d: x.d, t0: now - t0, vis: 0, blur: 0, half: 0, firstSharp: -1, lastBlur: 0 });
          s.vis += dt; if (x.shown < x.want) { s.blur += dt; s.lastBlur = now - t0; bad++; if (x.shown && x.shown < x.want * 0.55) { s.half += dt; half++; } else if (!x.shown) s.empty = (s.empty || 0) + dt; } else if (s.firstSharp < 0) s.firstSharp = now - t0 - s.t0;
        }
        if (allAt < 0 && L.length && !bad) { allAt = Math.round(now - t0); paints = st.painted + st.mainPainted - p0; }
        if (now - t0 >= nextT) { tl.push([Math.round((now - t0) / 100) / 10, L.length, bad, half]); nextT += 1000; }
      }
      const A = [...seen.values()]; const q = (f, p) => { const s = A.map(f).sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null; };
      return { n: A.length, quadroMaisLongoMs: gap, quadroMaisLongoEm: gapAt, travadoMs: Math.round(frozen), todosNitidosMs: allAt, pinturasAteLa: paints, never: A.filter(s => s.firstSharp < 0).length, firstSharp: { p50: q(s => s.firstSharp < 0 ? 1e6 : s.firstSharp, .5), p90: q(s => s.firstSharp < 0 ? 1e6 : s.firstSharp, .9) }, blurPct: { p50: q(s => 100 * s.blur / s.vis, .5), p90: q(s => 100 * s.blur / s.vis, .9), mean: Math.round(A.reduce((a, s) => a + 100 * s.blur / s.vis, 0) / Math.max(1, A.length)) }, halfMs: { p50: q(s => s.half, .5), p90: q(s => s.half, .9), max: q(s => s.half, 1) }, emptyMs: { p50: q(s => s.empty || 0, .5), p90: q(s => s.empty || 0, .9), max: q(s => s.empty || 0, 1) }, halfMean: Math.round(A.reduce((a, s) => a + 100 * s.half / s.vis, 0) / Math.max(1, A.length)), tl: tl.map(x => x.join('/')).join(' ') };
    },
    /** lugar na rua com mais bonecos por perto: devolve câmera (altura dos olhos) olhando para o grupo. */
    spot({ out = false, r = 14 } = {}) {
      const app = window.vtt, V = app.scenes.viewsOf('token').filter(v => v.custom?.controller?.isDoll && !v._lodHidden && v.root.parent && Math.abs(v.displayPos.y) < 60 && (!out || !v.e.groupId));
      let best = null;
      for (const a of V) { let n = 0; for (const b of V) if (a.displayPos.distanceTo(b.displayPos) < r) n++; if (!best || n > best.n) best = { n, p: a.displayPos.clone() }; }
      return best ? { n: best.n, x: best.p.x, y: best.p.y, z: best.p.z } : null;
    },
    /** todos os bonecos vivos: quantos perderam a receita no registro (nunca mais são pintados). */
    orphans() { const svc = window.__y9.service(); let n = 0, o = 0, ok = 0; const rk = new Set(); for (const v of window.vtt.scenes.viewsOf('token')) { const c = v.custom?.controller; if (!c?.isDoll) continue; n++; if (!c.rk) continue; ok++; rk.add(c.rk); if (!svc.recipes.has(c.rk)) o++; } return { dolls: n, registrados: ok, receitas: rk.size, orfaos: o, guardadas: svc.recipes.size }; },
    shotTex(id) { const v = window.vtt.scenes.view(id), c = v?.custom?.controller?.canvas; return c ? c.toDataURL('image/png') : null; },
  };
`;
export async function ev(page, code, t = 60000) { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(String(r.e).slice(0, 700)); return r.r; }
