// Física de tokens: cápsula cinemática que para/desliza nas paredes e pouso por gravidade.
import { sweepCapsule, resolveCircle } from '../shared/geometry.js';

export class TokenPhysics {
  constructor(scenes, store) {
    this.scenes = scenes;
    this.store = store;
    this.enabled = true;
  }

  /** Colisão ativa? (o mestre pode segurar Alt para atravessar) */
  collides(entity, bypass = false) {
    if (!this.enabled || bypass) return false;
    if (this.store.scene?.physics?.tokenCollision === false) return false;
    return entity.kind === 'token';
  }

  /** Move a cápsula de `from` até `to` respeitando paredes. Retorna [x,y,z] e se bloqueou. */
  /** Raio de colisão: corpo humano (~0,25 m), limitado para passar em portas de 1 m mesmo com sprites largos. */
  radiusOf(entity) {
    const r = entity.collider?.radius ?? 0.25;
    return Math.min(r, 0.42);
  }

  constrain(entity, from, to, bypass = false) {
    if (!this.collides(entity, bypass)) return { pos: to.slice(), blocked: false };
    const r = this.radiusOf(entity);
    const h = entity.collider?.height ?? 1.7;
    const y = Math.min(from[1], to[1]);
    const segs = this.scenes.segments;
    let res = sweepCapsule(from[0], from[2], to[0], to[2], r, segs, y, y + h);
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const want = Math.hypot(dx, dz);
    if (res.blocked && want > 0.02) {
      // quinas de portas/corredores: tenta direções levemente giradas e fica com a que mais avança
      const gain = p => ((p.x - from[0]) * dx + (p.z - from[2]) * dz) / want;
      let best = res, bestGain = gain(res);
      for (const a of [0.35, -0.35, 0.7, -0.7]) {
        const c = Math.cos(a), s = Math.sin(a);
        const tx = from[0] + dx * c - dz * s, tz = from[2] + dx * s + dz * c;
        const alt = sweepCapsule(from[0], from[2], tx, tz, r, segs, y, y + h);
        const g = gain(alt) * 0.98;
        if (g > bestGain + 0.005) { best = alt; bestGain = g; }
      }
      res = best;
    }
    return { pos: [res.x, to[1], res.z], blocked: res.blocked };
  }

  /** Empurra para fora de paredes (ao soltar/teletransportar). */
  depenetrate(entity, pos) {
    if (!this.collides(entity)) return pos;
    const r = this.radiusOf(entity);
    const h = entity.collider?.height ?? 1.7;
    const [x, z] = resolveCircle(pos[0], pos[2], r, this.scenes.segments, pos[1], pos[1] + h);
    return [x, pos[1], z];
  }

  /** Altura de pouso (superfície mais alta abaixo do ponto). */
  landingHeight(entity, x, z, fromY) {
    return this.scenes.surfaceHeightAt(x, z, fromY + 0.5, entity.id);
  }
}
