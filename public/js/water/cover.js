// V6 (item 4) — onde há água, vista de cima (engine/waterHoles.js → COVER_CPU / waterCoverAt): a grama e as flores do
// terreno e a grama animada (grass-patch) não nascem dentro de NENHUM tipo de água — mar (com a costa da ilha), rio,
// lago, piscina, pântano, água rasa/sem fundo, volume e poça do mestre. Antes só a água funda com recorte do chão
// (holes.js) tirava a grama: no mar e nas águas rasas as lâminas atravessavam a superfície (e gastavam GPU à toa).
// Máscara na CPU (canvas 2D → getImageData), refeita só quando uma água, o terreno ou a área da cena mudam (60 ms de
// espera); nada por quadro. Resolução: ~0,25–0,5 m por pixel (256 a 2048 px).
import { COVER_CPU } from '../engine/waterHoles.js';
import { waterShape, islandDist } from '../engine/water.js';
import { outlineWorld } from './basin.js';

/** Contorno (mundo) da TERRA de uma água infinita com ilha: raios a partir do centro até a 1ª água (bisseção). */
function landPolygon(e, rMax, n = 288) {
  const [cx, , cz] = e.position;
  if (islandDist(e, cx, cz) > 0) return null; // centro no mar: sem polígono confiável
  const pts = [];
  const step = Math.max(1, rMax / 300);
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    let lo = 0, hi = -1;
    for (let r = step; r <= rMax; r += step) { if (islandDist(e, cx + dx * r, cz + dz * r) > 0) { hi = r; lo = r - step; break; } }
    if (hi < 0) { pts.push([cx + dx * rMax, cz + dz * rMax]); continue; }
    for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (islandDist(e, cx + dx * m, cz + dz * m) > 0) hi = m; else lo = m; }
    pts.push([cx + dx * Math.max(0, lo - 0.6), cz + dz * Math.max(0, lo - 0.6)]); // um pouco para dentro: a costa entre dois raios fica na água
  }
  return pts;
}

