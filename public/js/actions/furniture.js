// Mobília: sentar (bancos, cadeiras, sofás, tronos, camas, chão), deitar/dormir/cochilar na cama,
// esconder embaixo da cama e no guarda-roupa (token.concealed → o servidor esconde dos outros jogadores),
// trocar de roupa no guarda-roupa (catálogo do pacote A se existir; senão roupas simples por cor).
import * as THREE from 'three';
import { h, openWindow, closeWindow } from '../ui/dom.js';
import { B, r3, flatDist, sleep, synth, updateToken, tokenH, flushMove } from './util.js';
import { TINT_OUTFITS, showBubble } from './poses.js';
import { structureBetween } from '../shared/reach.js'; // V9 (2.1h)
import { distPointSegment } from '../shared/geometry.js';
import { seatClash } from '../shared/seats.js'; // V9 (3.1): um lugar, uma pessoa

// assentos: [x, z] locais (frente = +Z), altura do assento (m, antes da escala); camas: cabeceira em -Z
const SPEC = {
  'pack:sofa': { type: 'seat', seats: [[-0.5, 0.14], [0.5, 0.14]], h: 0.57, recline: 0.1 },
  'pack:armchair': { type: 'seat', seats: [[0, 0.14]], h: 0.57, recline: 0.1 },
  'pack:bench-park': { type: 'seat', seats: [[-0.55, 0.02], [0, 0.02], [0.55, 0.02]], h: 0.48, recline: 0.05 },
  'pack:bench-wood': { type: 'seat', seats: [[-0.6, 0], [0, 0], [0.6, 0]], h: 0.5, both: true },
  'pack:chair-modern': { type: 'seat', seats: [[0, 0.04]], h: 0.48 },
  'pack:chair-wood': { type: 'seat', seats: [[0, 0.04]], h: 0.5 },
  'pack:office-chair': { type: 'seat', seats: [[0, 0.03]], h: 0.51 },
  'pack:wheelchair': { type: 'seat', seats: [[0, 0.06]], h: 0.53 },
  'pack:stool': { type: 'seat', seats: [[0, 0]], h: 0.5, any: true },
  'pack:throne': { type: 'seat', seats: [[0, 0.12]], h: 0.76, recline: 0.06 },
  'pack:toilet': { type: 'seat', seats: [[0, 0.08]], h: 0.44 },
  'pack:hay-bale': { type: 'seat', seats: [[-0.25, 0], [0.25, 0]], h: 0.5, both: true },
  'pack:stump': { type: 'seat', seats: [[0, 0]], h: 0.5, any: true },
  'pack:log': { type: 'seat', seats: [[-0.6, 0], [0.6, 0]], h: 0.47, both: true },
  'pack:bed-double': { type: 'bed', slots: [-0.4, 0.4], top: 0.69, width: 1.6 },
  'pack:bed-single': { type: 'bed', slots: [0], top: 0.69, width: 0.95 },
  'pack:bed-medieval': { type: 'bed', slots: [-0.35, 0.35], top: 0.72, width: 1.4 },
  'pack:hospital-bed': { type: 'bed', slots: [0], top: 0.75, width: 0.9 },
  'pack:stretcher': { type: 'bed', slots: [0], top: 0.88, width: 0.6, noUnder: true },
  'pack:coffin': { type: 'bed', slots: [0], top: 0.4, width: 0.6, noUnder: true },
  'pack:wardrobe-modern': { type: 'wardrobe' },
  'pack:wardrobe-old': { type: 'wardrobe' },
  'pack:locker': { type: 'wardrobe', noOutfit: true },
};
const RX_BED = /\b(bed|cama|beliche|futon|maca)\b|bed-|cama-/i;
const RX_SEAT = /chair|cadeira|bench|banco|sof[aá]|stool|banquinho|banqueta|throne|trono|poltrona|armchair|pufe|puff|toilet|vaso sanit|seat|assento/i;
const RX_WARDROBE = /wardrobe|guarda.?roupa|arm[aá]rio|closet|locker|roupeiro/i;

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

