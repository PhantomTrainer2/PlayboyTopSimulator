// Onde fica a mão do token (V5, 32): as armas do menu de armas ficam NA MÃO em vez de flutuar ao redor.
//  - boneco pintado (doll) e personagem de PNG (puppet): a mão do esqueleto do QUADRO que está na tela (mesma vista θ
//    de 8 lados e o mesmo espelhamento do desenho), convertida para o plano do token;
//  - imagem comum (billboard): borda da silhueta na altura das mãos (perfil de alfa da imagem, calculado uma vez);
//  - modelo 3D: osso da mão (RightHand, hand_r…), se houver.
// Só lê transformações (não mexe em material/shader de nada visível).
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();

/**
 * Converte a mão do esqueleto (unidades do corpo; +x esquerda do personagem, +y cima, +z frente) para o plano do quadro
 * pintado na vista θ: x = direita da tela, y = cima, z = para a câmera. W = punho, T = ponta dos dedos, Rw = rotação
 * da mão (3×3 por linhas). Devolve { p (palma), grip (eixo do polegar: lâmina/cano para cima), bone (punho → dedos) }.
 */
export function handLocalFromJoints(W, T, Rw, theta, flip, units, ground, out = {}, blade = null) {
  const c = Math.cos(theta), s = Math.sin(theta), f = flip ? -1 : 1;
  const px = W[0] + (T[0] - W[0]) * 0.42, py = W[1] + (T[1] - W[1]) * 0.42, pz = W[2] + (T[2] - W[2]) * 0.42;
  const P = out.p || (out.p = [0, 0, 0]), G = out.grip || (out.grip = [0, 0, 0]), Bn = out.bone || (out.bone = [0, 0, 0]);
  P[0] = (px * c - pz * s) * f; P[1] = py; P[2] = px * s + pz * c;
  const gx = blade ? blade[0] : Rw[2], gy = blade ? blade[1] : Rw[5], gz = blade ? blade[2] : Rw[8]; // coluna z da mão (W4 (44): eixo da lâmina quando o IK da lâmina está ativo)
  G[0] = (gx * c - gz * s) * f; G[1] = gy; G[2] = gx * s + gz * c;
  let bx = T[0] - W[0], by = T[1] - W[1], bz = T[2] - W[2];
  const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
  Bn[0] = (bx * c - bz * s) * f; Bn[1] = by; Bn[2] = bx * s + bz * c;
  out.units = units; out.ground = ground;
  return out;
}

/** Leva um ponto/direção do espaço local da malha do token até o espaço de view.anim (malha → corpo → grupo de pose). */
function toAnim(view, obj, v, dir) {
  let o = obj;
  while (o && o !== view.anim) {
    o.updateMatrix();
    if (dir) v.transformDirection(o.matrix); else v.applyMatrix4(o.matrix);
    o = o.parent;
  }
  return v;
}

// ---------------------------------------------------------------- imagem comum: perfil da silhueta
const PROFILES = new WeakMap(); // imagem → Map(recorte → { rows: [[x0, x1] | null] })
const PW = 48, PH = 96;
let _cv = null;
function profileOf(tex) {
  const img = tex?.image;
  if (!img || !(img.width || img.videoWidth) || img.tagName === 'VIDEO') return null;
  const rx = tex.repeat?.x ?? 1, ry = tex.repeat?.y ?? 1, ox = tex.offset?.x ?? 0, oy = tex.offset?.y ?? 0;
  const ck = `${rx.toFixed(4)}|${ry.toFixed(4)}|${ox.toFixed(4)}|${oy.toFixed(4)}`;
  let per = PROFILES.get(img);
  if (!per) { per = new Map(); PROFILES.set(img, per); }
  if (per.has(ck)) return per.get(ck);
  let prof = null;
  try {
    const W = img.width, H = img.height;
    _cv ||= document.createElement('canvas');
    _cv.width = PW; _cv.height = PH;
    const g = _cv.getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, PW, PH);
    // recorte do quadro (folha de sprites): offset/repeat em UV (v de baixo para cima)
    const sx = ox * W, sw = rx * W, sh = ry * H, sy = (1 - oy - ry) * H;
    g.drawImage(img, sx, sy, sw, sh, 0, 0, PW, PH);
    const d = g.getImageData(0, 0, PW, PH).data;
    const rows = [];
    let opaque = 0;
    for (let y = 0; y < PH; y++) {
      let x0 = -1, x1 = -1;
      for (let x = 0; x < PW; x++) if (d[(y * PW + x) * 4 + 3] > 128) { if (x0 < 0) x0 = x; x1 = x; opaque++; }
      rows.push(x0 < 0 ? null : [x0 / PW, (x1 + 1) / PW]);
    }
    // imagem sem transparência (retrato quadrado): não há silhueta
    prof = opaque > PW * PH * 0.97 ? null : { rows };
  } catch { prof = null; }
  per.set(ck, prof);
  return prof;
}

