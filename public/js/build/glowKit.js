// V8 (U-B, 6.1 camada 3) — emissivos dedicados (letreiros, neons, vitrais, telas, cruz do hospital, mostradores de relógio…).
// Material de cor por vértice SEM iluminação, com multiplicador HDR (color > 1): vira luz para o bloom que já existe no pipeline
// (UnrealBloom, limiar 2,4 sobre a luminância; HDR_KNEE 6 em postfx.js). Um material por intensidade, compartilhado (sem variantes novas).
// Intensidade: ~3 para tons claros (branco, creme, amarelo) já passa do limiar; saturados (vermelho, azul, verde) pedem 5–7.
//   GM(pai, chave, (add, k) => …, intensidade)  → malha fundida de cor por vértice, emissiva, sem sombra
//   glowTex(pai, plano, textura, intensidade)   → plano com textura de canvas emissiva (placas, telas)
import * as THREE from 'three';
import { M, mat, colored, plane } from './kit3d.js';

export const hdrMat = i => mat('ubhdr' + i, () => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(i, i, i) }));
export function GM(parent, key, fill, intensity = 3) {
  const m = M(parent, colored(key, fill), hdrMat(intensity));
  m.castShadow = false; m.receiveShadow = false;
  return m;
}
/** Plano w × h com textura de canvas sRGB emissiva (MeshBasic com multiplicador HDR). */
export function glowPlane(parent, w, h, tex, intensity = 2.6, x = 0, y = 0, z = 0) {
  const m = M(parent, plane(w, h), mat(`ubgp${tex.uuid}|${intensity}`, () => new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(intensity, intensity, intensity), transparent: false })), x, y, z);
  m.castShadow = false; m.receiveShadow = false;
  return m;
}
