// Temas visuais dos dados: resina, metal, núcleo mágico brilhante, neon e temas numéricos.
import * as THREE from 'three';
import { createAtlasTexture } from './diceMesh.js';

/**
 * type: 'standard' | 'resin' | 'metal' | 'magic' | 'neon' | 'glyph' | 'glossy'
 * bg/fg: cores de fundo e número no atlas; glow: cor emissiva dos números; core: núcleo interno.
 */
export const DICE_THEMES = {
  classic:          { label: 'Clássico',          type: 'standard', bg: '#f3efe6', fg: '#141414', roughness: 0.35 },
  'resin-ruby':     { label: 'Resina Rubi',       type: 'resin', bg: '#a3111f', fg: '#ffe6b8', tint: '#ff3048' },
  'resin-sapphire': { label: 'Resina Safira',     type: 'resin', bg: '#163f9e', fg: '#e8f0ff', tint: '#3d7bff' },
  'resin-emerald':  { label: 'Resina Esmeralda',  type: 'resin', bg: '#0f7a45', fg: '#f2ffe0', tint: '#2fe08a' },
  'metal-gold':     { label: 'Metal Dourado',     type: 'metal', bg: '#d8aa45', fg: '#3b2706', roughness: 0.22 },
  'metal-iron':     { label: 'Metal Pesado',      type: 'metal', bg: '#8d9096', fg: '#141414', roughness: 0.38 },
  'magic-arcane':   { label: 'Núcleo Arcano',     type: 'magic', bg: '#2a1d5c', fg: '#e3d6ff', glow: '#9b6bff', core: '#b98cff' },
  'magic-blood':    { label: 'Núcleo de Sangue',  type: 'magic', bg: '#3a070c', fg: '#ffd0d0', glow: '#ff2a2a', core: '#ff3b3b' },
  bone:             { label: 'Osso',              type: 'standard', bg: '#e6d9bb', fg: '#4a3320', roughness: 0.75, font: 'Georgia, "Times New Roman", serif' },
  neon:             { label: 'Neon',              type: 'neon', bg: '#0b0b16', fg: '#39ff14', glow: '#39ff14' },
  paranormal:       { label: 'Paranormal',        type: 'glyph', bg: '#0e0a0b', fg: '#c1121f', glow: '#ff1f2e', font: 'Georgia, "Times New Roman", serif', fontWeight: 'bold italic' },
  obsidian:         { label: 'Obsidiana',         type: 'glossy', bg: '#0b0a0e', fg: '#cbb8ff', outline: '#000000' },
};

export const DEFAULT_THEME = 'classic';

const matCache = new Map();

function resolveTheme(theme) {
  if (theme && typeof theme === 'object') return { key: 'custom:' + JSON.stringify(theme), t: { type: 'standard', bg: '#ffffff', fg: '#000000', ...theme } };
  const id = DICE_THEMES[theme] ? theme : DEFAULT_THEME;
  return { key: id, t: DICE_THEMES[id] };
}

/**
 * Material (compartilhado/cacheado) para um tema + tipo de dado.
 * @param {string|object} theme id de DICE_THEMES ou objeto de tema customizado
 * @param {string} kind 'd4'|'d6'|'d8'|'d10'|'d10t'|'d10u'|'d12'|'d20'
 * @returns {{ material: THREE.Material, core: { color: string, scale: number } (scale × raio inscrito) | null }}
 */
export function getDieMaterial(theme, kind) {
  const { key, t } = resolveTheme(theme);
  const cacheKey = key + '|' + kind;
  if (matCache.has(cacheKey)) return matCache.get(cacheKey);

  const style = { bg: t.bg, fg: t.fg, outline: t.outline, font: t.font, fontWeight: t.fontWeight, mode: 'color' };
  const map = createAtlasTexture(kind, style);
  const glowMap = t.glow ? createAtlasTexture(kind, { ...style, mode: 'mask' }) : null;
  let material;
  let core = null;

  switch (t.type) {
    case 'resin':
      material = new THREE.MeshPhysicalMaterial({
        map, roughness: 0.12, metalness: 0,
        transmission: 0.35, thickness: 1.2, ior: 1.5,
        attenuationColor: new THREE.Color(t.tint || t.bg), attenuationDistance: 1.8,
        clearcoat: 1, clearcoatRoughness: 0.05,
      });
      break;
    case 'metal':
      material = new THREE.MeshStandardMaterial({ map, metalness: 1, roughness: t.roughness ?? 0.25, envMapIntensity: 1.2 });
      break;
    case 'magic':
      material = new THREE.MeshPhysicalMaterial({
        map, emissiveMap: glowMap, emissive: new THREE.Color(t.glow), emissiveIntensity: 1.6,
        roughness: 0.08, transmission: 0.7, thickness: 1, ior: 1.4,
        attenuationColor: new THREE.Color(t.glow), attenuationDistance: 2.5,
        clearcoat: 1, clearcoatRoughness: 0.03,
      });
      core = { color: t.core || t.glow, scale: 0.7 }; // fração do raio inscrito
      break;
    case 'neon':
      material = new THREE.MeshStandardMaterial({ map, emissiveMap: glowMap, emissive: new THREE.Color(t.glow), emissiveIntensity: 2.4, roughness: 0.4 });
      break;
    case 'glyph':
      material = new THREE.MeshStandardMaterial({ map, emissiveMap: glowMap, emissive: new THREE.Color(t.glow), emissiveIntensity: 0.9, roughness: 0.55 });
      break;
    case 'glossy':
      material = new THREE.MeshPhysicalMaterial({ map, roughness: 0.06, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02 });
      break;
    default:
      material = new THREE.MeshStandardMaterial({ map, roughness: t.roughness ?? 0.4, metalness: 0 });
  }
  material.name = `dado:${key}:${kind}`;
  const entry = { material, core };
  matCache.set(cacheKey, entry);
  return entry;
}

/** Lista simples para menus de seleção: [{ id, label }] */
export function listDiceThemes() {
  return Object.entries(DICE_THEMES).map(([id, t]) => ({ id, label: t.label }));
}

/** Libera todos os materiais/texturas em cache. */
export function disposeDiceThemeCache() {
  for (const { material } of matCache.values()) {
    material.map?.dispose();
    material.emissiveMap?.dispose();
    material.dispose();
  }
  matCache.clear();
}
