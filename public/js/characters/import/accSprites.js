// Personagem a partir de PNG (pacote P): acessórios do catálogo do criador (chapéus, óculos, máscaras, colares,
// brincos, capas/mochilas/asas, cintos, pulseiras e armas) desenhados pelo MESMO pintor dos personagens:
// pinta um boneco-base com e sem o item nos 8 lados e fica só com a diferença (o item, já com a oclusão certa
// daquela vista). Cada recorte vira um "adesivo" preso ao osso certo do boneco importado (cabeça, peito,
// quadril, punho, mão), com escala, giro e profundidade calculados por quadro. Roda no worker.
import { paintFrame, FRAME as DOLL_FRAME, armedKind } from '../painter.js';
import { normalize, DEFAULT_RECIPE } from '../catalog.js';

const DIRS = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);
const SH = 560; // altura do quadro do boneco-base
/** Osso e ponto do boneco-base de cada encaixe. */
export const SLOT_BONE = { hat: 'head', glasses: 'head', mask: 'head', ears: 'head', neck: 'chest', back: 'chest', belt: 'pelvis', wrist: 'wrist', weapon_hand: 'handR', weapon_back: 'chest', weapon_hip: 'pelvis', weapon_holster: 'pelvis' };

function baseRecipe() {
  const r = JSON.parse(JSON.stringify(DEFAULT_RECIPE));
  r.hair = { ...r.hair, style: 'bald', facial: 'none' };
  for (const k of Object.keys(r.acc)) r.acc[k] = { id: 'none' };
  r.weapons = [];
  r.clothes = { ...r.clothes, outer: { id: 'none' } };
  return r;
}

function paint(recipe, opts) {
  const W = Math.round(SH * 0.9), H = SH;
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const meta = paintFrame(ctx, recipe, { ...opts, W, H });
  return { c, ctx, W, H, meta, data: ctx.getImageData(0, 0, W, H).data };
}

/**
 * Monta os adesivos de uma lista de itens: [{ slot, id, color, mount?, scale?, dx?, dy?, rot? }].
 * Devolve { atlas: {w,h,data}, items: [{ slot, bone, scale, dx, dy, rot, dirs: [{ x, y, w, h, ax, ay, k, ref, ang }] }] }.
 */
