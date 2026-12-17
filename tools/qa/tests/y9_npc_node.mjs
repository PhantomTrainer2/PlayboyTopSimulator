// V9 (1.3) — fila de pintura dos bonecos SEM navegador (Node, relógio virtual, determinístico): DollController + FrameService de verdade, 3 workers simulados
// (tempo por quadro conforme o LOD). N bonecos de receitas diferentes num raio de 25 m, VIS deles na tela. Roda em segundos; a prova no navegador é y9_npc_sharp.mjs.
// Env: FIX=1 aplica y9_npc_fix/patch.txt em memória · OFF=letras do patch desligadas · N=260 VIS=24 · K=1,5 multiplica o tempo de pintura · VH=900 altura do buffer (alta 900; ultra 1350; ultra com tela em 150% 2025) · HEAD=1 arquivos do último commit
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyPatch } from './y9_npc_lib.mjs';
const E = process.env, ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), JS = pathToFileURL(path.join(ROOT, 'public/js')).href + '/';
const files = E.FIX === '1' ? applyPatch() : E.HEAD === '1' ? Object.fromEntries(['characters/frames.js', 'characters/dollMedia.js'].map(f => [f, execFileSync('git', ['show', 'HEAD:public/js/' + f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })])) : {};
if (E.OFF) globalThis.__y9off = E.OFF;
registerHooks({ load(url, ctx, next) { const rel = url.startsWith(JS) ? url.slice(JS.length).split('?')[0] : null; return rel && files[rel] ? { format: 'module', source: files[rel], shortCircuit: true } : next(url, ctx); } });
// ---- navegador de mentira: canvas sem pixels e relógio virtual
let T = 1000, mic = 0; Object.defineProperty(globalThis, 'performance', { value: { now: () => T + (mic += 1e-4) }, configurable: true }); // (+0,1 µs por leitura: quem pede depois no mesmo quadro é "mais novo", como de verdade)
const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() { } }) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => { }), set: (t, k, v) => (t[k] = v, true) });
globalThis.document = { createElement: () => ({ width: 1, height: 1, getContext: () => ctx2d }) };
globalThis.requestIdleCallback = () => 0;
const THREE = await import(pathToFileURL(path.join(ROOT, 'node_modules/three/build/three.module.js')).href);
const { DollController, service } = await import(JS + 'characters/dollMedia.js');
const C = await import(JS + 'characters/catalog.js');
const N = +(E.N || 260), VIS = +(E.VIS || 24), K = +(E.K || 1.5), VH = +(E.VH || 900);
const MS = { 128: 3, 256: 5, 448: 9, 768: 18, 1152: 34 };
const svc = service();
if (E.MB) svc.setBudget(+E.MB);
const { lodSize } = await import(JS + 'characters/frames.js');
svc._paintMain = function (job) { this.pending.delete(job.key); if (!this.recipes.get(job.rk)) return; const { W, H } = lodSize(job.lod, this.aspectOf(job)); this.stats.mainPainted++; this._store(job.key, { width: W, height: H }, W, H); }; // pintura síncrona sem desenhar
for (let i = 0; i < 3; i++) { const jobs = [], known = new Map(); svc.workers.push({ w: { terminate() { }, postMessage(m) { if (m.t === 'recipe') { known.set(m.rk, 1); if (known.size > (files['characters/frames.js'] && E.FIX === '1' ? 400 : 48)) known.delete(known.keys().next().value); } else if (m.t === 'forget') known.delete(m.rk); else if (m.t === 'frame') { const at = Math.max(T, jobs.free || 0) + (known.has(m.rk) ? MS[m.H] * K : 0.1); jobs.free = at; jobs.push({ m, at, miss: !known.has(m.rk) }); } } }, busy: 0, known: new Set(), ok: true, jobs }); }
const runWorkers = () => { for (const W of svc.workers) while (W.jobs.length && W.jobs[0].at <= T) { const { m, miss } = W.jobs.shift(); if (miss) svc._onMsg(W, { t: 'miss', id: m.id, rk: m.rk }); else svc._onMsg(W, { t: 'frame', id: m.id, bmp: { width: m.crop ? 1 : m.W, height: m.crop ? 1 : m.H, close() { } }, W: m.W, H: m.H, box: m.crop ? [0, 0, Math.round(m.W * 0.42), Math.round(m.H * 0.8)] : null, ms: MS[m.H] * K }); } };
const app = { store: { entity: () => null, scene: { entities: {} } }, scenes: { view: () => null }, engine: { renderer: { domElement: { height: VH } } } };
const cam = new THREE.PerspectiveCamera(50, 1.5, 0.1, 1000);
const look = z => { cam.position.set(0, 1.75, z); cam.lookAt(0, 1.35, z + 6); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); };
look(0);
const mk = i => {
  let x, z; if (i < VIS) { z = 3.4 + (i / 4 | 0) * 4; x = ((i % 4) - 1.5) * z * 0.26; } else { const a = i * 2.399963, d = 6 + (i * 7 % 18); x = Math.cos(a) * d; z = -Math.abs(Math.sin(a) * d) - 3; }
  const r = C.normalize(C.randomRecipe(90001 + i * 37, {})); const mat = new THREE.MeshStandardMaterial(); mat.userData.tokGhost = { value: 0 };
  const v = { e: { id: 'e' + i, kind: 'token', size: [0.9 * r.body.height * 1.25 * 0.72 / 0.9, r.body.height * 1.25], facing: -Math.PI / 2, media: { type: 'doll', recipe: r } }, displayPos: new THREE.Vector3(x, 0, z), root: { visible: true, parent: {} }, animState: 'idle', mesh: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat) };
  const c = v.ctl = new DollController(app, v, v.e.media); const d0 = c._draw; c._draw = function (e, f) { this.__src = e.h; return d0.call(this, e, f); }; return v;
};
const V = []; let bad = 0, vis = 0; const first = new Map(), blur = new Map();
const want = v => { const c = v.ctl, h = v.e.size[1] * (c.spec.u / 1.25), d = Math.max(0.3, cam.position.distanceTo(v.displayPos)), px = h / (2 * d * Math.tan(cam.fov * Math.PI / 360)) * VH; for (const L of [128, 256, 448, 768]) if (L >= px * 1.05) return L; return 768; };
const born = new Map(); let drops = 0; const prev = new Map();
const step = (dt, watch = V.slice(0, VIS)) => {
  T += dt * 1000; mic = 0; runWorkers();
  for (const v of V) v.ctl.tick(v, dt, T / 1000, cam);
  svc.pump(4); runWorkers();
  for (const v of watch) { const s = v.ctl.__src || 0, w = want(v), id = v.e.id; if (s >= w && !first.has(id)) first.set(id, T - born.get(id)); if (s && s < w * 0.55) blur.set(id, (blur.get(id) || 0) + dt * 1000); if (s < (prev.get(id) || 0) && s < w) drops++; prev.set(id, s); vis++; if (s < w) bad++; }
};
// nascer: a mesa pronta chega de uma vez (todos registram a receita antes do 1º quadro voltar do worker, como ao recarregar a página); 25 quadros/s
for (let i = 0; i < N; i++) { V.push(mk(i)); born.set('e' + i, T); }
const tAll = T; while (T - tAll < 1500) step(0.04);
const out = { FIX: E.FIX === '1', OFF: E.OFF || '', N, VIS, K, em1s5: V.slice(0, VIS).filter(v => (v.ctl.__src || 0) >= want(v)).length };
while (T - tAll < 8000) step(0.04);
bad = vis = 0; const p0 = svc.stats.painted, e0 = svc.stats.evicted, tr = T; while (T - tr < 20000) step(0.04);
const q = (m, p) => { const a = V.slice(0, VIS).map(v => m.get(v.e.id) ?? Infinity).sort((x, y) => x - y); return Math.round(a[Math.floor((a.length - 1) * p)]); };
out.nitidoMs = { p50: q(first, .5), p90: q(first, .9), nunca: VIS - first.size };
out.borraoMaxMs = Math.round(Math.max(0, ...blur.values()));
out.regime = { borradoPct: +(100 * bad / vis).toFixed(1), pintados_s: +((svc.stats.painted - p0) / 20).toFixed(1), despejos_s: +((svc.stats.evicted - e0) / 20).toFixed(1), MB: Math.round(svc.bytes / 1048576), fila: svc.queue.length };
out.perto4 = V.slice(0, 4).map(v => { const c = v.ctl, h = v.e.size[1] * (c.spec.u / 1.25), d = cam.position.distanceTo(v.displayPos), px = h / (2 * d * Math.tan(cam.fov * Math.PI / 360)) * VH; return Math.round(px) + ' px <- ' + c.__src + ' (' + (c.__src / px).toFixed(2) + ')'; });
out.orfaos = V.filter(v => !svc.recipes.has(v.ctl.rk)).length;
// aproximar: 18 m → 3,5 m do grupo da frente em 1,6 s
look(-14.6); for (let i = 0; i < 60; i++) step(0.04); prev.clear(); drops = 0; for (let i = 0; i <= 40; i++) { look(-14.6 + 14.6 * i / 40); step(0.04, V.slice(0, 4)); } const tf = T; let ok = -1; for (let i = 0; i < 100; i++) { step(0.04, V.slice(0, 4)); if (ok < 0 && V.slice(0, 4).every(v => v.ctl.__src >= want(v))) ok = Math.round(T - tf); }
out.aproximar = { quedas: drops, nitidoMs: ok };
out.checks = { em1s5: out.em1s5 >= VIS * 0.95, borrao: out.borraoMaxMs <= 300, orfaos: out.orfaos === 0, regime: out.regime.borradoPct <= 2, aproximar: drops === 0 && ok >= 0 && ok <= 1000 };
out.pass = Object.values(out.checks).every(Boolean);
console.log(JSON.stringify(out));
process.exit(out.pass ? 0 : 1);
