// Armas: modelos prontos (espada, katana, pistola, fuzil, arco, granadas, molotov, dinamite, C4, bazuca…),
// definições salvas na biblioteca da mesa ('weapons'), malhas procedurais personalizáveis (cores, brilho
// lendário), imagens 2D ou modelos 3D importados, acoplamento visual no token (mão, costas, quadril, coldre),
// munição por calibre (inventário do pacote I) e sons (tiros/recargas sintetizados em destruction/gunsynth.js).
import * as THREE from 'three';
import * as VFXMod from './vfx.js';
import { ORDNANCE } from '../destruction/rules.js';
import { handAnchor } from './handAnchor.js';

// ---------------------------------------------------------------- tipos de dano
/** Mapeamento de reserva (o módulo de VFX exporta DAMAGE_TYPES quando disponível). */
const DAMAGE_FALLBACK = [
  { id: 'contundente', label: 'Contundente (concussão)', vfx: ['shockwave', 'dust-impact'], color: '#d9c7a0', sound: 'hit' },
  { id: 'cortante', label: 'Cortante', vfx: ['slash-arc', 'blood-burst'], color: '#ff3b3b', sound: 'hit' },
  { id: 'perfurante', label: 'Perfurante / balístico', vfx: ['pierce', 'blood-burst'], color: '#ff5555', sound: 'hit' },
  { id: 'fogo', label: 'Fogo', vfx: ['explosion', 'fire'], color: '#ff7a1a', sound: 'explosion' },
  { id: 'frio', label: 'Frio / gelo', vfx: ['frost'], color: '#8fd8ff', sound: 'glass' },
  { id: 'eletrico', label: 'Elétrico', vfx: ['lightning'], color: '#9fd0ff', sound: 'magic' },
  { id: 'acido', label: 'Ácido', vfx: ['acid', 'poison'], color: '#a6ff3d', sound: 'hit' },
  { id: 'veneno', label: 'Veneno', vfx: ['poison'], color: '#7dff5a', sound: 'hit' },
  { id: 'necrotico', label: 'Necrótico', vfx: ['necrotic', 'darkness'], color: '#7a2bff', sound: 'magic' },
  { id: 'radiante', label: 'Radiante / sagrado', vfx: ['radiant', 'sparkles'], color: '#fff2a0', sound: 'heal' },
  { id: 'psiquico', label: 'Psíquico', vfx: ['psychic', 'portal'], color: '#ff6bd6', sound: 'magic' },
  { id: 'forca', label: 'Força / arcano', vfx: ['force', 'ring'], color: '#a98bff', sound: 'magic' },
  { id: 'sangue', label: 'Sangue (Outro Lado)', vfx: ['blood-burst', 'blood'], color: '#b3121b', sound: 'hit' },
  { id: 'morte', label: 'Morte (Outro Lado)', vfx: ['necrotic', 'darkness'], color: '#2c2c2c', sound: 'magic' },
  { id: 'energia', label: 'Energia (Outro Lado)', vfx: ['lightning', 'sparkles'], color: '#b25cff', sound: 'magic' },
  { id: 'conhecimento', label: 'Conhecimento (Outro Lado)', vfx: ['radiant', 'sparkles'], color: '#e8c33a', sound: 'magic' },
  { id: 'medo', label: 'Medo (Outro Lado)', vfx: ['psychic', 'darkness'], color: '#f2f2f2', sound: 'magic' },
];

export function damageTypes() {
  const list = Array.isArray(VFXMod.DAMAGE_TYPES) && VFXMod.DAMAGE_TYPES.length ? VFXMod.DAMAGE_TYPES : DAMAGE_FALLBACK;
  return list;
}
export function getDamageType(id) {
  const list = damageTypes();
  return list.find(d => d.id === id) || DAMAGE_FALLBACK.find(d => d.id === id) || list[0];
}

// ---------------------------------------------------------------- modelos prontos
const BASE = {
  colors: { blade: '#c9ced6', handle: '#3a2a1c', guard: '#b08d3c', accent: '#2b2b30', glow: '#7c5cff' },
  glow: 0, scale: 1, offset: [0, 0, 0], rotation: [0, 0, 0],
};
const M = (o = {}) => ({ source: 'procedural', ...structuredClone(BASE), ...o, colors: { ...BASE.colors, ...(o.colors || {}) } });

