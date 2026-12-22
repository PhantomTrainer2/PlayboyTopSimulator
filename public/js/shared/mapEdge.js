// V9 (2.1a): borda do mapa — retângulo onde o CENTRO de um token pode ficar (cliente: engine/physics.js; servidor: server/mods/posGuard.js).
// Andável = área da cena (scene.bounds, a "Área" do painel da névoa) ∪ cada terreno ∪ a imagem de fundo, menos o raio do corpo.
// Quem já está fora (mapa antigo, o mestre pôs lá, montaria, veículo) nunca fica preso nem é teleportado: só pode andar de volta
// para dentro ou ao longo da borda — não se afasta mais.
export const EDGE_PAD = 0.25;
export function boundsRect(scene) {
  const b = scene?.bounds || {}, x0 = Number.isFinite(+b.minX) ? +b.minX : -50, z0 = Number.isFinite(+b.minZ) ? +b.minZ : -50, s = +b.size > 0 ? +b.size : 100;
  return { x0, z0, x1: x0 + s, z1: z0 + s };
}
export function walkRect(scene, terrains = []) {
  const r = boundsRect(scene);
  const add = (x0, z0, x1, z1) => { r.x0 = Math.min(r.x0, x0); r.z0 = Math.min(r.z0, z0); r.x1 = Math.max(r.x1, x1); r.z1 = Math.max(r.z1, z1); };
  for (const t of terrains) { const h = (+t.size || 80) / 2, c = t.center || [0, 0]; add(c[0] - h, c[1] - h, c[0] + h, c[1] + h); }
  const bg = scene?.background;
  if (bg?.image) { const w = (+bg.width || 30) / 2, d = (+bg.height || 30) / 2, ox = +bg.offsetX || 0, oz = +bg.offsetZ || 0; add(ox - w, oz - d, ox + w, oz + d); }
  return r;
}
export const inRect = (r, x, z, pad = EDGE_PAD) => x >= r.x0 + pad && x <= r.x1 - pad && z >= r.z0 + pad && z <= r.z1 - pad;
/** `to` limitado ao retângulo; se `from` já está fora de um lado, esse lado vira o próprio `from` (pode voltar/deslizar, nunca se afastar). */
export function clampToRect(r, from, to, pad = EDGE_PAD) {
  const lim = (v, f, lo, hi) => Math.max(Math.min(lo, Number.isFinite(f) ? f : lo), Math.min(Math.max(hi, Number.isFinite(f) ? f : hi), v));
  const x = lim(+to[0], +from?.[0], r.x0 + pad, r.x1 - pad), z = lim(+to[2], +from?.[2], r.z0 + pad, r.z1 - pad);
  return x === +to[0] && z === +to[2] ? to : [x, to[1], z];
}
