// V5 (pacote R, pedido 84) — sangue no sentido do corte. A partir do ponto do golpe, um rastro de sangue corre pelo
// chão no sentido em que a lâmina passou (golpe lateral → para o lado; estocada/tiro → atrás do alvo; de cima → à
// frente), sobe nos objetos do caminho (decalque no tampo da mesa; respingo vertical na lateral de um armário) e
// termina na parede mais próxima naquele sentido com respingo + escorrido + gotas na base. A quantidade e o alcance
// crescem com a "Quantidade de sangue" do mestre (aba 💥; 0 = sem sangue). Só planeja: quem bateu manda os
// decalques ao servidor (gore.hit), que grava (camada persistente com teto e fusão) e espalha o jato para todos.
import { DECAL } from '../destruction/rules.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const seed = () => Math.floor(Math.random() * 1000);

/** Interseção do raio (o + c·t) com o segmento a→b no plano XZ → t ou null. */
function rayT(ox, oz, cx, cz, a, b) {
  const sx = b[0] - a[0], sz = b[1] - a[1];
  const den = cx * sz - cz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = a[0] - ox, qz = a[1] - oz;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * cz - qz * cx) / den;
  return t > 0 && u >= 0 && u <= 1 ? t : null;
}

/**
 * Sentido (XZ, unitário) do sangue para o golpe. dir = atacante → alvo.
 *  slash: a lâmina do golpe lateral (destro) passa da direita para a esquerda de quem bate → sangue para a esquerda dele;
 *  overhead/thrust/tiro: para a frente (atrás do alvo). cut explícito ([x,z] ou [x,y,z]) vence.
 */
export function cutDirection(dir, { style = null, cut = null, type = null } = {}) {
  if (Array.isArray(cut)) {
    const x = cut[0], z = cut.length === 3 ? cut[2] : cut[1], l = Math.hypot(x, z);
    return l > 1e-6 ? { x: x / l, z: z / l } : null;
  }
  if (style === 'slash') { const x = dir.z + dir.x * 0.3, z = -dir.x + dir.z * 0.3, l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; }
  if (style === 'overhead' || style === 'thrust' || type === 'perfurante') return { x: dir.x, z: dir.z };
  return null;
}

/** Lado do corte relativo a quem bate: 'R' (direita), 'L', 'F' (frente), 'B' (trás) → vetor XZ. */
export function sideVector(dir, side) {
  switch (side) {
    case 'R': return { x: -dir.z, z: dir.x };
    case 'L': return { x: dir.z, z: -dir.x };
    case 'B': return { x: -dir.x, z: -dir.z };
    default: return { x: dir.x, z: dir.z };
  }
}

/**
 * Planeja o rastro. o = ponto do golpe (Vector3), c = { x, z } unitário, amt = força do jato, lv = quantidade do mestre (0..3).
 * ground(x, z, fromY, excludeId) → altura da superfície. Devolve { items, wall: distância até a parede | null, reach }.
 */
