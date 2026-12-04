// V8 (2.4b) — item largado no chão com o MODELO 3D real. O servidor continua criando o saquinho (`pack:sack` com
// `inventory.dropped`: pegar, ler livro, etc. dependem dele); só a VISTA muda:
//   · 1 item e uma forma resolvível (objeto pego do chão, arma, modelo, objeto do catálogo com o mesmo nome) → o modelo
//     real, em tamanho natural (compensa a escala 0,5 do saquinho), deitado no chão e apoiado nele;
//   · 1 item sem forma → um corpo simples do tipo (garrafa, caixa…) quando o tipo tem aparência conhecida; senão o saco;
//   · 2 ou mais itens → o saco/pilha.
// Atualiza sozinho quando a lista muda (tick a ~4 Hz, só compara uma assinatura). Importações pesadas são dinâmicas:
// nada disto custa no carregamento da página.
import * as THREE from 'three';

const SIG = it => `${it.id}:${it.qty || 1}:${it.name || ''}`;
// tipos com aparência procedural conhecida (vehicles/cargo.js genericLook) quando não há modelo próprio
const LOOK_KINDS = new Set(['drink', 'potion', 'ammo', 'magazine', 'food', 'fruit', 'key', 'phone', 'battery', 'radio', 'flashlight', 'nvg', 'grenade', 'fuse', 'weapon']);
const MAX_DIM = 0.7, MIN_DIM = 0.1;

/** Normaliza um objeto 3D: tamanho (0,1–0,7 m), deitado (se alto e fino) e apoiado no chão, centrado em x/z. */
function settle(obj) {
  const wrap = new THREE.Group();
  wrap.add(obj);
  const box = new THREE.Box3();
  const measure = () => { wrap.updateMatrixWorld(true); box.setFromObject(wrap); return box.getSize(new THREE.Vector3()); };
  let s = measure();
  if (s.y > Math.max(s.x, s.z) * 1.6) { obj.rotation.z = Math.PI / 2; s = measure(); } // garrafa/arma em pé: deita
  const m = Math.max(s.x, s.y, s.z) || 1;
  const k = m > MAX_DIM ? MAX_DIM / m : m < MIN_DIM ? Math.min(3, MIN_DIM / m) : 1;
  wrap.scale.setScalar(k);
  measure();
  const c = box.getCenter(new THREE.Vector3());
  const out = new THREE.Group();
  wrap.position.set(-c.x, -box.min.y, -c.z);
  out.add(wrap);
  return out;
}

/** Modelo 3D de um item (Promise → { g, dispose } | null). */
async function buildItemModel(app, it) {
  const [E, C] = await Promise.all([import('../books/examine.js'), import('../vehicles/cargo.js')]);
  const shape = E.itemShape(app, it);
  let built = null;
  try {
    if (shape === 'prop') built = await E.buildFromProp(app, it.data.prop);
    else if (shape === 'model') built = await E.buildFromProp(app, { model: it.data.model });
    else if (shape === 'weapon') {
      const W = await import('../engine/weapons.js');
      const def = W.resolveWeapon(app, it.data.weaponId);
      if (def) { const r = await W.buildWeaponObject(def, app); built = { object: r.object, dispose: null }; }
    } else if (shape === 'name') {
      const id = E.primitiveForName(it.name);
      built = await E.buildFromProp(app, { primitive: id, params: (await import('../engine/primitives.js')).getPrimitive(id)?.defaults || {} });
    }
  } catch (err) { console.warn('[item no chão] modelo', err); }
  if (!built?.object) {
    // sem forma própria: modelo pequeno de "item" (moedas, ossos, gemas, lâmina…) — inventory/itemModels.js
    try {
      const H = await import('./itemModels.js');
      const hint = H.hintFor(app, it);
      if (hint) built = await E.buildFromProp(app, { primitive: hint.primitive, params: hint.params });
    } catch (err) { console.warn('[item no chão] sugestão', err); }
  }
  if (built?.object) {
    const sc = it.data?.prop?.scale;
    if (Array.isArray(sc) && shape === 'prop') built.object.scale.set(Math.abs(sc[0]) || 1, Math.abs(sc[1]) || 1, Math.abs(sc[2]) || 1);
    built.object.traverse(o => { if (o.isLight) o.visible = false; });
    return { g: settle(built.object), dispose: built.dispose || null };
  }
  if (LOOK_KINDS.has(it.kind)) {
    const o = C.itemObject(it);
    if (o?.g) return { g: settle(o.g), dispose: o.dispose || null };
  }
  return null;
}

/**
 * Vista do saquinho largado. `plain()` devolve o modelo do saco (como era). → { object, tick, dispose } (primitiva).
 */
export function droppedSackView(plain, ctx) {
  const root = new THREE.Group();
  const sackG = plain();
  const modelG = new THREE.Group();
  modelG.visible = false;
  root.add(sackG, modelG);
  root.userData.animated = true;
  const app = globalThis.vtt;
  let sig = null, t = 0, gen = 0, disposed = false, cur = null;
  const live = () => (ctx?.entity?.id && app?.store?.entity?.(ctx.entity.id)) || ctx?.entity || null;
  const clearModel = () => {
    if (!cur) return;
    cur.g.removeFromParent();
    try { cur.dispose?.(); } catch { /* compartilhado */ }
    cur = null;
  };
  const showSack = () => { clearModel(); modelG.visible = false; sackG.visible = true; };
  function refresh(e, items) {
    const my = ++gen;
    if (items.length !== 1) { showSack(); return; }
    buildItemModel(app, items[0]).then(async res => {
      if (disposed || my !== gen) { res?.dispose?.(); return; }
      if (!res) { showSack(); return; }
      // pré-compila os materiais antes de aparecer (sem travada no 1º quadro); no máximo 1,5 s
      try { await Promise.race([app.scenes?.warmObject?.(res.g), new Promise(r => setTimeout(r, 1500))]); } catch { /* segue */ }
      if (disposed || my !== gen) { res.dispose?.(); return; }
      clearModel();
      const sx = Math.abs(e?.scale?.[0]) || 1, sy = Math.abs(e?.scale?.[1]) || 1, sz = Math.abs(e?.scale?.[2]) || 1;
      modelG.scale.set(1 / sx, 1 / sy, 1 / sz); // tamanho natural, não o do saquinho (escala 0,5)
      res.g.traverse(o => { if (o.isMesh) { o.userData.entityId = e?.id; o.castShadow = false; o.receiveShadow = true; } });
      modelG.add(res.g);
      cur = res;
      sackG.visible = false;
      modelG.visible = true;
    }).catch(err => { console.warn('[item no chão]', err); showSack(); });
  }
  const tick = dt => {
    if (sig !== null && (t += dt) < 0.25) return;
    t = 0;
    const e = live();
    const items = e?.inventory?.items || [];
    const s = items.map(SIG).join('|');
    if (s === sig) return;
    sig = s;
    refresh(e, items);
  };
  const dispose = () => { disposed = true; gen++; clearModel(); };
  return { object: root, tick, dispose };
}
