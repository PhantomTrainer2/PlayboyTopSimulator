// W4 diag (itens 14/44) — kit em Node (sem navegador) para validar receitas de golpe: cópia mínima de keys/fin de anims.js
// + o IK da lâmina PROPOSTO (bladeAz/bladeEl → pron/wrist/cant). Depois que o IK entrar em rig.js, compare bladeOf() com
// solve().armR.blade (devem coincidir < 0,5°). Uso: node tools/qa/tests/w4_diag_anim_recipes.mjs
// Cópia mínima (só leitura) de keys/fin de anims.js + IK da lâmina proposto, para validar receitas fora do jogo.
const base = new URL('../../../public/js/characters/', import.meta.url).href;
export const A = await import(base + 'anims.js');
export const R = await import(base + 'rig.js');
const C = await import(base + 'catalog.js');
export const D = R.measure(C.normalize(C.DEFAULT_RECIPE));
const { rotYPR, rotZ, rotX, rotY, mul, app, appT, add3, sub3, ik2 } = R;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
export function merge(b, o) { const out = {}; for (const k of Object.keys(b)) out[k] = isObj(b[k]) ? merge(b[k], o?.[k] || {}) : (o && k in o ? o[k] : b[k]); if (o) for (const k of Object.keys(o)) if (!(k in out)) out[k] = isObj(o[k]) ? merge({}, o[k]) : o[k]; return out; }
function lerpPose(a, b, t) { const out = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = a[k], y = b[k]; if (isObj(x) || isObj(y)) out[k] = lerpPose(x || {}, y || {}, t); else if (typeof x === 'number' && typeof y === 'number') out[k] = x + (y - x) * t; else out[k] = t < 0.5 ? (x ?? y) : (y ?? x); } return out; }
const ease = A.ease;
export const ft = (x, z, f = 0, y = 0, toe) => (toe === undefined ? { x, z, f, y } : { x, z, f, y, toe });
const SB = merge(A.REST, { feet: { L: ft(0.058, 0.012), R: ft(-0.058, -0.012) } });
function keys(t, list, b = SB) { const L = list.map(([kt, p, e]) => [kt, merge(b, p), e]); if (t <= L[0][0]) return L[0][1]; for (let i = 0; i < L.length - 1; i++) { const [t0, p0] = L[i], [t1, p1, e] = L[i + 1]; if (t <= t1) return lerpPose(p0, p1, (ease[e] || ease.inOut)((t - t0) / Math.max(1e-6, t1 - t0))); } return L[L.length - 1][1]; }
function hipOf(D, root, s) { const Rp = rotYPR(root.yaw || 0, root.pitch || 0, -(root.roll || 0)); const P0 = [root.x || 0, D.hipY + (root.y || 0), root.z || 0]; return { Rp, H: add3(P0, app(Rp, [s * D.hipJX, -0.018, 0.002])) }; }
function legIK(D, root, s, f) { const { Rp, H } = hipOf(D, root, s); const Aa = A.anklePos(D, f.x, f.z, f.y || 0, f.f || 0); const dW = sub3(Aa, H); const dl = appT(Rp, dW); const roll = Math.atan2(s * dl[0], Math.max(0.05, -dl[1])); const Rl0 = mul(Rp, rotZ(s * roll)); const v = appT(Rl0, dW); const k = ik2(v, D.thigh, D.shin); const planted = (f.y || 0) < 0.012; const toe = f.toe ?? (planted && (f.f || 0) < 0 ? Math.min(1.1, -(f.f || 0)) : 0); return { pitch: k.pitch, knee: Math.max(0, k.knee), roll, foot: (f.f || 0) + (root.pitch || 0), toe }; }
function fin(p) { if (!p.feet) return p; p.legL = { ...p.legL, ...legIK(D, p.root, 1, p.feet.L) }; p.legR = { ...p.legR, ...legIK(D, p.root, -1, p.feet.R) }; if (p.ground === undefined) p.ground = true; return p; }
export const keysIK = (t, list) => fin(keys(t, list));