// ---------------------------------------------------------------- modelo 3D: osso da mão
const RX_HAND = /(right.?hand|hand.?r\b|hand_r|r_hand|mixamorig:?righthand|mão.?dir)/i;
const RX_HAND_L = /(left.?hand|hand.?l\b|hand_l|l_hand|mixamorig:?lefthand|mão.?esq)/i; // V7 (1): lanterna na esquerda
function handBone(view, hand = 'R') {
  const k = hand === 'L' ? '_handBoneL' : '_handBone';
  if (view[k + 'For'] === view.model) return view[k];
  const rx = hand === 'L' ? RX_HAND_L : RX_HAND;
  let found = null;
  view.model?.traverse(o => { if (!found && (o.isBone || o.type === 'Bone' || o.isObject3D) && rx.test(o.name || '')) found = o; });
  view[k + 'For'] = view.model; view[k] = found;
  return found;
}

/**
 * Mão do token no espaço de view.anim. out: { pos, grip, bone (Vector3), rig } — rig = true quando vem do esqueleto
 * do quadro (grip/bone valem); false = só a posição (silhueta da imagem/osso do modelo). null se não dá para saber.
 * side: 1 = mão no lado direito da TELA (imagem comum), -1 = esquerdo. hand (V7): 'R' | 'L' — qual mão do esqueleto
 * (boneco/PNG; a lanterna pode ir na esquerda) e do modelo 3D.
 */
export function handAnchor(view, side = 1, out = null, hand = 'R') {
  out ||= { pos: new THREE.Vector3(), grip: new THREE.Vector3(), bone: new THREE.Vector3(), rig: false };
  const mesh = view.mesh, e = view.e;
  const bb = e.billboard || 'y';
  // boneco pintado / PNG: esqueleto do quadro atual
  const ctl = view.custom?.controller;
  if (mesh && bb === 'y' && ctl?.handLocal) {
    const L = ctl.handLocal(hand === 'L' ? 'L' : 'R');
    if (!L) return null;
    const h = e.size?.[1] || 2.2, bodyM = h / L.units;
    // perto do plano (o desenho é plano): só o bastante para ficar na frente/atrás do corpo certo
    _p.set(L.p[0] * bodyM, (L.ground + L.p[1]) * bodyM, clamp(L.p[2] * bodyM, -0.07, 0.07));
    out.pos.copy(toAnim(view, mesh, _p, false));
    out.grip.copy(toAnim(view, mesh, _d.set(L.grip[0], L.grip[1], L.grip[2]), true));
    out.bone.copy(toAnim(view, mesh, _d.set(L.bone[0], L.bone[1], L.bone[2]), true));
    out.rig = true;
    return out;
  }
  // imagem comum: borda da silhueta na altura das mãos
  if (mesh && !view.custom && bb === 'y' && mesh.material?.map) {
    const prof = profileOf(mesh.material.map);
    if (!prof) return null;
    const w = mesh.geometry?.parameters?.width ?? e.size?.[0] ?? 1, h = mesh.geometry?.parameters?.height ?? e.size?.[1] ?? 1.6;
    // lado da imagem que aparece no lado pedido da tela (malha espelhada troca)
    const imgSide = side * (mesh.scale.x < 0 ? -1 : 1);
    let best = null, bestY = 0;
    for (let i = 0; i < PH; i++) {
      const fy = 1 - (i + 0.5) / PH; // de baixo para cima
      if (fy < 0.36 || fy > 0.56) continue;
      const r = prof.rows[i];
      if (!r) continue;
      const x = imgSide > 0 ? r[1] : r[0];
      if (best === null || (imgSide > 0 ? x > best : x < best)) { best = x; bestY = fy; }
    }
    if (best === null) return null;
    const inset = 0.035 * imgSide;
    _p.set((best - inset - 0.5) * w, bestY * h, 0.06);
    out.pos.copy(toAnim(view, mesh, _p, false));
    out.rig = false;
    return out;
  }
  // modelo 3D com osso da mão
  if (view.model) {
    const b = handBone(view, hand) || (hand === 'L' ? handBone(view, 'R') : null);
    if (!b) return null;
    b.updateWorldMatrix(true, false);
    view.anim.updateWorldMatrix(true, false);
    b.getWorldPosition(_p);
    out.pos.copy(view.anim.worldToLocal(_p));
    out.rig = false;
    void _q;
    return out;
  }
  return null;
}