export function planCut(app, o, c, amt, lv, excludeId, baseY, ground, now) {
  const items = [];
  if (!(lv > 0)) return { items, wall: null, reach: 0 };
  // o rastro vai até a parede mais próxima naquele sentido (golpe normal alcança ~6–7 m; mais sangue, mais longe)
  const reach = Math.min(11, (4.2 + 2 * amt) * (0.6 + 0.4 * Math.min(lv, 2)));
  // parede mais próxima no sentido do corte (mesmo andar)
  let tw = null, ws = null;
  for (const s of app.scenes.segments || []) {
    if (!s.vision || s.window) continue;
    if (s.bottom !== undefined && (o.y < s.bottom - 0.3 || o.y > (s.top ?? 99) + 0.3)) continue;
    const t = rayT(o.x, o.z, c.x, c.z, s.a, s.b);
    if (t !== null && t > 0.12 && t <= reach && (tw === null || t < tw)) { tw = t; ws = s; }
  }
  let end = tw ?? reach;
  const speed = 7.5;                                   // m/s do jato (atraso de cada mancha pela distância)
  const step = 0.36 / Math.sqrt(Math.max(0.5, lv));
  const cap = 8 + Math.round(6 * lv);
  const rot = Math.atan2(c.z, c.x);
  const fromY = Math.max(o.y, baseY + 0.6) + 0.9;      // um raio só por ponto: pega tampo de mesa e objeto alto
  let k = 0;
  for (let d = 0.35; d < end - 0.1 && items.length < cap; d += step * rnd(0.8, 1.3)) {
    const f = d / end, near = 1 - f;
    const j = rnd(-0.5, 0.5) * (0.06 + 0.3 * f);
    const x = o.x + c.x * d - c.z * j, z = o.z + c.z * d + c.x * j;
    const y = ground(x, z, fromY, null); // sem excluir o token: o gancho de colisão de levels.js "seguraria" o ponto na borda da mesa
    const t0 = Math.round(now + (d / speed) * 1000);
    if (y > o.y + 0.22) {
      // objeto alto no caminho (armário, estante): respingo vertical na face dele e o jato para ali
      const bx = x - c.x * 0.22, bz = z - c.z * 0.22;
      items.push([bx, Math.min(y - 0.15, o.y + rnd(-0.1, 0.2)), bz, rnd(0.45, 0.75) * (0.8 + 0.3 * amt), Math.atan2(-c.z, -c.x), DECAL.SPLAT, t0, seed(), 1]);
      end = d; ws = null;
      break;
    }
    const type = f < 0.5 ? DECAL.STREAK : (k % 3 === 0 ? DECAL.SPLAT : DECAL.DROPS);
    const s = (type === DECAL.STREAK ? rnd(0.38, 0.72) : rnd(0.16, 0.42)) * (0.55 + 0.6 * near) * (0.85 + 0.25 * amt);
    items.push([x, y + 0.012, z, s, rot + rnd(-0.15, 0.15), type, t0, seed(), 0]);
    k++;
  }
  // parede: respingo grande, escorrido e gotas acumulando na base
  if (ws && tw !== null) {
    const ax = ws.b[0] - ws.a[0], az = ws.b[1] - ws.a[1], l = Math.hypot(ax, az) || 1;
    let nx = -az / l, nz = ax / l;
    if (nx * c.x + nz * c.z > 0) { nx = -nx; nz = -nz; }
    const off = (ws.thickness ?? 0.2) / 2 + 0.013;
    const px = o.x + c.x * tw + nx * off, pz = o.z + c.z * tw + nz * off;
    const t0 = Math.round(now + (tw / speed) * 1000);
    const big = (0.85 + 0.3 * amt) * (0.75 + 0.25 * lv);
    const wy = Math.max((ws.bottom ?? 0) + 0.3, o.y + rnd(-0.25, 0.2));
    items.push([px, wy, pz, rnd(0.75, 1.1) * big, Math.atan2(nz, nx), DECAL.SMEAR, t0, seed(), 1]);
    items.push([px - nz * rnd(-0.4, 0.4), wy + rnd(0.15, 0.45), pz + nx * rnd(-0.4, 0.4), rnd(0.45, 0.8) * big, Math.atan2(nz, nx), DECAL.SPLAT, t0, seed(), 1]);
    if (lv >= 1.5) items.push([px - nz * rnd(-0.7, 0.7), wy + rnd(-0.3, 0.6), pz + nx * rnd(-0.7, 0.7), rnd(0.3, 0.55) * big, Math.atan2(nz, nx), DECAL.SPLAT, t0 + 40, seed(), 1]);
    const bx = px + nx * 0.22, bz = pz + nz * 0.22;
    const by = ground(bx, bz, Math.max(o.y, baseY + 0.6), null);
    items.push([bx, by + 0.012, bz, rnd(0.3, 0.55) * big, Math.random() * 6.28, DECAL.DROPS, t0 + 700, seed(), 0]);
  }
  return { items, wall: ws ? tw : null, reach: end };
}