/** Caixa do conteúdo no espaço local do objeto (sem a escala da raiz). */
export function localBox(view) {
  if (view._actBox && view._actBoxFor === view.content) return view._actBox;
  const box = new THREE.Box3();
  if (!view.content) return box;
  view.root.updateMatrixWorld(true);
  _inv.copy(view.root.matrixWorld).invert();
  view.content.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(_m.multiplyMatrices(_inv, o.matrixWorld)));
  });
  view._actBox = box; view._actBoxFor = view.content;
  return box;
}

/** Especificação do móvel (tabela ou dedução pelo nome + caixa). */
export function furnitureSpec(app, prop) {
  if (!prop || prop.kind !== 'prop') return null;
  if (SPEC[prop.primitive]) return SPEC[prop.primitive];
  const txt = `${prop.primitive || ''} ${prop.name || ''} ${prop.modelName || ''}`;
  const view = app.scenes.view(prop.id);
  if (!view?.content) return null;
  const box = localBox(view), size = box.getSize(new THREE.Vector3());
  if (RX_WARDROBE.test(txt) && size.y > 1.2) return { type: 'wardrobe', auto: true };
  if (RX_BED.test(txt) && Math.max(size.x, size.z) > 1.4) {
    const wide = Math.min(size.x, size.z);
    return { type: 'bed', slots: wide > 1.3 ? [-wide / 4, wide / 4] : [0], top: null, width: wide, alongX: size.x > size.z, auto: true };
  }
  if (RX_SEAT.test(txt) && size.y < 2.4) {
    const n = Math.max(1, Math.min(4, Math.round(size.x / 0.62)));
    const seats = Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * (size.x / n), (box.min.z + box.max.z) / 2 + 0.04]);
    return { type: 'seat', seats, h: null, auto: true, any: Math.abs(size.x - size.z) < 0.15 && size.y < 0.8 };
  }
  return null;
}

const toWorld = (view, x, y, z) => view.root.localToWorld(new THREE.Vector3(x, y, z));
function worldDir(view, x, z) {
  const d = new THREE.Vector3(x, 0, z).applyQuaternion(view.root.quaternion);
  d.y = 0;
  return d.normalize();
}
// V9 (3.1): vale também para quem foi gerado sem `slot` (conta a distância entre os corpos)
const occupied = (app, propId, slot, exceptId, w) => Object.values(app.store.scene?.entities || {}).some(t => t.kind === 'token' && t.id !== exceptId && seatClash({ position: [w.x, w.y, w.z], furniture: { id: propId, slot } }, t));