export const TEMPLATES = {
  espada: { name: 'Espada longa', kind: 'melee', damage: '1d8', damageType: 'cortante', range: 1.9, arc: 110, durability: { max: 120, perHit: 1 }, attacks: ['slash', 'thrust', 'overhead'], mount: 'hip', model: M(), fx: { trail: '#e8f0ff', sound: 'sword' } },
  katana: { name: 'Katana', kind: 'melee', damage: '1d10', damageType: 'cortante', range: 2, arc: 120, durability: { max: 100, perHit: 1 }, attacks: ['slash', 'overhead'], mount: 'hip', model: M({ colors: { handle: '#1c1c22', guard: '#2e2e33', blade: '#e4e8ee' } }), fx: { trail: '#ffffff', sound: 'sword', ink: true } },
  // ---- Japão feudal (V5, 41): todas com o rastro de tinta sumi-e (fx.ink) — dá para desligar no editor do arsenal
  wakizashi: { name: 'Wakizashi', kind: 'melee', damage: '1d8', damageType: 'cortante', range: 1.6, arc: 110, durability: { max: 90, perHit: 1 }, attacks: ['slash', 'thrust'], mount: 'hip', model: M({ colors: { handle: '#1c1c22', guard: '#3a3236', blade: '#e4e8ee' } }), fx: { trail: '#ffffff', sound: 'sword', ink: true } },
  tanto: { name: 'Tantō', kind: 'melee', damage: '1d4', damageType: 'perfurante', range: 1.3, arc: 70, durability: { max: 80, perHit: 1 }, attacks: ['thrust', 'slash'], mount: 'hip', model: M({ colors: { handle: '#2a1c18', guard: '#3a3236', blade: '#e4e8ee' } }), fx: { trail: '#ffffff', sound: 'sword', ink: true } },
  ninjato: { name: 'Ninjatō', kind: 'melee', damage: '1d8', damageType: 'cortante', range: 1.8, arc: 110, durability: { max: 90, perHit: 1 }, attacks: ['slash', 'thrust'], mount: 'back', model: M({ colors: { handle: '#141416', guard: '#232326', blade: '#c9ced6' } }), fx: { trail: '#ffffff', sound: 'sword', ink: true } },
  nodachi: { name: 'Nodachi (ōdachi)', kind: 'melee', damage: '2d6', damageType: 'cortante', range: 2.4, arc: 140, durability: { max: 140, perHit: 1 }, attacks: ['overhead', 'slash'], mount: 'back', model: M({ colors: { handle: '#1c1c22', guard: '#2e2e33', blade: '#e4e8ee' } }), fx: { trail: '#ffffff', sound: 'heavy', ink: true } },
  naginata: { name: 'Naginata', kind: 'melee', damage: '1d10', damageType: 'cortante', range: 2.8, arc: 130, durability: { max: 120, perHit: 1 }, attacks: ['slash', 'overhead', 'thrust'], mount: 'back', model: M({ colors: { handle: '#3b1f14', guard: '#2e2e33', blade: '#e4e8ee', accent: '#b08d3c' } }), fx: { trail: '#ffffff', sound: 'whoosh', ink: true } },
  kusarigama: { name: 'Kusarigama', kind: 'melee', damage: '1d6', damageType: 'cortante', range: 2.2, arc: 120, durability: { max: 90, perHit: 1 }, attacks: ['slash'], mount: 'hip', model: M({ colors: { handle: '#5a3a20', guard: '#3a3d42', blade: '#d6dae0', accent: '#5d6168' } }), fx: { trail: '#ffffff', sound: 'whoosh', ink: true } },
  machado: { name: 'Machado', kind: 'melee', damage: '1d10', damageType: 'cortante', range: 1.8, arc: 90, durability: { max: 140, perHit: 1 }, attacks: ['overhead', 'slash'], mount: 'back', model: M({ colors: { blade: '#9aa0a8', handle: '#5a3a20' } }), fx: { trail: '#d0d4dc', sound: 'heavy' } },
  martelo: { name: 'Martelo de guerra', kind: 'melee', damage: '1d10', damageType: 'contundente', range: 1.8, arc: 80, durability: { max: 200, perHit: 1 }, attacks: ['overhead'], mount: 'back', model: M({ colors: { blade: '#7d828a', handle: '#4a3220' } }), fx: { trail: '#c0c0c0', sound: 'heavy' } },
  adaga: { name: 'Adaga', kind: 'melee', damage: '1d4', damageType: 'perfurante', range: 1.3, arc: 70, durability: { max: 80, perHit: 1 }, attacks: ['thrust', 'slash'], mount: 'hip', model: M({ scale: 0.75 }), fx: { trail: '#ffffff', sound: 'sword' } },
  motosserra: { name: 'Motosserra', kind: 'melee', damage: '2d6', damageType: 'cortante', range: 1.7, arc: 90, durability: { max: 90, perHit: 2 }, attacks: ['overhead', 'slash'], mount: 'hip', model: M({ colors: { blade: '#b8bcc4', handle: '#c4281c' } }), fx: { trail: '#ffb0a0', sound: 'sword' } }, // V7 (44): motosserra (finalizer 'chain')
  lanca: { name: 'Lança', kind: 'melee', damage: '1d8', damageType: 'perfurante', range: 2.7, arc: 40, durability: { max: 110, perHit: 1 }, attacks: ['thrust'], mount: 'back', model: M({ colors: { handle: '#6b4a2a' } }), fx: { trail: '#e0e0e0', sound: 'whoosh' } },
  montante: { name: 'Montante', kind: 'melee', damage: '2d6', damageType: 'cortante', range: 2.2, arc: 140, durability: { max: 160, perHit: 1 }, attacks: ['overhead', 'slash'], mount: 'back', model: M({ scale: 1.3 }), fx: { trail: '#f0f4ff', sound: 'heavy' } },
  facao: { name: 'Facão', kind: 'melee', damage: '1d6', damageType: 'cortante', range: 1.5, arc: 100, durability: { max: 90, perHit: 1 }, attacks: ['slash'], mount: 'hip', model: M({ colors: { handle: '#202020' } }), fx: { trail: '#ffffff', sound: 'sword' } },
  pistola: { name: 'Pistola', kind: 'firearm', damage: '2d6', damageType: 'perfurante', range: 40, fireRate: 4, automatic: false, spread: 1.4, pellets: 1, magazine: { size: 15, ammoItem: 'Pente de pistola', caliber: '9mm', mag: true }, reloadTime: 1.4, mount: 'holster', crosshair: 'dot', model: M({ colors: { blade: '#2a2c30', handle: '#1a1a1c', accent: '#555a61' } }), fx: { muzzle: '#ffcf6a', tracer: '#ffe2a0', impact: 'bullet-impact', sound: 'pistol' } },
  revolver: { name: 'Revólver', kind: 'firearm', damage: '2d8', damageType: 'perfurante', range: 45, fireRate: 2, automatic: false, spread: 1.2, pellets: 1, magazine: { size: 6, ammoItem: 'Balas de revólver', caliber: '.38' }, reloadTime: 2.4, mount: 'holster', crosshair: 'dot', model: M({ colors: { blade: '#8a8f97', handle: '#5a3a22', accent: '#3a3d42' } }), fx: { muzzle: '#ffc45a', tracer: '#ffd890', impact: 'bullet-impact', sound: 'revolver' } },
  fuzil: { name: 'Fuzil de assalto', kind: 'firearm', damage: '2d10', damageType: 'perfurante', range: 80, fireRate: 9, automatic: true, spread: 2.2, pellets: 1, magazine: { size: 30, ammoItem: 'Pente de fuzil', caliber: '5.56', mag: true }, reloadTime: 2.1, mount: 'back', crosshair: 'cross', model: M({ colors: { blade: '#2b2e33', handle: '#3a3f2a', accent: '#1d1f22' } }), fx: { muzzle: '#ffcf6a', tracer: '#ffe9b0', impact: 'bullet-impact', sound: 'rifle' } },
  escopeta: { name: 'Escopeta', kind: 'firearm', damage: '4d6', damageType: 'perfurante', range: 16, fireRate: 1.2, automatic: false, spread: 9, pellets: 8, magazine: { size: 6, ammoItem: 'Cartuchos de escopeta', caliber: '12ga' }, reloadTime: 2.6, mount: 'back', crosshair: 'shotgun', model: M({ colors: { blade: '#26282c', handle: '#6a4325' } }), fx: { muzzle: '#ffb24a', tracer: '#ffd27a', impact: 'bullet-impact', sound: 'shotgun' } },
  submetralhadora: { name: 'Submetralhadora', kind: 'firearm', damage: '2d6', damageType: 'perfurante', range: 35, fireRate: 13, automatic: true, spread: 4, pellets: 1, magazine: { size: 30, ammoItem: 'Pente de SMG', caliber: '9mm', mag: true }, reloadTime: 1.7, mount: 'back', crosshair: 'cross', model: M({ colors: { blade: '#24262a', handle: '#1b1c1f' } }), fx: { muzzle: '#ffd27a', tracer: '#ffe7b0', impact: 'bullet-impact', sound: 'smg' } },
  sniper: { name: 'Rifle de precisão', kind: 'firearm', damage: '2d12', damageType: 'perfurante', range: 160, fireRate: 0.8, automatic: false, spread: 0.15, pellets: 1, magazine: { size: 5, ammoItem: 'Pente de precisão', caliber: '7.62', mag: true }, reloadTime: 2.8, mount: 'back', crosshair: 'circle', zoom: 1, model: M({ colors: { blade: '#2c3027', handle: '#3d4231' } }), fx: { muzzle: '#ffcf6a', tracer: '#fff2c4', impact: 'bullet-impact', sound: 'sniper' } },
  arco: { name: 'Arco', kind: 'bow', damage: '1d8', damageType: 'perfurante', range: 45, fireRate: 1.1, automatic: false, spread: 1, pellets: 1, magazine: { size: 1, ammoItem: 'Flechas', caliber: 'flecha' }, reloadTime: 0.6, mount: 'back', crosshair: 'bow', model: M({ colors: { handle: '#6b4425', blade: '#e8e8e8' } }), fx: { tracer: '#d8c8a0', impact: 'pierce', sound: 'bow' } },
  besta: { name: 'Besta', kind: 'bow', damage: '1d10', damageType: 'perfurante', range: 55, fireRate: 0.7, automatic: false, spread: 0.6, pellets: 1, magazine: { size: 1, ammoItem: 'Virotes', caliber: 'virote' }, reloadTime: 1.8, mount: 'back', crosshair: 'bow', model: M({ colors: { handle: '#5a3a20', blade: '#7a7f86' } }), fx: { tracer: '#d0c090', impact: 'pierce', sound: 'crossbow' } },
  cajado: { name: 'Cajado arcano', kind: 'magic', damage: '2d6', damageType: 'fogo', range: 30, fireRate: 1.4, automatic: false, spread: 0.8, pellets: 1, magazine: null, mount: 'back', crosshair: 'circle', model: M({ glow: 1.6, colors: { handle: '#4a3020', glow: '#ff8a3d', accent: '#c9a03a' } }), fx: { muzzle: '#ff8a3d', tracer: '#ff8a3d', impact: 'explosion', sound: 'magic' } },
  // ---- explosivos (pedido 55): arremessáveis com arco e prévia de trajetória; lançadores disparam foguetes
  granada: { name: 'Granada de fragmentação', kind: 'throwable', damage: `${ORDNANCE.granada.power}`, damageType: 'explosao', range: 32, fireRate: 0.8, automatic: false, spread: 0, pellets: 1, magazine: { size: 1, ammoItem: 'Granada', grenade: 'frag' }, reloadTime: 0.8, mount: 'hip', crosshair: 'throw', blast: { ...ORDNANCE.granada }, model: M({ colors: { blade: '#4b5634', handle: '#2a2f20', accent: '#a8a8a8', guard: '#c9b04a' } }), fx: { sound: 'throw' } },
  molotov: { name: 'Coquetel molotov', kind: 'throwable', damage: `${ORDNANCE.molotov.power}`, damageType: 'fogo', range: 26, fireRate: 0.8, automatic: false, spread: 0, pellets: 1, magazine: { size: 1, ammoItem: 'Coquetel molotov', grenade: 'fire' }, reloadTime: 1, mount: 'hip', crosshair: 'throw', blast: { ...ORDNANCE.molotov }, model: M({ colors: { blade: '#3f6b2c', handle: '#d8c79a', accent: '#ff8a2a' } }), fx: { sound: 'throw' } },
  dinamite: { name: 'Dinamite', kind: 'throwable', damage: `${ORDNANCE.dinamite.power}`, damageType: 'explosao', range: 28, fireRate: 0.6, automatic: false, spread: 0, pellets: 1, magazine: { size: 1, ammoItem: 'Dinamite', grenade: 'dynamite' }, reloadTime: 1, mount: 'hip', crosshair: 'throw', blast: { ...ORDNANCE.dinamite }, model: M({ colors: { blade: '#b3241c', handle: '#e8d9b0', accent: '#222222' } }), fx: { sound: 'throw' } },
  c4: { name: 'Explosivo plástico (C4)', kind: 'throwable', damage: `${ORDNANCE.c4.power}`, damageType: 'explosao', range: 14, fireRate: 1, automatic: false, spread: 0, pellets: 1, magazine: { size: 1, ammoItem: 'Carga de C4', grenade: 'c4' }, reloadTime: 1.2, mount: 'hip', crosshair: 'throw', blast: { ...ORDNANCE.c4 }, model: M({ colors: { blade: '#d8cfae', handle: '#2a2c30', accent: '#d22' } }), fx: { sound: 'throw' } },
  fumaca: { name: 'Granada de fumaça', kind: 'throwable', damage: '0', damageType: 'contundente', range: 32, fireRate: 0.8, automatic: false, spread: 0, pellets: 1, magazine: { size: 1, ammoItem: 'Granada de fumaça', grenade: 'smoke' }, reloadTime: 0.8, mount: 'hip', crosshair: 'throw', blast: { ...ORDNANCE.fumaca }, model: M({ colors: { blade: '#5d6670', handle: '#30353a', accent: '#cfd6dc' } }), fx: { sound: 'throw' } },
  bazuca: { name: 'Bazuca', kind: 'launcher', damage: `${ORDNANCE.bazuca.power}`, damageType: 'explosao', range: 150, fireRate: 0.4, automatic: false, spread: 0.6, pellets: 1, magazine: { size: 1, ammoItem: 'Foguete', caliber: 'foguete' }, reloadTime: 3.2, mount: 'back', crosshair: 'circle', zoom: 1, blast: { ...ORDNANCE.bazuca }, model: M({ colors: { blade: '#4a5238', handle: '#2a2d22', accent: '#9c9c90' } }), fx: { muzzle: '#ffb24a', tracer: '#ffd27a', sound: 'launcher' } },
  lancafoguetes: { name: 'Lança-foguetes múltiplo', kind: 'launcher', damage: `${ORDNANCE.lancafoguetes.power}`, damageType: 'explosao', range: 120, fireRate: 1.6, automatic: false, spread: 1.8, pellets: 1, magazine: { size: 4, ammoItem: 'Foguete', caliber: 'foguete' }, reloadTime: 4.2, mount: 'back', crosshair: 'circle', blast: { ...ORDNANCE.lancafoguetes }, model: M({ colors: { blade: '#3a3f44', handle: '#1d2024', accent: '#b8b8b0' } }), fx: { muzzle: '#ffb24a', tracer: '#ffd27a', sound: 'launcher' } },
  // ---- guerra genérica (item 45): energia em ciano, sem luz nova (só o emissivo do modelo e o traço de partículas)
  fuzil_plasma: { name: 'Fuzil de plasma', kind: 'firearm', damage: '2d8', damageType: 'eletrico', range: 90, fireRate: 7, automatic: true, spread: 1.6, pellets: 1, magazine: { size: 40, ammoItem: 'Célula de energia', caliber: 'plasma', mag: true }, reloadTime: 2.4, mount: 'back', crosshair: 'cross', model: M({ glow: 1, colors: { blade: '#3a4046', handle: '#2a2f36', accent: '#1d2024', glow: '#5fe0ff' } }), fx: { muzzle: '#7fe9ff', tracer: '#5fe0ff', impact: 'bullet-impact', sound: 'rifle' } },
  espada_energia: { name: 'Espada de energia', kind: 'melee', damage: '1d10', damageType: 'eletrico', range: 2, arc: 110, durability: { max: 150, perHit: 1 }, attacks: ['slash', 'thrust', 'overhead'], mount: 'hip', model: M({ glow: 1.2, colors: { handle: '#2a2f36', guard: '#3a4046', blade: '#d8f6ff', glow: '#5fe0ff' } }), fx: { trail: '#7fe9ff', sound: 'sword' } },
  lanca_granadas: { name: 'Lança-granadas', kind: 'launcher', damage: `${ORDNANCE.lanca_granadas.power}`, damageType: 'explosao', range: 110, fireRate: 0.9, automatic: false, spread: 1.2, pellets: 1, magazine: { size: 6, ammoItem: 'Granada de 40 mm', caliber: '40mm' }, reloadTime: 3, mount: 'back', crosshair: 'circle', zoom: 1, blast: { ...ORDNANCE.lanca_granadas }, model: M({ colors: { blade: '#4a5238', handle: '#2a2d22', accent: '#a8a8a8' } }), fx: { muzzle: '#ffd27a', tracer: '#ffe7a0', sound: 'launcher' } },
  // V8 W2 (H): armas genéricas de guerra (sem nome de franquia): projétil explosivo, plasma pesado, chamas, longo alcance e lança de energia
  fuzil_projeteis: { name: 'Fuzil de projéteis explosivos', kind: 'firearm', damage: '2d10', damageType: 'perfurante', range: 95, fireRate: 3, automatic: false, spread: 1.1, pellets: 1, magazine: { size: 8, ammoItem: 'Projétil explosivo', caliber: '12.7', mag: true }, reloadTime: 2.8, mount: 'back', crosshair: 'cross', model: M({ colors: { blade: '#3b3f44', handle: '#24272b', accent: '#15171a' } }), fx: { muzzle: '#ffcf6a', tracer: '#ffe9b0', impact: 'bullet-impact' } },
  plasma_pesado: { name: 'Canhão de plasma pesado', kind: 'launcher', damage: `${ORDNANCE.plasma_pesado.power}`, damageType: 'explosao', range: 120, fireRate: 0.7, automatic: false, spread: 1, pellets: 1, magazine: { size: 6, ammoItem: 'Célula de plasma pesada', caliber: 'plasma' }, reloadTime: 3.4, mount: 'back', crosshair: 'circle', zoom: 1, blast: { ...ORDNANCE.plasma_pesado }, model: M({ glow: 1, colors: { blade: '#3a4046', handle: '#2a2f36', accent: '#1d2024', glow: '#5fe0ff' } }), fx: { muzzle: '#7fe9ff', tracer: '#bff4ff' } },
  lanca_chamas: { name: 'Lança-chamas', kind: 'launcher', damage: `${ORDNANCE.lanca_chamas.power}`, damageType: 'fogo', range: 22, fireRate: 6, automatic: true, spread: 3, pellets: 1, magazine: { size: 50, ammoItem: 'Tanque de combustível', caliber: 'combustivel' }, reloadTime: 4, mount: 'back', crosshair: 'circle', zoom: 0, blast: { ...ORDNANCE.lanca_chamas }, model: M({ colors: { blade: '#4a4f3a', handle: '#2a2d22', accent: '#8a7a3a' } }), fx: { muzzle: '#ffb040', tracer: '#ffcf7a' } },
  rifle_longo: { name: 'Rifle de longo alcance', kind: 'firearm', damage: '2d12', damageType: 'perfurante', range: 170, fireRate: 0.9, automatic: false, spread: 0.2, pellets: 1, magazine: { size: 5, ammoItem: 'Pente de longo alcance', caliber: '8.6', mag: true }, reloadTime: 2.9, mount: 'back', crosshair: 'circle', zoom: 1, model: M({ colors: { blade: '#2c3027', handle: '#3d4231' } }), fx: { muzzle: '#ffcf6a', tracer: '#fff2c4' } },
  lanca_energia: { name: 'Lança de energia', kind: 'melee', damage: '1d12', damageType: 'eletrico', range: 3, arc: 50, durability: { max: 130, perHit: 1 }, attacks: ['thrust'], mount: 'back', model: M({ glow: 1.2, colors: { handle: '#2a2f36', guard: '#3a4046', blade: '#d8f6ff', glow: '#5fe0ff' } }), fx: { trail: '#7fe9ff', sound: 'sword' } },
  varinha: { name: 'Varinha', kind: 'magic', damage: '1d10', damageType: 'forca', range: 25, fireRate: 2, automatic: false, spread: 0.6, pellets: 1, magazine: null, mount: 'hip', crosshair: 'dot', model: M({ glow: 1.2, scale: 0.8, colors: { handle: '#2a1a12', glow: '#a98bff' } }), fx: { muzzle: '#a98bff', tracer: '#c4b0ff', impact: 'force', sound: 'magic' } },
};

