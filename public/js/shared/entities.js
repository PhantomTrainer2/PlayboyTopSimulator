// Defaults de entidades e cenas — compartilhado entre cliente e servidor (sem dependências).

const COMMON = () => ({
  name: '',
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  hidden: false,
  locked: false,
  ownerIds: [],
});

export const ENTITY_DEFAULTS = {
  token: () => ({
    name: 'Token',
    actorId: null,
    media: { type: 'image', url: null, cols: 1, rows: 1, fps: 12, animations: {} },
    billboard: 'y',
    size: [1, 1.6],
    alphaMode: 'clip',
    alphaTest: 0.5,
    depthWrite: true,
    renderOrder: 0,
    collider: { radius: 0.25, height: 1.7 },
    physics: 'kinematic',
    gravity: true,
    vision: { enabled: true, range: 40, mode: 'normal', darkRange: 0, thermalRange: 0, detectRange: 0 },
    light: null,
    effects: [],
    disposition: 'neutral',
    supernatural: false,
    facing: 0,
    showName: true,
    bars: true,
    color: '#5aa0ff',
  }),
  prop: () => ({
    name: 'Objeto',
    model: null,
    primitive: 'box',
    material: { preset: 'standard', color: '#8a8f99', roughness: 0.7, metalness: 0 },
    collider: 'box',
    blocksVision: false,
    interact: { type: 'none', state: 'closed', hp: 10, maxHp: 10, sound: '', vfx: '' },
    castShadow: true,
    receiveShadow: true,
  }),
  wall: () => ({
    name: 'Parede',
    a: [0, 0], b: [2, 0],
    bottom: 0, height: 3, thickness: 0.2,
    blocksMove: true, blocksVision: true, blocksLight: true, blocksSound: true,
    render: true, color: '#6b6560', texture: null,
  }),
  door: () => ({
    name: 'Porta',
    a: [0, 0], b: [1.2, 0],
    height: 2.2, thickness: 0.08,
    state: 'closed', swing: 1, color: '#7a5230',
  }),
  window: () => ({
    name: 'Janela',
    a: [0, 0], b: [1.5, 0],
    height: 1.2, sill: 0.9, curtains: false, color: '#5b4a3a',
  }),
  light: () => ({
    name: 'Luz',
    type: 'point',
    color: '#ffb46b', useKelvin: true, kelvin: 2700,
    intensity: 6, unit: 'cd',
    distance: 12, decay: 2,
    angle: 0.6, penumbra: 0.4, target: [0, 0, 0],
    castShadow: true, shadowRes: 512, shadowRadius: 3,
    animation: 'none', animSpeed: 1, animStrength: 0.5,
    attachTo: null,
  }),
  sound: () => ({
    name: 'Som',
    url: null, volume: 0.8, loop: true, playing: true,
    refDistance: 2, maxDistance: 40, rolloff: 1, distanceModel: 'inverse', startedAt: 0,
    // música de área: sem direção, volume cheio até "inner" e zero no "radius"; duck = quanto abaixa a música geral
    area: false, radius: 12, inner: 3, duck: 0, bus: '', // bus '' = automático (área → Música, pontual → Efeitos)
  }),
  reverb: () => ({ name: 'Reverb', size: [8, 4, 8], preset: 'cave', wet: 0.6 }),
  note: () => ({ name: 'Nota', title: 'Nota', text: '', icon: '📜', normal: [0, 1, 0] }),
  zone: () => ({
    name: 'Zona',
    shape: 'box', size: [3, 3, 3],
    trap: { enabled: false, armed: true, once: true, sound: 'trap', vfx: 'explosion', damage: '', saveFormula: '', dc: 12, condition: '', message: '' },
  }),
  emitter: () => ({ name: 'Emissor', effect: 'fire', size: [1, 2, 1], intensity: 0.7, color: '#ff8a3d' }),
  template: () => ({
    name: 'Área', shape: 'sphere', length: 6, angle: 53, width: 1.5, height: 6,
    direction: [1, 0, 0], color: '#ff5050',
  }),
  model: () => ({ name: 'Modelo', url: null, castShadow: true, receiveShadow: true, collision: true, materialOverride: null }),
  water: () => ({ name: 'Água', size: [10, 10], shallowColor: '#3bb3c3', deepColor: '#0b2a4a', waveHeight: 0.08, waveSpeed: 1, foam: true, opacity: 0.85 }),
  mirror: () => ({ name: 'Espelho', size: [1.5, 2.2] }),
  probe: () => ({ name: 'Sonda de reflexo', radius: 10 }),
  terrain: () => ({ name: 'Terreno', size: 80, center: [0, 0], res: 160, maxHeight: 3, layers: ['grass', 'dirt', 'stone', 'sand'], tiles: {}, ops: [{ op: 'fill', layer: 'grass' }], grass: { enabled: true, density: 22, height: 0.35, color: '#4c7a31', colorVariance: 0.25, wind: 0.6 } }),
};