/** Escolhe o lugar livre mais perto do clique (ou do token). */
function pickSlot(app, view, list, toLocal, near, tokenId) {
  let best = -1, bd = Infinity;
  list.forEach((p, i) => {
    const w = toLocal(p);
    if (occupied(app, view.e.id, i, tokenId, w)) return;
    const d = near ? Math.hypot(w.x - near[0], w.z - near[2]) : i;
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** Vai até o ponto antes de usar o móvel (se estiver longe). V6 (20): vai andando (sem atravessar parede) e, se o
 *  móvel ficou do outro lado de uma parede/porta fechada, avisa e devolve false. */
async function approach(app, tok, stand, propId = null) {
  const d = flatDist(tok.position, stand);
  if (d >= 1.6) {
    B.suppressStand.add(tok.id);
    try {
      let to = stand;
      try { to = app.physics.constrain(tok, tok.position, stand).pos || stand; } catch { /* sem física */ }
      await app.store.moveToken(tok.id, to.map(r3), Math.atan2(stand[2] - tok.position[2], stand[0] - tok.position[0]));
      await sleep(Math.min(1200, 250 + d * 120));
    } finally { setTimeout(() => B.suppressStand.delete(tok.id), 800); }
  }
  const msg = propId && app.reach?.check(app.store.entity(propId), tok.id);
  if (msg) { app.toast(msg, 'info'); return false; }
  return true;
}

const surfaceTop = (app, x, z, top) => app.scenes.surfaceHeightAt(x, z, top + 0.2);

// ---------------------------------------------------------------- sentar
// V9 (2.1h): ponto de levantar LIVRE — o 1º candidato (direções na ordem, a `dist`, `dist + 0,25`, `+ 0,6` e `+ 1,1`) sem parede/porta/janela fechada
// entre o assento e ele (altura da mão), com chão no MESMO andar (desnível ≤ 0,45 m) e sem o corpo (raio do token, faixa
// base..base+1,7) sobrepor parede ou entrar em objeto (inclusive o próprio móvel: banco comprido). Nenhum livre → null (quem chama usa a posição
// atual do token; `approach` ainda confere o alcance, então não dá para sentar através de parede).
function freeStand(app, tok, view, seat, base, dirs, dist) {
  const all = Object.values(app.store.scene?.entities || {}), skip = new Set([tok.id]); // o PRÓPRIO móvel conta: em pé em cima/dentro do banco ou da cama não vale
  const r = app.physics?.radiusOf?.(tok) ?? 0.25;
  const blocked = (x, z) => {
    const segs = app.physics?.near ? [...app.physics.near(x, z, 3)] : []; // 3 m: o contorno inteiro de um objeto grande (escada, mesa comprida) tem que vir junto
    const byId = new Map();
    for (const s of segs) {
      if (!s.move || skip.has(s.id) || (s.top !== undefined && (s.top <= base + 0.05 || s.bottom >= base + 1.7))) continue;
      if (distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]).d < (s.thickness || 0) / 2 + r - 0.01) return true;
      if (!s.thickness && s.id) { let l = byId.get(s.id); if (!l) byId.set(s.id, l = []); l.push(s); }
    }
    for (const l of byId.values()) { if (l.length < 3) continue; /* contorno FECHADO de objeto (sem espessura: cada ponta encosta na ponta de outro segmento) com o ponto do lado de dentro de todos; a escada (U aberto) não conta: senão tudo à esquerda dela seria "dentro" */ const same = (p, q) => Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[1] - q[1]) < 1e-3; if (!l.every(s => [s.a, s.b].every(P => l.some(o => o !== s && (same(P, o.a) || same(P, o.b)))))) continue; let sg = 0, inside = true; for (const s of l) { const c = (s.b[0] - s.a[0]) * (z - s.a[1]) - (s.b[1] - s.a[1]) * (x - s.a[0]); const k = c > 0 ? 1 : -1; if (sg && k !== sg) { inside = false; break; } sg = k; } if (inside) return true; }
    return false;
  };
  for (const ks of [[dist, dist + 0.25], [dist + 0.6, dist + 1.1]]) for (const d of dirs) for (const k of ks) { // 2ª passada (mais longe) só se o perto estiver tomado (banco sob escada, ao lado de mesa)
    const p = seat.clone().addScaledVector(d, k);
    if (structureBetween(all, [seat.x, base + 1, seat.z], [p.x, base + 1, p.z], skip)) continue;
    if (Math.abs(app.scenes.surfaceHeightAt(p.x, p.z, base + 0.6, tok.id) - base) > 0.45) continue; // sem chão neste andar (beira de mezanino, vão de escada)
    if (!blocked(p.x, p.z)) return p;
  }
  return null;
}