/** V5 (41): bases e nomes de armas japonesas (rastro de tinta sumi-e nos golpes). */
export const JP_BASES = new Set(['katana', 'wakizashi', 'tanto', 'ninjato', 'nodachi', 'naginata', 'kusarigama']);
const JP_NAME = /katana|wakizashi|tant[oō]|ninjat[oō]|n[oō]dachi|[oō]dachi|naginata|kusarigama|kama\b|yari|tachi|uchigatana|kodachi|bisento|nagamaki|jitte|tessen/i;
/** Cor da tinta do rastro desta arma ('#rrggbb') ou null (sem tinta). fx.ink = false desliga; nome japonês liga. */
export function inkOf(def) {
  if (!def || def.kind !== 'melee') return null;
  const fx = def.fx || {};
  if (fx.ink === false) return null;
  if (fx.ink || JP_BASES.has(def.base) || JP_NAME.test(def.name || '')) return fx.inkColor || '#0b0a0c';
  return null;
}

export const KIND_LABELS = { melee: 'Corpo a corpo', firearm: 'Arma de fogo', bow: 'Arco / besta', magic: 'Mágica', throwable: 'Arremessável / explosivo', launcher: 'Lança-foguetes' };
/** Calibres conhecidos (itens de munição do inventário). */
export const CALIBERS = ['9mm', '.45', '.38', '5.56', '7.62', '12ga', '.22', 'flecha', 'virote', 'foguete'];

const TPL_PREFIX = 'tpl:';
export function templateList() {
  return Object.entries(TEMPLATES).map(([id, t]) => ({ ...structuredClone(t), id: TPL_PREFIX + id, base: id, builtin: true }));
}

/** Completa uma definição com os padrões do modelo base. */
export function normalizeWeapon(def) {
  if (!def) return null;
  const base = TEMPLATES[def.base] || TEMPLATES.espada;
  const out = { ...structuredClone(base), ...def };
  out.model = { ...structuredClone(base.model), ...(def.model || {}) };
  out.model.colors = { ...base.model.colors, ...(def.model?.colors || {}) };
  out.fx = { ...(base.fx || {}), ...(def.fx || {}) };
  if (base.magazine || def.magazine) out.magazine = def.magazine === null ? null : { ...(base.magazine || {}), ...(def.magazine || {}) };
  if (base.durability || def.durability) out.durability = { ...(base.durability || {}), ...(def.durability || {}) };
  if (base.blast || def.blast) out.blast = { ...(base.blast || {}), ...(def.blast || {}) };
  out.kind = def.kind || base.kind;
  return out;
}

/** Todas as armas visíveis para este usuário (biblioteca + modelos para o mestre). */
export function weaponList(app) {
  const lib = Object.values(app.store.library('weapons')).map(normalizeWeapon);
  const gm = app.store.isGM;
  const own = lib.filter(w => gm || w.allowPlayers);
  return gm ? [...own, ...templateList().map(normalizeWeapon)] : own;
}

export function resolveWeapon(app, id) {
  if (!id) return null;
  if (id.startsWith(TPL_PREFIX)) {
    const t = TEMPLATES[id.slice(TPL_PREFIX.length)];
    return t ? normalizeWeapon({ ...structuredClone(t), id, base: id.slice(TPL_PREFIX.length), builtin: true }) : null;
  }
  const lib = app.store.library('weapons')[id];
  return lib ? normalizeWeapon(lib) : null;
}

/** Estado inicial de `token.equipped` para uma arma. */
export function equipState(def, { reserve = null } = {}) {
  // com o inventário (pacote I) a munição de reserva vem dos itens que o mestre deu (caixas, pentes, granadas)
  const inv = typeof window !== 'undefined' && !!window.vtt?.inventory;
  return {
    weaponId: def.id,
    // explosivo de arremesso: com inventário, a "munição" é o próprio item (pega o 1º ao equipar)
    ammo: def.magazine ? (inv && def.kind === 'throwable' ? 0 : def.magazine.size) : null,
    reserve: def.magazine ? (reserve ?? (inv ? 0 : 2)) : null,
    durability: def.durability ? def.durability.max : null,
    mount: def.mount || 'hip',
    drawn: true,
  };
}

// ---------------------------------------------------------------- malhas procedurais
const _mats = new Map();
function mat(color, { metal = 0, rough = 0.5, emissive = null, glow = 0 } = {}) {
  const key = [color, metal, rough, emissive, glow].join('|');
  if (_mats.has(key)) return _mats.get(key);
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), metalness: metal, roughness: rough });
  if (emissive && glow > 0) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = glow * 2.5; m.toneMapped = true; }
  _mats.set(key, m);
  return m;
}

/** Extrusão de contorno 2D (x = largura, y = comprimento) → comprimento em +Z, espessura em Y. */
function extrude(points, thickness, bevel = 0.004) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -thickness / 2);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}
function box(w, h, d, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; }
function cyl(r1, r2, len, m, seg = 12) { const g = new THREE.CylinderGeometry(r2, r1, len, seg); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2); return new THREE.Mesh(g, m); }

function bladeMesh(len, width, curve, colors, glow, tipSharp = 0.12) {
  const pts = [];
  const n = 10;
  for (let i = 0; i <= n; i++) { const t = i / n; const y = t * len; const w = width * (1 - Math.pow(t, 6) * 0.2); pts.push([w / 2 + curve * t * t * len, y]); }
  pts.push([curve * len, len + tipSharp]);
  for (let i = n; i >= 0; i--) { const t = i / n; const y = t * len; const w = width * (1 - Math.pow(t, 6) * 0.2); pts.push([-w / 2 + curve * t * t * len, y]); }
  const g = extrude(pts, 0.012, 0.003);
  return new THREE.Mesh(g, mat(colors.blade, { metal: 1, rough: 0.25, emissive: colors.glow, glow }));
}

