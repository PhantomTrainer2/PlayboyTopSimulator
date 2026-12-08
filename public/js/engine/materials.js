// Presets de materiais PBR: padrão, vidro (IOR + dispersão cromática), piso polido, metal, emissivo.
import * as THREE from 'three';

export const MATERIAL_PRESETS = [
  { id: 'standard', label: 'Padrão (PBR)' },
  { id: 'glass', label: 'Vidro / refração' },
  { id: 'polished', label: 'Piso polido (reflexo)' },
  { id: 'metal', label: 'Metal' },
  { id: 'emissive', label: 'Emissivo (brilho)' },
  { id: 'unlit', label: 'Sem iluminação' },
  { id: 'invisible', label: 'Invisível (só colisão)' },
];

/** Cria material a partir de spec { preset, color, roughness, metalness, opacity, ior, dispersion, thickness, emissive, emissiveIntensity }. */
export function createMaterial(spec = {}, ctx = {}) {
  const preset = spec.preset || 'standard';
  const color = new THREE.Color(spec.color || '#8a8f99');
  let m;
  switch (preset) {
    case 'glass':
      m = new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0,
        roughness: spec.roughness ?? 0.05,
        transmission: 1,
        thickness: spec.thickness ?? 0.4,
        ior: spec.ior ?? 1.5,
        dispersion: spec.dispersion ?? 0.35,
        attenuationColor: color,
        attenuationDistance: 2,
        specularIntensity: 1,
        clearcoat: 0.2,
        transparent: (spec.opacity ?? 1) < 1,
        opacity: spec.opacity ?? 1,
        side: THREE.DoubleSide,
      });
      break;
    case 'polished':
      m = new THREE.MeshPhysicalMaterial({ color, roughness: spec.roughness ?? 0.08, metalness: spec.metalness ?? 0.05, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 });
      m.userData.reflective = true;
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color, roughness: spec.roughness ?? 0.25, metalness: 1, envMapIntensity: 1.2 });
      m.userData.reflective = true;
      break;
    case 'emissive':
      m = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(spec.emissive || spec.color || '#ffffff'), emissiveIntensity: spec.emissiveIntensity ?? 3, roughness: 0.6 });
      break;
    case 'unlit':
      m = new THREE.MeshBasicMaterial({ color });
      break;
    case 'invisible':
      m = new THREE.MeshBasicMaterial({ visible: false });
      break;
    default:
      m = new THREE.MeshStandardMaterial({ color, roughness: spec.roughness ?? 0.7, metalness: spec.metalness ?? 0 });
  }
  if (ctx.map && 'map' in m) m.map = ctx.map;
  if (spec.opacity !== undefined && spec.opacity < 1 && preset !== 'glass') {
    m.transparent = true;
    m.opacity = spec.opacity;
    m.depthWrite = false;
  }
  if (ctx.envMap && 'envMap' in m && m.userData.reflective) m.envMap = ctx.envMap;
  m.userData.preset = preset;
  return m;
}

/** Substitui os materiais de um modelo pelo preset (mantendo texturas base). */
export function applyMaterialOverride(root, spec, ctx = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const conv = mat => {
      const m = createMaterial({ ...spec, color: spec.color || (mat.color ? '#' + mat.color.getHexString() : undefined) }, { ...ctx, map: mat.map });
      if (mat.normalMap && 'normalMap' in m) m.normalMap = mat.normalMap;
      return m;
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

/** Material de vidro usado em janelas. */
export function windowGlassMaterial() {
  // V8 (U-B, 6.1): vidro das janelas com roughness 0,1 (o recuo é a metade da espessura da parede: ~0,15 m nas de tijolo/concreto)
  // vidro "barato": transparente com reflexo do ambiente. Sem `transmission` — vidro com transmissão
  // faz o three redesenhar a cena inteira num passe extra a cada quadro (e trocar o lado do material
  // 2× por janela), o que derrubava o FPS em mapas com muitas janelas.
  return new THREE.MeshStandardMaterial({
    color: 0xbcd6ea, roughness: 0.1, metalness: 0.1, envMapIntensity: 1.4,
    transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true,
  });
}