export function installWaterCover(app, world) {
  const sc = app.scenes;
  let canvas = null, aux = null, key = '', timer = 0, lastBox = null;

  /** Área coberta: limites da cena ∪ terrenos (até ~1,2 km). */
  function domain() {
    const b = app.store?.scene?.bounds || { minX: -50, minZ: -50, size: 100 };
    let x0 = b.minX, z0 = b.minZ, x1 = b.minX + b.size, z1 = b.minZ + b.size;
    for (const v of sc.viewsOf('terrain')) {
      if (!Number.isFinite(v.minX) || !Number.isFinite(v.size)) continue;
      x0 = Math.min(x0, v.minX); z0 = Math.min(z0, v.minZ); x1 = Math.max(x1, v.minX + v.size); z1 = Math.max(z1, v.minZ + v.size);
    }
    let S = Math.max(x1 - x0, z1 - z0) + 4;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    S = Math.min(S, 1200);
    return { minX: cx - S / 2, minZ: cz - S / 2, S };
  }

  function rebuild() {
    const D = domain();
    const items = [];
    for (const e of world.waters) items.push({ e, level: e.position[1] });
    for (const v of sc.viewsOf('prop')) {
      const e = v.e;
      if (e?.primitive === 'water:puddle' && !e.hidden && Array.isArray(e.position)) items.push({ e, level: e.position[1] + 0.02, puddle: Math.max(0.2, Number(e.params?.radius) || 0.9) * 1.1 * Math.max(Math.abs(e.scale?.[0] ?? 1), Math.abs(e.scale?.[2] ?? 1)) });
    }
    const k = JSON.stringify([D, items.map(o => [o.e.id, o.level, o.e.size, o.e.path, o.e.width, o.e.round, o.e.coast, o.e.island, o.e.position, o.e.rotation, o.puddle || 0])]);
    if (k === key) return;
    key = k;
    const prevBox = lastBox;
    if (!items.length) { COVER_CPU.data = null; COVER_CPU.version++; lastBox = null; regrass(prevBox, null); return; }
    const N = Math.min(2048, Math.max(256, 2 ** Math.ceil(Math.log2(D.S / 0.25))));
    let y0 = Infinity, y1 = -Infinity;
    for (const o of items) { y0 = Math.min(y0, o.level); y1 = Math.max(y1, o.level); }
    const yMin = y0 - 0.5, yRange = Math.max(1, y1 - yMin + 0.5);
    if (!canvas || canvas.width !== N) { canvas = document.createElement('canvas'); canvas.width = canvas.height = N; aux = null; }
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    const px = x => (x - D.minX) / D.S * N, pz = z => (z - D.minZ) / D.S * N;
    const Gof = level => Math.max(0, Math.min(255, Math.round((level - yMin) / yRange * 255)));
    let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
    const grow = (x, z) => { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); };
    for (const o of items) {
      const e = o.e, G = Gof(o.level);
      if (o.puddle) {
        g.globalCompositeOperation = 'lighten';
        g.fillStyle = `rgb(255,${G},0)`;
        g.beginPath(); g.arc(px(e.position[0]), pz(e.position[2]), o.puddle / D.S * N, 0, Math.PI * 2); g.fill();
        grow(e.position[0] - o.puddle, e.position[2] - o.puddle); grow(e.position[0] + o.puddle, e.position[2] + o.puddle);
        continue;
      }
      if (waterShape(e) === 'ocean') {
        // mar: tudo é água, menos a terra da ilha (contorno por raios a partir do centro)
        aux ||= document.createElement('canvas');
        aux.width = aux.height = N;
        const a = aux.getContext('2d');
        a.globalCompositeOperation = 'source-over';
        a.fillStyle = `rgb(255,${G},0)`; a.fillRect(0, 0, N, N);
        const shp = e.island?.shape;
        if (shp && shp !== 'none') {
          const rMax = Math.hypot(D.S, D.S) + Math.hypot(e.position[0] - (D.minX + D.S / 2), e.position[2] - (D.minZ + D.S / 2));
          const poly = landPolygon(e, rMax);
          if (poly) {
            a.fillStyle = '#000';
            a.beginPath(); poly.forEach(([x, z], i) => (i ? a.lineTo(px(x), pz(z)) : a.moveTo(px(x), pz(z)))); a.closePath(); a.fill();
          }
        }
        g.globalCompositeOperation = 'lighten';
        g.drawImage(aux, 0, 0);
        grow(D.minX, D.minZ); grow(D.minX + D.S, D.minZ + D.S);
        continue;
      }
      const poly = outlineWorld(e, -0.12, 160); // um pouco para fora: a borda (espuma) também é água
      if (poly.length < 3) continue;
      g.globalCompositeOperation = 'lighten';
      g.beginPath(); poly.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z)))); g.closePath();
      g.strokeStyle = `rgb(255,${G},0)`; g.lineWidth = 3; g.stroke(); // a borda da água (espuma) também
      g.fillStyle = `rgb(255,${G},0)`; g.fill();
      for (const [x, z] of poly) grow(x, z);
    }
    Object.assign(COVER_CPU, { data: g.getImageData(0, 0, N, N).data, N, minX: D.minX, minZ: D.minZ, invS: 1 / D.S, yMin, yRange, version: COVER_CPU.version + 1 });
    lastBox = Number.isFinite(bx0) ? [bx0, bz0, bx1, bz1] : null;
    regrass(prevBox, lastBox);
  }

  /** Grama refeita onde a água mudou (só os blocos ativos; o resto já nasce certo). */
  function regrass(a, b) {
    for (const v of sc.viewsOf('terrain')) for (const q of [a, b]) if (q) { try { v._markChunksXZ?.(q[0] - 1, q[1] - 1, q[2] + 1, q[3] + 1); } catch { } }
    app.emit?.('water.cover', COVER_CPU.version);
  }

  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { try { rebuild(); } catch (err) { console.warn('[água] máscara da grama', err); } }, 60); };
  const watch = e => { if (e?.kind === 'water' || e?.kind === 'terrain' || e?.primitive === 'water:puddle') schedule(); };
  sc.on('entity.added', watch);
  sc.on('entity.changed', watch);
  sc.on('entity.removed', (id, kind) => { if (kind === 'water' || kind === 'terrain' || kind === 'prop') schedule(); });
  sc.on('loaded', () => { key = ''; schedule(); });
  app.store?.on?.('scene.updated', (id, ch) => { if (ch && Object.keys(ch).some(k => k.startsWith('bounds'))) schedule(); });
  schedule();
  return { rebuild: () => { key = ''; rebuild(); }, get canvas() { return canvas; } };
}
