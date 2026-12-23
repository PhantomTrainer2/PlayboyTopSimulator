// Física de tokens: cápsula cinemática que para/desliza nas paredes e pouso por gravidade.
import { sweepCircle, resolveCircle } from '../shared/geometry.js'; // V9 (2.1e): varredura contínua
import { SegGrid } from '../shared/segGrid.js';
import { boundsRect, walkRect, inRect, clampToRect } from '../shared/mapEdge.js'; // V9 (2.1a)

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

  /**
   * V7 (4): só os segmentos de colisão perto do movimento (grade espacial refeita quando as paredes mudam). Antes,
   * cada passo da cápsula varria TODOS os segmentos da cena (~5 mil numa cidade), várias vezes por quadro.
   */
  near(cx, cz, reach, out = this._nearOut || (this._nearOut = [])) { // `out`: quem consulta DENTRO de outra consulta (gancho de altura) traz a sua lista
    const segs = this.scenes.segments;
    // por lista (WeakMap): a área travada do mestre (mods/gmAreas.js) troca a lista durante a chamada
    const grids = this._grids || (this._grids = new WeakMap());
    let g = grids.get(segs);
    if (!g) { // V9 (3.2f): veículo/porta de metrô mudam de lugar sem refazer a lista: ficam fora da grade e são testados um a um
      g = new SegGrid(segs, { cell: 4, filter: s => s.move && !s.vehicle && !s.dyn });
      g.dyn = segs.filter(s => s.move && (s.vehicle || s.dyn));
      grids.set(segs, g);
    }
    const pad = reach + g.maxThick + 0.6; // folga: o empurrão para fora da parede pode levar além do passo
    g.near(cx, cz, cx, cz, pad, out);
    for (const s of g.dyn) {
      if (Math.max(s.a[0], s.b[0]) < cx - pad || Math.min(s.a[0], s.b[0]) > cx + pad || Math.max(s.a[1], s.b[1]) < cz - pad || Math.min(s.a[1], s.b[1]) > cz + pad) continue;
      out.push(s);
    }
    return out;
  }

  constrain(entity, from, to, bypass = false) {
    if (!this.collides(entity, bypass)) return { pos: to.slice(), blocked: false };
    const r = this.radiusOf(entity);
    const h = entity.collider?.height ?? 1.7;
    const y = Math.min(from[1], to[1]);
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const want = Math.hypot(dx, dz);
    // as direções alternativas (quinas) giram o mesmo passo em volta de `from`: o círculo de raio want + r cobre tudo
    const segs = this.near(from[0], from[2], want + r);
    let res = sweepCircle(from[0], from[2], to[0], to[2], r, segs, y, y + h);
    if (res.blocked && want > 0.02) {
      // quinas de portas/corredores: tenta direções levemente giradas e fica com a que mais avança
      const gain = p => ((p.x - from[0]) * dx + (p.z - from[2]) * dz) / want;
      let best = res, bestGain = gain(res);
      for (const a of [0.35, -0.35, 0.7, -0.7]) {
        const c = Math.cos(a), s = Math.sin(a);
        const tx = from[0] + dx * c - dz * s, tz = from[2] + dx * s + dz * c;
        const alt = sweepCircle(from[0], from[2], tx, tz, r, segs, y, y + h);
        const g = gain(alt) * 0.98;
        if (g > bestGain + 0.005) { best = alt; bestGain = g; }
      }
      res = best;
    }
    const out = [res.x, to[1], res.z], e2 = this.edge(entity, from, out); // V9 (2.1a)
    return { pos: e2 === out ? out : e2.slice(), blocked: res.blocked || e2 !== out };
  }

  /** V9 (2.1a): borda do mapa (mesma regra do servidor, server/mods/posGuard.js). Veículo/montaria: o próprio controle decide. Quem já está fora só pode voltar/deslizar. */
  edge(entity, from, pos) {
    const sc = this.store.scene;
    if (!sc || entity.vehicleId || entity.mountId || entity.ride || inRect(boundsRect(sc), pos[0], pos[2])) return pos;
    return clampToRect(walkRect(sc, (this.scenes.viewsOf?.('terrain') || []).map(v => v.e)), from, pos);
  }

  /** Empurra para fora de paredes (ao soltar/teletransportar). */
  depenetrate(entity, pos) {
    if (!this.collides(entity)) return pos;
    const r = this.radiusOf(entity);
    const h = entity.collider?.height ?? 1.7;
    const [x, z] = resolveCircle(pos[0], pos[2], r, this.near(pos[0], pos[2], r + 0.5), pos[1], pos[1] + h);
    return [x, pos[1], z];
  }

  /** Altura de pouso (superfície mais alta abaixo do ponto). */
  landingHeight(entity, x, z, fromY) {
    return this.scenes.surfaceHeightAt(x, z, fromY + 0.5, entity.id);
  }
}
