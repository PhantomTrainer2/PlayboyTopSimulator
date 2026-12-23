// Registro de "primitivas" procedurais para objetos (props): pacotes de assets, arquitetura
// (pisos, telhados, escadas), natureza (árvores) etc. Cada módulo registra seus construtores e o
// PropView consulta este registro pelo id em entity.primitive.
//
// registerPrimitive(id, {
//   label, category, icon,                  // exibição na biblioteca (spawn rápido)
//   build(params, ctx) → THREE.Object3D | { object, tick?(dt, t), dispose?() },
//   defaults?: {...},                       // parâmetros padrão (entity.params)
//   collider?: 'box' | 'none' | 'markers',  // colisão padrão ao criar
//   surface?: 'grass'|'dirt'|'stone'|'wood'|'metal'|'sand'|'snow'|'carpet'|'water',
//   light?: { color, intensity, distance, offset:[x,y,z], animation, kelvin? },   // cria luz junto
//   emitter?: { effect, offset:[x,y,z], size:[x,y,z], intensity, color },       // cria partículas junto
//   interact?: { type, state, ... },        // interação padrão (baú, alavanca...)
//   hidden?: true,                          // não aparece na biblioteca (uso interno/geradores)
// })
const REGISTRY = new Map();

export function registerPrimitive(id, def) {
  if (!id || !def || typeof def.build !== 'function') throw new Error('Primitiva inválida: ' + id);
  REGISTRY.set(id, { id, category: 'Outros', icon: '📦', label: id, ...def });
}

export function getPrimitive(id) { return REGISTRY.get(id) || null; }

/** V9 (F3P-1): todos os ids registrados, inclusive os ocultos (gerador de shared/propBoxes.js). */
export function primitiveIds() { return [...REGISTRY.keys()]; }

/** Lista para a interface: [{ id, label, category, icon }] (sem as ocultas). */
export function listPrimitives() {
  return [...REGISTRY.values()].filter(d => !d.hidden);
}

/** Categorias na ordem de registro. */
export function primitiveCategories() {
  const out = [];
  for (const d of REGISTRY.values()) if (!d.hidden && !out.includes(d.category)) out.push(d.category);
  return out;
}

/** Normaliza o retorno de build() para { object, tick, dispose }. */
export function buildPrimitive(id, params = {}, ctx = {}) {
  const def = REGISTRY.get(id);
  if (!def) return null;
  const res = def.build({ ...(def.defaults || {}), ...(params || {}) }, ctx);
  if (!res) return null;
  if (res.isObject3D) return { object: res, tick: null, dispose: null, def };
  return { object: res.object, tick: res.tick || null, dispose: res.dispose || null, def };
}
