// Importar planta em PNG/JPG (pacote G, pedido 50): lê a imagem num Web Worker (build/imageMap.worker.js) e
// transforma em mapa: paredes pelas linhas escuras, portas pelos vãos, cômodos pelas regiões fechadas
// (pisos + mobília de verdade — nada de cômodo vazio), água (azul) e grama (verde) fora das construções.
// Escala ajustável (px por metro), prévia antes de criar e opção de usar a própria imagem como chão.
// V7: dois tipos — planta (traços no papel) e battlemap colorida (fundo preto/pergaminho = rocha, grama = chão,
// paredes desenhadas escuras); escala automática pela grade da imagem (1 quadrado = 1,5 m) e o mapa alinhado à grade
// da mesa. Antes a escala "sugerida" realimentava a si mesma (mapa de 3–6 m com 1 parede).
//   analyzeImage(file, { ppm (null = automático), threshold, doors, colors, mode: 'auto'|'lines'|'map', outside: 'auto'|'wall'|'floor' })
//     → { result, scale, width, height, bitmap, ppmUsed }
//   planToEntities(analysis, { ppm, style, wallHeight, material, furnish, useAsFloor, seed }) → { entities, scene, stats }
//   drawAnalysis(canvas, analysis) → prévia (imagem + paredes/portas/cômodos detectados)
import { Builder, Furnisher, makeRng, furnishRoom, defaultLights, r3, clamp, boundsOf } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';

const MAX_SIDE = 1280;
let worker = null, seq = 0;
const pending = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./imageMap.worker.js', import.meta.url));
  worker.onmessage = ev => { const p = pending.get(ev.data.id); if (!p) return; pending.delete(ev.data.id); ev.data.ok ? p.resolve(ev.data.result) : p.reject(new Error(ev.data.error)); };
  worker.onerror = ev => { for (const p of pending.values()) p.reject(new Error(ev.message || 'falha no worker')); pending.clear(); worker = null; };
  return worker;
}

/** Lê o arquivo, reduz para ≤ 1024 px e analisa no worker. ppm = px por metro da imagem ORIGINAL. */
export async function analyzeImage(file, opts = {}) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(8, Math.round(bitmap.width * scale)), h = Math.max(8, Math.round(bitmap.height * scale));
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.drawImage(bitmap, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h);
  const ppm = opts.ppm > 0 ? Math.max(1.5, opts.ppm * scale) : null; // V7: null = automático (grade/tamanho do desenho)
  const id = ++seq;
  const result = await new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, w, h, data: img.data, ppm, opts: { threshold: opts.threshold || null, doors: opts.doors !== false, colors: opts.colors !== false, mode: opts.mode || 'auto', outside: opts.outside || 'auto' } }, [img.data.buffer]);
  });
  return { result, scale, width: bitmap.width, height: bitmap.height, bitmap, ppmUsed: result.ppm / scale };
}

const FLOOR_BY_COLOR = ([r, g, b]) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
  if (g > r + 15 && g > b + 8 && sat > 0.2) return 'grass';
  if (b > r + 20 && sat > 0.2) return 'tiles';
  if (r > b + 25 && sat > 0.15) return mx > 170 ? 'parquet' : 'planks';
  if (mx > 225) return 'tiles';
  if (mx < 120) return 'concrete';
  return 'parquet';
};

