// V9 (W3, pedestres nas calçadas do cyberpunk) — verificação em Node (sem navegador).
//  A) anéis das calçadas existem (scene.traffic.walks) e são retângulos válidos, dentro dos limites do mapa;
//  B) todo ponto de todo anel está a mais de (meia-rua + 0,5 m) do eixo de qualquer rua: 5,5 m (rua de 10 m) ou
//     8,5 m (avenida de 16 m, aresta com av = 1). Os eixos vêm do próprio grafo de ruas (nós nas pontas dos trechos,
//     que ficam sobre o eixo da rua);
//  C) determinismo: a mesma semente gera os mesmos anéis;
//  D) (informativo) número de anéis, perímetro total (base para a densidade) e folga mínima até a rua.
// node tools/qa/tests/v9_pedestres_node.mjs [semente] [tamanho]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
await import(new URL('build/themeCity.js', root));
const seed = +(process.argv[2] || 4), size = process.argv[3] || 'large';
const gen = () => G.generateMap('cyberpunk', { size, seed, night: true });
const m1 = gen();
const traffic = m1.scene.traffic || {};
const walks = traffic.walks || [];
const nodes = traffic.nodes || [], edges = traffic.edges || [];
const b = m1.scene.bounds || null;

// eixos das ruas: cada aresta vai do nó f ao nó t sobre o mesmo eixo (axis 0 = x: z fixo; 1 = z: x fixo)
const axes = [];
for (const e of edges) {
  const [f, t, , , , , , axis, av] = e;
  const A = nodes[f], B = nodes[t];
  if (!A || !B) continue;
  if (axis === 0) axes.push({ a: [Math.min(A[0], B[0]), A[1]], b: [Math.max(A[0], B[0]), A[1]], half: av ? 8 : 5 });
  else axes.push({ a: [A[0], Math.min(A[1], B[1])], b: [A[0], Math.max(A[1], B[1])], half: av ? 8 : 5 });
}
const segDist = (px, pz, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1;
  const u = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L));
  return Math.hypot(px - (a[0] + dx * u), pz - (a[1] + dz * u));
};
// pior folga: menor (distância ao eixo − (meia-rua + 0,5)) em todos os pontos do perímetro (passo 0,25 m)
let worst = Infinity, badPts = 0, samples = 0;
for (const [x0, z0, x1, z1] of walks) {
  const pts = [];
  for (let x = x0; x <= x1; x += 0.25) { pts.push([x, z0]); pts.push([x, z1]); }
  for (let z = z0; z <= z1; z += 0.25) { pts.push([x0, z]); pts.push([x1, z]); }
  for (const [px, pz] of pts) {
    samples++;
    let near = Infinity, nearHalf = 5;
    for (const ax of axes) { const d = segDist(px, pz, ax.a, ax.b); if (d < near) { near = d; nearHalf = ax.half; } }
    const slack = near - (nearHalf + 0.5);
    if (slack <= 0) badPts++;
    if (slack < worst) worst = slack;
  }
}
const perimeter = walks.reduce((s, [x0, z0, x1, z1]) => s + 2 * ((x1 - x0) + (z1 - z0)), 0);
const inBounds = !b || walks.every(([x0, z0, x1, z1]) => x0 >= b.minX && z0 >= b.minZ && x1 <= b.minX + b.size && z1 <= b.minZ + b.size);
const valid = walks.every(([x0, z0, x1, z1]) => [x0, z0, x1, z1].every(Number.isFinite) && x1 - x0 >= 1 && z1 - z0 >= 1);
const m2 = gen();
const same = JSON.stringify(m2.scene.traffic?.walks || []) === JSON.stringify(walks);
const out = {
  seed, size, rings: walks.length, perimeterM: Math.round(perimeter), streetAxes: axes.length, samples,
  worstSlackM: Number.isFinite(worst) ? +worst.toFixed(2) : null, pointsTooClose: badPts,
  checks: { A: walks.length > 0 && valid && inBounds, B: badPts === 0 && samples > 0, C: same },
};
out.pass = out.checks.A && out.checks.B && out.checks.C;
console.log(JSON.stringify(out, null, 1));