export function buildAccessorySet(list) {
  const items = [];
  const sprites = [];
  for (const it of list || []) {
    if (!it || !it.id || it.id === 'none') continue;
    const isWeapon = it.slot === 'weapon';
    const r0 = baseRecipe();
    const r1 = JSON.parse(JSON.stringify(r0));
    let mount = null;
    if (isWeapon) { mount = it.mount || 'hand'; r1.weapons = [{ type: it.id, mount, color: it.color || '' }]; r0.weapons = r1.weapons; }
    else { if (!r1.acc[it.slot]) continue; r1.acc[it.slot] = { id: it.id, ...(it.color ? { color: it.color } : {}) }; }
    const R0 = normalize(r0), R1 = normalize(r1);
    const armed = isWeapon && mount === 'hand' ? armedKind(R1) : null;
    const slotKey = isWeapon ? 'weapon_' + (mount === 'holster' ? 'holster' : mount) : it.slot;
    let bone = SLOT_BONE[slotKey] || 'chest';
    const dirs = [];
    let wristSide = null;
    for (let d = 0; d < 8; d++) {
      const theta = DIRS[d];
      const a = paint(R0, { theta, anim: 'idle', frame: 0, armed, noWeapons: isWeapon });
      const b = paint(R1, { theta, anim: 'idle', frame: 0, armed });
      const { W, H } = a;
      // diferença
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      const out = new Uint8ClampedArray(W * H * 4);
      for (let p = 0, i = 0; p < W * H; p++, i += 4) {
        const da = Math.abs(a.data[i + 3] - b.data[i + 3]);
        const dc = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
        if (b.data[i + 3] < 10 || (da < 14 && dc < 30)) continue;
        out[i] = b.data[i]; out[i + 1] = b.data[i + 1]; out[i + 2] = b.data[i + 2]; out[i + 3] = b.data[i + 3];
        const x = p % W, y = (p / W) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      // ponto de referência do boneco-base (px no quadro) e tamanho de referência
      const k = H / DOLL_FRAME.units, ox = W / 2, oy = H - DOLL_FRAME.ground * k;
      const J = b.meta.J, D = b.meta.D;
      const c = Math.cos(theta), s = Math.sin(theta);
      const prj = p => [ox + k * (p[0] * c - p[2] * s), oy - k * p[1]];
      if (bone === 'wrist' && !wristSide) {
        // pulseira/relógio: o punho mais perto da mancha (vista de frente)
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const L = prj(J.armL.W), Rr = prj(J.armR.W);
        wristSide = Math.hypot(L[0] - cx, L[1] - cy) < Math.hypot(Rr[0] - cx, Rr[1] - cy) ? 'L' : 'R';
      }
      let anchor, ref = 1, ang = 0;
      if (bone === 'head') { anchor = J.head; ref = D.headH; const up = prj(J.head), nk = prj(J.neckTop); ang = Math.atan2(up[0] - nk[0], nk[1] - up[1]); }
      else if (bone === 'chest') anchor = J.chest;
      else if (bone === 'pelvis') anchor = J.P0;
      else if (bone === 'wrist') anchor = (wristSide === 'L' ? J.armL : J.armR).W;
      else if (bone === 'handR') { anchor = J.armR.W; const w = prj(J.armR.W), t = prj(J.armR.T); ang = Math.atan2(t[0] - w[0], t[1] - w[1]); ref = 1; }
      const ap = prj(anchor);
      if (x1 < 0) { dirs.push(null); continue; }
      x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
      const sw = x1 - x0 + 1, sh = y1 - y0 + 1;
      const img = new Uint8ClampedArray(sw * sh * 4);
      for (let y = 0; y < sh; y++) img.set(out.subarray(((y + y0) * W + x0) * 4, ((y + y0) * W + x1 + 1) * 4), y * sw * 4);
      const spr = { w: sw, h: sh, img, ax: ap[0] - x0, ay: ap[1] - y0, k, ref, ang };
      sprites.push(spr);
      dirs.push(spr);
    }
    if (bone === 'wrist') bone = wristSide === 'L' ? 'handL' : 'handR';
    items.push({ slot: slotKey, bone, scale: it.scale ?? 1, dx: it.dx || 0, dy: it.dy || 0, rot: it.rot || 0, dirs });
  }
  // atlas (prateleiras)
  let AW = 256;
  const maxW = sprites.reduce((m, s) => Math.max(m, s.w), 0);
  while (AW < maxW + 4) AW *= 2;
  const area = sprites.reduce((a, s) => a + (s.w + 2) * (s.h + 2), 0);
  while (AW < 4096 && area / AW > AW) AW *= 2;
  sprites.sort((a, b) => b.h - a.h);
  let cx = 0, cy = 0, shelf = 0;
  for (const s of sprites) { if (cx + s.w + 2 > AW) { cx = 0; cy += shelf + 2; shelf = 0; } s.x = cx + 1; s.y = cy + 1; cx += s.w + 2; shelf = Math.max(shelf, s.h); }
  let AH = 16; while (AH < cy + shelf + 2) AH *= 2;
  const data = new Uint8ClampedArray(AW * AH * 4);
  for (const s of sprites) { for (let y = 0; y < s.h; y++) data.set(s.img.subarray(y * s.w * 4, (y + 1) * s.w * 4), ((s.y + y) * AW + s.x) * 4); s.img = null; }
  for (const s of sprites) { s.u0 = s.x / AW; s.v0 = s.y / AH; s.u1 = (s.x + s.w) / AW; s.v1 = (s.y + s.h) / AH; }
  return { atlas: { w: AW, h: AH, data }, items };
}

/**
 * Quadriláteros dos adesivos para o quadro atual. bones: { O, R } posados; rig; theta; layout: { units, ground, aspect }.
 * Devolve { pos: Float32Array (x,y,z recorte), uv: Float32Array, n } (2 triângulos por item, sem índice).
 */
export function placeAccessories(set, rig, bones, theta, layout, BONEIDX) {
  const quads = [];
  const units = layout.units || 1.25, ground = layout.ground || 0.025, aspect = layout.aspect || 0.72;
  const c = Math.cos(theta), s = Math.sin(theta);
  const toClip = (xs, Y) => [xs * 2 / (units * aspect), (Y - (units / 2 - ground)) * 2 / units];
  const headLen = Math.max(0.06, (rig.headTop?.[1] ?? 0.95) - rig.restPos.head[1]);
  for (const it of set.items) {
    const bi = BONEIDX[it.bone === 'wrist' ? 'handR' : it.bone] ?? 2;
    const O = bones.O[bi], R = bones.R[bi];
    // ponto de encaixe no boneco importado (unidades)
    let P;
    if (it.bone === 'head') P = [O[0] + R[1] * headLen * 0.5, O[1] + R[4] * headLen * 0.5, O[2] + R[7] * headLen * 0.5];
    else P = O;
    // de que lado a câmera vê o osso (giro do osso no eixo vertical)
    const yawB = Math.atan2(R[2], R[8]);
    let rel = theta - yawB;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const dir = ((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8;
    const spr = it.dirs[dir];
    if (!spr) continue;
    // escala: itens da cabeça seguem o tamanho da cabeça; o resto, a altura do corpo (as duas em unidades de corpo)
    let scale = it.scale;
    if (it.bone === 'head') scale *= Math.max(0.5, Math.min(2.6, headLen * 0.82 / spr.ref));
    // giro na tela: cabeça (inclinação) e mão (direção do punho → ponta)
    let ang = it.rot || 0;
    const xs0 = P[0] * c - P[2] * s, d0 = P[0] * s + P[2] * c;
    if (it.bone === 'head') {
      const up = [O[0] + R[1], O[1] + R[4], O[2] + R[7]];
      const ux = up[0] * c - up[2] * s - (O[0] * c - O[2] * s), uy = up[1] - O[1];
      ang += Math.atan2(ux, uy) - spr.ang;
    } else if (it.bone === 'handR' || it.bone === 'handL') {
      // direção do punho para a ponta (-y local) projetada: (x, y_tela para baixo); medida "a partir de baixo",
      // por isso o giro aplicado tem o sinal trocado em relação ao da cabeça (medida "a partir de cima")
      const tx = (-R[1]) * c - (-R[7]) * s, ty = R[4];
      ang -= Math.atan2(tx, ty) - spr.ang;
    }
    // profundidade: cabeça na frente da cabeça; costas atrás do peito (vira frente vista de trás)
    let depth = d0;
    if (it.bone === 'head') depth += headLen * 0.75;
    else if (it.slot === 'back' || it.slot === 'weapon_back') { const zl = [R[2] * -0.11, R[5] * -0.11, R[8] * -0.11]; depth = (P[0] + zl[0]) * s + (P[2] + zl[2]) * c; }
    else if (it.slot === 'neck' || it.slot === 'belt' || it.slot === 'weapon_hip' || it.slot === 'weapon_holster') { const zl = [R[2] * 0.09, R[5] * 0.09, R[8] * 0.09]; depth = (P[0] + zl[0]) * s + (P[2] + zl[2]) * c; }
    else depth += 0.03;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const corner = (cx, cy) => {
      // px do adesivo relativos ao encaixe → unidades
      const ux = (cx - spr.ax) / spr.k * scale, uy = (cy - spr.ay) / spr.k * scale; // uy para baixo
      const rx = ux * ca - uy * sa, ry = ux * sa + uy * ca;
      const [X, Y] = toClip(xs0 + rx + it.dx * 0.1, P[1] - ry - it.dy * 0.1);
      return [X, Y, -depth * 0.4];
    };
    const A = corner(0, 0), Bq = corner(spr.w, 0), C = corner(spr.w, spr.h), Dd = corner(0, spr.h);
    // CCW na tela (y para cima): A(sup.esq) → D(inf.esq) → C(inf.dir); A → C → B
    quads.push([A, Dd, C, spr.u0, spr.v0, spr.u0, spr.v1, spr.u1, spr.v1], [A, C, Bq, spr.u0, spr.v0, spr.u1, spr.v1, spr.u1, spr.v0]);
  }
  const n = quads.length * 3;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  quads.forEach((q, i) => {
    for (let v = 0; v < 3; v++) { pos.set(q[v], (i * 3 + v) * 3); uv[(i * 3 + v) * 2] = q[3 + v * 2]; uv[(i * 3 + v) * 2 + 1] = q[4 + v * 2]; }
  });
  return { pos, uv, n };
}
