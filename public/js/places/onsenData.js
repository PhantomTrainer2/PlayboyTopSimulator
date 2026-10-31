// V5 (pacote P, item 88) — medidas da fonte termal (dados puros: gerador, cliente e servidor).
export const ONSEN_WATER_Y = 0.5; // nível da água acima da base da piscina
export const SEAT_H = 0.19;       // banco submerso (altura do assento)
/** Lugares da piscina (params w, d): [{ seat:[x,z] no banco submerso, out:[x,z] do lado de fora }] em coords locais. */
export function seatsOf(e) {
  const w = Math.max(2, +e?.params?.w || 4.4), d = Math.max(2, +e?.params?.d || 3.4);
  const rx = w / 2, rz = d / 2;
  const n = Math.max(3, Math.min(10, Math.round((Math.PI * (rx + rz - 1.1)) / 0.85)));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2 + 0.3;
    out.push({ seat: [Math.cos(t) * (rx - 0.62), Math.sin(t) * (rz - 0.62)], out: [Math.cos(t) * (rx + 0.55), Math.sin(t) * (rz + 0.55)] });
  }
  return out;
}
export const isOnsenPrim = p => p === 'pack:onsen-pool';
