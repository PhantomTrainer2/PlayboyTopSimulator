// Carga visível: os itens do inventário do veículo (pacote I: entity.inventory.items) aparecem dentro da
// caçamba / carroceria / baú em TAMANHO REAL. Itens que vieram de objetos da cena (data.prop) são
// reconstruídos com a própria primitiva; os demais usam um tamanho por tipo (caixa, garrafa, arma longa…)
// com o ícone por cima. Empilhamento simples em prateleiras (linhas no assoalho, depois camadas).
// A carga não tem colisão: quem sobe na caçamba pisa em cima ou passa entre os itens, sem ficar preso.
import * as THREE from 'three';
import { getPrimitive, buildPrimitive } from '../engine/primitives.js';
import { mergeStatic } from '../engine/optimize.js';
import { M, mat, geo, ctex, rbox, cyl } from './kit.js';

const MAX_VISUAL = 24;          // V7 (41): cópias desenhadas no máximo; o resto vira "pilha de N"
const PER_STACK = 6;            // cópias desenhadas de um item empilhado
const sizeCache = new Map();    // primitiva+params → { w, h, d }
const emojiTex = new Map();

function iconTex(icon) {
  let t = emojiTex.get(icon);
  if (!t) {
    t = ctex('cargo-icon' + icon, 128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.font = '92px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(icon || '📦', w / 2, h / 2 + 6);
    });
    emojiTex.set(icon, t);
  }
  return t;
}
const iconMat = icon => mat('cargo-iconm' + icon, () => new THREE.MeshStandardMaterial({ map: iconTex(icon), transparent: true, alphaTest: 0.35, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));

/** Tamanho (m) e aparência de um item genérico pelo tipo/nome. */
function genericLook(it) {
  const n = `${it.name || ''} ${it.kind || ''}`.toLowerCase();
  const kind = it.kind || 'generic';
  if (/rifle|fuzil|espingarda|carabina|escopeta|lan[cç]a|vara|machado|p[aá]\b|enxada|espada longa/.test(n) || (kind === 'weapon' && /longa|rifle/.test(n))) return { w: 0.22, h: 0.1, d: 1.05, mat: M.matte('#3d3326', 0.8), shape: 'long' };
  if (kind === 'weapon') return { w: 0.28, h: 0.08, d: 0.45, mat: M.matte('#2c2c2e', 0.6, 0.4), shape: 'case' };
  if (kind === 'drink' || /garrafa|vinho|cerveja|refri|[aá]gua/.test(n)) return { w: 0.08, h: 0.3, d: 0.08, mat: M.matte('#2f6b3a', 0.25), shape: 'bottle' };
  if (kind === 'ammo' || kind === 'magazine') return { w: 0.3, h: 0.16, d: 0.18, mat: M.matte('#4a5a32', 0.7, 0.3), shape: 'box' };
  if (kind === 'food' || kind === 'ingredient') return { w: 0.34, h: 0.24, d: 0.26, mat: M.matte('#b08a5a', 0.9), shape: 'box' };
  if (kind === 'fruit') return { w: 0.4, h: 0.26, d: 0.3, mat: M.wood('#a07a4a'), shape: 'crate' };
  if (kind === 'seed') return { w: 0.32, h: 0.14, d: 0.22, mat: M.matte('#c9b48a', 0.95), shape: 'sack' };
  if (kind === 'key' || kind === 'phone' || kind === 'battery') return { w: 0.1, h: 0.04, d: 0.07, mat: M.matte('#555', 0.5), shape: 'box' };
  if (kind === 'radio' || kind === 'flashlight' || kind === 'nvg') return { w: 0.12, h: 0.22, d: 0.08, mat: M.matte('#26282b', 0.6), shape: 'box' };
  if (kind === 'potion') return { w: 0.09, h: 0.16, d: 0.09, mat: M.matte('#6a2a8a', 0.2), shape: 'bottle' };
  if (kind === 'grenade') return { w: 0.08, h: 0.12, d: 0.08, mat: M.matte('#3d4a2c', 0.6), shape: 'bottle' };
  if (kind === 'fuse') return { w: 0.1, h: 0.25, d: 0.1, mat: M.matte('#c9c9c9', 0.4, 0.6), shape: 'bottle' };
  const w = Number(it.weight) || 1;
  const s = Math.min(0.9, Math.max(0.25, Math.cbrt(w / 60) * 1.0));     // ~densidade de caixa de papelão
  return { w: s * 1.15, h: s * 0.85, d: s, mat: w > 15 ? M.wood('#8a6038') : M.matte('#b08a5a', 0.9), shape: w > 15 ? 'crate' : 'box' };
}

function genericMesh(it, look) {
  const g = new THREE.Group();
  const { w, h, d } = look;
  let top = h;
  if (look.shape === 'bottle') {
    const body = new THREE.Mesh(cyl(w / 2, w / 2, h * 0.68, 12), look.mat); body.position.y = h * 0.34; g.add(body);
    const neck = new THREE.Mesh(cyl(w * 0.18, w * 0.3, h * 0.32, 10), look.mat); neck.position.y = h * 0.84; g.add(neck);
    return { g, top: null };
  }
  if (look.shape === 'sack') {
    const m = new THREE.Mesh(geo('cargo-sack', () => { const s = new THREE.SphereGeometry(0.5, 14, 10); s.scale(1, 0.55, 0.8); s.translate(0, 0.27, 0); return s; }), look.mat);
    m.scale.set(w, h / 0.55, d / 0.8); g.add(m); top = h * 0.95;
  } else {
    const m = new THREE.Mesh(rbox(w, h, d, Math.min(0.02, h * 0.15)), look.mat); m.position.y = h / 2; g.add(m);
    if (look.shape === 'crate') for (const s of [-1, 1]) { const r = new THREE.Mesh(rbox(w * 1.02, h * 0.12, d * 0.12, 0.01), M.wood('#5a3a20')); r.position.set(0, h * (0.5 + s * 0.3), 0); g.add(r); }
  }
  if (it.icon && Math.min(w, d) > 0.12) {
    const p = new THREE.Mesh(geo('cargo-iconp', () => { const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); return q; }), iconMat(it.icon));
    const s = Math.min(w, d) * 0.7; p.scale.set(s, 1, s); p.position.y = top + 0.003; g.add(p);
  }
  return { g, top };
}

