// V7-Q: imagens de teste para "mapa por imagem" (build/imageMap.js). Desenhadas num canvas da própria página
// (sem baixar nada): battlemap colorida de casa (grama, terra, paredes de pedra/madeira com contorno e sombra, piso de
// tábuas/ladrilhos, móveis, tapete, árvores, lago, grade de 70 px = 1,5 m) e masmorra (fundo preto, piso de pedra,
// corredores). Cada uma devolve também o "gabarito": paredes (eixos, em metros, origem no canto da imagem) e portas.
export const MAP_IMAGES = String.raw`
window.__qaMaps = (() => {
  const PX = 70 / 1.5; // 70 px por quadrado de 1,5 m
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  // textura sem período (manchas soltas de tamanhos variados, como pintura/foto)
  function noiseFill(g, x, y, w, h, base, amp, R, cell = 3) {
    g.fillStyle = base; g.fillRect(x, y, w, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    const n = (w * h) / (cell * cell) * 0.9;
    for (let k = 0; k < n; k++) {
      const v = (R() - 0.5) * amp, s = cell * (0.5 + R() * 1.6);
      g.fillStyle = v > 0 ? 'rgba(255,255,255,' + (v / 255) + ')' : 'rgba(0,0,0,' + (-v / 255) + ')';
      g.beginPath(); g.ellipse(x + R() * w, y + R() * h, s, s * (0.5 + R()), R() * 3, 0, 7); g.fill();
    }
    g.restore();
  }
  function planks(g, x, y, w, h, base, R, vertical = false) {
    noiseFill(g, x, y, w, h, base, 26, R, 4);
    g.strokeStyle = 'rgba(40,22,8,.55)'; g.lineWidth = 1.5;
    const step = 0.22 * PX;
    for (let k = (vertical ? x : y); k < (vertical ? x + w : y + h); k += step) {
      g.beginPath(); if (vertical) { g.moveTo(k, y); g.lineTo(k, y + h); } else { g.moveTo(x, k); g.lineTo(x + w, k); } g.stroke();
      // emendas das tábuas
      for (let j = 0; j < 4; j++) { const t = R() * (vertical ? h : w); g.beginPath(); if (vertical) { g.moveTo(k, y + t); g.lineTo(k + step, y + t); } else { g.moveTo(x + t, k); g.lineTo(x + t, k + step); } g.stroke(); }
    }
  }
  function tiles(g, x, y, w, h, base, R, size = 0.5, alpha = 0.45) {
    noiseFill(g, x, y, w, h, base, 30, R, 3);
    g.strokeStyle = 'rgba(30,30,30,' + alpha + ')'; g.lineWidth = 1.2;
    const s = size * PX;
    for (let k = x; k < x + w; k += s) { g.beginPath(); g.moveTo(k, y); g.lineTo(k, y + h); g.stroke(); }
    for (let k = y; k < y + h; k += s) { g.beginPath(); g.moveTo(x, k); g.lineTo(x + w, k); g.stroke(); }
  }
  // parede: retângulo em volta do eixo a→b (metros), com textura, contorno preto e sombra
  function wallRect(g, a, b, t, kind, R) {
    const ax = a[0] * PX, az = a[1] * PX, bx = b[0] * PX, bz = b[1] * PX, T = t * PX;
    const x0 = Math.min(ax, bx) - T / 2, x1 = Math.max(ax, bx) + T / 2, z0 = Math.min(az, bz) - T / 2, z1 = Math.max(az, bz) + T / 2;
    if (kind === 'stone') {
      noiseFill(g, x0, z0, x1 - x0, z1 - z0, '#4a4743', 40, R, 3);
      g.strokeStyle = 'rgba(120,115,105,.55)'; g.lineWidth = 1.2;
      const horiz = x1 - x0 > z1 - z0, bl = 0.45 * PX;
      if (horiz) for (let k = x0; k < x1; k += bl) { g.beginPath(); g.moveTo(k, z0); g.lineTo(k, z1); g.stroke(); }
      else for (let k = z0; k < z1; k += bl) { g.beginPath(); g.moveTo(x0, k); g.lineTo(x1, k); g.stroke(); }
    } else { noiseFill(g, x0, z0, x1 - x0, z1 - z0, '#3b2a1a', 26, R, 3); }
    g.strokeStyle = '#111'; g.lineWidth = 2.5; g.strokeRect(x0, z0, x1 - x0, z1 - z0);
  }
  function shadow(g, walls) {
    g.save(); g.filter = 'blur(6px)'; g.fillStyle = 'rgba(0,0,0,.45)';
    for (const w of walls) { const T = w.t * PX; const x0 = Math.min(w.a[0], w.b[0]) * PX - T / 2 + 6, z0 = Math.min(w.a[1], w.b[1]) * PX - T / 2 + 6; g.fillRect(x0, z0, Math.abs(w.b[0] - w.a[0]) * PX + T, Math.abs(w.b[1] - w.a[1]) * PX + T); }
    g.restore();
  }
  function grid(g, W, H, alpha = 0.22) {
    g.strokeStyle = 'rgba(0,0,0,' + alpha + ')'; g.lineWidth = 1;
    for (let x = 0; x <= W; x += 70) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
    for (let y = 0; y <= H; y += 70) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
  }
  // corta vãos (portas) de uma lista de paredes: cada vão = { a, b } sobre o eixo de uma parede
  function cut(walls, gaps) {
    let out = walls.slice();
    for (const gp of gaps) {
      const nx = [];
      for (const w of out) {
        const horiz = w.a[1] === w.b[1];
        const on = horiz ? (Math.abs(gp.a[1] - w.a[1]) < 0.01 && gp.a[1] === gp.b[1]) : (Math.abs(gp.a[0] - w.a[0]) < 0.01 && gp.a[0] === gp.b[0]);
        const i = horiz ? 0 : 1;
        const lo = Math.min(w.a[i], w.b[i]), hi = Math.max(w.a[i], w.b[i]), g0 = Math.min(gp.a[i], gp.b[i]), g1 = Math.max(gp.a[i], gp.b[i]);
        if (!on || g1 <= lo || g0 >= hi) { nx.push(w); continue; }
        const mk = (p, q) => { const a = w.a.slice(), b = w.a.slice(); a[i] = p; b[i] = q; return { ...w, a, b }; };
        if (g0 - lo > 0.05) nx.push(mk(lo, g0));
        if (hi - g1 > 0.05) nx.push(mk(g1, hi));
      }
      out = nx;
    }
    return out;
  }
  function house() {
    const W = 1680, H = 1260, R = rng(7);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // grama + terra + lago
    noiseFill(g, 0, 0, W, H, '#5d8a3a', 46, R, 5);
    for (let k = 0; k < 220; k++) { g.fillStyle = 'rgba(' + (60 + R() * 40 | 0) + ',' + (110 + R() * 50 | 0) + ',40,.5)'; g.beginPath(); g.arc(R() * W, R() * H, 4 + R() * 14, 0, 7); g.fill(); }
    g.fillStyle = '#8b6a43'; g.beginPath(); g.moveTo(16 * PX, 19 * PX); g.lineTo(17.6 * PX, 19 * PX); g.lineTo(19 * PX, H); g.lineTo(14.5 * PX, H); g.closePath(); g.fill();
    noiseFill(g, 29 * PX, 8 * PX, 5 * PX, 5 * PX, '#7d5f3d', 40, R, 4);
    g.fillStyle = '#2f7fb5'; g.beginPath(); g.ellipse(3.5 * PX, 23 * PX, 2.2 * PX, 1.6 * PX, 0, 0, 7); g.fill(); g.strokeStyle = '#1e4a66'; g.lineWidth = 3; g.stroke();
    // pisos
    planks(g, 6 * PX, 5 * PX, 8 * PX, 7 * PX, '#a4743f', R);
    tiles(g, 6 * PX, 12 * PX, 8 * PX, 7 * PX, '#b9b3a6', R);
    planks(g, 14 * PX, 5 * PX, 12 * PX, 7 * PX, '#8f5f31', R, true);
    planks(g, 14 * PX, 12 * PX, 12 * PX, 7 * PX, '#b0804a', R);
    // paredes (eixos em metros) e portas
    const outer = [{ a: [6, 5], b: [26, 5] }, { a: [26, 5], b: [26, 19] }, { a: [6, 19], b: [26, 19] }, { a: [6, 5], b: [6, 19] }].map(w => ({ ...w, t: 0.4, kind: 'stone' }));
    const inner = [{ a: [14, 5], b: [14, 19] }, { a: [14, 12], b: [26, 12] }, { a: [6, 12], b: [14, 12] }].map(w => ({ ...w, t: 0.25, kind: 'wood' }));
    const shed = [{ a: [29, 8], b: [34, 8] }, { a: [34, 8], b: [34, 13] }, { a: [29, 13], b: [34, 13] }, { a: [29, 8], b: [29, 13] }].map(w => ({ ...w, t: 0.3, kind: 'wood' }));
    const doors = [{ a: [14, 8], b: [14, 9.2] }, { a: [14, 15], b: [14, 16.2] }, { a: [19, 12], b: [20.2, 12] }, { a: [9, 12], b: [10.2, 12] }, { a: [16, 19], b: [17.4, 19] }, { a: [29, 10], b: [29, 11.2] }];
    const walls = cut([...outer, ...inner, ...shed], doors);
    // móveis (por cima do piso, antes das paredes)
    const rect = (x, z, w, d, fill, line = '#1b1209') => { g.fillStyle = fill; g.fillRect(x * PX, z * PX, w * PX, d * PX); g.strokeStyle = line; g.lineWidth = 2; g.strokeRect(x * PX, z * PX, w * PX, d * PX); };
    const circ = (x, z, r, fill, line = '#1b1209') => { g.fillStyle = fill; g.beginPath(); g.arc(x * PX, z * PX, r * PX, 0, 7); g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke(); };
    rect(7, 5.6, 1.4, 2.1, '#6d2a2a'); rect(7.1, 5.7, 1.2, 0.5, '#e8e2d0'); rect(10, 5.6, 1.4, 2.1, '#2a4a6d'); rect(10.1, 5.7, 1.2, 0.5, '#e8e2d0');
    rect(12.4, 9.6, 1.2, 2, '#5b3a1e'); // armário
    circ(20, 8.5, 1.1, '#7a4b22'); for (const [dx, dz] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) circ(20 + dx, 8.5 + dz, 0.35, '#5a3517');
    rect(16, 14, 6, 3.5, '#8a1f2b', '#3a0d12'); g.strokeStyle = '#e0b84a'; g.lineWidth = 3; g.strokeRect(16.3 * PX, 14.3 * PX, 5.4 * PX, 2.9 * PX);
    rect(24.4, 13, 1.2, 4, '#3d3d3d'); // lareira
    rect(7, 16.6, 3, 1.6, '#6b4c2e'); rect(11, 13, 2, 0.8, '#5c4632');
    for (const [x, z] of [[30, 9], [31, 9], [30, 10], [33, 12]]) circ(x, z, 0.38, '#7a5a35');
    rect(32, 9, 1.3, 1.3, '#9a7a4a');
    // árvores
    for (const [x, z, r] of [[3, 4, 1.8], [2.5, 10, 1.5], [33, 3, 2], [35, 18, 2.2], [24, 23, 1.7], [9, 23.5, 1.4]]) { circ(x, z, r, '#2f6b2a', '#173a14'); circ(x - r * 0.25, z - r * 0.25, r * 0.55, '#3f8a34', 'rgba(0,0,0,0)'); }
    shadow(g, walls);
    for (const w of walls) wallRect(g, w.a, w.b, w.t, w.kind, R);
    // portas desenhadas no vão (tábuas mais claras e finas)
    for (const d of doors) { const horiz = d.a[1] === d.b[1]; const t = 0.12; const x0 = Math.min(d.a[0], d.b[0]) - (horiz ? 0 : t / 2), z0 = Math.min(d.a[1], d.b[1]) - (horiz ? t / 2 : 0); rect(x0, z0, horiz ? Math.abs(d.b[0] - d.a[0]) : t, horiz ? t : Math.abs(d.b[1] - d.a[1]), '#b07a3e', '#2a1a0a'); }
    grid(g, W, H);
    return { canvas: c, wm: [W / PX, H / PX], ppm: PX, walls: walls.map(w => ({ a: w.a, b: w.b, t: w.t })), doors, rooms: 5 };
  }
  function dungeon() {
    const W = 1400, H = 1050, R = rng(11);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#0c0b0d'; g.fillRect(0, 0, W, H);
    // cômodos e corredores (retângulos em metros) — o chão é a união
    const rooms = [[2, 2, 9, 8], [13, 2, 22, 7], [13, 11, 19, 19], [2, 12, 9, 20], [23, 12, 28, 18]];
    const corr = [[9, 4, 13, 5.5], [5, 8, 6.5, 12], [16, 7, 17.5, 11], [19, 14, 23, 15.5], [9, 15, 13, 16.5]];
    const all = [...rooms, ...corr];
    for (const [x0, z0, x1, z1] of all) tiles(g, x0 * PX, z0 * PX, (x1 - x0) * PX, (z1 - z0) * PX, '#77716a', R, 0.75, 0.25);
    // sombra interna nas bordas + contorno claro (estilo de mapa de masmorra)
    const inFloor = (x, z) => all.some(([a, b, c2, d]) => x >= a && x <= c2 && z >= b && z <= d);
    g.strokeStyle = '#cfc8bb'; g.lineWidth = 3;
    const edges = [];
    const step = 0.05;
    for (const [x0, z0, x1, z1] of all) {
      for (const [ax, az, bx, bz, nx, nz] of [[x0, z0, x1, z0, 0, -1], [x1, z0, x1, z1, 1, 0], [x0, z1, x1, z1, 0, 1], [x0, z0, x0, z1, -1, 0]]) {
        // trecho da borda que encosta no vazio
        const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / step);
        let run = null;
        for (let k = 0; k <= n; k++) {
          const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
          const outside = !inFloor(x + nx * 0.1, z + nz * 0.1);
          if (outside && !run) run = [x, z];
          if ((!outside || k === n) && run) { const e = outside ? [x, z] : [ax + (bx - ax) * (k - 1) / n, az + (bz - az) * (k - 1) / n]; if (Math.hypot(e[0] - run[0], e[1] - run[1]) > 0.3) edges.push({ a: run, b: e, t: 0.3 }); run = null; }
        }
      }
    }
    for (const e of edges) { g.beginPath(); g.moveTo(e.a[0] * PX, e.a[1] * PX); g.lineTo(e.b[0] * PX, e.b[1] * PX); g.stroke(); }
    // entulho e baús
    for (let k = 0; k < 40; k++) { const r = all[(R() * rooms.length) | 0]; const x = r[0] + 0.5 + R() * (r[2] - r[0] - 1), z = r[1] + 0.5 + R() * (r[3] - r[1] - 1); g.fillStyle = '#4a4540'; g.beginPath(); g.arc(x * PX, z * PX, 3 + R() * 7, 0, 7); g.fill(); }
    for (const [x, z] of [[4, 4], [20, 3], [26, 16]]) { g.fillStyle = '#7a4a1e'; g.fillRect(x * PX, z * PX, 0.9 * PX, 0.6 * PX); g.strokeStyle = '#d8b04a'; g.lineWidth = 2; g.strokeRect(x * PX, z * PX, 0.9 * PX, 0.6 * PX); }
    grid(g, W, H, 0.3);
    return { canvas: c, wm: [W / PX, H / PX], ppm: PX, walls: edges.map(e => ({ a: e.a, b: e.b, t: 0.3, edge: true })), doors: [], rooms: 5 };
  }
  return { house, dungeon, PX };
})();
`;

