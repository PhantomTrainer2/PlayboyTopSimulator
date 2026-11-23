// V8 W2 G6 — ancoragem da mão com objeto (sem navegador: roda no node com os mesmos módulos do pintor).
// Para cada categoria de objeto (handProps.js), animação (idle, walk, run), receita (3 corpos) e quadro, resolve o
// esqueleto do quadro com a MESMA pose do painter (heldPose) e confere:
//  (a) empunhadura: o ponto onde o objeto é desenhado (W + 0,45·(T−W), handHeld) cai na palma (W + 0,42·(T−W),
//      handAnchor) — tolerância 0,10 do comprimento punho→dedos;
//  (b) duas mãos (tray, broom): a palma esquerda fica a até 1,0 comprimento de antebraço da palma direita;
//  (c) orientação: o eixo do objeto (Rw · z, o mesmo de gear.drawProp) fica a até 50° da vertical (+y).
// Passa se cada categoria tiver >= 95% dos quadros válidos em idle/walk/run. Os serviços (svc_serve, svc_sweep, clin_write)
// entram só como informação (não são a meta de G6).
// node tools/qa/tests/v8w2_G6_hands.mjs  -> JSON na saída
import { frameData } from '../../../public/js/characters/anims.js';
import { measure, solve, app } from '../../../public/js/characters/rig.js';
import { normalize, randomRecipe } from '../../../public/js/characters/catalog.js';
import { HAND_PROP_IDS, HAND_PROPS, heldPose, SVC_HELD } from '../../../public/js/characters/paint/handProps.js';

const SEEDS = [11, 402, 9007];
const ANIMS = ['idle', 'walk', 'run'];
const GRIP_T = 0.45, PALM_T = 0.42;
const TOL_GRIP = 0.10, TOL_HANDS = 1.0, TOL_ANG = 50 * Math.PI / 180;
const UP = [0, 1, 0];
const len = v => Math.hypot(v[0], v[1], v[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerpP = (W, T, t) => [W[0] + (T[0] - W[0]) * t, W[1] + (T[1] - W[1]) * t, W[2] + (T[2] - W[2]) * t];
const angTo = (v, u) => Math.acos(Math.max(-1, Math.min(1, (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / (len(v) || 1))));

function sample(id, anim, seed) {
  const D = measure(normalize(randomRecipe(seed)));
  const out = [];
  const def = frameData(anim, 0, { armed: null, D }).def;
  const frames = def.frames;
  for (let f = 0; f < frames; f++) {
    const fd = frameData(anim, f, { armed: null, D });
    const pose = fd.pose;
    if (!fd.def.prop) heldPose(pose, id, fd.name);
    const J = solve(D, pose);
    const R = J.armR, L = J.armL;
    const lenR = len(sub(R.T, R.W)) || 1;
    const palmR = lerpP(R.W, R.T, PALM_T), gripR = lerpP(R.W, R.T, GRIP_T);
    const a = Math.abs(len(sub(gripR, palmR))) / lenR;
    const upR = app(R.Rw, [0, 0, 1]);
    const ok = { a: a <= TOL_GRIP, c: angTo(upR, UP) <= TOL_ANG };
    let b = true, bVal = null;
    if (HAND_PROPS[id].two) {
      const palmL = lerpP(L.W, L.T, PALM_T);
      bVal = len(sub(palmL, palmR)) / lenR;
      b = bVal <= TOL_HANDS;
      ok.c = ok.c && angTo(app(L.Rw, [0, 0, 1]), UP) <= TOL_ANG;
    }
    ok.b = b;
    out.push({ f, name: fd.name, ok: ok.a && ok.b && ok.c, parts: ok, a: +a.toFixed(3), handsGap: bVal == null ? null : +bVal.toFixed(3), upAng: +(angTo(upR, UP) * 180 / Math.PI).toFixed(1) });
  }
  return out;
}

const report = { categories: {}, info: {}, pass: true };
for (const id of HAND_PROP_IDS) {
  const row = {};
  let total = 0, good = 0;
  for (const anim of ANIMS) {
    let n = 0, k = 0; const bad = [];
    for (const seed of SEEDS) for (const s of sample(id, anim, seed)) {
      n++; if (s.ok) k++; else if (bad.length < 4) bad.push({ seed, ...s });
    }
    row[anim] = { frames: n, ok: k, pct: +(100 * k / n).toFixed(1), bad };
    total += n; good += k;
  }
  const pct = 100 * good / total;
  report.categories[id] = { pct: +pct.toFixed(1), pass: pct >= 95, byAnim: row };
  if (pct < 95) report.pass = false;
}
// informação: gestos de serviço (não é a meta de G6)
for (const [anim, id] of Object.entries(SVC_HELD)) {
  const rows = sample(id, anim, SEEDS[0]);
  report.info[anim] = { item: id, frames: rows.length, ok: rows.filter(r => r.ok).length, sample: rows.slice(0, 3) };
}
report.thresholds = { gripTol: TOL_GRIP, handsTol: TOL_HANDS, upTolDeg: 50, minPct: 95 };
console.log(JSON.stringify(report, null, 1));
