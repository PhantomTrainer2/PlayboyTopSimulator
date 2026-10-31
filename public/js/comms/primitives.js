// Objetos 3D da comunicação (pacote H): rádio comunicador (walkie-talkie), rádio de base (mesa) e
// celular. Geometrias e materiais compartilhados (uma cópia para todos). Ficam na biblioteca
// em "Comunicação"; duplo clique abre o rádio/celular; o canal fica em `comms` do objeto.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { sharedGeometry, sharedMaterial, boxesGeometry } from '../engine/optimize.js';

const mat = (key, opts) => sharedMaterial('comms:' + key, () => new THREE.MeshStandardMaterial(opts));

function walkie() {
  const g = new THREE.Group();
  const body = sharedGeometry('comms:walkie-body', () => boxesGeometry([[0.064, 0.15, 0.036, 0, 0.075, 0], [0.05, 0.02, 0.03, 0, 0.16, 0]]));
  const grille = sharedGeometry('comms:walkie-grille', () => boxesGeometry([[0.046, 0.05, 0.004, 0, 0.055, 0.019]]));
  const ant = sharedGeometry('comms:walkie-ant', () => { const c = new THREE.CylinderGeometry(0.006, 0.008, 0.12, 8); c.translate(0.02, 0.23, 0); return c; });
  const knob = sharedGeometry('comms:walkie-knob', () => { const c = new THREE.CylinderGeometry(0.008, 0.008, 0.016, 10); c.translate(-0.016, 0.178, 0); return c; });
  const led = sharedGeometry('comms:walkie-led', () => boxesGeometry([[0.008, 0.006, 0.004, -0.018, 0.135, 0.019], [0.03, 0.014, 0.003, 0.006, 0.118, 0.0185]]));
  g.add(
    new THREE.Mesh(body, mat('walkie-body', { color: 0x23262b, roughness: 0.6, metalness: 0.1 })),
    new THREE.Mesh(grille, mat('walkie-grille', { color: 0x0e0f11, roughness: 0.9 })),
    new THREE.Mesh(ant, mat('walkie-ant', { color: 0x111111, roughness: 0.5 })),
    new THREE.Mesh(knob, mat('walkie-knob', { color: 0x3a3d44, roughness: 0.4, metalness: 0.3 })),
    new THREE.Mesh(led, mat('walkie-led', { color: 0x123018, emissive: 0x36ff6a, emissiveIntensity: 0.9, roughness: 0.3 })),
  );
  for (const m of g.children) m.castShadow = true;
  return g;
}

function baseRadio() {
  const g = new THREE.Group();
  const body = sharedGeometry('comms:base-body', () => boxesGeometry([[0.34, 0.12, 0.22, 0, 0.06, 0]]));
  const face = sharedGeometry('comms:base-face', () => boxesGeometry([[0.3, 0.085, 0.004, 0, 0.065, 0.111]]));
  const dial = sharedGeometry('comms:base-dial', () => { const c = new THREE.CylinderGeometry(0.018, 0.018, 0.02, 14); c.rotateX(Math.PI / 2); c.translate(0.11, 0.065, 0.12); return c; });
  const lcd = sharedGeometry('comms:base-lcd', () => boxesGeometry([[0.12, 0.035, 0.003, -0.05, 0.08, 0.114]]));
  const ant = sharedGeometry('comms:base-ant', () => { const c = new THREE.CylinderGeometry(0.004, 0.006, 0.42, 6); c.translate(-0.13, 0.33, -0.07); return c; });
  const mic = sharedGeometry('comms:base-mic', () => boxesGeometry([[0.05, 0.08, 0.03, 0.2, 0.04, 0.05]]));
  g.add(
    new THREE.Mesh(body, mat('base-body', { color: 0x2d3036, roughness: 0.55, metalness: 0.25 })),
    new THREE.Mesh(face, mat('walkie-grille', { color: 0x0e0f11, roughness: 0.9 })),
    new THREE.Mesh(dial, mat('walkie-knob', { color: 0x3a3d44, roughness: 0.4, metalness: 0.3 })),
    new THREE.Mesh(lcd, mat('base-lcd', { color: 0x2a1b00, emissive: 0xffa630, emissiveIntensity: 0.8, roughness: 0.3 })),
    new THREE.Mesh(ant, mat('walkie-ant', { color: 0x111111, roughness: 0.5 })),
    new THREE.Mesh(mic, mat('walkie-body', { color: 0x23262b, roughness: 0.6, metalness: 0.1 })),
  );
  for (const m of g.children) m.castShadow = true;
  return g;
}

function smartphone() {
  const g = new THREE.Group();
  const body = sharedGeometry('comms:phone-body', () => { const b = new THREE.BoxGeometry(0.075, 0.009, 0.155); b.translate(0, 0.0045, 0); return b; });
  const screen = sharedGeometry('comms:phone-screen', () => { const p = new THREE.PlaneGeometry(0.068, 0.145); p.rotateX(-Math.PI / 2); p.translate(0, 0.0092, 0); return p; });
  g.add(
    new THREE.Mesh(body, mat('phone-body', { color: 0x15161a, roughness: 0.35, metalness: 0.6 })),
    new THREE.Mesh(screen, mat('phone-screen', { color: 0x050a14, emissive: 0x2a4f8f, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.2 })),
  );
  g.children[0].castShadow = true;
  return g;
}

export function registerCommsPrimitives() {
  const C = 'Comunicação';
  registerPrimitive('comms:radio', { label: 'Rádio comunicador (walkie-talkie)', category: C, icon: '📻', collider: 'none', surface: 'metal', build: () => walkie() });
  registerPrimitive('comms:radio-base', { label: 'Rádio de base (mesa)', category: C, icon: '📡', collider: 'box', surface: 'metal', build: () => baseRadio() });
  registerPrimitive('comms:phone', { label: 'Celular', category: C, icon: '📱', collider: 'none', surface: 'metal', build: () => smartphone() });
}

export const isRadioProp = e => e?.kind === 'prop' && (e.primitive === 'comms:radio' || e.primitive === 'comms:radio-base' || e.comms?.type === 'radio');
export const isPhoneProp = e => e?.kind === 'prop' && (e.primitive === 'comms:phone' || e.comms?.type === 'phone');