function gripParts(group, colors, gripLen = 0.2, guardW = 0.22, pommel = true) {
  const handle = mat(colors.handle, { rough: 0.8 });
  const guard = mat(colors.guard, { metal: 1, rough: 0.35 });
  const g = cyl(0.018, 0.018, gripLen, handle, 10); g.position.z = -gripLen; group.add(g);
  group.add(box(guardW, 0.03, 0.035, guard, 0, 0, 0));
  if (pommel) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), guard); p.position.z = -gripLen - 0.02; group.add(p); }
}

/** Lâmina japonesa: curva, habaki dourado, tsuba redonda, cabo com amarração (ito) e kashira. Origem = tsuba. */
function jpBlade(c, glow, len, width, curve, gripLen, tsubaR, tipSharp = 0.08) {
  const g = new THREE.Group();
  g.add(bladeMesh(len, width, curve, c, glow, tipSharp));
  const wrap = mat(c.handle, { rough: 0.85 }), fit = mat(c.guard, { metal: 1, rough: 0.4 });
  const hd = cyl(0.017, 0.016, gripLen, wrap, 10); hd.position.z = -gripLen; g.add(hd);
  const n = Math.max(2, Math.round(gripLen / 0.06));
  for (let i = 1; i < n; i++) { const r = cyl(0.0185, 0.0185, 0.008, fit, 8); r.position.z = -gripLen * i / n; g.add(r); }
  const ts = new THREE.Mesh(new THREE.CylinderGeometry(tsubaR, tsubaR, 0.01, 16), fit); ts.rotation.x = Math.PI / 2; g.add(ts);
  g.add(box(width * 0.95, 0.017, 0.03, mat('#b08d3c', { metal: 1, rough: 0.3 }), 0, 0, 0.018));
  const k = cyl(0.019, 0.019, 0.018, fit, 10); k.position.z = -gripLen - 0.018; g.add(k);
  g.userData.bladeBase = new THREE.Vector3(0, 0, 0.04);
  return g;
}