/** V9 (2.1h): cadeira encostada na parede → avança o assento (até 0,3 m) para as costas ficarem a raio + 3 cm da face da parede de trás. */
function clearBack(app, tok, seat, face, base) {
  const need = (app.physics?.radiusOf?.(tok) ?? 0.25) + 0.03; let push = 0;
  for (const s of app.physics?.near?.(seat.x, seat.z, 1) || []) {
    if (!s.move || !s.thickness || app.store.entity(s.id)?.kind !== 'wall' || (s.top !== undefined && (s.top <= base + 0.6 || s.bottom >= base + 1.5))) continue;
    const q = distPointSegment(seat.x, seat.z, s.a[0], s.a[1], s.b[0], s.b[1]);
    const back = q.d > 0.02 ? -((q.cx - seat.x) * face.x + (q.cz - seat.z) * face.z) / q.d : 1; // 1 = bem atrás; parede ao lado ou à frente não conta
    if (back > 0.5) push = Math.max(push, (need + s.thickness / 2 - q.d) / back);
  }
  return Math.min(0.3, push);
}

export async function sit(app, tokenId, propId = null, near = null) {
  const tok = app.store.entity(tokenId);
  if (!tok) return;
  if (!propId) { // sentar no chão
    const { setPose } = await import('./movement.js');
    return setPose(app, tokenId, 'sit_floor');
  }
  await flushMove(app, tokenId); // V9 (2.1h)
  const view = app.scenes.view(propId), spec = furnitureSpec(app, view?.e);
  if (!view || !spec) return;
  if (spec.type === 'bed') return useBed(app, tokenId, propId, 'sit', near);
  if (spec.type !== 'seat') return;
  const slot = pickSlot(app, view, spec.seats, p => toWorld(view, p[0], 0, p[1]), near || tok.position, tokenId);
  if (slot < 0) return app.toast('🪑 Não há lugar livre.', 'info');
  const [sx, sz] = spec.seats[slot];
  const seat = toWorld(view, sx, 0, sz);
  const base = view.root.position.y;
  let hgt = spec.h != null ? spec.h * view.root.scale.y : surfaceTop(app, seat.x, seat.z, base + localBox(view).max.y * view.root.scale.y) - base;
  hgt = Math.max(0.2, Math.min(1.2, hgt));
  let face = worldDir(view, 0, 1);
  if (spec.any) face = new THREE.Vector3(tok.position[0] - seat.x, 0, tok.position[2] - seat.z).normalize();
  else if (spec.both) {
    const local = view.root.worldToLocal(new THREE.Vector3(...tok.position));
    if (local.z < sz) face = worldDir(view, 0, -1);
  }
  if (face.lengthSq() < 1e-4) face.set(1, 0, 0);
  if (spec.both && clearBack(app, tok, seat, face.clone().negate(), base) > 0) face.negate(); // V9 (2.1h): banco de dois lados colado na parede: senta de costas para ela
  seat.addScaledVector(face, clearBack(app, tok, seat, face, base)); // V9 (2.1h)
  const side = worldDir(view, 1, 0);
  const stand = freeStand(app, tok, view, seat, base, [face, side, side.clone().negate(), face.clone().negate()], 0.75) || new THREE.Vector3(tok.position[0], base, tok.position[2]); // V9 (2.1h)
  const standArr = [r3(stand.x), r3(app.scenes.surfaceHeightAt(stand.x, stand.z, base + 0.6)), r3(stand.z)];
  if (!(await approach(app, tok, standArr, propId))) return;
  await updateToken(app, tokenId, {
    position: [r3(seat.x), r3(base), r3(seat.z)], facing: r3(Math.atan2(face.z, face.x)), pose: 'sit',
    furniture: { id: propId, slot, mode: 'sit', h: r3(hgt), recline: spec.recline || 0, stand: standArr }, anim: { name: 'sit', t: Date.now() },
  }).catch(err => app.toast(err.message, 'error'));
  synth(app, 'rustle', [seat.x, base + hgt, seat.z], 0.35);
}

