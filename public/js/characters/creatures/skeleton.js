// V9 (3.3): esqueleto — ossos de verdade (crânio com órbitas e mandíbula que abre, sete pares de costelas com vãos, coluna em
// vértebras, bacia furada, ossos longos de pontas grossas), espada na mão direita e escudo redondo na esquerda. Cada osso é uma
// peça rígida: ao morrer ele se desmonta e as peças se espalham pelo quadro (vista de cima: o jogo deita o plano).
import { S, ik, add3, sub3, sc3, lerp3, unit, cross3, mix, shade, rgba, clamp, lerp, TAU, INK, bell, step, smooth01 } from './core.js';

const IRON = '#868b94', WOOD = '#8a5a32', RUST = '#8c6046';

/** Pose em pé: parte do repouso (quadro 0 do parado) e volta a ele nos golpes. Punhos: [esquerdo (+x, escudo), direito (espada)]. */
function pose(anim, t, ph, frame) {
  const P = {
    sway: 0, bob: 0, lean: 0, crouch: 0, push: 0, roll: 0, yaw: 0, nod: 0, jaw: 0.12, closed: 0, rattle: 0, k: 0,
    foot: [{ x: 0, y: 0, z: 0.05 }, { x: 0, y: 0, z: -0.03 }],
    wrist: [[0.33, 0.63, 0.19], [-0.32, 0.63, 0.13]],
    blade: [-0.3, 0.86, 0.42], shieldN: [0.36, 0, 0.93],
  };
  const L = P.wrist[0], R = P.wrist[1];
  if (anim === 'cr_idle') {
    const s = Math.sin(ph);
    P.sway = 0.03 * s; P.bob = 0.01 * Math.sin(ph * 2); P.roll = 0.3 * s; P.yaw = 0.22 * Math.sin(ph * 2);
    P.jaw = 0.12 + 0.8 * Math.max(0, Math.sin(ph * 3)); P.rattle = Math.sin(ph * 2);
    R[1] += 0.045 * s; R[0] -= 0.025 * s; L[1] += 0.025 * Math.sin(ph * 2); P.blade = [-0.3 - 0.12 * s, 0.86, 0.42]; P.closed = frame === 9 ? 1 : 0;
  } else if (anim === 'cr_walk' || anim === 'cr_run') { // passo arrastado: a perna direita quase não sai do chão
    const run = anim === 'cr_run', stride = run ? 0.18 : 0.12, duty = run ? 0.48 : 0.66;
    const a = step(t, 0, duty, stride, run ? 0.14 : 0.085), b = step(t, 0.5, duty, stride, run ? 0.09 : 0.03);
    P.foot = [{ x: 0, y: a.y, z: a.z }, { x: 0, y: b.y, z: b.z }];
    P.sway = 0.035 * Math.sin(ph); P.bob = (run ? 0.028 : 0.018) * Math.cos(ph * 2) - (run ? 0.03 : 0.012);
    P.lean = run ? 0.13 : 0.045; P.roll = 0.22 * Math.sin(ph); P.jaw = 0.25 + 0.3 * Math.abs(Math.sin(ph * 2)); P.rattle = Math.sin(ph * 2);
    const sw = run ? 0.13 : 0.07;
    L[2] -= sw * Math.sin(ph + Math.PI / 2); R[2] += sw * Math.sin(ph + Math.PI / 2); R[1] += run ? 0.1 : 0;
    P.blade = run ? [-0.3, 0.6, 0.72] : [-0.3, 0.86, 0.42];
  } else if (anim === 'cr_attack') { // corte: ergue a espada por trás e desce atravessando
    const wind = bell(t, 0, 0.22, 0.47), hit = bell(t, 0.22, 0.45, 1);
    P.wrist[1] = lerp3(lerp3(R, [-0.42, 1.12, -0.08], wind), [-0.03, 0.74, 0.37], hit);
    P.blade = lerp3(lerp3(P.blade, [-0.35, 0.62, -0.7], wind), [0.34, -0.42, 0.85], hit);
    P.wrist[0] = lerp3(L, [0.35, 0.78, 0.12], Math.max(wind, hit));
    P.lean = -0.05 * wind + 0.13 * hit; P.sway = -0.04 * wind + 0.05 * hit; P.crouch = 0.04 * hit; P.roll = -0.14 * hit; P.yaw = -0.2 * hit;
    P.jaw = 0.12 + 0.88 * Math.max(wind, hit); P.foot[0] = { x: 0, y: 0.06 * wind, z: 0.05 + 0.13 * hit };
  } else if (anim === 'cr_attack2') { // estocada: recolhe e avança com a espada de ponta, escudo protegendo
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    P.wrist[1] = lerp3(lerp3(R, [-0.34, 0.86, -0.2], wind), [-0.13, 0.86, 0.3], hit);
    P.blade = lerp3(P.blade, [0.04, 0.02, 1], Math.max(wind, hit));
    P.wrist[0] = lerp3(L, [0.17, 0.86, 0.26], Math.max(wind, hit)); P.shieldN = lerp3(P.shieldN, [0.05, 0, 1], Math.max(wind, hit));
    P.push = -0.05 * wind + 0.07 * hit; P.lean = -0.03 * wind + 0.08 * hit; P.crouch = 0.05 * Math.max(wind, hit); P.yaw = 0.1 * wind;
    P.jaw = 0.12 + 0.7 * hit; P.foot = [{ x: 0, y: 0, z: 0.05 + 0.18 * hit }, { x: 0, y: 0, z: -0.03 - 0.07 * hit }];
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.lean = -0.12 * k; P.crouch = 0.05 * k; P.roll = 0.55 * k; P.yaw = 0.3 * k; P.nod = 0.03 * k; P.jaw = 0.12 + 0.85 * k; P.closed = k > 0.45 ? 1 : 0; P.rattle = 2.6 * k;
    for (const [h, s] of [[L, 1], [R, -1]]) { h[0] += s * 0.1 * k; h[1] += 0.17 * k; }
  } else if (anim === 'cr_death' || anim === 'cr_dead') {
    P.k = anim === 'cr_dead' ? 1 : t; P.closed = P.k > 0.35 ? 1 : 0; P.jaw = 0.12 + 0.7 * smooth01(P.k);
  }
  return P;
}

