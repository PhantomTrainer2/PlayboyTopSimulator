// V8 W2-C (1): ponte levadiça sobre o fosso do castelo.
//   - primitiva 'medieval:drawbridge' (cliente): tabuleiro articulado na borda de fora do fosso. O tabuleiro gira
//     (animação no tick, sem recriar a malha) entre abaixada (0 rad, passável) e levantada (π/2, vertical).
//     Estado = entity.interact.state: 'open' = abaixada, 'closed' = levantada. Padrão: abaixada.
//   - contorno (segments): sempre há dois muros laterais (ao longo do fosso, do lado de fora até a muralha) que
//     fecham o setor da ponte; quando levantada, uma linha transversal na borda de fora do fosso fecha a passagem.
//     Abaixada, o tabuleiro é o único caminho (ele fica em cima da água, então é andável).
//   - fábrica drawbridgeEntity(): entidade 'prop' com interact.type = 'drawbridge' (servidor: server/mods/drawbridge.js).
// Sem efeito fora da cidade medieval com fosso: o gerador só cria a ponte quando há fosso (medieval.js).
import * as THREE from 'three';
import { registerPrimitive, getPrimitive } from '../engine/primitives.js';
import { sharedMaterial } from '../engine/optimize.js';
import { getSurfaceTextures } from '../engine/proceduralTextures.js';
import { createEntity } from '../shared/entities.js';

export const DRAWBRIDGE_PRIM = 'medieval:drawbridge';
export const DRAWBRIDGE_TYPE = 'drawbridge';
const DECK_Y = 0.42;       // tabuleiro acima da água (0,15 m) e das ondas
const RAISE = Math.PI / 2; // ângulo do tabuleiro levantado
const DEF = { gap: 3.2, inner: 8.3, width: 4.2, pad: 0.6 };
const r3 = v => Math.round(v * 1000) / 1000;

/**
 * Entidade da ponte. (x, z) = centro do cruzamento com o fosso; `inward` = vetor do cruzamento até o castelo (eixo +x
 * local da ponte aponta para dentro); gap = largura do fosso (m); inner = distância do cruzamento até a muralha (m).
 */
export function drawbridgeEntity({ x, z, inward, gap = DEF.gap, inner = DEF.inner, width = DEF.width, pad = DEF.pad, state = 'open', name = 'Ponte do fosso' }) {
  const len = Math.hypot(inward[0], inward[1]) || 1;
  const ix = inward[0] / len, iz = inward[1] / len;
  const rotY = Math.atan2(-iz, ix); // rotation.y = θ leva o eixo +x local a (cos θ, 0, −sin θ)
  return createEntity('prop', {
    name, primitive: DRAWBRIDGE_PRIM, position: [r3(x), 0, r3(z)], rotation: [0, r3(rotY), 0],
    params: { gap: r3(gap), inner: r3(inner), width: r3(width), pad: r3(pad) },
    interact: { type: DRAWBRIDGE_TYPE, state },
    collider: 'none', surface: 'wood', locked: true, noCompanions: true,
  });
}

/** Registra a primitiva (idempotente). Chamado ao importar o módulo do cliente (mods/drawbridge.js). */
export function registerDrawbridge() {
  if (getPrimitive(DRAWBRIDGE_PRIM)) return;
  registerPrimitive(DRAWBRIDGE_PRIM, {
    label: 'Ponte levadiça', category: 'Medieval', icon: '🏰', collider: 'none', surface: 'wood',
    defaults: { ...DEF },
    build(p, ctx) {
      const gap = Math.max(1, Number(p.gap) || DEF.gap), W = Math.max(1, Number(p.width) || DEF.width);
      const pad = Math.max(0.2, Number(p.pad) || DEF.pad);
      const x0 = -(gap / 2 + pad), Ld = gap + 2 * pad; // articulação na borda de fora; o tabuleiro vai até o outro lado
      const T = getSurfaceTextures('wood');
      const wood = sharedMaterial('wb-drawbridge-wood', () => { const m = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, roughness: 0.85, color: 0xa88058 }); m.userData.surface = 'wood'; return m; });
      const iron = sharedMaterial('wb-drawbridge-iron', () => new THREE.MeshStandardMaterial({ color: 0x3b3b3b, roughness: 0.55, metalness: 0.5 }));
      const root = new THREE.Group();
      const pivot = new THREE.Group();
      pivot.position.set(x0, DECK_Y, 0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(Ld, 0.1, W), wood);
      deck.position.set(Ld / 2, 0.05, 0);
      pivot.add(deck);
      // longarinas laterais e pino de articulação (ferro)
      for (const z of [-W / 2 + 0.1, W / 2 - 0.1]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(Ld, 0.16, 0.16), wood);
        beam.position.set(Ld / 2, -0.09, z);
        pivot.add(beam);
      }
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, W + 0.3, 8), iron);
      hinge.rotation.x = Math.PI / 2;
      pivot.add(hinge);
      root.add(pivot);
      const open = ctx?.entity?.interact?.state !== 'closed';
      root.userData.bridgeOpen = open;
      pivot.rotation.z = open ? 0 : RAISE;
      return {
        object: root,
        tick(dt) {
          const target = root.userData.bridgeOpen ? 0 : RAISE;
          const d = target - pivot.rotation.z;
          if (Math.abs(d) > 1e-4) pivot.rotation.z += d * Math.min(1, dt * 2.2);
        },
        dispose() { },
      };
    },
    segments(e, root) {
      const p = { ...DEF, ...(e.params || {}) };
      const gap = Number(p.gap) || DEF.gap, inner = Number(p.inner) || DEF.inner, W = Number(p.width) || DEF.width;
      const pad = Number(p.pad) || DEF.pad;
      const x0 = -(gap / 2 + pad), zs = W / 2 + 0.4;
      const open = e.interact?.state !== 'closed';
      root.updateMatrixWorld(true);
      const P = (x, z) => { const v = root.localToWorld(new THREE.Vector3(x, 0, z)); return [v.x, v.z]; };
      const seg = (ax, az, bx, bz) => ({ id: e.id, a: P(ax, az), b: P(bx, bz), bottom: 0, top: 4, thickness: 0.3, move: true, vision: false, light: false, sound: false });
      const out = [
        seg(-(gap / 2 + 1.6), -zs, inner, -zs), // muro lateral (fosso e vão até a muralha)
        seg(-(gap / 2 + 1.6), zs, inner, zs),
      ];
      if (!open) out.push(seg(x0, -zs, x0, zs)); // levantada: a ponte vertical fecha a borda de fora do fosso
      return out;
    },
  });
}