// ---------------------------------------------------------------- cama
/** mode: 'sit' (beirada) | 'lie' | 'sleep' | 'nap' | 'hide-under' */
export async function useBed(app, tokenId, propId, mode, near = null) {
  const tok = app.store.entity(tokenId);
  const view = app.scenes.view(propId), spec = furnitureSpec(app, view?.e);
  if (!tok || !view || spec?.type !== 'bed') return;
  await flushMove(app, tokenId); // V9 (2.1h)
  const box = localBox(view);
  const alongX = !!spec.alongX;
  const slotPos = s => (alongX ? toWorld(view, 0.2, 0, s) : toWorld(view, s, 0, 0.2)); // corpo um pouco para os pés (cabeça no travesseiro)
  const hide = mode === 'hide-under';
  const slot = hide ? 0 : pickSlot(app, view, spec.slots, slotPos, near || tok.position, tokenId);
  if (slot < 0) return app.toast('🛏️ A cama está ocupada.', 'info');
  const sv = spec.slots[slot] ?? 0;
  const center = hide ? toWorld(view, 0, 0, 0.05) : slotPos(sv);
  const head = alongX ? worldDir(view, -1, 0) : worldDir(view, 0, -1);
  const base = view.root.position.y;
  let top = spec.top != null ? spec.top * view.root.scale.y : surfaceTop(app, center.x, center.z, base + box.max.y * view.root.scale.y) - base;
  top = Math.max(0.15, Math.min(1.4, top));
  // ponto para levantar: ao lado da cama, do lado do lugar
  const halfW = (spec.width || (alongX ? box.max.z - box.min.z : box.max.x - box.min.x)) / 2 * view.root.scale.x;
  const sideSign = sv >= 0 ? 1 : -1;
  const sideDir = alongX ? worldDir(view, 0, sideSign) : worldDir(view, sideSign, 0);
  const stand = freeStand(app, tok, view, center, base, [sideDir, sideDir.clone().negate(), head.clone().negate()], halfW + 0.45) || new THREE.Vector3(tok.position[0], base, tok.position[2]); // V9 (2.1h)
  const standArr = [r3(stand.x), r3(app.scenes.surfaceHeightAt(stand.x, stand.z, base + 0.6)), r3(stand.z)];
  if (!(await approach(app, tok, standArr, propId))) return;
  const fur = { id: propId, slot, mode, h: r3(top), dir: [r3(head.x), r3(head.z)], tilt: 0.12, stand: standArr };
  let changes;
  if (mode === 'sit') {
    const edge = center.clone().addScaledVector(sideDir, halfW * 0.55);
    changes = { position: [r3(edge.x), r3(base), r3(edge.z)], facing: r3(Math.atan2(sideDir.z, sideDir.x)), pose: 'sit', furniture: { ...fur, h: r3(top - 0.05) }, anim: { name: 'sit', t: Date.now() } };
  } else if (hide) {
    changes = { position: [r3(center.x), r3(base), r3(center.z)], facing: r3(Math.atan2(-head.z, -head.x)), pose: 'hidden', concealed: true, furniture: { ...fur, h: 0.03 } };
  } else {
    changes = { position: [r3(center.x), r3(base), r3(center.z)], facing: r3(Math.atan2(-head.z, -head.x)), pose: mode === 'lie' ? 'lie' : 'sleep', furniture: fur, anim: { name: mode === 'lie' ? 'lie' : 'sleep', t: Date.now() } };
    if (mode !== 'lie') changes.expression = 'sleep';
  }
  await updateToken(app, tokenId, changes).catch(err => app.toast(err.message, 'error'));
  synth(app, 'rustle', [center.x, base + top, center.z], 0.5);
  if (hide) app.toast('🙈 Escondido embaixo da cama — só você e o mestre veem seu token. Ande para sair.', 'info', 5000);
  if (mode === 'nap') {
    // cochilo: acorda sozinho depois de um tempo
    const wake = 45000 + Math.random() * 30000;
    setTimeout(() => {
      const e = app.store.entity(tokenId);
      if (e?.pose === 'sleep' && e.furniture?.mode === 'nap') {
        updateToken(app, tokenId, { pose: 'lie', expression: null, 'furniture.mode': 'lie' }).catch(() => { });
        app.playFx({ type: 'act.bubble', id: tokenId, icon: '🥱' });
      }
    }, wake);
  }
}

