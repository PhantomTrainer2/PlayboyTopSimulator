// W4 A2 — varre o twist (e opcionalmente o cotovelo) de uma chave de golpe: erro do IK da lâmina e pronação por valor.
//   import { scan, best } from './w4_a2_fit.mjs'
import { R, D, bladeOf, keysIK, deg } from './w4_diag_anim_kit.mjs';
const strip = p => { const q = JSON.parse(JSON.stringify(p)); delete q.armR.bladeAz; delete q.armR.bladeEl; delete q.armR.bladeK; return q; };
export function probe(pose) {
  const a = R.solve(D, pose).armR, Jl = R.solve(D, strip(pose)).armR;
  const bo = bladeOf({ Rf: Jl.Rf, Rw: Jl.Rw }, pose.armR, -1, 0);
  return bo;
}
/** pose = chave completa já fundida (keysIK(0,[[0,pose]])). vary: ex. {twist:[-1.4,1.4,0.1], elbow:[..]} */
export function scan(keyPose, vary) {
  const base = keysIK(0, [[0, keyPose]]), out = [];
  const ks = Object.keys(vary);
  const rec = (i, cur) => {
    if (i === ks.length) { const p = JSON.parse(JSON.stringify(base)); Object.assign(p.armR, cur); const bo = probe(p); out.push({ ...cur, err: deg(bo.err), pron: +bo.pron.toFixed(2), w: +bo.w.toFixed(2), c: +bo.c.toFixed(2) }); return; }
    const [a, b, s] = vary[ks[i]]; for (let v = a; v <= b + 1e-9; v += s) rec(i + 1, { ...cur, [ks[i]]: +v.toFixed(3) });
  };
  rec(0, {});
  return out;
}