const BUILDERS = {
  espada(c, glow) { const g = new THREE.Group(); const b = bladeMesh(0.85, 0.06, 0, c, glow); g.add(b); gripParts(g, c, 0.2, 0.22); g.userData.tip = new THREE.Vector3(0, 0, 0.95); return g; },
  katana(c, glow) { const g = new THREE.Group(); g.add(bladeMesh(0.78, 0.035, -0.06, c, glow, 0.08)); gripParts(g, c, 0.28, 0.07, false); const ts = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16), mat(c.guard, { metal: 1, rough: 0.4 })); ts.rotation.x = Math.PI / 2; g.add(ts); g.userData.tip = new THREE.Vector3(-0.05, 0, 0.86); return g; },
  // V5 (41): armas japonesas — userData.bladeBase = onde a lâmina começa (o rastro de tinta sai dali até a ponta)
  wakizashi(c, glow) { const g = jpBlade(c, glow, 0.52, 0.032, -0.04, 0.2, 0.038); g.userData.tip = new THREE.Vector3(-0.025, 0, 0.58); return g; },
  tanto(c, glow) { const g = jpBlade(c, glow, 0.26, 0.03, -0.012, 0.13, 0.03, 0.05); g.userData.tip = new THREE.Vector3(-0.005, 0, 0.31); return g; },
  ninjato(c, glow) {
    const g = new THREE.Group(); g.add(bladeMesh(0.6, 0.038, 0, c, glow, 0.07)); gripParts(g, c, 0.26, 0.02, false);
    g.add(box(0.085, 0.012, 0.085, mat(c.guard, { metal: 1, rough: 0.45 }), 0, 0, 0)); // tsuba quadrada
    g.userData.tip = new THREE.Vector3(0, 0, 0.67); g.userData.bladeBase = new THREE.Vector3(0, 0, 0.05); return g;
  },
  nodachi(c, glow) { const g = jpBlade(c, glow, 1.05, 0.04, -0.075, 0.42, 0.05, 0.09); g.userData.tip = new THREE.Vector3(-0.075, 0, 1.14); return g; },
  naginata(c, glow) {
    const g = new THREE.Group();
    const shaft = cyl(0.019, 0.017, 1.55, mat(c.handle, { rough: 0.55 }), 10); shaft.position.z = -1.0; g.add(shaft);
    const fit = cyl(0.024, 0.024, 0.12, mat(c.accent, { metal: 1, rough: 0.35 }), 10); fit.position.z = 0.43; g.add(fit);
    const ts = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 16), mat(c.guard, { metal: 1, rough: 0.4 })); ts.rotation.x = Math.PI / 2; ts.position.z = 0.56; g.add(ts);
    const bl = bladeMesh(0.55, 0.05, -0.12, c, glow, 0.07); bl.position.z = 0.56; g.add(bl);
    for (const z of [-0.95, -0.55]) { const r = cyl(0.021, 0.021, 0.03, mat(c.accent, { metal: 1, rough: 0.35 }), 10); r.position.z = z; g.add(r); }
    g.userData.tip = new THREE.Vector3(-0.12, 0, 1.17); g.userData.bladeBase = new THREE.Vector3(0, 0, 0.6); return g;
  },
  kusarigama(c, glow) {
    const g = new THREE.Group();
    const handle = cyl(0.018, 0.02, 0.46, mat(c.handle, { rough: 0.7 }), 10); handle.position.z = -0.24; g.add(handle);
    // lâmina da foice, perpendicular ao cabo (gume para dentro)
    const pts = [[0, -0.02], [0.05, -0.022], [0.17, -0.005], [0.27, 0.04], [0.31, 0.075], [0.24, 0.05], [0.12, 0.025], [0, 0.02]];
    const blade = new THREE.Mesh(extrude(pts.map(([x, y]) => [y, x]), 0.008, 0.002), mat(c.blade, { metal: 1, rough: 0.3, emissive: c.glow, glow }));
    blade.rotation.y = -Math.PI / 2; blade.position.set(0, 0, 0.2); g.add(blade);
    const cap = cyl(0.024, 0.024, 0.05, mat(c.guard, { metal: 1, rough: 0.4 }), 10); cap.position.z = 0.18; g.add(cap);
    // corrente pendurada no pomo com o peso (fundo)
    const link = new THREE.TorusGeometry(0.014, 0.0035, 4, 8), lm = mat(c.accent, { metal: 1, rough: 0.4 });
    for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(link, lm); l.position.set(0, -0.025 * i, -0.27 - 0.012 * i); l.rotation.set(Math.PI / 2, i % 2 ? Math.PI / 2 : 0, 0); g.add(l); }
    const wt = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), lm); wt.position.set(0, -0.2, -0.36); g.add(wt);
    g.userData.tip = new THREE.Vector3(-0.31, 0, 0.27); g.userData.bladeBase = new THREE.Vector3(-0.04, 0, 0.2); return g;
  },
  montante(c, glow) { const g = BUILDERS.espada(c, glow); g.scale.set(1.15, 1, 1.25); g.userData.tip = new THREE.Vector3(0, 0, 1.2); return g; },
  adaga(c, glow) { const g = new THREE.Group(); g.add(bladeMesh(0.28, 0.04, 0, c, glow, 0.06)); gripParts(g, c, 0.11, 0.09); g.userData.tip = new THREE.Vector3(0, 0, 0.34); return g; },
  facao(c, glow) { const g = new THREE.Group(); const pts = [[0.025, 0], [0.045, 0.38], [0.06, 0.48], [0.0, 0.56], [-0.03, 0.45], [-0.025, 0]]; g.add(new THREE.Mesh(extrude(pts, 0.01), mat(c.blade, { metal: 1, rough: 0.35, emissive: c.glow, glow }))); gripParts(g, c, 0.14, 0.06, false); g.userData.tip = new THREE.Vector3(0, 0, 0.56); return g; },
  machado(c, glow) {
    const g = new THREE.Group();
    const shaft = cyl(0.02, 0.02, 0.75, mat(c.handle, { rough: 0.8 })); shaft.position.z = -0.15; g.add(shaft);
    const head = [[0, 0], [0.18, -0.08], [0.24, 0.02], [0.22, 0.14], [0.12, 0.12], [0, 0.08]];
    const hm = new THREE.Mesh(extrude(head, 0.02), mat(c.blade, { metal: 1, rough: 0.3, emissive: c.glow, glow }));
    hm.position.z = 0.42; g.add(hm);
    g.userData.tip = new THREE.Vector3(0.22, 0, 0.5); return g;
  },
  martelo(c, glow) {
    const g = new THREE.Group();
    const shaft = cyl(0.022, 0.022, 0.8, mat(c.handle, { rough: 0.8 })); shaft.position.z = -0.15; g.add(shaft);
    g.add(box(0.26, 0.11, 0.14, mat(c.blade, { metal: 1, rough: 0.4, emissive: c.glow, glow }), 0, 0, 0.62));
    g.userData.tip = new THREE.Vector3(0, 0, 0.7); return g;
  },
  lanca(c, glow) {
    const g = new THREE.Group();
    const shaft = cyl(0.018, 0.018, 1.9, mat(c.handle, { rough: 0.8 })); shaft.position.z = -0.6; g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 4), mat(c.blade, { metal: 1, rough: 0.3, emissive: c.glow, glow }));
    tip.rotation.x = Math.PI / 2; tip.position.z = 1.4; g.add(tip);
    g.userData.tip = new THREE.Vector3(0, 0, 1.5); return g;
  },
  pistola(c, glow) {
    const g = new THREE.Group();
    const body = mat(c.blade, { metal: 0.7, rough: 0.35, emissive: c.glow, glow }); const grip = mat(c.handle, { rough: 0.7 }); const acc = mat(c.accent, { metal: 0.8, rough: 0.3 });
    g.add(box(0.03, 0.035, 0.2, body, 0, 0.03, 0.06));
    const gr = box(0.028, 0.11, 0.045, grip, 0, -0.03, -0.01); gr.rotation.x = -0.25; g.add(gr);
    const tg = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 12, Math.PI), acc); tg.rotation.y = Math.PI / 2; tg.position.set(0, 0.0, 0.035); g.add(tg);
    g.userData.muzzle = new THREE.Vector3(0, 0.035, 0.17); return g;
  },
  revolver(c, glow) {
    const g = BUILDERS.pistola(c, glow);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 12), mat(c.accent, { metal: 1, rough: 0.3 }));
    drum.rotation.x = Math.PI / 2; drum.position.set(0, 0.03, 0.03); g.add(drum);
    const barrel = cyl(0.009, 0.009, 0.14, mat(c.blade, { metal: 1, rough: 0.3 }), 10); barrel.position.set(0, 0.04, 0.08); g.add(barrel);
    g.userData.muzzle = new THREE.Vector3(0, 0.04, 0.22); return g;
  },
  fuzil(c, glow) {
    const g = new THREE.Group();
    const body = mat(c.blade, { metal: 0.6, rough: 0.45, emissive: c.glow, glow }); const furn = mat(c.handle, { rough: 0.75 }); const acc = mat(c.accent, { metal: 0.9, rough: 0.3 });
    g.add(box(0.045, 0.07, 0.42, body, 0, 0.03, 0.12));
    g.add(box(0.04, 0.08, 0.26, furn, 0, 0.0, -0.22));
    const barrel = cyl(0.011, 0.011, 0.32, acc, 10); barrel.position.set(0, 0.045, 0.33); g.add(barrel);
    const mag = box(0.03, 0.14, 0.05, acc, 0, -0.06, 0.1); mag.rotation.x = 0.25; g.add(mag);
    const gr = box(0.03, 0.09, 0.04, furn, 0, -0.04, -0.02); gr.rotation.x = -0.3; g.add(gr);
    g.add(box(0.02, 0.025, 0.12, acc, 0, 0.08, 0.08));
    g.userData.muzzle = new THREE.Vector3(0, 0.045, 0.66); return g;
  },
  submetralhadora(c, glow) { const g = BUILDERS.fuzil(c, glow); g.scale.set(1, 1, 0.7); g.userData.muzzle = new THREE.Vector3(0, 0.045, 0.46); return g; },
  escopeta(c, glow) {
    const g = new THREE.Group();
    const metal = mat(c.blade, { metal: 0.8, rough: 0.35, emissive: c.glow, glow }); const wood = mat(c.handle, { rough: 0.6 });
    for (const x of [-0.013, 0.013]) { const b = cyl(0.013, 0.013, 0.62, metal, 12); b.position.set(x, 0.04, 0.02); g.add(b); }
    g.add(box(0.05, 0.05, 0.22, metal, 0, 0.02, -0.06));
    const stock = box(0.045, 0.09, 0.3, wood, 0, -0.01, -0.3); stock.rotation.x = 0.12; g.add(stock);
    g.add(box(0.05, 0.04, 0.16, wood, 0, 0.0, 0.3));
    g.userData.muzzle = new THREE.Vector3(0, 0.04, 0.64); return g;
  },
  sniper(c, glow) {
    const g = BUILDERS.fuzil(c, glow);
    g.scale.set(1, 1, 1.35);
    const scope = cyl(0.022, 0.022, 0.24, mat(c.accent, { metal: 0.9, rough: 0.25 }), 14); scope.position.set(0, 0.12, 0.0); g.add(scope);
    g.userData.muzzle = new THREE.Vector3(0, 0.045, 0.9); return g;
  },
  arco(c, glow) {
    const g = new THREE.Group();
    const limb = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.016, 6, 28, Math.PI * 0.7), mat(c.handle, { rough: 0.6, emissive: c.glow, glow }));
    limb.rotation.set(0, Math.PI / 2, Math.PI / 2 + Math.PI * 0.15); limb.position.z = -0.42; g.add(limb);
    const s = 0.55 * Math.sin(Math.PI * 0.35);
    const stringGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, s, -0.42 + 0.55 * Math.cos(Math.PI * 0.35)), new THREE.Vector3(0, -s, -0.42 + 0.55 * Math.cos(Math.PI * 0.35))]);
    g.add(new THREE.Line(stringGeo, new THREE.LineBasicMaterial({ color: c.blade })));
    g.add(box(0.03, 0.12, 0.04, mat(c.guard, { rough: 0.7 }), 0, 0, 0.12));
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.16); return g;
  },
  besta(c, glow) {
    const g = new THREE.Group();
    g.add(box(0.05, 0.05, 0.55, mat(c.handle, { rough: 0.6 }), 0, 0, 0));
    const limb = box(0.6, 0.025, 0.03, mat(c.blade, { metal: 0.6, rough: 0.4, emissive: c.glow, glow }), 0, 0.02, 0.24); g.add(limb);
    g.userData.muzzle = new THREE.Vector3(0, 0.04, 0.3); return g;
  },
  cajado(c, glow) {
    const g = new THREE.Group();
    const shaft = cyl(0.02, 0.026, 1.6, mat(c.handle, { rough: 0.8 })); shaft.position.z = -0.5; g.add(shaft);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), mat(c.glow, { rough: 0.2, emissive: c.glow, glow: Math.max(1, glow) }));
    orb.position.z = 1.18; g.add(orb);
    for (let i = 0; i < 3; i++) { const p = cyl(0.008, 0.004, 0.16, mat(c.accent, { metal: 1, rough: 0.3 })); const a = i * Math.PI * 2 / 3; p.position.set(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 1.06); p.rotation.set(Math.sin(a) * 0.3, -Math.cos(a) * 0.3, 0); g.add(p); }
    g.userData.muzzle = new THREE.Vector3(0, 0, 1.2); g.userData.tip = g.userData.muzzle.clone(); return g;
  },
  granada(c, glow) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 10), mat(c.blade, { rough: 0.7, emissive: c.glow, glow })); body.scale.set(1, 1, 1.25); body.position.z = 0.05; g.add(body);
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.004, 4, 16), mat(c.handle, { rough: 0.8 })); r.position.z = 0.025 + i * 0.025; g.add(r); }
    const top = cyl(0.014, 0.014, 0.025, mat(c.accent, { metal: 0.9, rough: 0.35 }), 10); top.position.z = 0.1; g.add(top);
    g.add(box(0.012, 0.008, 0.07, mat(c.accent, { metal: 0.9, rough: 0.35 }), 0.03, 0, 0.085));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 4, 12), mat(c.guard, { metal: 1, rough: 0.3 })); ring.position.set(-0.02, 0, 0.115); g.add(ring);
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.06); return g;
  },
  molotov(c, glow) {
    const g = new THREE.Group();
    const glass = mat(c.blade, { rough: 0.15, metal: 0.1, emissive: c.glow, glow });
    g.add(cyl(0.034, 0.034, 0.15, glass, 14));
    const sh = cyl(0.034, 0.013, 0.05, glass, 14); sh.position.z = 0.15; g.add(sh);
    const neck = cyl(0.012, 0.012, 0.06, glass, 10); neck.position.z = 0.2; g.add(neck);
    const rag = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6), mat(c.handle, { rough: 1 })); rag.rotation.x = Math.PI / 2; rag.position.z = 0.27; g.add(rag);
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.3); return g;
  },
  dinamite(c, glow) {
    const g = new THREE.Group();
    const stick = mat(c.blade, { rough: 0.85, emissive: c.glow, glow });
    for (const [x, y] of [[-0.016, 0], [0.016, 0], [0, 0.026]]) { const s = cyl(0.016, 0.016, 0.2, stick, 12); s.position.set(x, y, -0.02); g.add(s); }
    for (const z of [0.02, 0.12]) g.add(box(0.07, 0.065, 0.018, mat(c.handle, { rough: 0.9 }), 0, 0.009, z));
    const fuse = cyl(0.0025, 0.0025, 0.08, mat(c.accent, { rough: 0.9 }), 6); fuse.position.set(0, 0.026, 0.18); g.add(fuse);
    g.userData.muzzle = new THREE.Vector3(0, 0.026, 0.26); return g;
  },
  c4(c, glow) {
    const g = new THREE.Group();
    g.add(box(0.11, 0.035, 0.16, mat(c.blade, { rough: 0.95, emissive: c.glow, glow }), 0, 0, 0.06));
    g.add(box(0.05, 0.025, 0.04, mat(c.handle, { metal: 0.4, rough: 0.5 }), 0, 0.028, 0.08));
    g.add(box(0.008, 0.006, 0.008, mat(c.accent, { emissive: c.accent, glow: 1.5 }), 0.012, 0.043, 0.09));
    for (const [x, col] of [[-0.03, '#c22'], [-0.022, '#2a5bd8']]) g.add(box(0.004, 0.004, 0.12, mat(col, { rough: 0.6 }), x, 0.02, 0.05));
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.12); return g;
  },
  fumaca(c, glow) {
    const g = new THREE.Group();
    g.add(cyl(0.032, 0.032, 0.13, mat(c.blade, { metal: 0.6, rough: 0.5, emissive: c.glow, glow }), 14));
    g.add(box(0.064, 0.02, 0.05, mat(c.accent, { rough: 0.8 }), 0, 0, 0.06));
    const top = cyl(0.012, 0.012, 0.03, mat(c.handle, { metal: 0.9, rough: 0.35 }), 10); top.position.z = 0.13; g.add(top);
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.12); return g;
  },
  bazuca(c, glow) {
    const g = new THREE.Group();
    const tube = cyl(0.045, 0.045, 1.15, mat(c.blade, { metal: 0.4, rough: 0.6, emissive: c.glow, glow }), 16); tube.position.z = -0.5; g.add(tube);
    for (const z of [-0.48, 0.6]) { const r = cyl(0.052, 0.052, 0.05, mat(c.handle, { rough: 0.7 }), 16); r.position.z = z; g.add(r); }
    const gr = box(0.03, 0.12, 0.05, mat(c.handle, { rough: 0.7 }), 0, -0.08, 0); gr.rotation.x = -0.2; g.add(gr);
    g.add(box(0.03, 0.1, 0.05, mat(c.handle, { rough: 0.7 }), 0, -0.08, -0.26));
    g.add(box(0.03, 0.05, 0.14, mat(c.accent, { metal: 0.8, rough: 0.35 }), 0.05, 0.06, 0.1));
    const war = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 12), mat('#5a6340', { rough: 0.6 })); war.rotation.x = Math.PI / 2; war.position.z = 0.73; g.add(war);
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.66); return g;
  },
  lancafoguetes(c, glow) {
    const g = new THREE.Group();
    g.add(box(0.16, 0.16, 0.7, mat(c.blade, { metal: 0.5, rough: 0.5, emissive: c.glow, glow }), 0, 0.03, 0.05));
    for (const [x, y] of [[-0.04, 0.07], [0.04, 0.07], [-0.04, -0.01], [0.04, -0.01]]) { const t = cyl(0.03, 0.03, 0.02, mat('#0d0e10', { rough: 0.9 }), 12); t.position.set(x, y, 0.39); g.add(t); }
    const gr = box(0.03, 0.12, 0.05, mat(c.handle, { rough: 0.7 }), 0, -0.1, -0.05); gr.rotation.x = -0.2; g.add(gr);
    g.add(box(0.04, 0.05, 0.12, mat(c.accent, { metal: 0.8, rough: 0.35 }), 0.1, 0.1, 0.0));
    g.userData.muzzle = new THREE.Vector3(0, 0.03, 0.42); return g;
  },
  // guerra genérica (item 45): mesmas formas das armas de base, com o emissivo de energia
  fuzil_plasma(c, glow) {
    const g = BUILDERS.fuzil(c, glow);
    g.add(box(0.05, 0.05, 0.12, mat(c.glow, { emissive: c.glow, glow: Math.max(glow, 1) }), 0, 0.075, -0.06));
    g.userData.muzzle = new THREE.Vector3(0, 0.045, 0.66); return g;
  },
  motosserra(c, glow) { const g = BUILDERS.espada(c, glow); g.scale.set(1.1, 1, 1.05); return g; },
  espada_energia(c, glow) { return BUILDERS.espada(c, glow); },
  lanca_granadas(c, glow) { return BUILDERS.lancafoguetes(c, glow); },
  // V8 W2 (H): mesmas formas das bases, com o emissivo de energia ou o tanque de chama
  fuzil_projeteis(c, glow) { const g = BUILDERS.fuzil(c, glow); g.add(box(0.05, 0.1, 0.12, mat(c.accent, { metal: 0.6, rough: 0.5 }), 0, 0.08, -0.03)); return g; },
  plasma_pesado(c, glow) { const g = BUILDERS.lancafoguetes(c, glow); g.add(box(0.06, 0.06, 0.1, mat(c.glow, { emissive: c.glow, glow: Math.max(glow, 1) }), 0, 0.03, 0.46)); return g; },
  lanca_chamas(c, glow) {
    const g = new THREE.Group();
    g.add(box(0.12, 0.2, 0.26, mat(c.handle, { rough: 0.6 }), 0, 0.04, -0.2));
    g.add(cyl(0.025, 0.025, 0.5, mat(c.blade, { metal: 0.5, rough: 0.5 }), 10));
    g.add(box(0.05, 0.05, 0.08, mat(c.glow || '#ffb040', { emissive: '#ffb040', glow: Math.max(glow, 1) }), 0, 0, 0.5));
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.56); return g;
  },
  rifle_longo(c, glow) { return BUILDERS.sniper(c, glow); },
  lanca_energia(c, glow) { return BUILDERS.lanca(c, glow); },
  varinha(c, glow) {
    const g = new THREE.Group();
    g.add(cyl(0.012, 0.005, 0.32, mat(c.handle, { rough: 0.6 })));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), mat(c.glow, { emissive: c.glow, glow: Math.max(1, glow) })); tip.position.z = 0.32; g.add(tip);
    g.userData.muzzle = new THREE.Vector3(0, 0, 0.33); return g;
  },
};