export const skeleton = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const P = pose(anim, t, ph, o.frame), c = pen.ctx;
    const col = r.color || '#e8e0c8', dim = shade(col, -0.24), eyeC = r.eye || '#ff6a30', cloth = r.cloth || '#6e2a26';
    const U = (x, y, z) => [
      x + P.sway * clamp((y - 0.55) * 2, 0, 1.4),
      y + P.bob * clamp((y - 0.3) * 3, 0, 1) - P.crouch * clamp((y - 0.1) * 2.4, 0, 1),
      z + P.push + P.lean * clamp((y - 0.55) * 2, 0, 1.5),
    ];

    /**
     * Peça rígida que se solta ao morrer: c0 = centro em pé, c1 = [x, y] no chão, turn = giro (no plano do quadro), delay = quando
     * começa a cair. Devolve { X(ponto), N(normal), k }.
     */
    const piece = (c0, c1, turn = 0, delay = 0) => {
      const k = smooth01((P.k - delay) / (0.92 - delay));
      if (!k) return { X: p => p, N: n => n, k: 0 };
      const hop = 0.05 * Math.sin(Math.PI * clamp(k * 1.4 - 0.4, 0, 1));
      const at = [lerp(c0[0], c1[0], k), lerp(c0[1], c1[1], k * k) + hop, c0[2] * (1 - k)];
      const a = turn * k, ca = Math.cos(a), sa = Math.sin(a);
      const N = n => [n[0] * ca - n[1] * sa, n[0] * sa + n[1] * ca, n[2]];
      return { X: p => { const v = sub3(p, c0), q = N([v[0], v[1], v[2] * (1 - 0.6 * k)]); return add3(at, q); }, N, k };
    };
    /** Osso solto: de a até b em pé; no chão, centro c1 e ângulo ang. Devolve as duas pontas. */
    const fall = (a, b, c1, ang, delay) => {
      const k = smooth01((P.k - delay) / (0.92 - delay));
      if (!k) return [a, b];
      const m0 = lerp3(a, b, 0.5), v = sub3(b, a), len = Math.hypot(v[0], v[1], v[2]);
      const d = unit(lerp3(unit(v), [Math.cos(ang), Math.sin(ang), 0], k));
      const hop = 0.05 * Math.sin(Math.PI * clamp(k * 1.4 - 0.4, 0, 1));
      const m = [lerp(m0[0], c1[0], k), lerp(m0[1], c1[1], k * k) + hop, m0[2] * (1 - k)];
      return [add3(m, sc3(d, -len / 2)), add3(m, sc3(d, len / 2))];
    };

    /** Osso longo: haste fina e duas pontas grossas com os côndilos. */
    const boneChains = (a, b, rad, knob = 1.75) => {
      const d = unit(sub3(b, a)), side = unit(cross3(d, pen.view));
      const shaft = [S(a, rad * 1.45), S(lerp3(a, b, 0.17), rad * 0.86), S(lerp3(a, b, 0.55), rad * 0.78), S(lerp3(a, b, 0.85), rad), S(b, rad * 1.3)];
      const out = [{ Q: shaft, rim: 0 }];
      for (const [p, sz] of [[a, knob], [b, knob * 0.86]]) for (const s of [1, -1]) out.push({ Q: [S(add3(p, sc3(side, s * rad * 0.95)), rad * sz * 0.68)], rim: 0 });
      return out;
    };
    const long = (a, b, rad, bias = 0, knob) => pen.add(lerp3(a, b, 0.5), () => pen.blob(boneChains(a, b, rad, knob), col), bias);
    /** Traço de osso com contorno (costelas, clavículas, mandíbula). */
    const strut = (pts, w, tone = col) => { pen.stroke(pts, INK, w + pen.lw * 2.1); pen.stroke(pts, tone, w); };
    /** Ponta quebrada de um osso perdido. */
    const snapped = (a, b, rad) => {
      const d = unit(sub3(b, a)), side = unit(cross3(d, pen.view));
      pen.add(b, () => {
        pen.blob(boneChains(a, b, rad * 0.9, 1.3).slice(0, 3), col);
        pen.poly([add3(b, sc3(side, rad)), add3(b, sc3(d, 0.045)), add3(b, sc3(side, rad * 0.2)), add3(b, sc3(d, 0.02)), add3(b, sc3(side, -rad))], dim, { line: 0.9 });
      });
    };

    // ---------------------------------------------- pernas: fêmur, rótula, tíbia + fíbula e pé com dedos
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lost = i ? limbs.legR : limbs.legL, st = P.foot[i];
      const hip = U(0.09 * s, 0.578, 0.005), an = [(0.13 + st.x) * s, 0.07 + st.y, st.z - 0.02];
      const J = ik(hip, an, 0.268, 0.262, [0.3 * s, 0, 1]);
      if (lost) { snapped(hip, lerp3(hip, J.k, 0.45), 0.026); continue; }
      const f = i ? fall(hip, J.k, [-0.3, 0.37], 2.25, 0.16) : fall(hip, J.k, [0.19, 0.18], 0.16, 0.1);
      long(f[0], f[1], 0.026);
      const tb = i ? fall(J.k, J.f, [-0.34, 0.13], -0.55, 0.06) : fall(J.k, J.f, [-0.07, 0.075], -0.1, 0.02);
      const off = [0.028 * s, 0, -0.008];
      pen.add(lerp3(tb[0], tb[1], 0.5), () => {
        pen.blob([{ Q: [S(add3(tb[0], sc3(off, 1.2)), 0.012), S(add3(lerp3(tb[0], tb[1], 0.5), sc3(off, 1.5)), 0.0085), S(add3(tb[1], sc3(off, 0.8)), 0.013)], rim: 0 }], col);
        pen.blob(boneChains(tb[0], tb[1], 0.0205), col);
      });
      const kneeCap = piece(J.k, i ? [-0.12, 0.3] : [0.42, 0.08], 0, 0.08);
      const kp = kneeCap.X(add3(J.k, [0, 0.004, 0.036]));
      pen.add(kp, () => { if (pen.facing([0, 0, 1]) > -0.2) pen.chain([S(kp, 0.026, 0.028, 0.022)], col); }, 0.01);
      const ft = piece(J.f, i ? [-0.68, 0.45] : [0.1, 0.24], i ? 2.2 : -1.2, 0);
      const heel = ft.X(add3(J.f, [0, -0.026, -0.035])), ankle = ft.X(J.f);
      const toes = [-1, 0, 1].map(j => [ft.X(add3(J.f, [j * 0.02, -0.03, 0.03])), ft.X([J.f[0] + (j * 0.042 + 0.008 * s), 0.014 + st.y, J.f[2] + 0.125 - 0.016 * Math.abs(j)])]);
      pen.add(ft.X(add3(J.f, [0, -0.03, 0.05])), () => {
        pen.blob([
          { Q: [S(ankle, 0.028), S(heel, 0.033, 0.03, 0.033)], rim: 0 },
          ...toes.map(([a, b]) => ({ Q: [S(ankle, 0.018), S(a, 0.02), S(lerp3(a, b, 0.55), 0.011), S(b, 0.014)], rim: 0 })),
        ], col, { line: 0.9 });
        for (const [a, b] of toes) pen.spot(lerp3(a, b, 0.6), pen.view, 0.005, rgba(INK, 0.7), { min: -1 });
      });
    }

    // ---------------------------------------------- bacia: duas asas do ilíaco, sacro e o aro do púbis (furado)
    {
      const pv = piece(U(0, 0.61, 0), [0.07, 0.37], -0.55, 0.2), M = (x, y, z) => pv.X(U(x, y, z));
      for (const s of [1, -1]) pen.add(M(0.09 * s, 0.63, 0), () => {
        pen.poly([M(0.022 * s, 0.648, -0.045), M(0.075 * s, 0.684, -0.04), M(0.135 * s, 0.678, -0.01), M(0.158 * s, 0.645, 0.035), M(0.128 * s, 0.622, 0.055), M(0.112 * s, 0.585, 0.035), M(0.072 * s, 0.57, 0.02), M(0.03 * s, 0.6, -0.03)], col, { line: 1.3, light: s * pen.screenX([1, 0, 0]) < 0 ? 0.08 : -0.06 });
        pen.stroke([M(0.05 * s, 0.655, -0.04), M(0.105 * s, 0.655, -0.01), M(0.13 * s, 0.635, 0.035)], dim, 0.008);
        if (pen.facing([0, 0, 1]) > -0.5 || pen.facing([s, 0, 0]) > 0.3) strut([M(0.095 * s, 0.578, 0.035), M(0.09 * s, 0.528, 0.052), M(0.05 * s, 0.515, 0.065), M(0.006 * s, 0.538, 0.072), M(0.012 * s, 0.57, 0.066)], 0.021);
        pen.chain([S(M(0.092 * s, 0.578, 0.006), 0.027)], col, { rim: 0 });
      });
      pen.add(M(0, 0.61, -0.055), () => {
        pen.poly([M(-0.042, 0.655, -0.06), M(0.042, 0.655, -0.06), M(0.022, 0.595, -0.07), M(0, 0.55, -0.055), M(-0.022, 0.595, -0.07)], dim, { line: 1.1 });
        for (const y of [0.64, 0.615, 0.59]) for (const s of [1, -1]) pen.spot(M(0.016 * s, y, -0.07), pv.N([0, 0, -1]), 0.0065, INK);
      });
      if (asym.rag) pen.add(M(-0.1, 0.55, 0.08), () => { // ◆ trapo que sobrou da roupa, preso do lado direito
        const w = 0.012 * P.rattle;
        pen.poly([M(-0.15, 0.645, 0.05), M(-0.05, 0.625, 0.085), M(-0.048 + w, 0.45, 0.1), M(-0.078, 0.49, 0.1), M(-0.098 + w, 0.37, 0.09), M(-0.122, 0.46, 0.085), M(-0.165 + w, 0.42, 0.06)], cloth, { line: 1 });
        pen.stroke([M(-0.152, 0.64, 0.055), M(-0.05, 0.62, 0.09)], shade(cloth, -0.45), 0.022);
      });
    }

    // ---------------------------------------------- coluna: vértebras separadas com o processo nas costas
    for (let i = 0; i < 11; i++) {
      const u = i / 10, y = lerp(0.645, 1.03, u), z = -0.055 - 0.025 * Math.sin(u * Math.PI * 1.6) + 0.04 * u * u;
      if (limbs.head && i > 9) break;
      const v = piece(U(0, y, z), [-0.015 - 0.07 * Math.sin(i * 1.3) - 0.05 * (1 - u), lerp(0.46, 0.93, u) + 0.02 * Math.sin(i * 2.7)], 1.3 * Math.sin(i * 2.1), 0.1 + 0.02 * (i % 4));
      const p = v.X(U(0, y, z));
      pen.add(p, () => {
        const w = lerp(0.033, 0.021, u);
        pen.blob([{ Q: [S(p, w, 0.015, 0.027)], rim: 0 }], col, { line: 0.85 });
        if (pen.facing([0, 0, -1]) > 0.1) strut([p, v.X(U(0, y - 0.012, z - 0.05))], 0.014);
        else if (Math.abs(pen.view[0]) > 0.5) pen.cone([p, v.X(U(0, y - 0.018, z - 0.058))], 0.013, col, { n: 3, tip: 0.4 });
      }, -0.004);
    }

    // ---------------------------------------------- caixa torácica: sete pares em aro, com vãos; esterno, clavículas, escápulas
    {
      const RX = [0.098, 0.138, 0.163, 0.174, 0.17, 0.155, 0.128], RZ = [0.068, 0.086, 0.098, 0.104, 0.1, 0.09, 0.078];
      const cage = piece(U(0, 0.83, 0), [-0.07, 0.68], 0.5, 0.18);
      const breathe = 1 + 0.035 * P.rattle;
      for (let i = 0; i < 7; i++) {
        const y0 = 0.982 - i * 0.045, end = i < 5 ? Math.PI : i === 5 ? 0.74 * Math.PI : 0.58 * Math.PI;
        for (const s of [1, -1]) {
          const slide = [s * 0.012 * cage.k * Math.sin(i * 2.3), (3 - i) * 0.012 * cage.k, 0];
          const at = a => add3(cage.X(U(s * (0.014 + RX[i] * breathe * Math.sin(a)), y0 - 0.008 * a / Math.PI - 0.03 * Math.sin(a) + 0.004 * P.rattle * Math.sin(i * 1.9) * s, -RZ[i] * Math.cos(a))), slide);
          const arc = (a0, a1) => { const pts = []; for (let j = 0; j <= 5; j++) pts.push(at(lerp(a0, a1, j / 5))); return pts; };
          const spans = [[0, Math.PI / 2], [Math.PI / 2, end]];
          if (asym.brokenRib && s < 0 && i === 3) spans.splice(1, 1, [Math.PI / 2, 0.6 * Math.PI], [0.84 * Math.PI, end]); // ◆ costela quebrada
          if (asym.brokenRib && s < 0 && i === 4) spans.splice(1, 1, [Math.PI / 2, 0.68 * Math.PI]);
          for (const [a0, a1] of spans) {
            if (a1 <= a0) continue;
            const am = (a0 + a1) / 2, nv = cage.N([s * Math.sin(am), 0, -Math.cos(am)]);
            const pts = arc(a0, a1), back = pen.facing(nv) < -0.05;
            pen.add(at(am), () => strut(pts, back ? 0.012 : 0.0165, back ? shade(col, -0.34) : pen.screenX(nv) > 0.45 ? dim : col));
          }
        }
      }
      const sternum = [cage.X(U(0, 0.966, 0.072)), cage.X(U(0, 0.9, 0.1)), cage.X(U(0, 0.775, 0.105))];
      pen.add(sternum[1], () => {
        pen.blob([{ Q: [S(sternum[0], 0.026, 0.02, 0.014), S(sternum[1], 0.015, 0.02, 0.012), S(sternum[2], 0.011, 0.014, 0.01)], rim: 0 }], col, { line: 0.85 });
        if (pen.facing([0, 0, 1]) > 0.3) for (const y of [0.93, 0.885, 0.84, 0.795]) pen.stroke([cage.X(U(-0.012, y, 0.113)), cage.X(U(0.012, y, 0.113))], rgba(INK, 0.6), 0.005);
      }, 0.004);
      for (const s of [1, -1]) {
        const cl = [cage.X(U(0.008 * s, 0.975, 0.082)), cage.X(U(0.07 * s, 1.0, 0.07)), cage.X(U(0.14 * s, 0.985, 0.035)), cage.X(U(0.2 * s, 1.002, -0.008))];
        pen.add(cl[1], () => { strut(cl, 0.021); pen.spot(cl[0], pen.view, 0.015, col, { min: -1 }); }, 0.008);
        const sc = [cage.X(U(0.045 * s, 0.975, -0.1)), cage.X(U(0.185 * s, 0.995, -0.065)), cage.X(U(0.165 * s, 0.95, -0.09)), cage.X(U(0.085 * s, 0.84, -0.112))];
        const nv = cage.N([0.2 * s, 0, -1]);
        if (pen.facing(nv) > 0.1) pen.add(sc[2], () => { pen.poly(sc, col, { line: 1.3, light: -0.04 }); strut([sc[0], lerp3(sc[1], sc[2], 0.2)], 0.013); }, 0.012);
      }
    }

    // ---------------------------------------------- braços, mãos, escudo (E) e espada (D)
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lost = i ? limbs.armR : limbs.armL, noHand = i ? limbs.handR : limbs.handL;
      const sh = U(0.215 * s, 0.978, -0.012);
      const goal = U(...P.wrist[i]);
      const J = ik(sh, goal, 0.225, 0.215, [0.9 * s, -0.25, -0.65]);
      const elbow = J.k, wrist = J.f;
      if (lost) { snapped(sh, lerp3(sh, elbow, 0.35), 0.022); continue; }
      const up = i ? fall(sh, elbow, [-0.44, 0.9], 2.5, 0.12) : fall(sh, elbow, [0.45, 0.69], -1.0, 0.14);
      long(up[0], up[1], 0.0225);
      const fa = i ? fall(elbow, wrist, [-0.56, 0.68], 1.45, 0.08) : fall(elbow, wrist, [0.58, 0.5], -0.25, 0.06);
      const d = unit(sub3(fa[1], fa[0])), side = sc3(unit(cross3(d, pen.view)), 0.019);
      const end = noHand ? lerp3(fa[0], fa[1], 0.8) : fa[1];
      pen.add(lerp3(fa[0], end, 0.5), () => {
        for (const e of [1, -1]) pen.blob([{ Q: [S(add3(fa[0], sc3(side, e * 0.55)), 0.017), S(add3(lerp3(fa[0], end, 0.5), sc3(side, e * 1.15)), 0.0095), S(add3(end, sc3(side, e * 0.8)), 0.0155)], rim: 0 }], col, { line: 0.85 });
      }, 0.006);
      if (noHand) continue;

      const hp = i ? piece(wrist, [-0.52, 0.93], 1.9, 0.05) : piece(wrist, [0.7, 0.62], -1.4, 0.08);
      const palm = hp.X(add3(wrist, [0, -0.032, 0.012]));
      const open = hp.k;
      pen.add(palm, () => {
        const w = hp.X(wrist);
        const chains = [{ Q: [S(w, 0.024), S(palm, 0.026)], rim: 0 }];
        for (let j = -1; j <= 2; j++) { // quatro dedos de falanges: fechados no cabo, abertos quando soltos
          const a = hp.X(add3(wrist, [j * 0.019, -0.04, 0.02])), b = hp.X(add3(wrist, [j * (0.022 + 0.014 * open), -0.085 - 0.01 * open, 0.045 - 0.03 * open])), e = hp.X(add3(wrist, [j * (0.02 + 0.024 * open), -0.082 - 0.05 * open, 0.012 - 0.012 * open]));
          chains.push({ Q: [S(palm, 0.012), S(a, 0.014), S(lerp3(a, b, 0.6), 0.009), S(b, 0.012), S(e, 0.008)], rim: 0 });
        }
        chains.push({ Q: [S(w, 0.016), S(hp.X(add3(wrist, [-s * 0.042, -0.03, 0.028])), 0.012), S(hp.X(add3(wrist, [-s * 0.03, -0.062, 0.05])), 0.009)], rim: 0 });
        pen.blob(chains, col, { line: 0.75 });
      }, i ? 0.03 : -0.02);

      if (i) sword(add3(wrist, [0, -0.04, 0.02]));
      else shield(add3(wrist, [0.015, -0.01, 0.075]));
    }

    function sword(grip0) {
      const d0 = unit(P.blade);
      const sw = fall(add3(grip0, sc3(d0, -0.07)), add3(grip0, sc3(d0, 0.5)), [-0.5, 0.26], 0.62, 0);
      const d = unit(sub3(sw[1], sw[0])), h = add3(sw[0], sc3(d, 0.07));
      let w = cross3(d, pen.view);
      w = unit(Math.hypot(w[0], w[1], w[2]) < 0.2 ? add3(w, [0.2, 0, 0]) : w);
      const at = (u, k) => add3(add3(h, sc3(d, u)), sc3(w, k));
      pen.add(at(0.2, 0), () => {
        pen.poly([at(0.04, 0.032), at(0.36, 0.027), at(0.43, 0.033), at(0.515, 0), at(0.4, -0.022), at(0.37, -0.013), at(0.34, -0.027), at(0.04, -0.032)], '#c2cbd4', { line: 1.2 });
        pen.poly([at(0.05, 0), at(0.48, 0), at(0.36, -0.018), at(0.05, -0.022)], '#8e99a6', { line: 0 });
        pen.stroke([at(0.05, 0), at(0.47, 0)], '#eef4f8', 0.008);
        pen.spot(at(0.15, 0.012), pen.view, 0.016, rgba(RUST, 0.9), { min: -1, squash: 0.6 });
        pen.spot(at(0.29, -0.012), pen.view, 0.011, rgba(RUST, 0.85), { min: -1, squash: 0.7 });
        strut([at(-0.055, 0), at(0.03, 0)], 0.028, '#5a3a22');
        strut([at(0.035, 0.072), at(0.045, 0), at(0.035, -0.072)], 0.022, '#a8843c');
        pen.chain([S(at(-0.075, 0), 0.026)], '#a8843c', { rim: 0 });
      }, 0.012);
      // dedos por cima do cabo
      if (P.k < 0.2) pen.add(at(0.0, 0), () => { for (const u of [-0.042, -0.014, 0.014]) strut([at(u, 0.03), at(u, -0.028)], 0.013); }, 0.05);
    }

    function shield(center) {
      const sp = piece(center, [0.45, 0.27], -0.5, 0.04);
      const n = unit(lerp3(unit(P.shieldN), [0.06, 0.1, 1], sp.k));
      const e1 = unit([n[2], 0, -n[0]]), e2 = unit(cross3(n, e1)), R = 0.172;
      const c0 = sp.X(center);
      const disk = (off, rad) => { const out = []; for (let j = 0; j < 20; j++) { const a = j / 20 * TAU; out.push(add3(add3(c0, sc3(n, off)), add3(sc3(e1, Math.cos(a) * rad), sc3(e2, Math.sin(a) * rad)))); } return out; };
      const at = (x, y, off) => add3(add3(c0, sc3(n, off)), add3(sc3(e1, x), sc3(e2, y)));
      pen.add(c0, () => {
        const front = pen.facing(n) > 0;
        pen.poly(disk(front ? -0.018 : 0.018, R), shade(IRON, -0.42), { line: 1.4 });
        const off = front ? 0.012 : -0.012;
        pen.poly(disk(off, R), IRON, { line: 1.2 });
        pen.poly(disk(off * 1.1, R * 0.82), front ? WOOD : shade(WOOD, -0.22), { line: 0.8 });
        for (const x of [-0.078, -0.026, 0.026, 0.078]) { const h = Math.sqrt((R * 0.82) ** 2 - x * x); pen.stroke([at(x, -h, off * 1.2), at(x, h, off * 1.2)], shade(WOOD, -0.45), 0.007); }
        if (front) {
          pen.stroke([at(-0.1, 0.085, 0.016), at(-0.035, 0.02, 0.016), at(-0.06, -0.01, 0.016), at(0.01, -0.095, 0.016)], '#2a160c', 0.012);
          for (let j = 0; j < 8; j++) { const a = j / 8 * TAU + 0.39; pen.spot(at(Math.cos(a) * R * 0.91, Math.sin(a) * R * 0.91, 0.014), n, 0.01, '#d6dbe0', { min: 0.1 }); }
          pen.chain([S(at(0, 0, 0.026), 0.043, 0.043, 0.03)], IRON, { rim: 0 });
        } else {
          strut([at(-0.09, 0.05, -0.02), at(0, 0.02, -0.055), at(0.09, 0.05, -0.02)], 0.028, '#4a2e1c');
          strut([at(-0.085, -0.055, -0.018), at(0, -0.07, -0.045), at(0.085, -0.055, -0.018)], 0.022, '#4a2e1c');
          for (const x of [-0.1, 0.1]) pen.spot(at(x, 0.05, -0.02), sc3(n, -1), 0.012, IRON, { min: 0.1 });
        }
      }, sp.k ? -0.03 : 0.02);
    }

    // ◆ ombreira enferrujada no ombro direito, com a correia cruzando o peito
    if (asym.pauldron && !limbs.armR) {
      const pa = piece(U(-0.22, 0.99, -0.01), [-0.26, 1.06], 1.8, 0.1), p = pa.X(U(-0.232, 0.998, -0.012));
      const rim = [];
      for (let j = 0; j <= 16; j++) { const a = j / 16 * TAU, nv = pa.N([Math.sin(a), 0, Math.cos(a)]); if (pen.facing(nv) > -0.15) rim.push({ x: pen.screenX(nv), p: pa.X(U(-0.232 + Math.sin(a) * 0.08, 0.978, -0.012 + Math.cos(a) * 0.084)) }); }
      rim.sort((a, b) => a.x - b.x);
      pen.add(p, () => {
        pen.blob([{ Q: [S(p, 0.08, 0.052, 0.084)] }], '#8b7568', { gloss: 0.9 });
        const edge = rim.map(q => q.p);
        pen.stroke(edge, INK, 0.022); pen.stroke(edge, RUST, 0.012);
        pen.cone([pa.X(U(-0.25, 1.03, -0.012)), pa.X(U(-0.285, 1.072, -0.012))], 0.018, '#b9b2a8', { n: 4, tip: 0.1 });
        for (const [x, z] of [[-0.2, 0.065], [-0.265, 0.055], [-0.2, -0.088], [-0.265, -0.078]]) pen.spot(pa.X(U(x, 0.997, z)), pa.N([x + 0.23, 0.2, z]), 0.009, '#d8c8a8', { min: 0 });
      }, 0.045);
      if (P.k < 0.2) for (const z of [1, -1]) if (pen.facing([0, 0, z]) > 0.2) pen.add(U(-0.02, 0.86, 0.13 * z), () => strut([U(-0.2, 0.97, 0.06 * z), U(-0.07, 0.9, 0.125 * z), U(0.07, 0.79, 0.12 * z), U(0.12, 0.7, 0.08 * z)], 0.018, '#5a3a24'), 0.02);
    }

    // ---------------------------------------------- crânio e mandíbula
    const base = U(0, 1.115 + P.nod, 0.02);
    if (limbs.head) { snapped(U(0, 0.98, -0.03), U(0, 1.035, -0.02), 0.022); return; }
    const hd = piece(base, [0.36, 0.95], 1.25, 0);
    const cr = Math.cos(P.roll), sr = Math.sin(P.roll), cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    const rot = (x, y, z) => { const y0 = y + 0.08, x1 = x * cr - y0 * sr, y1 = x * sr + y0 * cr - 0.08; return [x1 * cy + z * sy, y1, -x1 * sy + z * cy]; };
    const Nn = (x, y, z) => hd.N([(x * cr - y * sr) * cy + z * sy, x * sr + y * cr, -(x * cr - y * sr) * sy + z * cy]);
    const V = (x, y, z) => hd.X(add3(base, rot(x, y, z)));
    const jawP = piece(add3(base, [0, -0.1, 0.05]), [0.1, 1.05], -0.7, 0.06);
    const jo = P.jaw * 0.5;
    const J = (x, y, z) => { // mandíbula: gira no côndilo, ao lado da orelha
      const dy = y + 0.035, dz = z + 0.005;
      const q = [x, -0.035 + dy * Math.cos(jo) - dz * Math.sin(jo), -0.005 + dz * Math.cos(jo) + dy * Math.sin(jo)];
      return jawP.k ? jawP.X(add3(base, rot(q[0], q[1], q[2]))) : V(q[0], q[1], q[2]);
    };
    const faceF = pen.facing(Nn(0, 0, 1));
    // cada metade: borda de baixo (côndilo → ângulo → queixo) e borda de cima (linha dos dentes), baixa, sem cruzar a cara
    const half = s => [J(s * 0.082, -0.062, -0.014), J(s * 0.08, -0.104, -0.004), J(s * 0.062, -0.13, 0.045), J(s * 0.03, -0.146, 0.082), J(0, -0.148, 0.092),
      J(0, -0.112, 0.092), J(s * 0.032, -0.112, 0.082), J(s * 0.056, -0.106, 0.05), J(s * 0.064, -0.086, 0.014), J(s * 0.064, -0.064, 0.006)];
    const drawJaw = () => {
      const sides = [1, -1].sort((a, b) => pen.depth(J(a * 0.07, -0.1, 0.02)) - pen.depth(J(b * 0.07, -0.1, 0.02)));
      for (const s of sides) {
        const h = half(s);
        pen.poly(h, pen.screenX(Nn(s, 0, 0.3)) > 0.5 ? dim : col, { line: 0 });
        pen.stroke(h.slice(0, 5), INK, pen.lw); pen.stroke(h.slice(5), INK, pen.lw * 0.8); pen.stroke([h[9], h[0]], INK, pen.lw);
      }
      for (const x of [-0.033, -0.0165, 0, 0.0165, 0.033]) {
        const z = 0.092 - 8 * x * x;
        if (pen.facing(Nn(x * 9, 0, 1)) > 0.12) pen.poly([J(x - 0.0074, -0.115, z), J(x - 0.006, -0.094, z + 0.004), J(x + 0.006, -0.094, z + 0.004), J(x + 0.0074, -0.115, z)], '#f6efdc', { line: 0.55 });
      }
    };
    pen.add(jawP.k > 0.3 ? J(0, -0.1, 0.05) : V(0, 0, 0), drawJaw, jawP.k > 0.3 ? 0.04 : 0.055); // presa: atrás do crânio (peça com bias 0.06); solta: onde cair
    pen.add(V(0, 0, 0), () => {
      if (faceF > 0.1 && jawP.k < 0.3) pen.poly([V(-0.05, -0.078, 0.066), V(0.05, -0.078, 0.066), J(0.042, -0.1, 0.062), J(-0.042, -0.1, 0.062)], '#2a1a14', { line: 0 });
      pen.blob([
        { Q: [S(V(0, 0.012, -0.014), 0.102, 0.091, 0.105)] },
        { Q: [S(V(0, -0.038, 0.044), 0.07, 0.047, 0.062)], rim: 0 },
        { Q: [S(V(0.064, -0.034, 0.048), 0.028, 0.023, 0.028)], rim: 0.3 }, { Q: [S(V(-0.064, -0.034, 0.048), 0.028, 0.023, 0.028)], rim: 0.3 },
      ], col);
      // órbitas fundas com a brasa, nariz em coração invertido, dentes de cima
      for (const s of [1, -1]) {
        const n = Nn(s * 0.42, 0, 0.91), f = pen.facing(n);
        if (f < 0.16) continue;
        const q = pen.pr(V(s * 0.04, -0.006, 0.089)), sx = clamp(f * 1.1, 0.35, 1);
        c.beginPath(); c.ellipse(q.x, q.y, 0.032 * sx, 0.029, 0, 0, TAU); c.fillStyle = '#170d0a'; c.fill(); c.strokeStyle = shade(col, -0.5); c.lineWidth = pen.lw * 1.3; c.stroke();
        if (!P.closed) { c.beginPath(); c.arc(q.x, q.y + 0.002, 0.0115 * sx, 0, TAU); c.fillStyle = eyeC; c.fill(); c.beginPath(); c.arc(q.x - 0.003, q.y - 0.002, 0.0042 * sx, 0, TAU); c.fillStyle = '#ffe9a0'; c.fill(); }
        pen.stroke([V(s * 0.078, 0.022, 0.07), V(s * 0.044, 0.036, 0.103), V(s * 0.01, 0.018, 0.106)], shade(col, -0.48), 0.011);
      }
      if (faceF > 0.12) {
        pen.poly([V(0, -0.024, 0.104), V(0.017, -0.056, 0.098), V(0.004, -0.05, 0.103), V(0, -0.06, 0.1), V(-0.004, -0.05, 0.103), V(-0.017, -0.056, 0.098)], '#170d0a', { line: 0 });
      }
      for (const x of [-0.042, -0.025, -0.008, 0.009, 0.026, 0.043]) {
        const z = 0.097 - 9 * x * x;
        if (pen.facing(Nn(x * 10, 0, 1)) > 0.45) pen.poly([V(x - 0.008, -0.068, z), V(x - 0.0065, -0.093, z), V(x + 0.0065, -0.093, z), V(x + 0.008, -0.068, z)], '#f6efdc', { line: 0.55 });
      }
      // lado: buraco do ouvido e arco da bochecha; costas e topo: suturas; rachadura
      for (const s of [1, -1]) {
        if (pen.facing(Nn(s, 0, 0)) > 0.35) {
          pen.stroke([V(s * 0.073, -0.038, 0.048), V(s * 0.097, -0.033, 0.01), V(s * 0.095, -0.022, -0.022)], shade(col, -0.45), 0.011);
          pen.spot(V(s * 0.103, -0.004, -0.03), Nn(s, 0, 0), 0.011, '#2a1a14');
          for (const z of [0.086, 0.068, 0.05]) pen.poly([V(s * 0.056, -0.07, z + 0.008), V(s * 0.06, -0.093, z + 0.005), V(s * 0.06, -0.093, z - 0.005), V(s * 0.056, -0.07, z - 0.008)], '#f6efdc', { line: 0.55 }); // dentes de lado
        }
      }
      if (pen.facing(Nn(0, 0, -1)) > 0.2) pen.stroke([V(0, 0.1, -0.035), V(0.012, 0.07, -0.096), V(-0.01, 0.035, -0.113), V(0.006, -0.002, -0.118)], shade(col, -0.45), 0.007, 0.9);
      if (det && faceF > -0.3) pen.stroke([V(0.028, 0.098, 0.035), V(0.045, 0.078, 0.068), V(0.033, 0.064, 0.085), V(0.05, 0.044, 0.093)], shade(col, -0.55), 0.007);
    }, 0.06);
  },
};
