// V9 (1.4d): contato do pé com o chão para marcas de pegada (mods/footprints.js e destruction/blood.js).
// Devolve null quando o token NÃO está pisando (pulo, queda, flip, montado, voando, escalando, no colo...) ou quando o pé está
// mais de GAP acima da superfície; senão { y, by, nx, ny, nz }: y = superfície sob o pé (+ neve acumulada) + 0,015 (by = sem neve) e a normal do chão
// (para inclinar a marca em rampa). Sem alocação por quadro: o objeto devolvido é reaproveitado (copie o que precisar já).
import { snowLift } from './groundCover.js';

export const FOOT_GAP = 0.25;   // m: pé mais alto que isso sobre a superfície = no ar, sem pegada
export const FOOT_LIFT = 0.015; // m: a marca fica um pouco acima da superfície
const NO_POSES = new Set(['swim', 'sit', 'sit_floor', 'lie', 'sleep', 'dead', 'hidden', 'drive', 'ride', 'climb', 'fly']);
const OUT = { y: 0, by: 0, nx: 0, ny: 1, nz: 0 };
const D = 0.18; // m: passo da amostragem da normal

/** O token está no ar / sem pisar no chão? (não consulta a superfície) */
export function isAirborne(app, view) {
  const e = view?.e;
  if (!e) return true;
  if (view.hovering || view.fall || e.vehicleId || e.mountId || e.climbing || e.flying || NO_POSES.has(e.pose || '')) return true;
  if (app.tokenAirborne?.(view) === true) return true; // pulo da física deste cliente
  const A = view.act; // animação: pulo, queda, flip, vault (de qualquer cliente)
  if (A && (A.flip || A.hop || A.rising || A.falling || A.vault > 0)) return true;
  return false;
}

/**
 * Contato do pé em (x, footY, z). `footY` = altura do pé (displayPos.y do token). Devolve OUT (reaproveitado) ou null.
 * `tilt` = false pula as 4 amostras da normal (marcas que não inclinam).
 */
export function footContact(app, view, x, footY, z, { tilt = true } = {}) {
  if (isAirborne(app, view)) return null;
  const sc = app.scenes, id = view.e.id;
  const from = footY + 0.6;
  const surf = sc.surfaceHeightAt(x, z, from, id);
  const snow = snowLift(x, z, surf, 0);
  const top = surf + snow;
  if (footY - top > FOOT_GAP) return null; // pé no ar (pulo de outro cliente, queda, voo)
  OUT.y = top + FOOT_LIFT;
  OUT.by = surf; // superfície sem neve
  OUT.nx = 0; OUT.ny = 1; OUT.nz = 0;
  if (tilt) {
    const hx = (sc.surfaceHeightAt(x + D, z, from, id) - sc.surfaceHeightAt(x - D, z, from, id)) / (2 * D);
    const hz = (sc.surfaceHeightAt(x, z + D, from, id) - sc.surfaceHeightAt(x, z - D, from, id)) / (2 * D);
    if (Math.abs(hx) < 1.2 && Math.abs(hz) < 1.2 && (Math.abs(hx) > 0.02 || Math.abs(hz) > 0.02)) { // degrau/parede (>50°) = chão plano
      const l = Math.hypot(hx, 1, hz);
      OUT.nx = -hx / l; OUT.ny = 1 / l; OUT.nz = -hz / l;
    }
  }
  return OUT;
}