/** Onde a mão segura cada arma pronta (coordenadas do modelo; z = lâmina/cano, y = cima) — V5 (32). */
const GRIPS = {
  espada: [0, 0, -0.1], katana: [0, 0, -0.14], montante: [0, 0, -0.1], adaga: [0, 0, -0.055], facao: [0, 0, -0.07],
  wakizashi: [0, 0, -0.1], tanto: [0, 0, -0.065], ninjato: [0, 0, -0.12], nodachi: [0, 0, -0.2], naginata: [0, 0, -0.32], kusarigama: [0, 0, -0.2],
  machado: [0, 0, -0.05], martelo: [0, 0, -0.05], lanca: [0, 0, 0.05], cajado: [0, 0, 0.2], varinha: [0, 0, 0.07],
  pistola: [0, -0.045, -0.015], revolver: [0, -0.045, -0.015], fuzil: [0, -0.05, -0.03], submetralhadora: [0, -0.05, -0.03], sniper: [0, -0.05, -0.03],
  escopeta: [0, -0.01, -0.15], arco: [0, 0, 0.12], besta: [0, -0.03, -0.1],
  granada: [0, 0, 0.05], molotov: [0, 0, 0.07], dinamite: [0, 0, 0.06], c4: [0, 0, 0.06], fumaca: [0, 0, 0.06],
  bazuca: [0, -0.1, 0], lancafoguetes: [0, -0.12, -0.05],
  fuzil_plasma: [0, -0.05, -0.03], espada_energia: [0, 0, -0.1], lanca_granadas: [0, -0.12, -0.05],
  fuzil_projeteis: [0, -0.05, -0.03], plasma_pesado: [0, -0.12, -0.05], lanca_chamas: [0, -0.1, -0.05], rifle_longo: [0, -0.05, -0.03], lanca_energia: [0, 0, 0.05], // V8 W2 (H)
};

/** Cria o objeto 3D da arma (procedural, imagem 2D ou modelo importado). Origem = empunhadura. */
export async function buildWeaponObject(def, app) {
  const m = def.model || {};
  const holder = new THREE.Group();
  const inner = new THREE.Group();
  holder.add(inner);
  let mixer = null, clips = [];
  if (m.source === 'image' && m.imageUrl) {
    const tex = await app.assets.loadTexture(m.imageUrl);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.2, depthWrite: true }));
    const hgt = 0.9 * (m.scale || 1);
    const aspect = tex?.image ? tex.image.width / Math.max(1, tex.image.height) : 0.3;
    sp.scale.set(hgt * aspect, hgt, 1);
    sp.userData.isWeaponSprite = true;
    inner.add(sp);
    holder.userData.sprite = sp;
    holder.userData.spriteMat = sp.material; // referência própria (o SSR troca .material durante o passe dele)
    holder.userData.length = hgt;
    holder.userData.tip = new THREE.Vector3(0, 0, hgt * 0.9);
    holder.userData.muzzle = new THREE.Vector3(0, 0, hgt * 0.95);
    return { object: holder, mixer, clips };
  }
  let obj;
  if (m.source === 'model' && m.modelUrl) {
    const res = await app.assets.loadModel(m.modelUrl);
    obj = res.scene;
    clips = res.animations || [];
    if (clips.length) mixer = new THREE.AnimationMixer(obj);
    obj.userData.muzzle = new THREE.Vector3(0, 0, 0.5);
  } else {
    const fn = BUILDERS[def.base] || BUILDERS.espada;
    obj = fn(def.model.colors || BASE.colors, def.model.glow || 0);
  }
  obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.noAO = false; } });
  inner.add(obj);
  inner.position.set(...(m.offset || [0, 0, 0]));
  inner.rotation.set(...(m.rotation || [0, 0, 0]));
  inner.scale.setScalar(m.scale || 1);
  const sc = m.scale || 1;
  holder.userData.muzzle = (obj.userData.muzzle || new THREE.Vector3(0, 0, 0.5)).clone().multiplyScalar(sc).add(inner.position);
  holder.userData.tip = (obj.userData.tip || obj.userData.muzzle || new THREE.Vector3(0, 0, 0.9)).clone().multiplyScalar(sc).add(inner.position);
  holder.userData.length = holder.userData.tip.length();
  if (obj.userData.bladeBase) holder.userData.bladeBase = obj.userData.bladeBase.clone().multiplyScalar(sc).add(inner.position);
  // ponto da empunhadura no espaço do suporte (a mão do token vai nele)
  if (m.source !== 'model' && GRIPS[def.base] !== undefined) {
    obj.updateMatrix(); inner.updateMatrix();
    holder.userData.grip = new THREE.Vector3(...(GRIPS[def.base] || GRIPS.espada)).applyMatrix4(obj.matrix).applyMatrix4(inner.matrix);
  } else if (m.source !== 'model') {
    obj.updateMatrix(); inner.updateMatrix();
    holder.userData.grip = new THREE.Vector3(...GRIPS.espada).applyMatrix4(obj.matrix).applyMatrix4(inner.matrix);
  }
  // brilho lendário: o material emissivo + bloom já brilham — sem PointLight (luzes que aparecem/somem
  // com a visibilidade do token mudariam o nº de luzes do shader e forçariam troca de programas)
  return { object: holder, mixer, clips };
}

// ---------------------------------------------------------------- acoplamento no token
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _m = new THREE.Matrix4(), _g = new THREE.Vector3(), _ad = new THREE.Vector3(); // _ad: V7 (1) direção da mira

/** Base com "cima" vindo da mão (polegar): arma de fogo segura pelo esqueleto do boneco (V5, 32). */
function orientUp(obj, dir, upHint) {
  const z = _a.copy(dir).normalize();
  const y = _b.copy(upHint).addScaledVector(z, -upHint.dot(z));
  if (y.lengthSq() < 1e-5) y.set(0, 1, 0).addScaledVector(z, -z.y);
  y.normalize();
  const x = _c.crossVectors(y, z).normalize();
  _m.makeBasis(x, y, z);
  obj.quaternion.setFromRotationMatrix(_m);
}

/** Base ortonormal: z = direção, y/x conforme o tipo (lâmina larga ou perfil de arma visível à câmera). */
function orient(obj, dir, toCam, kind) {
  const z = _a.copy(dir).normalize();
  const perp = _b.copy(toCam).addScaledVector(z, -toCam.dot(z));
  if (perp.lengthSq() < 1e-5) perp.set(0, 1, 0).addScaledVector(z, -z.y);
  perp.normalize();
  let x, y;
  if (kind === 'melee' || kind === 'magic' || kind === 'throwable') { y = perp; x = new THREE.Vector3().crossVectors(y, z); }
  else { x = perp.clone().negate(); y = new THREE.Vector3().crossVectors(z, x); }
  _m.makeBasis(x, y, z);
  obj.quaternion.setFromRotationMatrix(_m);
}

export class WeaponAttachments {
  constructor(app) {
    this.app = app;
    this.items = new Map(); // tokenId → { key, holder, def, mixer, clips, swing, recoil, building }
  }

  get(tokenId) { return this.items.get(tokenId) || null; }