/** Objeto 3D de um item + tamanho real. (V8: exportado — o conteúdo dos baús e o item no chão reaproveitam.) */
export function itemObject(it) {
  const prop = it.data?.prop;
  const prim = prop?.primitive || (it.kind === 'jerrycan' ? 'veh:jerrycan' : it.data?.primitive);
  if (prim && getPrimitive(prim) && !String(prim).startsWith('veh:') || prim === 'veh:jerrycan') {
    try {
      const params = prop?.params || {};
      const b = buildPrimitive(prim, params, {});
      if (b?.object) {
        const o = b.object;
        o.traverse(c => { if (c.isLight) c.visible = false; });
        const sc = prop?.scale || [1, 1, 1];
        o.scale.set(sc[0] || 1, sc[1] || 1, sc[2] || 1);
        const key = prim + JSON.stringify(params) + sc.join(',');
        let sz = sizeCache.get(key);
        if (!sz) {
          const box = new THREE.Box3().setFromObject(o);
          const s = new THREE.Vector3(); box.getSize(s);
          sz = { w: s.x, h: s.y, d: s.z, oy: -box.min.y, ox: -(box.min.x + box.max.x) / 2, oz: -(box.min.z + box.max.z) / 2 };
          sizeCache.set(key, sz);
        }
        const g = new THREE.Group(); o.position.set(sz.ox, sz.oy, sz.oz); g.add(o);
        return { g, w: Math.max(0.05, sz.w), h: Math.max(0.03, sz.h), d: Math.max(0.05, sz.d), dispose: b.dispose };
      }
    } catch (err) { console.warn('[carga] primitiva', prim, err); }
  }
  const look = genericLook(it);
  const { g } = genericMesh(it, look);
  return { g, w: look.w, h: look.h, d: look.d };
}