/** Converte a análise em entidades (metros, centradas na origem). */
export function planToEntities(an, o = {}) {
  const r = an.result;
  const ppm = r.ppm; // px (da análise) por metro
  const map = r.mode === 'map';
  // V7: imagem com grade de 1,5 m → desloca tudo para as linhas dela caírem nas linhas da grade da mesa
  let ax = 0, az = 0;
  if (r.grid && !r.grid.dots && Math.abs(r.grid.period / ppm - 1.5) < 0.08) {
    const sh = v => { let s = ((v % 1.5) + 1.5) % 1.5; if (s > 0.75) s -= 1.5; return -s; };
    ax = r3(sh((r.grid.phaseX - r.w / 2) / ppm)); az = r3(sh((r.grid.phaseY - r.h / 2) / ppm));
  }
  const X = px => r3((px - r.w / 2) / ppm + ax), Z = py => r3((py - r.h / 2) / ppm + az);
  const R = makeRng(o.seed || 1);
  const style = o.style === 'medieval' ? 'medieval' : 'modern';
  const modern = style === 'modern';
  const groupId = uid('planta-');
  const B = new Builder({ groupId, theme: o.theme || style });
  const H = o.wallHeight || 3;
  const mat = o.material || (map ? (r.voidFrac > 0.25 ? 'rock' : 'stone') : modern ? 'plaster' : 'stone');
  // paredes (pontas que encostam em outra parede crescem meia espessura: cantos fechados)
  const key = p => `${Math.round(p[0])},${Math.round(p[1])}`;
  const deg = new Map();
  for (const s of r.walls) for (const p of [s.a, s.b]) deg.set(key(p), (deg.get(key(p)) || 0) + 1);
  for (const s of r.walls) {
    const t = clamp(s.t / ppm, 0.1, 0.45);
    let a = [X(s.a[0]), Z(s.a[1])], b = [X(s.b[0]), Z(s.b[1])];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.2) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    if (deg.get(key(s.a)) > 1) a = [r3(a[0] - ux * t / 2), r3(a[1] - uz * t / 2)];
    if (deg.get(key(s.b)) > 1) b = [r3(b[0] + ux * t / 2), r3(b[1] + uz * t / 2)];
    B.wall(a, b, { height: H, thickness: r3(t), material: mat, name: 'Parede (planta)' });
  }
  // portas nos vãos
  const doorsW = [];
  for (const d of r.doors) {
    const a = [X(d.a[0]), Z(d.a[1])], b = [X(d.b[0]), Z(d.b[1])];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5 || len > 2.4) continue;
    const e = B.door(a, b, { height: Math.min(2.2, H - 0.3), color: modern ? '#e9e5dc' : '#6b4426', name: 'Porta (planta)', doorType: len > 1.5 ? 'double' : null });
    doorsW.push({ a, b, e });
  }
  // cômodos: pisos + mobília + luz
  const rooms = r.rooms.slice().sort((p, q) => q.area - p.area);
  const typeFor = (rm, k) => (rm.area < 6 ? (k % 2 ? 'storage' : 'bathroom') : k === 0 ? (modern ? 'living' : 'hall') : k === 1 ? 'kitchen' : modern && rm.area > 14 && k === 2 ? 'office' : 'bedroom');
  let lights = 0;
  rooms.forEach((rm, k) => {
    const type = typeFor(rm, k);
    const rects = rm.rects.map(([x0, y0, x1, y1]) => ({ x0: X(x0), x1: X(x1), z0: Z(y0), z1: Z(y1) })).filter(q => q.x1 - q.x0 > 0.4 && q.z1 - q.z0 > 0.4);
    if (!rects.length) return;
    const floorMat = FLOOR_BY_COLOR(rm.color);
    if (!o.useAsFloor) for (const q of rects) B.prop('floor', (q.x0 + q.x1) / 2, 0.02, (q.z0 + q.z1) / 2, 0, { name: Math.min(q.x1 - q.x0, q.z1 - q.z0) < 0.9 ? 'Piso (passagem)' : rects.length > 1 ? 'Piso' : `Piso — ${type}`, collider: 'none', surface: floorMat === 'grass' ? 'grass' : /parquet|planks/.test(floorMat) ? 'wood' : 'stone', params: { w: r3(q.x1 - q.x0), d: r3(q.z1 - q.z0), thickness: 0.1, material: floorMat } });
    if (o.furnish === false) return;
    const big = rects.slice().sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0))[0];
    // pedaços menores do mesmo cômodo (formato em L etc.) também ganham algo — nenhum piso vazio
    for (const q of rects) if (q !== big && (q.x1 - q.x0) * (q.z1 - q.z0) >= 2 && Math.min(q.x1 - q.x0, q.z1 - q.z0) >= 0.8) B.item(modern ? R.pick(['potted-plant', 'floor-lamp']) : R.pick(['sack', 'candle']), (q.x0 + q.x1) / 2, 0.02, (q.z0 + q.z1) / 2, R.range(0, 6.28), { collider: 'none', extra: { castShadow: false } });
    // aberturas (portas nas bordas do retângulo) para a mobília não bloquear a passagem
    const openings = [];
    for (const d of doorsW) {
      const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2;
      const tol = 0.45;
      const side = Math.abs(mz - big.z0) < tol && mx > big.x0 && mx < big.x1 ? 'back' : Math.abs(mz - big.z1) < tol && mx > big.x0 && mx < big.x1 ? 'front' : Math.abs(mx - big.x0) < tol && mz > big.z0 && mz < big.z1 ? 'left' : Math.abs(mx - big.x1) < tol && mz > big.z0 && mz < big.z1 ? 'right' : null;
      if (!side) continue;
      const horiz = side === 'back' || side === 'front';
      const t0 = Math.min(horiz ? d.a[0] : d.a[1], horiz ? d.b[0] : d.b[1]), t1 = Math.max(horiz ? d.a[0] : d.a[1], horiz ? d.b[0] : d.b[1]);
      openings.push({ side, t0, t1, depth: 1.1 });
    }
    // aberturas sem porta (retângulos vizinhos do mesmo cômodo) também ficam livres
    for (const q of rects) if (q !== big) {
      if (Math.abs(q.z1 - big.z0) < 0.05) openings.push({ side: 'back', t0: Math.max(q.x0, big.x0), t1: Math.min(q.x1, big.x1), depth: 0.9 });
      if (Math.abs(q.z0 - big.z1) < 0.05) openings.push({ side: 'front', t0: Math.max(q.x0, big.x0), t1: Math.min(q.x1, big.x1), depth: 0.9 });
      if (Math.abs(q.x1 - big.x0) < 0.05) openings.push({ side: 'left', t0: Math.max(q.z0, big.z0), t1: Math.min(q.z1, big.z1), depth: 0.9 });
      if (Math.abs(q.x0 - big.x1) < 0.05) openings.push({ side: 'right', t0: Math.max(q.z0, big.z0), t1: Math.min(q.z1, big.z1), depth: 0.9 });
    }
    const ins = 0.16;
    const room = { x0: big.x0, x1: big.x1, z0: big.z0, z1: big.z1, y: 0.02, level: 0, insets: { back: ins, front: ins, left: ins, right: ins }, openings: openings.filter(op => op.t1 - op.t0 > 0.2), windows: [], circuit: null, type };
    const F = new Furnisher(B, room, makeRng(`${o.seed}-planta-${k}`));
    const ctx = { B, F, room, R: F.R, type, style, modern, detail: 'full', L: 0, by: 0, plan: {}, o: { theme: o.theme || style }, rect: big, circuit: null, area: (big.x1 - big.x0) * (big.z1 - big.z0) };
    try { furnishRoom(ctx); } catch (err) { console.warn('[planta] mobília', err); }
    if (lights < 14 && o.lights !== false) { defaultLights({ ...ctx, detail: 'full' }); lights++; }
    F.ensurePassable(room.openings.map(op => F.doorPoint(op, 0.5)));
  });
  // água e grama (fora das construções)
  for (const [x0, y0, x1, y1] of r.water) B.push(createEntity('water', { name: 'Água (planta)', position: [r3((X(x0) + X(x1)) / 2), 0.05, r3((Z(y0) + Z(y1)) / 2)], size: [r3(X(x1) - X(x0)), r3(Z(y1) - Z(y0))], shallowColor: '#2f8fa6', deepColor: '#0a2c3a', waveHeight: 0.03, waveSpeed: 0.5 }));
  if (!o.useAsFloor) for (const [x0, y0, x1, y1] of r.grass) B.ents.push(createEntity('prop', { name: 'Grama', primitive: 'floor', position: [r3((X(x0) + X(x1)) / 2), 0.006, r3((Z(y0) + Z(y1)) / 2)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', surface: 'grass', params: { w: r3(X(x1) - X(x0)), d: r3(Z(y1) - Z(y0)), thickness: 0.05, material: 'grass' }, noCompanions: true }));
  const Wm = r3(r.w / ppm), Hm = r3(r.h / ppm);
  const scene = {
    name: o.name || 'Planta importada',
    environment: modern ? { sky: true, skyPreset: 'afternoon', timeOfDay: 15, ambient: 1, fog: { enabled: false } } : { sky: true, skyPreset: 'day', timeOfDay: 11, ambient: 1, fog: { enabled: false } },
    vision: { fogOfWar: true, globalLight: true }, weather: { type: 'none', intensity: 0.5 },
    background: { color: '#3b3d40' }, grid: { size: 1.5, unit: 'm', type: 'square' },
    // V7: a imagem inteira cabe nos limites (com a imagem como chão)
    bounds: boundsOf([...B.ents, { a: [ax - Wm / 2, az - Hm / 2], b: [ax + Wm / 2, az + Hm / 2] }], 6),
  };
  return { entities: B.ents, scene, size: [Wm, Hm], offset: [ax, az], stats: { walls: B.ents.filter(e => e.kind === 'wall').length, doors: doorsW.length, rooms: rooms.length, water: r.water.length, grass: o.useAsFloor ? 0 : r.grass.length, mode: r.mode, grid: !!(r.grid && !r.grid.dots), ppmSrc: r.ppmSrc } };
}

/** Prévia: imagem + paredes (vermelho), portas (laranja), cômodos (cores), água/grama. */
export function drawAnalysis(canvas, an) {
  const r = an.result;
  const W = Math.max(200, Math.round(canvas.clientWidth || 320));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const k = W / Math.max(r.w, r.h);
  canvas.width = W * dpr; canvas.height = Math.round(r.h * k) * dpr || W * dpr;
  canvas.style.aspectRatio = `${r.w} / ${r.h}`;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#14161b'; g.fillRect(0, 0, W, r.h * k);
  g.globalAlpha = 0.55; g.drawImage(an.bitmap, 0, 0, r.w * k, r.h * k); g.globalAlpha = 1;
  const colors = ['rgba(255,209,102,.35)', 'rgba(124,92,255,.35)', 'rgba(6,214,160,.35)', 'rgba(239,71,111,.35)', 'rgba(17,138,178,.35)'];
  r.rooms.forEach((rm, i) => { g.fillStyle = colors[i % colors.length]; for (const [x0, y0, x1, y1] of rm.rects) g.fillRect(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k); });
  g.fillStyle = 'rgba(40,130,255,.55)'; for (const [x0, y0, x1, y1] of r.water) g.fillRect(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
  g.fillStyle = 'rgba(60,200,80,.45)'; for (const [x0, y0, x1, y1] of r.grass) g.fillRect(x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
  g.lineCap = 'round';
  g.strokeStyle = '#ff4d4d'; for (const s of r.walls) { g.lineWidth = Math.max(2, s.t * k); g.beginPath(); g.moveTo(s.a[0] * k, s.a[1] * k); g.lineTo(s.b[0] * k, s.b[1] * k); g.stroke(); }
  g.strokeStyle = '#ffb347'; g.lineWidth = 3; for (const d of r.doors) { g.beginPath(); g.moveTo(d.a[0] * k, d.a[1] * k); g.lineTo(d.b[0] * k, d.b[1] * k); g.stroke(); }
  g.fillStyle = '#fff'; g.font = '11px sans-serif';
  const mpx = 1 / r.ppm, meters = (r.w * mpx) > 40 ? 10 : 5;
  g.fillRect(8, r.h * k - 10, meters * r.ppm * k, 2); g.fillText(`${meters} m`, 8, r.h * k - 14);
}
