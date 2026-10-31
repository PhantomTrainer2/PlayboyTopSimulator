// Examinar objetos (V5, pedido 89): o objeto flutua no centro da tela de quem escolheu examinar — girar
// (arrastar), aproximar (roda), ver por completo. Vale para objetos do mapa (props e modelos) e para itens do
// inventário que têm forma 3D (objeto pego do chão = data.prop, arma do arsenal, livro/nota, ou um objeto do
// catálogo com o mesmo nome). Só local: copia a forma; o objeto real não muda.
import * as THREE from 'three';
import { getPrimitive, buildPrimitive, listPrimitives } from '../engine/primitives.js';
import { cloneForStage } from './stage.js';

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const BIG = /constru|arquitet|terreno|casa|estrutura|natureza|veic|montaria/i;
let labelIndex = null;
/** Objeto do catálogo com o mesmo nome do item ("Garrafa", "Caveira"…). */
export function primitiveForName(name) {
  if (!labelIndex) {
    labelIndex = new Map();
    for (const d of listPrimitives()) {
      if (BIG.test(d.category || '')) continue;
      const k = norm(d.label);
      if (k.length >= 3 && !labelIndex.has(k)) labelIndex.set(k, d.id);
    }
  }
  const n = norm(name);
  if (!n) return null;
  if (labelIndex.has(n)) return labelIndex.get(n);
  // "Garrafa de vinho" → "garrafa de vinho"/"garrafa"
  const words = n.split(' ');
  for (let k = words.length - 1; k >= 1; k--) { const id = labelIndex.get(words.slice(0, k).join(' ')); if (id) return id; }
  return null;
}

/** Monta a forma de um "prop" (snapshot de entidade: model/primitive/params/material). */
export async function buildFromProp(app, p) {
  if (!p) return null;
  if (p.model) {
    const r = await app.assets.loadModel(p.model, p.modelName);
    return { object: r.scene, dispose: null };
  }
  if (p.primitive && getPrimitive(p.primitive)) {
    const reg = buildPrimitive(p.primitive, p.params || {}, { assets: app.assets, entity: p, isGM: app.store.isGM, material: p.material });
    if (!reg?.object) return null;
    return { object: reg.object, dispose: reg.dispose };
  }
  return null;
}

/** O item tem forma 3D para examinar? (síncrono — decide se mostra o botão) */
export function itemShape(app, it) {
  if (!it) return null;
  if (it.data?.prop && (it.data.prop.model || getPrimitive(it.data.prop.primitive))) return 'prop';
  if (it.kind === 'weapon' && it.data?.weaponId) return 'weapon';
  if (it.data?.model && typeof it.data.model === 'string') return 'model';
  if (primitiveForName(it.name)) return 'name';
  return null;
}

/** Examina um objeto do mapa. */
export async function examineEntity(app, stage, e) {
  if (!e) return;
  const v = app.scenes.view(e.id);
  let src = v?.content || null, fresh = null;
  if (!src) { fresh = await buildFromProp(app, e); src = fresh?.object || null; }
  if (!src) throw new Error('Este objeto não tem forma 3D para examinar.');
  const { object, dispose } = await cloneForStage(src);
  const wrap = new THREE.Group();
  wrap.add(object);
  const s = e.scale || [1, 1, 1];
  wrap.scale.set(Math.abs(s[0]) || 1, Math.abs(s[1]) || 1, Math.abs(s[2]) || 1);
  wrap.rotation.y = -0.5; // um pouco de lado: dá noção de volume já na abertura
  const name = String(e.name || getPrimitive(e.primitive)?.label || 'Objeto');
  await stage.show({
    title: `🔍 ${name}`, subtitle: 'Examinando (só na sua tela)', object: wrap,
    controller: { rotate: 'free', autoSpin: true, float: true, dispose: () => { dispose(); fresh?.dispose?.(); } },
  });
}

/** Examina um item do inventário (forma do item). */
export async function examineItem(app, stage, it) {
  const kind = itemShape(app, it);
  let built = null;
  if (kind === 'prop') built = await buildFromProp(app, it.data.prop);
  else if (kind === 'model') built = await buildFromProp(app, { model: it.data.model });
  else if (kind === 'weapon') {
    const W = await import('../engine/weapons.js');
    const def = W.resolveWeapon(app, it.data.weaponId);
    if (def) { const r = await W.buildWeaponObject(def, app); built = { object: r.object }; }
  } else if (kind === 'name') {
    const id = primitiveForName(it.name);
    built = await buildFromProp(app, { primitive: id, params: getPrimitive(id)?.defaults || {} });
  }
  if (!built?.object) throw new Error('Este item não tem forma 3D para examinar.');
  const { object, dispose } = await cloneForStage(built.object);
  const wrap = new THREE.Group();
  wrap.add(object);
  const sc = it.data?.prop?.scale;
  if (Array.isArray(sc)) wrap.scale.set(Math.abs(sc[0]) || 1, Math.abs(sc[1]) || 1, Math.abs(sc[2]) || 1);
  if (kind === 'weapon') wrap.rotation.set(0.2, Math.PI / 2 - 0.3, 0); // a lâmina/cano (eixo z da arma) de lado para a câmera
  else wrap.rotation.y = -0.5;
  await stage.show({
    title: `🔍 ${it.icon || ''} ${it.name}`.replace(/\s+/g, ' '), subtitle: it.desc ? String(it.desc).slice(0, 140) : 'Examinando (só na sua tela)', object: wrap,
    controller: { rotate: 'free', autoSpin: true, float: true, dispose: () => { dispose(); built.dispose?.(); } },
  });
}