  /** Início de golpe (todos os clientes). style: slash|thrust|overhead */
  swing(tokenId, style = 'slash', dur = 0.42) {
    const it = this.items.get(tokenId);
    if (!it) return;
    it.swing = { style, t: 0, dur };
    const clip = it.def?.model?.clips?.attack;
    if (clip && it.mixer) this._playClip(it, clip);
  }
  recoil(tokenId, amount = 1) {
    const it = this.items.get(tokenId);
    if (!it) return;
    it.recoil = { t: 0, dur: 0.12 + amount * 0.06, amount };
    const clip = it.def?.model?.clips?.shoot;
    if (clip && it.mixer) this._playClip(it, clip);
  }
  reloadAnim(tokenId, dur) {
    const it = this.items.get(tokenId);
    if (!it) return;
    it.reload = { t: 0, dur };
    const clip = it.def?.model?.clips?.reload;
    if (clip && it.mixer) this._playClip(it, clip);
  }
  _playClip(it, name) {
    const c = it.clips.find(x => x.name === name) || it.clips.find(x => x.name.toLowerCase().includes(String(name).toLowerCase()));
    if (!c) return;
    const a = it.mixer.clipAction(c);
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false; a.play();
  }

  /** Ponta do cano/lâmina em coordenadas de mundo. */
  muzzleWorld(tokenId, out = new THREE.Vector3()) {
    const it = this.items.get(tokenId);
    const v = this.app.scenes.view(tokenId);
    if (!it?.holder?.parent) {
      if (!v) return null;
      return out.copy(v.displayPos).add(new THREE.Vector3(0, (v.e.size?.[1] ?? 1.6) * 0.55, 0));
    }
    it.holder.updateWorldMatrix(true, false);
    return out.copy(it.holder.userData.muzzle || new THREE.Vector3(0, 0, 0.5)).applyMatrix4(it.holder.matrixWorld);
  }

  /** Chave barata de versão da arma (muda quando a definição é salva). */
  srcKey(weaponId) {
    if (!weaponId) return null;
    if (weaponId.startsWith(TPL_PREFIX)) return weaponId;
    const lib = this.app.store.library('weapons')[weaponId];
    return lib ? `${weaponId}@${lib.updatedAt || 0}` : null;
  }

  async _ensure(view, eq) {
    const app = this.app;
    const def = resolveWeapon(app, eq.weaponId);
    const key = this.srcKey(eq.weaponId);
    let it = this.items.get(view.e.id);
    if (!def) { if (it) this._remove(view.e.id); return null; }
    if (it && it.key === key) { it.def = def; return it; }
    if (it?.building === key) return null;
    if (it) this._remove(view.e.id);
    it = { key, building: key, def };
    this.items.set(view.e.id, it);
    try {
      const built = await buildWeaponObject(def, app);
      if (this.items.get(view.e.id) !== it) return null;
      it.holder = built.object; it.mixer = built.mixer; it.clips = built.clips;
      it.building = null;
      view.anim?.add(it.holder);
    } catch (err) {
      console.warn('[armas] falha ao montar', err);
      it.building = null;
    }
    return it;
  }

  _remove(tokenId) {
    const it = this.items.get(tokenId);
    if (!it) return;
    it.holder?.removeFromParent();
    this.items.delete(tokenId);
  }

  update(dt, t) {
    const app = this.app;
    const cam = app.engine.camera;
    const seen = new Set();
    for (const view of app.scenes.tokens()) {
      const eq = view.e.equipped;
      if (!eq?.weaponId) continue;
      seen.add(view.e.id);
      const it = this.items.get(view.e.id);
      const key = this.srcKey(eq.weaponId);
      if (!it || (it.key !== key && it.building !== key)) { this._ensure(view, eq); continue; }
      if (!it.holder) continue;
      if (it.holder.parent !== view.anim) view.anim?.add(it.holder);
      this._pose(view, it, eq, cam, dt);
      it.mixer?.update(dt);
    }
    for (const id of [...this.items.keys()]) if (!seen.has(id)) this._remove(id);
  }

  _pose(view, it, eq, cam, dt) {
    const e = view.e;
    const def = it.def;
    const kind = def.kind;
    const [w, h] = e.size || [1, 1.6];
    const holder = it.holder;
    holder.visible = view.root.visible;
    // eixos relativos à câmera (o billboard sempre encara a câmera)
    cam.getWorldPosition(_c);
    const toCam = new THREE.Vector3(_c.x - view.displayPos.x, 0, _c.z - view.displayPos.z);
    if (toCam.lengthSq() < 1e-4) toCam.set(0, 0, 1);
    toCam.normalize();
    const right = new THREE.Vector3(toCam.z, 0, -toCam.x); // direita na tela
    const up = new THREE.Vector3(0, 1, 0);
    const f = e.facing || 0;
    const facing = new THREE.Vector3(Math.cos(f), 0, Math.sin(f));
    const side = facing.dot(right) >= 0 ? 1 : -1;
    const drawn = eq.drawn !== false;
    const mount = drawn ? 'hand' : (eq.mount || 'hip');
    const pos = new THREE.Vector3();
    let dir;
    let held = false, rigHeld = false, upHint = null; // V5 (32): segura na mão de verdade (esqueleto do quadro / silhueta)
    if (mount === 'hand') {
      pos.copy(right).multiplyScalar(w * 0.3 * side).addScaledVector(up, h * 0.46).addScaledVector(toCam, 0.07);
      if (kind === 'firearm' || kind === 'bow' || kind === 'launcher') {
        const aimPitch = it.aimPitch || 0;
        if (kind === 'launcher') pos.addScaledVector(up, h * 0.16); // no ombro
        dir = facing.clone().multiplyScalar(Math.cos(aimPitch)).addScaledVector(up, Math.sin(aimPitch) - (it.aiming || kind === 'launcher' ? 0 : 0.18)).normalize();
        // V7 (1): mirando (câmera de mira / modo ação / mira de outro jogador), o cano aponta para o ponto da retícula
        const ad = this.app.aim?.dirOf?.(e.id, null, _ad, true);
        it.aimHold = !!ad;
        if (ad) dir.copy(ad);
      } else if (kind === 'throwable') {
        dir = up.clone().multiplyScalar(0.55).addScaledVector(facing, 0.8).addScaledVector(right, 0.1 * side).normalize();
      } else if (kind === 'magic') {
        dir = up.clone().multiplyScalar(0.92).addScaledVector(right, 0.15 * side).addScaledVector(facing, 0.25).normalize();
      } else {
        dir = up.clone().multiplyScalar(0.8).addScaledVector(right, 0.35 * side).addScaledVector(facing, 0.3).normalize();
      }
      // a mão do personagem: boneco pintado / PNG pelo esqueleto do quadro na tela; imagem comum pela silhueta
      const A = handAnchor(view, side, it.anchor || (it.anchor = { pos: new THREE.Vector3(), grip: new THREE.Vector3(), bone: new THREE.Vector3(), rig: false }));
      if (A) {
        held = true;
        pos.copy(A.pos);
        if (A.rig) {
          rigHeld = true;
          const gun = kind === 'firearm' || kind === 'bow' || kind === 'launcher';
          // arma de fogo: cano na direção da mão (mirando em 3ª pessoa: para onde mira); lâmina/cajado: para o lado do polegar
          if (gun) { if (!it.aiming && !it.aimHold) dir = A.bone.clone(); upHint = A.grip; }
          else dir = A.grip.clone();
        }
      }
    } else if (mount === 'back') {
      // costas DO PERSONAGEM (segue para onde ele olha, não a câmera): atrás do corpo, na diagonal
      const charRight = new THREE.Vector3(-Math.sin(f), 0, Math.cos(f));
      pos.copy(up).multiplyScalar(h * 0.58).addScaledVector(facing, -(0.05 + 0.04 * h));
      dir = up.clone().multiplyScalar(0.75).addScaledVector(charRight, 0.66).normalize();
    } else { // quadril / bainha / coldre — no lado direito do corpo do personagem
      const holster = mount === 'holster';
      const charRight = new THREE.Vector3(-Math.sin(f), 0, Math.cos(f));
      pos.copy(up).multiplyScalar(h * (holster ? 0.42 : 0.4)).addScaledVector(charRight, 0.11 * h);
      dir = up.clone().multiplyScalar(-0.88).addScaledVector(charRight, 0.25).addScaledVector(facing, 0.15).normalize();
    }
    // golpe corpo a corpo (boneco/PNG: a própria animação de ataque leva a mão — e a arma junto)
    if (it.swing && rigHeld) { it.swing.t += dt; if (it.swing.t >= it.swing.dur) it.swing = null; }
    else if (it.swing) {
      it.swing.t += dt;
      const k = Math.min(1, it.swing.t / it.swing.dur);
      const e3 = k < 0.35 ? -(k / 0.35) : (k - 0.35) / 0.65; // recua e desce
      const ease = e3 < 0 ? e3 : 1 - Math.pow(1 - e3, 3);
      if (it.swing.style === 'thrust') {
        const reach = (k < 0.35 ? -0.15 * (k / 0.35) : Math.sin(((k - 0.35) / 0.65) * Math.PI) * 0.55);
        dir = facing.clone().addScaledVector(up, 0.05).normalize();
        pos.addScaledVector(facing, reach);
      } else if (it.swing.style === 'overhead') {
        const ang = THREE.MathUtils.lerp(-1.9, 1.3, (ease + 1) / 2 * (k < 0.35 ? 0.4 : 1));
        dir = up.clone().multiplyScalar(Math.cos(ang)).addScaledVector(facing, Math.sin(ang)).normalize();
      } else {
        const ang = THREE.MathUtils.lerp(1.4, -1.6, k < 0.35 ? 0 : ease);
        dir = facing.clone().multiplyScalar(Math.cos(ang)).addScaledVector(right, Math.sin(ang) * side).addScaledVector(up, 0.25).normalize();
      }
      if (it.swing.t >= it.swing.dur) it.swing = null;
    }
    holder.position.copy(pos);
    if (upHint) orientUp(holder, dir, upHint);
    else orient(holder, dir, toCam, kind);
    // a empunhadura (não a origem do modelo) fica na mão
    if (held && holder.userData.grip && !holder.userData.sprite) holder.position.sub(_g.copy(holder.userData.grip).applyQuaternion(holder.quaternion));
    // coice do tiro
    if (it.recoil) {
      it.recoil.t += dt;
      const k = 1 - Math.min(1, it.recoil.t / it.recoil.dur);
      holder.position.addScaledVector(dir, -0.06 * k * it.recoil.amount);
      holder.rotateX(-0.25 * k * it.recoil.amount);
      if (k <= 0) it.recoil = null;
    }
    if (it.reload) {
      it.reload.t += dt;
      const k = Math.min(1, it.reload.t / it.reload.dur);
      holder.rotateZ(Math.sin(k * Math.PI) * 0.9);
      holder.position.y -= Math.sin(k * Math.PI) * 0.12;
      if (k >= 1) it.reload = null;
    }
    // sprites 2D: girar no plano da tela conforme a direção
    const sp = holder.userData.sprite;
    if (sp) {
      holder.quaternion.identity();
      const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      (holder.userData.spriteMat || sp.material).rotation = Math.atan2(dir.dot(camUp), dir.dot(camRight)) - Math.PI / 2;
      sp.position.copy(dir).multiplyScalar((holder.userData.length || 0.9) * 0.45);
    }
  }