/** Métricas: paredes detectadas (em metros, centradas na origem) contra o gabarito (metros, canto da imagem). */
export const METRICS = String.raw`
window.__qaMetrics = (ents, gt, wm) => {
  // wm = [largura, profundidade, deslocamento x, z] da imagem na cena (o mapa pode ser deslocado para a grade)
  const ox = wm[0] / 2 - (wm[2] || 0), oz = wm[1] / 2 - (wm[3] || 0);
  const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
  const det = ents.filter(e => e.kind === 'wall').map(e => ({ a: [e.a[0] + ox, e.a[1] + oz], b: [e.b[0] + ox, e.b[1] + oz] }));
  const doors = ents.filter(e => e.kind === 'door').map(e => [(e.a[0] + e.b[0]) / 2 + ox, (e.a[1] + e.b[1]) / 2 + oz]);
  const sample = (list, step = 0.25) => { const pts = []; for (const s of list) { const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); const n = Math.max(1, Math.round(L / step)); for (let k = 0; k <= n; k++) pts.push([s.a[0] + (s.b[0] - s.a[0]) * k / n, s.a[1] + (s.b[1] - s.a[1]) * k / n]); } return pts; };
  const tol = 0.5;
  // gabarito de "borda": a parede detectada pode ficar do lado de fora (vazio) até 0,5 m
  const dp = sample(det), gp = sample(gt.walls);
  const near = (p, list) => list.some(s => segD(p, s.a, s.b) <= tol);
  const prec = dp.length ? dp.filter(p => near(p, gt.walls)).length / dp.length : 0;
  const rec = gp.length ? gp.filter(p => near(p, det)).length / gp.length : 0;
  const doorHit = gt.doors.filter(d => { const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]; return doors.some(q => Math.hypot(q[0] - m[0], q[1] - m[1]) < 0.9); }).length;
  // vão de porta bloqueado por parede detectada?
  const blocked = gt.doors.filter(d => { const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]; return det.some(s => segD(m, s.a, s.b) < 0.15); }).length;
  return { walls: det.length, len: Math.round(det.reduce((s, w) => s + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 0)), prec: +prec.toFixed(2), rec: +rec.toFixed(2), doors: doors.length, doorHit, doorsGT: gt.doors.length, blocked };
};
`;