// ---------------------------------------------------------------- guarda-roupa
export async function hideIn(app, tokenId, propId) {
  const tok = app.store.entity(tokenId), view = app.scenes.view(propId);
  if (!tok || !view) return;
  await flushMove(app, tokenId); // V9 (2.1h)
  const box = localBox(view);
  const front = worldDir(view, 0, 1);
  const c = toWorld(view, (box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2);
  const base = view.root.position.y;
  const stand = freeStand(app, tok, view, c, base, [front, worldDir(view, 1, 0), worldDir(view, -1, 0)], ((box.max.z - box.min.z) / 2 + 0.5) * view.root.scale.z) || new THREE.Vector3(tok.position[0], base, tok.position[2]); // V9 (2.1h)
  const standArr = [r3(stand.x), r3(app.scenes.surfaceHeightAt(stand.x, stand.z, base + 0.6)), r3(stand.z)];
  if (!(await approach(app, tok, standArr, propId))) return;
  app.audio?.playOneShot('door-open', { position: [c.x, base + 1, c.z], volume: 0.6 });
  await updateToken(app, tokenId, {
    position: [r3(c.x), r3(base), r3(c.z)], facing: r3(Math.atan2(front.z, front.x)), pose: 'hidden', concealed: true,
    furniture: { id: propId, mode: 'hide-in', h: 0, stand: standArr },
  }).catch(err => app.toast(err.message, 'error'));
  setTimeout(() => app.audio?.playOneShot('door-close', { position: [c.x, base + 1, c.z], volume: 0.6 }), 450);
  app.toast('🙈 Escondido no guarda-roupa — só você e o mestre veem seu token. Ande para sair.', 'info', 5000);
}

/**
 * Lista de roupas. Bonecos do pacote A: conjuntos (app.characters.OUTFIT_SETS → token.outfit = id) ou peças
 * (app.characters.OUTFITS → token.outfit = { clothes: { slot: id } }); demais tokens: roupas simples por cor.
 */
const SLOT_LABEL = { top: 'Parte de cima', over: 'Casaco', bottom: 'Parte de baixo', shoes: 'Calçado', gloves: 'Luvas', shoulders: 'Ombreiras', head: 'Cabeça' };
function outfitList(app, e) {
  const C = app.characters;
  if (C && e.media?.type === 'doll') {
    const sets = C.OUTFIT_SETS;
    if (Array.isArray(sets) && sets.length) return sets.filter(o => o?.id).map(o => ({ id: o.id, label: o.label || o.name || o.id, icon: o.icon || '👔', value: o.id }));
    const O = C.OUTFITS;
    if (Array.isArray(O) && O.length) return O.filter(o => o?.id && o.id !== 'none').map(o => ({ id: `${o.slot || ''}:${o.id}`, label: `${SLOT_LABEL[o.slot] || o.slot || 'Roupa'}: ${o.label || o.id}`, icon: '👕', value: o.slot ? { clothes: { [o.slot]: o.id } } : o.id }));
  }
  return TINT_OUTFITS.map(o => ({ ...o, value: o.id || null }));
}

export function outfitDialog(app, tokenId, propId = null) {
  const e = app.store.entity(tokenId);
  if (!e) return;
  const list = outfitList(app, e);
  const wid = 'act-outfit-' + tokenId;
  const cur = typeof e.outfit === 'string' ? e.outfit : '';
  const pick = o => {
    closeWindow(wid);
    let value = o.value;
    // peça avulsa: soma às outras peças já trocadas
    if (value && typeof value === 'object' && e.outfit && typeof e.outfit === 'object') value = { ...e.outfit, clothes: { ...(e.outfit.clothes || {}), ...(value.clothes || {}) } };
    app.playFx({ type: 'act.change', id: tokenId, propId });
    setTimeout(() => updateToken(app, tokenId, { outfit: value ?? null }).catch(err => app.toast(err.message, 'error')), 700);
  };
  const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px', maxHeight: '60vh', overflow: 'auto' } },
    list.map(o => h('button' + (o.id === cur ? '.primary' : ''), { style: { textAlign: 'left' }, onclick: () => pick(o) }, `${o.icon || '👕'} ${o.label}`)));
  const doll = !!app.characters && e.media?.type === 'doll';
  const note = doll ? '' : 'Roupas simples (cor). Personagens criados no criador usam o catálogo completo de roupas.';
  openWindow(wid, { title: `👕 Trocar de roupa — ${e.name || 'token'}`, width: 380, content: h('div', note ? h('div.hint', { style: { marginBottom: '8px', opacity: 0.8, fontSize: '12px' } }, note) : null, grid) });
}