  dispose() { for (const id of [...this.items.keys()]) this._remove(id); }
}

// ---------------------------------------------------------------- sons sintetizados
const GUN_NAMES = new Set(['pistol', 'revolver', 'rifle', 'smg', 'shotgun', 'sniper', 'bow', 'crossbow', 'launcher', 'throw', 'pin', 'empty', 'dry', 'explosion', 'explosion-big']);
const SOUNDS = {
  pistol: { noise: 0.16, lp: 3200, thump: 120, gain: 0.9 },
  revolver: { noise: 0.22, lp: 2600, thump: 95, gain: 1 },
  rifle: { noise: 0.2, lp: 4200, thump: 110, gain: 0.95 },
  shotgun: { noise: 0.38, lp: 2000, thump: 70, gain: 1.1 },
};

/** Toca som de arma (posicional) direto no Web Audio do motor de áudio. */
export function playWeaponSound(app, name, position, volume = 1) {
  const audio = app.audio;
  const ctx = audio?.context;
  if (!ctx || ctx.state !== 'running') return;
  if (['hit', 'whoosh', 'glass', 'magic', 'heal', 'lever'].includes(name)) { audio.playOneShot(name, { position: position || undefined, volume }); return; }
  // tiros, arco/besta, lançador, arremesso, explosões e gatilho seco: síntese realista (destruction/gunsynth.js)
  if (app.gunSounds && GUN_NAMES.has(name)) { app.gunSounds.play(name === 'empty' ? 'dry' : name, position, { volume }); return; }
  // registro de sons do mestre (V5): golpes/lâminas trocados por arquivo, volume ou mudo
  const rec = audio.sfxAt?.('arma', name === 'empty' ? 'dry' : name);
  if (rec) { const k = audio.sfxRoute(rec, { position: position || undefined, volume, refDistance: 2, maxDistance: 120 }); if (!k) return; volume *= k; }
  const t = ctx.currentTime + 0.005;
  const out = ctx.createGain();
  out.gain.value = 0.55 * volume;
  let dest = audio.buses?.effects || ctx.destination;
  if (position) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.maxDistance = 120; p.rolloffFactor = 1;
    if (p.positionX) { p.positionX.value = position[0]; p.positionY.value = position[1]; p.positionZ.value = position[2]; }
    else p.setPosition(position[0], position[1], position[2]);
    out.connect(p); p.connect(dest);
  } else out.connect(dest);
  const noiseBuf = noise(ctx);
  const burst = (len, lpf, g0, hp = 0) => {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lpf, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, lpf * 0.15), t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    s.connect(f);
    if (hp) { const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = hp; f.connect(hf); hf.connect(g); } else f.connect(g);
    g.connect(out); s.start(t, Math.random()); s.stop(t + len + 0.05);
  };
  const thump = (f0, len, g0) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.35, t + len);
    const g = ctx.createGain(); g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.05);
  };
  const S = SOUNDS[name];
  if (S) { burst(S.noise, S.lp, S.gain); thump(S.thump, S.noise * 1.3, S.gain * 0.8); burst(S.noise * 2.5, 600, 0.12); return; }
  switch (name) {
    case 'sword': case 'heavy': { // assobio da lâmina
      const s = ctx.createBufferSource(); s.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
      bp.frequency.setValueAtTime(name === 'heavy' ? 500 : 1400, t); bp.frequency.exponentialRampToValueAtTime(name === 'heavy' ? 180 : 450, t + 0.25);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);
      s.connect(bp); bp.connect(g); g.connect(out); s.start(t); s.stop(t + 0.35);
      break;
    }
    case 'clang': { for (const f of [820, 1240, 1890, 2710]) { const o = ctx.createOscillator(); o.frequency.value = f * (0.97 + Math.random() * 0.06); const g = ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.5); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.55); } burst(0.05, 6000, 0.4); break; }
    case 'flesh': burst(0.12, 900, 0.7); thump(90, 0.12, 0.5); break;
    case 'wood': burst(0.09, 1800, 0.6); thump(180, 0.08, 0.4); break;
    case 'stone': burst(0.14, 2400, 0.6, 300); break;
    case 'reload': { for (const dt of [0, 0.18]) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t + dt); g.gain.exponentialRampToValueAtTime(0.0008, t + dt + 0.04); s.connect(hp); hp.connect(g); g.connect(out); s.start(t + dt); s.stop(t + dt + 0.06); } break; }
    case 'empty': { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 2200; const g = ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.03); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.05); break; }
    case 'bow': { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.15); const g = ctx.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.22); burst(0.2, 1500, 0.15); break; }
    default: audio.playOneShot('hit', { position, volume });
  }
}
const _noiseCache = new WeakMap();
function noise(ctx) {
  let b = _noiseCache.get(ctx);
  if (!b) { b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; _noiseCache.set(ctx, b); }
  return b;
}

// ---------------------------------------------------------------- munição no inventário
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const QTY_KEYS = ['qty', 'quantidade', 'quantity', 'qtd', 'qtde', 'amount', 'quant'];

/** Procura um item de munição no inventário (arrays em actor.data). → { path, index, item, qty, qtyKey } */
export function findAmmo(actor, itemName) {
  if (!actor?.data || !itemName) return null;
  const want = norm(itemName);
  const scan = (obj, path) => {
    for (const [k, v] of Object.entries(obj || {})) {
      if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) {
          const it = v[i];
          if (it && typeof it === 'object' && norm(it.name || it.nome) && (norm(it.name || it.nome) === want || norm(it.name || it.nome).includes(want))) {
            const qtyKey = QTY_KEYS.find(q => typeof it[q] === 'number' || (typeof it[q] === 'string' && it[q] !== '' && !isNaN(Number(it[q]))));
            const qty = qtyKey ? Number(it[qtyKey]) : 1;
            if (qty > 0) return { path: `${path}${k}`, index: i, item: it, qty, qtyKey };
          }
        }
      } else if (v && typeof v === 'object' && path.split('.').length < 3) {
        const r = scan(v, `${path}${k}.`);
        if (r) return r;
      }
    }
    return null;
  };
  return scan(actor.data, '');
}

/** Gasta uma unidade do item (diminui quantidade ou remove do inventário). */
export async function consumeAmmo(app, actor, found) {
  const list = (found.path.split('.').reduce((o, k) => o?.[k], actor.data) || []).slice();
  if (found.qtyKey && found.qty > 1) list[found.index] = { ...list[found.index], [found.qtyKey]: found.qty - 1 };
  else list.splice(found.index, 1);
  await app.store.updateActor(actor.id, { ['data.' + found.path]: list });
  return found.qty - 1;
}

/** Calibre/tipo de munição de uma arma. → { caliber, mag (usa pentes), grenade (tipo de granada) } */
export function ammoInfo(def) {
  const m = def?.magazine;
  if (!m) return null;
  return { caliber: m.caliber || null, mag: !!m.mag, grenade: m.grenade || null, name: m.ammoItem || null };
}
const normCal = c => String(c || '').toLowerCase().replace(/\s+/g, '').replace(/^cal\.?/, '');
const GRENADE_ALIAS = { frag: ['frag', 'fragmentacao', 'fragmentação'], fire: ['fire', 'molotov', 'incendiaria', 'incendiária'], smoke: ['smoke', 'fumaca', 'fumaça'], dynamite: ['dynamite', 'dinamite'], c4: ['c4', 'plastico', 'plástico'] };
/** Predicados de item do inventário que servem como munição desta arma. */
export function ammoMatchers(def) {
  const a = ammoInfo(def);
  if (!a) return null;
  if (a.grenade) {
    const names = GRENADE_ALIAS[a.grenade] || [a.grenade];
    const want = norm(a.name || '');
    return { grenade: it => it.kind === 'grenade' && (names.includes(norm(it.data?.type || '')) || (want && norm(it.name).includes(want))) };
  }
  const cal = normCal(a.caliber);
  const byName = want => it => want && norm(it.name).includes(norm(want));
  return {
    magazine: a.mag ? (it => it.kind === 'magazine' && (cal ? normCal(it.data?.caliber) === cal : byName(a.name)(it)) && (it.data?.rounds ?? 1) > 0) : null,
    ammo: it => it.kind === 'ammo' && (cal ? normCal(it.data?.caliber) === cal : byName(a.name)(it)),
  };
}
/** Balas/unidades de reserva no inventário pessoal do token (pacote I) ou null se não houver inventário. */
export function inventoryRounds(app, token, def) {
  const inv = app.inventory;
  const m = ammoMatchers(def);
  if (!inv?.items || !m || !token) return null;
  let n = 0;
  for (const it of inv.items(token.id) || []) {
    const q = it.qty || 1;
    if (m.grenade?.(it)) n += q;
    else if (m.magazine?.(it)) n += q * Math.max(0, Number(it.data?.rounds) || 0);
    else if (m.ammo?.(it)) n += q * Math.max(1, Number(it.data?.rounds) || 1);
  }
  return n;
}

/** Total de munição de reserva disponível (inventário, ficha ou reserva do token). */
export function reserveCount(app, token, def) {
  if (!def?.magazine) return null;
  const invN = inventoryRounds(app, token, def);
  if (invN) return invN + (token.equipped?.reserve ?? 0) * (def.magazine.size || 1);
  const actor = app.store.actor(token.actorId);
  if (actor && !actor.stub) {
    let total = 0;
    const want = norm(def.magazine.ammoItem);
    const scan = obj => {
      for (const v of Object.values(obj || {})) {
        if (Array.isArray(v)) for (const it of v) {
          if (it && typeof it === 'object' && norm(it.name || it.nome).includes(want) && want) {
            const qk = QTY_KEYS.find(q => it[q] !== undefined && !isNaN(Number(it[q])));
            total += qk ? Number(it[qk]) : 1;
          }
        } else if (v && typeof v === 'object') scan(v);
      }
    };
    scan(actor.data);
    if (total > 0) return total;
  }
  return (token.equipped?.reserve ?? 0) * (def.magazine.size || 1);
}