/** V7 (41): rótulo "pilha de N" (material próprio por contagem, com teto de 999). */
const pileMat = n => { const k = n > 60 ? "60+" : String(n); return mat("cargo-pilem" + k, () => new THREE.MeshStandardMaterial({ map: ctex("cargo-pile" + k, 128, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = "rgba(18,18,18,0.82)"; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.font = "bold 26px Segoe UI, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("pilha de " + k, w / 2, h / 2 + 1); }), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })); };

/** Material com alphaTest dos ícones (para pré-compilar). */
export const cargoWarmMaterial = () => iconMat('📦');

/** Reconstrói a carga visível do veículo (chamar quando o inventário mudar). warm(obj) → Promise: pré-compila.
 *  V7 (41): vale para a caçamba (meta.cargo) e para o porta-malas (meta.trunkCargo). No máximo MAX_VISUAL itens
 *  desenhados; o resto (e o que não cabe) vira UMA "pilha de N" na própria área de carga, sem sair dela. */
export function buildCargo(rt, view, meta, items, warm = null, maxVisual = MAX_VISUAL, fromBack = false) {
  const C = meta.cargo || meta.trunkCargo;
  if (!C) return;
  disposeCargo(rt);
  if (!items?.length) return;
  const parent = C.local || C.attach || view.content;
  const group = new THREE.Group(); group.name = 'cargo'; group.userData.part = true;
  // uma entrada por cópia desenhada (empilháveis viram até PER_STACK cópias); total = unidades reais
  const list = [];
  let total = 0;
  for (const it of items) {
    const q = Math.max(1, Math.round(it.qty || 1));
    total += q;
    const n = Math.min(PER_STACK, q);
    for (let i = 0; i < n && list.length < maxVisual; i++) list.push(it);
  }
  const objs = list.map(it => itemObject(it));
  const W = C.x1 - C.x0, D = C.z1 - C.z0, H = C.h ?? 0.9;
  const gap = 0.03;
  // layout em prateleiras: cada item tenta girar 90° para caber; devolve os que couberam
  const fitAll = (list2, pile) => {
    let layerY = 0, layerH = 0, rowZ = 0, rowD = 0, x = 0;
    const fit = (o, i) => {
      let w = o.w, d = o.d, rot = 0;
      if (w > W && d <= W) { [w, d] = [d, w]; rot = Math.PI / 2; }
      if (d > D && w <= D && rot === 0) { [w, d] = [d, w]; rot = Math.PI / 2; }
      if (x + w > W) { x = 0; rowZ += rowD + gap; rowD = 0; }
      if (rowZ + d > D) { rowZ = 0; rowD = 0; x = 0; layerY += layerH + 0.01; layerH = 0; }
      if (layerY + o.h > H + 0.02 || w > W + 0.01 || d > D + 0.01) return null;
      const p = { o, x: C.x0 + x + w / 2, y: C.y + layerY, z: fromBack ? C.z0 + rowZ + d / 2 : C.z1 - rowZ - d / 2, rot: rot + Math.sin(i * 12.9898) * 0.06 }; // V8: fromBack (recipientes) começa pelo fundo (z0)
      x += w + gap; rowD = Math.max(rowD, d); layerH = Math.max(layerH, o.h);
      return p;
    };
    const out = []; let over = 0;
    for (let i = 0; i < list2.length; i++) { const p = fit(list2[i], i); if (p) out.push(p); else over++; }
    // a pilha usa a última vaga (pegada de uma peça): se não couber, sai uma peça da lista e tenta de novo
    const pileP = pile ? fit(pile, 999) : null;
    return { out, over, pileP, pileOk: !pile || !!pileP };
  };
  // ordem: maiores primeiro (cada um pode girar)
  let drawn = objs.map((o, i) => i).sort((a, b) => objs[b].w * objs[b].d - objs[a].w * objs[a].d).map(i => objs[i]);
  let r = fitAll(drawn, null);
  let pileObj = null;
  if (r.over > 0 || total > list.length) {
    // há mais unidades do que as desenhadas: reserva o lugar da pilha (tira o menor item até ela caber)
    pileObj = makePile(Math.min(W, 0.36), Math.min(D, 0.26), Math.min(H * 0.6, 0.18));
    for (;;) { r = fitAll(drawn, pileObj); if (r.pileOk || !drawn.length) break; drawn = drawn.slice(0, -1); }
  }
  for (const p of r.out) { p.o.g.position.set(p.x, p.y, p.z); p.o.g.rotation.y = p.rot; group.add(p.o.g); }
  const hidden = total - r.out.length;
  if (pileObj && r.pileP && hidden > 0) {
    const p = r.pileP;
    pileObj.g.position.set(p.x, p.y, p.z); pileObj.g.rotation.y = p.rot;
    pileObj.label.material = pileMat(hidden);
    group.add(pileObj.g);
  }
  // uma malha por material (poucos draw calls), sombras e clique → o veículo
  mergeStatic(group, { minGroup: 2 });
  group.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.userData.entityId = view.e.id; c.userData.origMat = c.material; } });
  rt.cargo = { group, objs, trunk: !!meta.trunkCargo && !meta.cargo, drawn: r.out.length, hidden: total - r.out.length, total };
  group.visible = !rt.cargo.trunk || rt.trunkA > 0.2;
  // anexa só depois de compilar os materiais novos (no máximo 1,5 s): sem travada no 1º quadro
  if (warm) Promise.race([warm(group), new Promise(r2 => setTimeout(r2, 1500))]).then(() => { if (rt.cargo?.group === group) parent.add(group); });
  else parent.add(group);
}

/** Caixa de "pilha de N" (o rótulo recebe o material da contagem). */
function makePile(w, d, h) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(rbox(w, h, d, 0.02), M.matte('#b08a5a', 0.9)); box.position.y = h / 2; g.add(box);
  const label = new THREE.Mesh(geo('cargo-pilep', () => { const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); return q; }), pileMat(2));
  label.scale.set(w * 0.8, 1, d * 0.8); label.position.y = h + 0.003; g.add(label);
  return { g, w, h, d, pile: true, label };
}

export function disposeCargo(rt) {
  const c = rt.cargo;
  if (!c) return;
  c.group.removeFromParent();
  c.group.traverse(o => { if (o.isMesh && !o.geometry.userData?.shared) o.geometry.dispose(); });
  for (const o of c.objs) { try { o.dispose?.(); } catch { } }
  rt.cargo = null;
}