// ---------------------------------------------------------------- menu e duplo clique
export function furnitureMenu(app, prop, actor, point) {
  const spec = furnitureSpec(app, prop);
  if (!spec || !actor) return [];
  const near = point ? point.toArray() : null;
  const id = actor.id, pid = prop.id;
  const items = [{ header: `🪑 ${prop.name || 'Mobília'} — ${actor.name || 'token'}` }];
  if (spec.type === 'seat') items.push({ icon: '🪑', label: 'Sentar', action: () => sit(app, id, pid, near) });
  if (spec.type === 'bed') {
    items.push({ icon: '🛏️', label: 'Deitar', action: () => useBed(app, id, pid, 'lie', near) });
    items.push({ icon: '😴', label: 'Dormir', action: () => useBed(app, id, pid, 'sleep', near) });
    items.push({ icon: '💤', label: 'Cochilar (acorda sozinho)', action: () => useBed(app, id, pid, 'nap', near) });
    items.push({ icon: '🪑', label: 'Sentar na cama', action: () => useBed(app, id, pid, 'sit', near) });
    if (!spec.noUnder) items.push({ icon: '🙈', label: 'Esconder embaixo da cama', action: () => useBed(app, id, pid, 'hide-under', near) });
  }
  if (spec.type === 'wardrobe') {
    items.push({ icon: '🙈', label: 'Esconder no guarda-roupa', action: () => hideIn(app, id, pid) });
    if (!spec.noOutfit) items.push({ icon: '👕', label: 'Trocar de roupa', action: () => outfitDialog(app, id, pid) });
  }
  return items;
}

export function furnitureDefault(app, prop, actor) {
  const spec = furnitureSpec(app, prop);
  if (!spec || !actor) return null;
  if (spec.type === 'seat') return () => sit(app, actor.id, prop.id);
  if (spec.type === 'bed') return () => useBed(app, actor.id, prop.id, 'lie');
  return null;
}

// ---------------------------------------------------------------- efeitos
export function installFurniture(app) {
  // troca de roupa: some atrás da porta por um instante, barulho de pano e fumacinha
  app.registerFx('act.change', fx => {
    const v = app.scenes.view(fx.id);
    if (!v) return;
    const p = v.displayPos.toArray();
    synth(app, 'rustle', p, 0.8);
    if (fx.propId) app.audio?.playOneShot('door-open', { position: p, volume: 0.5 });
    app.vfx.spawn('smoke', { position: [p[0], p[1] + 0.3, p[2]], scale: 0.35 });
    v.act && (v.act.changeT = 1.1);
    const t0 = performance.now();
    const step = () => {
      const k = (performance.now() - t0) / 1100;
      if (!app.scenes.view(fx.id)) return;
      v.body.visible = k > 0.85 || k < 0.12;
      if (k < 1) requestAnimationFrame(step);
      else { v.body.visible = true; showBubble(v, '✨', 1.6); }
    };
    requestAnimationFrame(step);
  });
  app.registerFx('act.bubble', fx => { const v = app.scenes.view(fx.id); if (v) showBubble(v, fx.icon || '❗', fx.dur || 3); });
  void tokenH;
}