// ---- IK da lâmina proposto (rig.js): bladeAz/bladeEl (rad, referencial do token: x+ esq., z+ frente), bladeK (0..1)
export const IKLIM = { pron: 1.6, wMin: -0.6, wMax: 0.3, cMin: -0.3, cMax: 1.45, wShare: 0.5 };
export function bladeOf(Jarm, Aarm, s, legacyCant = 0) {
  const Rf0 = Jarm.Rf;
  const legacy = app(Jarm.Rw, [0, -Math.sin(legacyCant), Math.cos(legacyCant)]);
  if (Aarm.bladeAz == null && Aarm.bladeEl == null) return { dir: legacy, ik: false };
  const az = Aarm.bladeAz || 0, el = Aarm.bladeEl || 0, k = clamp(Aarm.bladeK ?? 1, 0, 1);
  const b = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const bl = appT(Rf0, b);
  const psi0 = Math.asin(clamp(-bl[1], -1, 1));
  let pr0 = s * Math.atan2(bl[0], bl[2]);
  const prC = clamp(pr0, -IKLIM.pron, IKLIM.pron);
  const pr = prC * k, psi = psi0 * k + legacyCant * (1 - k);
  const w = clamp(-psi * IKLIM.wShare, IKLIM.wMin, IKLIM.wMax);
  const c = clamp(psi + w, IKLIM.cMin, IKLIM.cMax);
  const Rf = mul(Rf0, rotY(s * pr));
  const dir = app(Rf, [0, -Math.sin(c - w), Math.cos(c - w)]);
  const err = Math.acos(clamp(dir[0] * b[0] + dir[1] * b[1] + dir[2] * b[2], -1, 1));
  return { dir, ik: true, pron: pr, w, c, err, clampedPron: prC !== pr0 };
}
export const deg = r => Math.round(r * 180 / Math.PI);
export const R2 = d => d * Math.PI / 180;
/** Avalia uma animação (def com pose(t)) quadro a quadro: lâmina, mão, ponta, distância ao alvo. */
export function evalAnim(def, { LB = 0.52, TZ = 0.6, legacyCant = 0 } = {}) {
  const n = def.frames, rows = [];
  for (let f = 0; f < n; f++) {
    const t = n <= 1 ? 1 : f / (n - 1);
    const pose = def.pose(t, { D, armed: 'blade' });
    const J = R.solve(D, pose), a = J.armR;
    // W4 A2: rig.js já aplica a pronação em Rf; o kit parte do Rf SEM as chaves da lâmina (igual a w4_a1_blade_eq)
    const sp = JSON.parse(JSON.stringify(pose)); if (sp.armR) { delete sp.armR.bladeAz; delete sp.armR.bladeEl; delete sp.armR.bladeK; }
    const Jl = R.solve(D, sp).armR;
    const bo0 = bladeOf({ Rf: Jl.Rf, Rw: Jl.Rw }, pose.armR, -1, legacyCant);
    const bo = bo0.ik && a.blade ? { ...bo0, dir: a.blade } : bo0;
    const palm = [0, 1, 2].map(i => a.W[i] + (a.T[i] - a.W[i]) * 0.42);
    const tip = [0, 1, 2].map(i => palm[i] + bo.dir[i] * LB);
    const P = [0, J.chest[1], TZ];
    const d = sub3(tip, palm), w = sub3(P, palm);
    const s = clamp((d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), 0, 1);
    const dist = Math.hypot(...[0, 1, 2].map(i => palm[i] + d[i] * s - P[i]));
    const edge = Math.max(...[a.T, J.armL.T, J.legR.toe, J.legL.toe, J.legR.heel, J.legL.heel].map(p => Math.abs(p[2]) + 0.03));
    rows.push({ f, t: +t.toFixed(3), el: deg(Math.asin(bo.dir[1])), az: deg(Math.atan2(bo.dir[0], bo.dir[2])), err: bo.err != null ? deg(bo.err) : null, pron: bo.pron != null ? +bo.pron.toFixed(2) : null, w: bo.w != null ? +bo.w.toFixed(2) : null, c: bo.c != null ? +bo.c.toFixed(2) : null,
      palm: palm.map(v => +v.toFixed(2)), tip: tip.map(v => +v.toFixed(2)), dT: +dist.toFixed(2), edge: +edge.toFixed(3),
      chestYaw: deg(Math.atan2(J.armL.S[2] - J.armR.S[2], J.armL.S[0] - J.armR.S[0])), armYaw: deg(Math.atan2(a.T[0] - a.S[0], a.T[2] - a.S[2])) });
  }
  return rows;
}
export function show(name, def, rows, extra = '') {
  const cf = def.contact != null ? Math.round(def.contact * (def.frames - 1)) : -1;
  console.log('##', name, 'frames', def.frames, 'fps', def.fps, 'contact', def.contact, 'cf', cf, extra);
  for (const r of rows) console.log('  f' + String(r.f).padEnd(2) + (r.f === cf ? '*' : ' '), 'el', String(r.el).padStart(4), 'az', String(r.az).padStart(5), 'err', String(r.err).padStart(4), 'pron', String(r.pron).padStart(5), 'w', String(r.w).padStart(5), 'c', String(r.c).padStart(5), 'tip', JSON.stringify(r.tip), 'dT', r.dT, 'edge', r.edge, 'chest', r.chestYaw, 'arm', r.armYaw);
}

// Para uma pose-chave, procura twist/elbow (e opcionalmente roll/pitch ± delta) que deixam a direção pedida alcançável (erro do IK).

export function fitKey(keyPose, { vary = ['twist'], ranges = {} } = {}) {
  const base = keysIK(0, [[0, keyPose]]);
  const arm = base.armR;
  const grid = { twist: ranges.twist || [-1.4, 1.4, 0.05], elbow: ranges.elbow || [Math.max(0, arm.elbow - 0.4), arm.elbow + 0.4, 0.05], roll: ranges.roll || [arm.roll - 0.4, arm.roll + 0.4, 0.05], pitch: ranges.pitch || [arm.pitch - 0.3, arm.pitch + 0.3, 0.05] };
  let best = null;
  const rec = (i, cur) => {
    if (i === vary.length) {
      const p = JSON.parse(JSON.stringify(base)); Object.assign(p.armR, cur);
      const J = R.solve(D, p); const bo = bladeOf(J.armR, p.armR, -1);
      const sc = bo.err + (bo.clampedPron ? 0.05 : 0);
      if (!best || sc < best.sc) best = { sc, err: deg(bo.err), pron: +bo.pron.toFixed(2), w: +bo.w.toFixed(2), c: +bo.c.toFixed(2), ...Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, +v.toFixed(2)])) };
      return;
    }
    const k = vary[i], [a, b, st] = grid[k];
    for (let v = a; v <= b + 1e-9; v += st) rec(i + 1, { ...cur, [k]: v });
  };
  rec(0, {});
  return best;
}
