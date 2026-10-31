// Faróis que piscam e falham (terror / interferência). O mestre controla na cena:
//   scene.vehFx = { flicker: 0..1 (cena toda), zones: [{ id, x, z, r, k (0..1), name }] }
// O padrão é determinístico pelo relógio do servidor + id do veículo → todos veem a mesma falha.

function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000 * 100; }
const fract = x => x - Math.floor(x);
const rnd = i => fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);
/** Ruído de valor 1D suave em [-1, 1]. */
function vnoise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (rnd(i) * (1 - u) + rnd(i + 1) * u) * 2 - 1; }

/** Intensidade de falha (0..1) na posição. */
export function interferenceAt(scene, x, z) {
  const fx = scene?.vehFx;
  if (!fx) return 0;
  let f = Math.max(0, Math.min(1, Number(fx.flicker) || 0));
  for (const zn of fx.zones || []) {
    const d = Math.hypot(x - zn.x, z - zn.z);
    if (d < zn.r) f = Math.max(f, (zn.k ?? 1) * (1 - 0.55 * (d / zn.r) ** 2));
  }
  return f;
}

/** Multiplicador da luz (0..1) do veículo neste instante; t em segundos (relógio do servidor). */
export function lightFactor(id, f, t) {
  if (f <= 0.001) return 1;
  const s = hash(id);
  // apagões longos (raros), crises de pisca-pisca e tremulação elétrica constante
  if (vnoise(t * 0.33 + s * 7) > 1 - f * 0.55) return 0.02 + 0.05 * Math.max(0, vnoise(t * 25 + s));
  if (vnoise(t * 1.4 + s * 3) > 1 - f * 0.95) return vnoise(t * 14 + s) > -0.1 ? 0.06 : 0.55;
  return 1 - 0.22 * f * (0.5 + 0.5 * vnoise(t * 40 + s));
}
