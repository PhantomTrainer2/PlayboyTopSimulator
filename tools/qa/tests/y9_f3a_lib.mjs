// V9 F3A: gerar mapas e montar objetos em Node (sem navegador). OLD=1 → usa o código de 126c3ed (ou OLD=<commit>), para o "antes".
import { registerHooks } from 'node:module'; import { execFileSync } from 'node:child_process'; import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url'; import path from 'node:path';
export const ROOT = process.env.F3A_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'); const PUB = path.join(ROOT, 'public/js');
const OLD = process.env.OLD === '1' ? '126c3ed' : process.env.OLD;
if (OLD) registerHooks({ load(url, ctx, next) {
  if (!url.startsWith('file:') || !/\/public\/js\//.test(url)) return next(url, ctx);
  const rel = path.relative(ROOT, fileURLToPath(url.split('?')[0])).replace(/\\/g, '/');
  try { return { format: 'module', shortCircuit: true, source: execFileSync('git', ['-C', ROOT, 'show', OLD + ':' + rel], { maxBuffer: 6e7, stdio: ['ignore', 'pipe', 'ignore'] }) }; } catch { return next(url, ctx); } // arquivo novo: não existe no commit
} });
const c2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : /^create(Linear|Radial)Gradient$|^createPattern$/.test(k) ? () => ({ addColorStop() { } }) : /ImageData$/.test(k) && k !== 'putImageData' ? (a, b, w, h) => ({ data: new Uint8ClampedArray((w || a || 1) * (h || b || 1) * 4), width: w || a, height: h || b }) : () => { }), set: (t, k, v) => { t[k] = v; return true; } });
const cv = () => ({ width: 1, height: 1, style: {}, getContext: () => c2d, addEventListener() { }, toDataURL: () => '' });
globalThis.document ??= { createElement: t => (t === 'canvas' ? cv() : { style: {}, appendChild() { }, append() { }, classList: { add() { } }, addEventListener() { } }), createElementNS: () => cv(), head: { appendChild() { } }, body: { appendChild() { } }, getElementById: () => null, addEventListener() { } };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => { }; globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return c2d; } };
export const imp = f => import(pathToFileURL(path.join(PUB, f)).href);
export const THREE = await import(pathToFileURL(path.join(ROOT, 'node_modules/three/build/three.module.js')).href);
export async function loadGen() {
  const G = await imp('engine/generators.js');
  for (const f of ['establishments', 'city', 'church', 'tavern', 'medieval', 'medievalVillage', 'horror', 'horrorPsycho', 'horrorVillageV8', 'ghostCity', 'themes', 'themeCity', 'themeFeudal', 'themeWar', 'warFortress', 'warMaps', 'monsterCamp', 'dungeonPuzzles', 'dungeonModular', 'dungeonShell', 'school', 'hospital', 'garage', 'towers', 'caveLink', 'medievalCity']) await imp('build/' + f + '.js');
  for (const f of ['places/onsenMap.js', 'places/gen.js']) await imp(f);
  return G;
}
export const gen = (G, type, size, seed, x = {}) => { const w = console.warn; console.warn = () => { }; try { return G.generateMap(type, { size, seed, ...x }); } finally { console.warn = w; } };
/** Todas as primitivas registradas (malha real), como no jogo: arquivos com registerPrimitive/def + catálogos de places/ (mods/places.js). */
export async function loadPrims() {
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(x => (x.isDirectory() ? walk(path.join(d, x.name)) : x.name.endsWith('.js') ? [path.join(d, x.name)] : []));
  for (const f of walk(PUB)) { if (!/registerPrimitive\(|\bdef\('/.test(readFileSync(f, 'utf8')) || /[\\/]ui\.js$|[\\/]mods[\\/]/.test(f)) continue; try { await import(pathToFileURL(f).href); } catch { /* precisa do navegador: não é móvel */ } }
  const A = await imp('places/assets.js'), D = {};
  for (const f of ['Club', 'Onsen', 'Shops', 'Dining', 'Mall', 'Food', 'Super', 'Nightclub', 'School', 'Hospital', 'UC', 'UB']) { if (!existsSync(path.join(PUB, `places/assets${f}.js`))) continue; const m = await imp(`places/assets${f}.js`), v = Object.entries(m).find(([k, x]) => /_DEFS$/.test(k) && x)?.[1] || Object.values(m).find(x => x && typeof x === 'object' && Object.values(x)[0]?.build); if (v) Object.assign(D, v); }
  A.registerPlaces(D); return imp('engine/primitives.js');
}
/** Altura da malha embaixo de um ponto: { of(prop) → { o, b }, down(prop, x, z, yTopo, alcance) → [y…] } */
export function meshes(P) {
  const cache = new Map(), ray = new THREE.Raycaster(), D = new THREE.Vector3(0, -1, 0);
  const of = e => { const k = e.primitive + JSON.stringify(e.params || {}); let g = cache.get(k); if (g !== undefined) return g; let o = null; try { o = P.buildPrimitive(e.primitive, e.params || {})?.object; } catch { } g = null; if (o) { o.updateMatrixWorld(true); o.traverse(q => { for (const m of [].concat(q.material || [])) m.side = THREE.DoubleSide; }); g = { o, b: new THREE.Box3().setFromObject(o) }; if (g.b.isEmpty()) g = null; } cache.set(k, g); return g; };
  const mat = e => new THREE.Matrix4().compose(new THREE.Vector3(...e.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(e.rotation || [0, 0, 0]))), new THREE.Vector3(...(e.scale || [1, 1, 1])));
  const down = (e, x, z, y, far = 80) => { const g = of(e); if (!g) return []; const m = mat(e), inv = m.clone().invert(); ray.set(new THREE.Vector3(x, y, z).applyMatrix4(inv), D.clone().transformDirection(inv)); ray.far = far; return ray.intersectObject(g.o, true).map(h => h.point.applyMatrix4(m).y); };
  const reach = e => { const g = of(e); return g ? Math.max(Math.abs(g.b.min.x), Math.abs(g.b.max.x), Math.abs(g.b.min.z), Math.abs(g.b.max.z)) * 1.42 * Math.max(...(e.scale || [1, 1, 1])) : 0; };
  /** Grade de props por célula de `c` metros. */
  const grid = (props, c, max) => { const m = new Map(); for (const e of props) { const r = reach(e); if (!(r > 0 && r < max)) continue; for (let i = Math.floor((e.position[0] - r) / c); i <= Math.floor((e.position[0] + r) / c); i++) for (let j = Math.floor((e.position[2] - r) / c); j <= Math.floor((e.position[2] + r) / c); j++) { const k = i + ',' + j; (m.get(k) || m.set(k, []).get(k)).push(e); } } return (x, z) => m.get(Math.floor(x / c) + ',' + Math.floor(z / c)) || []; };
  return { of, down, grid };
}
/** Relevo como o jogo desenha: ladrilhos de 8 bits, interpolação bilinear (engine/terrain). */
export function terrainAt(ents) {
  const t = ents.find(e => e.kind === 'terrain'); if (!t?.res || !Object.keys(t.tiles || {}).length) return () => 0;
  const R = t.res, step = t.size / (R - 1), minX = t.center[0] - t.size / 2, minZ = t.center[1] - t.size / 2, mh = Number(t.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01, H = new Float32Array(R * R).fill(-hO / hR);
  for (const [key, tl] of Object.entries(t.tiles)) { if (!tl.h) continue; const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(tl.h, 'base64'); for (let q = 0; q < 1024; q++) { const i = ti * 32 + q % 32, j = tj * 32 + (q >> 5); if (i < R && j < R) H[j * R + i] = hb[q] / 255; } }
  return (x, z) => { const fx = (x - minX) / step, fz = (z - minZ) / step; if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0; const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), u = fx - i, v = fz - j, a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1]; return hO + hR * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v); };
}