export const ENTITY_KINDS = Object.keys(ENTITY_DEFAULTS);

/** Módulos (cliente e servidor) podem criar tipos novos: registerEntityKind('vehicle', () => ({ ... }), 'Veículo'). */
export function registerEntityKind(kind, defaults, label = kind) {
  ENTITY_DEFAULTS[kind] = defaults;
  if (!ENTITY_KINDS.includes(kind)) ENTITY_KINDS.push(kind);
  KIND_LABELS[kind] = label;
}

export const KIND_LABELS = {
  token: 'Token', prop: 'Objeto', wall: 'Parede', door: 'Porta', window: 'Janela', light: 'Luz',
  sound: 'Som espacial', reverb: 'Zona de reverb', note: 'Nota', zone: 'Zona/Armadilha', emitter: 'Emissor de partículas',
  template: 'Área de efeito', model: 'Modelo 3D', water: 'Água', mirror: 'Espelho', probe: 'Sonda de reflexo', terrain: 'Terreno',
};

function merge(def, over) {
  if (!over || typeof over !== 'object') return def;
  for (const [k, v] of Object.entries(over)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && def[k] && typeof def[k] === 'object' && !Array.isArray(def[k])) {
      def[k] = merge(def[k], v);
    } else if (v !== undefined) {
      def[k] = v;
    }
  }
  return def;
}

/** Cria uma entidade completa a partir de kind + overrides. */
export function createEntity(kind, overrides = {}) {
  const f = ENTITY_DEFAULTS[kind];
  if (!f) throw new Error('Tipo de entidade desconhecido: ' + kind);
  const e = merge({ ...COMMON(), ...f() }, overrides);
  e.kind = kind;
  if (kind === 'note' || kind === 'zone') {
    if (overrides.hidden === undefined) e.hidden = true;
  }
  return e;
}

export function createScene(overrides = {}) {
  return merge({
    name: 'Nova cena',
    grid: { size: 1.5, unit: 'm', type: 'square', show: true, color: '#ffffff', opacity: 0.22, diagonal: 'euclid' },
    background: { image: null, width: 30, height: 30, color: '#3b3d40' },
    bounds: { minX: -50, minZ: -50, size: 100 },
    environment: {
      timeOfDay: 14, timeSpeed: 0, sky: true, skyPreset: 'auto', ambient: 1, sunIntensity: 2.2, moonIntensity: 0.35,
      // V8 (S): elevação máxima do sol (graus), anel de cenário ('auto' = pelo tema); cloudCover/skyColor ficam ausentes (= automático)
      sunElevationMax: 45, vista: 'auto',
      fog: { enabled: false, color: '#9aa4b0', density: 0.03, height: 2.5, falloff: 0.6, noise: 0.5 },
    },
    weather: { type: 'none', intensity: 0.5, wind: [0.6, 0.2] },
    vision: { fogOfWar: true, tokenVision: true, globalLight: true },
    entities: {},
  }, overrides);
}

/** Converte unidade de grade em metros. */
export const UNIT_TO_M = { m: 1, ft: 0.3048, in: 0.0254 };
export const UNIT_LABEL = { m: 'm', ft: 'ft', in: 'pol' };

/** Tamanho da célula da grade em metros (grid.size é expresso em grid.unit). */
export function cellMeters(scene) {
  const g = scene?.grid || {};
  return (g.size || 1.5) * (UNIT_TO_M[g.unit] || 1);
}

/** Distância em unidades da cena (considerando a regra de diagonal) entre dois pontos XZ em metros. */
export function sceneDistance(scene, ax, az, bx, bz) {
  const g = scene?.grid || { size: 1.5, unit: 'm', diagonal: 'euclid' };
  const dx = Math.abs(bx - ax), dz = Math.abs(bz - az);
  const conv = 1 / (UNIT_TO_M[g.unit] || 1);
  if (g.diagonal === 'chebyshev' || g.diagonal === 'alt') {
    const cs = cellMeters(scene);
    const nx = Math.round(dx / cs), nz = Math.round(dz / cs);
    const diag = Math.min(nx, nz), straight = Math.max(nx, nz) - diag;
    let cells;
    if (g.diagonal === 'chebyshev') cells = diag + straight;
    else cells = straight + diag + Math.floor(diag / 2); // regra 5-10-5
    return cells * cs * conv;
  }
  return Math.hypot(dx, dz) * conv;
}
