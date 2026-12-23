// V9 (3.3): aranha gigante (oito patas de três segmentos, quelíceras, oito olhos, ampulheta no abdômen) e morcego gigante (paira:
// asas de membrana com dedos curvos, orelhas enormes, focinho em folha, pés pendurados). O jogo deita o plano do morto, então o
// quadro morto é composto como vista DE CIMA (aranha de ventre para cima, morcego largado de asas abertas).
import { S, spline, add3, sub3, sc3, lerp3, unit, cross3, mix, shade, rgba, clamp, lerp, TAU, INK, bell, step, seeded, smooth01 } from './core.js';

const GORE = '#6e0c12';

/** Toco de um pedaço perdido: a casca/pelo e a carne viva no corte. */
function cut(pen, p, r, col, bias = 0) {
  pen.add(p, () => pen.blob([{ Q: [S(p, r)] }, { Q: [S(p, r * 0.7)], col: GORE, rim: 0 }], col), bias);
}

/** Olho redondo e brilhante: achata de lado e some por trás. */
function orb(pen, p, n, r, iris, dim = 0) {
  const f = pen.facing(n); if (f < 0.12) return;
  const c = pen.ctx, q = pen.pr(p), sx = clamp(f * 1.15, 0.42, 1);
  c.beginPath(); c.ellipse(q.x, q.y, r * sx, r, 0, 0, TAU); c.fillStyle = dim ? shade(iris, -0.55) : iris; c.fill();
  c.strokeStyle = INK; c.lineWidth = pen.lw * 1.15; c.stroke();
  if (!dim) { c.beginPath(); c.arc(q.x - r * 0.3 * sx, q.y - r * 0.33, r * 0.27, 0, TAU); c.fillStyle = '#fff4ea'; c.fill(); }
}

// ================================================================ aranha
/** Pares de patas da frente para trás: z da raiz no cefalotórax, pé no chão [x, z] e altura do joelho (bem acima do corpo). */
const PAIRS = [
  { rz: 0.25, fx: 0.47, fz: 0.86, knee: 0.88 },
  { rz: 0.13, fx: 0.80, fz: 0.34, knee: 0.99 },
  { rz: 0.04, fx: 0.81, fz: -0.19, knee: 0.91 },
  { rz: -0.05, fx: 0.52, fz: -0.72, knee: 0.96 },
];
const TILT = 0.15; // vista um pouco de cima: o que está atrás sobe na tela (abre o leque das patas e mostra o dorso)

/** Pose em pé: tudo parte do repouso (quadro 0 do parado) e volta a ele nos golpes. */
function spiderPose(anim, t, ph, frame) {
  const P = { body: [0, 0, 0], pulse: 0, chel: 0.12, palp: 0, curl: 0, web: 0, dim: 0, wag: 0, k: 0,
    feet: Array.from({ length: 8 }, (_, i) => { const p = PAIRS[i >> 1], s = i % 2 ? -1 : 1; return [p.fx * s, 0.016, p.fz]; }) };
  if (anim === 'cr_idle') {
    const br = Math.sin(ph);
    P.pulse = br; P.body = [0.018 * br, 0.022 * br, 0]; P.wag = 0.03 * Math.sin(ph);
    P.chel = 0.12 + 0.75 * Math.max(0, Math.sin(ph * 2)); P.palp = Math.sin(ph * 2);
    // duas patas da frente tateiam, uma de cada vez
    const l = Math.max(0, Math.sin(ph)), r = Math.max(0, -Math.sin(ph));
    P.feet[0][1] += 0.2 * l * l; P.feet[0][2] += 0.05 * l; P.feet[1][1] += 0.2 * r * r; P.feet[1][2] += 0.05 * r;
    P.feet[6][1] += 0.05 * Math.max(0, Math.sin(ph * 2)); P.dim = frame === 10 ? 1 : 0;
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run', stride = run ? 0.13 : 0.09, lift = run ? 0.17 : 0.12, duty = run ? 0.5 : 0.6;
    P.feet.forEach((f, i) => { // tetrápode alternado: E1-D2-E3-D4 e D1-E2-D3-E4
      const s = step(t, ((i >> 1) + (i % 2)) % 2 ? 0.5 : 0, duty, stride, lift);
      f[1] += s.y; f[2] += s.z;
    });
    P.body = [0.012 * Math.sin(ph), (run ? 0.03 : 0.018) * Math.cos(ph * 2) - (run ? 0.04 : 0), 0];
    P.wag = 0.045 * Math.sin(ph); P.chel = run ? 0.55 : 0.2; P.palp = Math.sin(ph * 2); P.pulse = 0.5 * Math.sin(ph * 2);
  } else if (anim === 'cr_attack') { // ergue as quatro da frente e bate com elas, mordendo
    const wind = bell(t, 0, 0.22, 0.47), hit = bell(t, 0.22, 0.45, 1);
    const up = [[0.36, 0.64, 0.72], [0.7, 0.58, 0.4]], down = [[0.26, 0.016, 0.9], [0.58, 0.016, 0.64]];
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? -1 : 1, u = up[i >> 1], d = down[i >> 1];
      P.feet[i] = lerp3(lerp3(P.feet[i], [u[0] * s, u[1], u[2]], wind), [d[0] * s, d[1], d[2]], hit);
    }
    P.body = [0, 0.06 * wind - 0.07 * hit, -0.08 * wind + 0.14 * hit]; P.chel = 0.12 + 0.88 * Math.max(wind * 0.8, hit); P.pulse = wind;
  } else if (anim === 'cr_attack2') { // ergue-se nas patas, curva o abdômen por baixo e lança teia
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    P.curl = Math.max(wind * 0.75, hit); P.web = hit; P.body = [0, 0.07 * P.curl, -0.04 * wind]; P.chel = 0.12 + 0.6 * wind;
    for (const i of [0, 1]) P.feet[i] = lerp3(P.feet[i], [(i ? -1 : 1) * 0.3, 0.42, 0.7], P.curl);
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.body = [0.04 * k, -0.11 * k, -0.11 * k]; P.chel = 0.12 + 0.6 * k; P.dim = k > 0.45 ? 1 : 0; P.pulse = -k;
    for (const i of [0, 1]) { P.feet[i][1] += 0.26 * k; P.feet[i][2] -= 0.14 * k; }
    for (const i of [2, 3]) P.feet[i][1] += 0.09 * k;
  } else if (anim === 'cr_death' || anim === 'cr_dead') {
    P.k = anim === 'cr_dead' ? 1 : smooth01(t); P.dim = P.k > 0.4 ? 1 : 0; P.chel = 0.12 + 0.3 * P.k;
  }
  return P;
}

export const spider = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const P = spiderPose(anim, t, ph, o.frame), c = pen.ctx, k = P.k;
    const col = r.color || '#55453c', belly = r.belly || '#7d6656', mark = r.spot || '#d0161e', hair = r.hair || '#9a8270';
    const eyeC = r.eye || '#ff3038', fang = r.claw || '#efe4c8', band = mix(col, hair, 0.55);
    // o pé mais baixo na tela fica no chão: compensa a inclinação de cada vista
    let far = -9;
    for (const p of PAIRS) for (const s of [1, -1]) far = Math.max(far, pen.depth([p.fx * s, 0, p.fz]));
    const Q = p => [p[0], p[1] + (1 - k) * TILT * (far - pen.depth(p)), p[2]];
    const mixK = (a, b) => lerp3(a, b, k);
    const B = (x, y, z) => [x + P.body[0], y + P.body[1], z + P.body[2]];

    // ---------------------------------------------- patas
    const DEAD_A = [1.12, 0.52, -0.12, -0.72], DEAD_C = [3.55, 3.75, 2.75, 2.45];
    const legs = [];
    for (let i = 0; i < 8; i++) {
      const n = i >> 1, p = PAIRS[n], s = i % 2 ? -1 : 1;
      const short = n === 0 && s > 0 && asym.shortLeg; // ◆ perdida e refeita: mais curta e clara
      const root = B(0.12 * s, 0.43, p.rz);
      let foot = P.feet[i].slice();
      if (short) foot = [foot[0] * 0.76, foot[1], foot[2] * 0.72];
      const up = Math.max(0, foot[1] - 0.016);
      let knee = [lerp(root[0], foot[0], 0.46), p.knee * (short ? 0.82 : 1) + Math.min(0.08, up * 0.13) + P.body[1] * 0.5, lerp(root[2], foot[2], n ? 0.46 : 0.68)];
      let ankle = [lerp(root[0], foot[0], 0.8), 0.27 + up * 0.7, lerp(root[2], foot[2], 0.8)]; // o tarso abre para fora: joelho alto, tornozelo e pé formam um cotovelo
      // cada segmento é um arco: coxa abaulada para cima, canela e tarso para fora
      const out = unit([foot[0] - root[0], 0, foot[2] - root[2]]);
      const stand = [
        root, add3(lerp3(root, knee, 0.5), add3(sc3(out, -0.025), [0, 0.06, 0])), knee,
        add3(lerp3(knee, ankle, 0.48), add3(sc3(out, 0.05), [0, 0.012, 0])), ankle,
        add3(lerp3(ankle, foot, 0.5), add3(sc3(out, 0.022), [0, 0.012, 0])), foot,
      ];
      // morta: patas encolhidas por cima do ventre (vista de cima)
      const a = DEAD_A[n], dir = (q, l, ang) => [q[0] + s * l * Math.cos(ang), q[1] + l * Math.sin(ang), q[2] + 0.08];
      const dr = [0.1 * s, 0.78 - n * 0.05, 0.08], dk = dir(dr, short ? 0.3 : 0.43, a), da = dir(dk, short ? 0.2 : 0.29, DEAD_C[n]);
      const df = dir(da, short ? 0.12 : 0.18, DEAD_C[n] + (n < 2 ? 0.95 : -0.95));
      const bow = (p, q, h) => add3(lerp3(p, q, 0.5), [s * h, h, 0.01]);
      const flat = [dr, bow(dr, dk, 0.025), dk, bow(dk, da, 0.018), da, bow(da, df, 0.012), df];
      legs.push({ i, n, s, short, pts: stand.map((p, j) => Q(mixK(p, flat[j]))) });
    }
    const zMid = pen.depth([P.body[0], 0, 0]);
    for (const L of legs) {
      const { n, s } = L, [root, mf, knee, mt, ankle, ms, foot] = L.pts;
      const lost = n < 2 ? (s > 0 ? limbs.armL : limbs.armR) : (s > 0 ? limbs.legL : limbs.legR);
      const noTip = n === 0 && (s > 0 ? limbs.handL : limbs.handR);
      // as do lado de lá um tom mais escuro (profundidade)
      const far = k ? 0 : clamp((zMid - pen.depth(knee)) * 2.2, 0, 1);
      const tone = mix(L.short ? mix(col, '#c9a58c', 0.42) : col, INK, far * 0.42), th = L.short ? 0.8 : 1;
      const ring = mix(tone, hair, 0.55 - far * 0.2), brist = mix(tone, hair, 0.7 - far * 0.2);
      if (lost) { cut(pen, lerp3(root, knee, 0.3), 0.055, col, -0.01); continue; }
      /** Cerdas curtas dos dois lados de um arco, deitadas para a ponta. */
      const bristles = (p0, pm, p1, r0, r1) => {
        if (det < 1) return;
        const d = unit(sub3(p1, p0)), side = unit(cross3(d, pen.view));
        for (let j = 0; j < 6; j++) {
          const u = 0.14 + j * 0.145, e = j % 2 ? 1 : -1;
          const q = lerp3(lerp3(p0, pm, Math.min(1, u * 2)), lerp3(pm, p1, Math.max(0, u * 2 - 1)), u);
          const rad = lerp(r0, r1, u) * th * 0.8;
          pen.stroke([add3(q, sc3(side, e * rad)), add3(add3(q, sc3(side, e * (rad + 0.028))), sc3(d, 0.022))], brist, 0.0065);
        }
      };
      pen.add(mf, () => {
        bristles(root, mf, knee, 0.066, 0.042);
        pen.blob([{ Q: spline([S(root, 0.058 * th), S(mf, 0.067 * th), S(knee, 0.04 * th)], 9), rim: 0 }], tone, { line: 0.9 });
      });
      pen.add(mt, () => {
        bristles(knee, mt, ankle, 0.043, 0.025);
        if (!noTip) bristles(ankle, ms, foot, 0.026, 0.015);
        const chains = [{ Q: spline([S(knee, 0.043 * th), S(mt, 0.034 * th), S(ankle, 0.024 * th)], 9), rim: 0 }];
        chains.push({ Q: spline([S(knee, 0.043 * th), S(lerp3(knee, mt, 0.36), 0.039 * th)], 3), col: ring, rim: 0 }); // anel claro depois do joelho
        if (!noTip) chains.push({ Q: spline([S(ankle, 0.027 * th), S(ms, 0.02 * th), S(foot, 0.0145 * th)], 7), rim: 0 });
        pen.blob(chains, tone, { line: 0.9 });
        if (noTip) { pen.spot(ankle, pen.view, 0.024, GORE, { min: -1 }); return; }
        // garra em gancho
        const h = unit([foot[0] - ankle[0], 0, foot[2] - ankle[2]]);
        pen.cone([foot, add3(add3(foot, sc3(h, 0.034)), [0, 0.008, 0]), add3(add3(foot, sc3(h, 0.052)), [0, -0.012, 0])], 0.0165, mix(fang, INK, far * 0.35), { n: 6, tip: 0.14, line: 0.9 });
      });
    }

    // ---------------------------------------------- abdômen: gota grande atrás, com a ampulheta no dorso
    const curl = P.curl, pl = 1 + 0.055 * P.pulse;
    const A = Q(mixK(add3(B(P.wag, lerp(0.63, 0.43, curl), lerp(-0.35, -0.19, curl)), [0, 0, 0]), [0, 0.37, 0]));
    const hw = 0.265 * pl, hh = lerp(0.245 * pl, 0.29, k), hz = lerp(0.3, 0.19, k);
    // eixo do abdômen: aponta para trás; no golpe de teia curva para baixo e para a frente
    const axis = unit(mixK([0, -0.95 * curl + 0.12 * (1 - curl), -(1 - curl * 0.55)], [0, -1, 0]));
    const front = add3(A, sc3(axis, -0.22)), rear = add3(A, sc3(axis, k ? lerp(0.16, 0.2, k) : 0.16));
    const E = (az, el) => { const n = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]; return { n, p: [A[0] + n[0] * hw * 0.99, A[1] + n[1] * hh * 0.99, A[2] + n[2] * hz * 0.99] }; };
    pen.add(A, () => {
      const R = seeded(31);
      if (det) for (let i = 0; i < 46; i++) { // pelos na borda (o corpo cobre a raiz)
        const e = E(R() * TAU, R() * 1.9 - 0.8);
        pen.stroke([e.p, add3(e.p, sc3(add3(e.n, [0, -0.25, -0.35]), 0.055 + 0.03 * R()))], hair, 0.007);
      }
      pen.blob([{ Q: [S(front, 0.1, 0.095, 0.1), S(A, hw, hh, hz), S(rear, hw * 0.66, hh * 0.68, hz * 0.55)] }], col, { gloss: 0.2 });
      // listras claras nos flancos (três divisas de cada lado)
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
        const az = s * (1.05 + i * 0.55), m = E(az, 0.3);
        if (pen.facing(m.n) < 0.22 || k > 0.3) continue;
        const pts = [E(az - s * 0.2, 0.78).p, E(az + s * 0.04, 0.45).p, E(az + s * 0.08, 0.15).p, E(az - s * 0.08, -0.18).p];
        pen.stroke(pts, mix(belly, '#f0dcc0', 0.25), 0.03 - i * 0.005);
      }
      if (asym.scar && pen.facing(E(1.6, 0).n) > 0.2 && k < 0.3) { // ◆ cicatriz clara no flanco esquerdo
        pen.stroke([E(1.15, 0.05).p, E(1.55, -0.12).p, E(1.95, -0.1).p, E(2.3, -0.28).p], mix(col, '#f4d4c4', 0.6), 0.014);
      }
      // ampulheta (dois triângulos de ponta um no outro): no dorso, ou no ventre virado para cima quando morta
      const dors = (phi, lat) => {
        const u = Math.sqrt(Math.max(0, 1 - (lat / hw) ** 2));
        const up = [A[0] + lat, A[1] + Math.sin(phi) * hh * u, A[2] - Math.cos(phi) * hz * u];
        const vent = [A[0] + lat * 1.15, A[1] + (phi - 0.62) * 0.2, A[2] + hz * 1.02];
        return lerp3(up, vent, k);
      };
      const tri = (list, mid) => {
        if (k < 0.3 && pen.facing([0, Math.sin(mid), -Math.cos(mid)]) < -0.36) return;
        pen.poly(list.map(q => dors(q[0], q[1])), mark, { line: 1.1, ink: '#2a0608' });
      };
      tri([[-0.08, -0.115], [-0.11, 0], [-0.08, 0.115], [0.26, 0.062], [0.62, 0.012], [0.62, -0.012], [0.26, -0.062]], 0.25);
      tri([[0.6, -0.012], [0.6, 0.012], [1.0, 0.062], [1.42, 0.105], [1.48, 0], [1.42, -0.105], [1.0, -0.062]], 1.15);
      // fieiras
      if (k > 0.3 || pen.facing(axis) > -0.15) for (const s of [1, -1]) { // de frente o abdômen as esconde
        const tip = add3(rear, add3(sc3(axis, hz * 0.58), [s * 0.03, lerp(-0.11, -0.02, k), 0]));
        pen.cone([add3(rear, add3(sc3(axis, hz * 0.28), [s * 0.028, lerp(-0.1, -0.02, k), 0])), tip], 0.028, shade(col, 0.12), { n: 4, tip: 0.35 });
      }
    }, k > 0.5 ? -0.05 : 0);

    // ---------------------------------------------- cefalotórax, olhos
    const C = Q(mixK(B(0, 0.485, 0.22), [0, 0.74, 0.02]));
    const V = (x, y, z) => add3(C, [x, lerp(y, y * 0.4 + z * 0.9, k), lerp(z, z * 0.5, k)]); // morta: a cara aponta para o alto do quadro
    const headGone = limbs.head;
    // de frente, de 3/4 e de perfil a cabeça é desenhada por cima das patas: olhos e presas sempre se leem
    const over = !k && pen.facing([0, 0, 1]) > -0.25 ? 4 : 0;
    pen.add(C, () => {
      const thorax = S(V(0, 0, lerp(-0.045, -0.02, k)), 0.172, lerp(0.128, 0.17, k), lerp(0.23, 0.13, k));
      const chains = [{ Q: [thorax] }];
      if (!headGone) chains.push({ Q: [S(V(0, 0.022, 0.13), lerp(0.148, 0.135, k), lerp(0.128, 0.11, k), lerp(0.125, 0.09, k))], rim: 0.35 });
      pen.blob(chains, col);
      if (k < 0.4) { // sulco e nervuras da carapaça
        if (det) for (let i = 0; i < 6; i++) {
          const a = 0.9 + i * 0.9;
          if (pen.facing([Math.sin(a) * 0.5, 0.6, Math.cos(a) * 0.5]) > -0.1) pen.stroke([V(0, 0.128, -0.04), V(Math.sin(a) * 0.09, 0.105, -0.03 + Math.cos(a) * 0.1), V(Math.sin(a) * 0.15, 0.04, -0.02 + Math.cos(a) * 0.15)], shade(col, -0.45), 0.008, 0.85);
        }
        pen.stroke([V(0, 0.132, -0.1), V(0, 0.138, -0.05), V(0, 0.13, 0.02)], shade(col, -0.55), 0.016);
      } else for (let i = 0; i < 4; i++) for (const s of [1, -1]) pen.spot(V(s * 0.085, -0.02, 0.1 - i * 0.075), pen.view, 0.026, rgba(belly, 0.9), { min: -1 });
      if (headGone) { pen.spot(V(0, 0.01, 0.15), [0, 0, 1], 0.085, GORE); return; }
      if (k > 0.75) return;
      for (const s of [1, -1]) { // oito olhos: dois grandes à frente, dois grandes de lado (perfil) e quatro pequenos no alto
        orb(pen, V(s * 0.05, 0.032, 0.256), [s * 0.22, 0.05, 0.97], 0.042, eyeC, P.dim);
        orb(pen, V(s * 0.128, 0.045, 0.205), [s * 0.88, 0.12, 0.46], 0.033, eyeC, P.dim);
        orb(pen, V(s * 0.042, 0.11, 0.208), [s * 0.25, 0.6, 0.76], 0.02, eyeC, P.dim);
        orb(pen, V(s * 0.11, 0.108, 0.14), [s * 0.8, 0.55, 0.25], 0.022, eyeC, P.dim);
      }
    }, 0.02 + over);
    if (headGone) return;

    // ---------------------------------------------- pedipalpos e quelíceras com as presas
    for (const s of [1, -1]) {
      // palpos baixos e curtos, para não cruzar os olhos de perfil
      const a = V(s * 0.115, -0.078, 0.14), m = V(s * (0.19 + 0.02 * P.chel), -0.092 + 0.03 * P.palp * s, 0.25), e = V(s * 0.17, -0.235 + 0.05 * P.palp * s, 0.27);
      // o palpo do lado de cá passa na frente da cabeça; o de lá fica atrás
      const near = pen.facing([s, 0, 0]) > -0.1;
      pen.add(m, () => pen.blob([{ Q: [S(a, 0.038), S(m, 0.03), S(lerp3(m, e, 0.6), 0.034), S(e, 0.015)] }, { Q: [S(m, 0.034)], col: band, rim: 0 }], col), over ? (near ? over + 0.01 : over - 0.4) : 0);
      const open = P.chel, top = V(s * 0.055, -0.035, 0.2), mid = V(s * (0.068 + 0.03 * open), -0.12, 0.265 + 0.03 * open);
      pen.add(mid, () => {
        pen.blob([{ Q: [S(top, 0.048), S(lerp3(top, mid, 0.6), 0.055), S(mid, 0.036)] }], mix(col, mark, 0.22), { gloss: 0.6 });
        const f0 = add3(mid, [0, -0.012, 0.012]), f1 = V(s * (0.072 + 0.075 * open), -0.205 + 0.01 * open, 0.355 + 0.05 * open), f2 = V(s * (0.018 + 0.09 * open), -0.262 + 0.045 * open, 0.3 + 0.07 * open);
        pen.cone([f0, f1, f2], 0.03, fang, { n: 9, tip: 0.12, line: 1.1 });
        pen.spot(f2, pen.view, 0.007, '#8cc63a', { min: -1 }); // veneno na ponta
      }, over ? over + 0.2 : 0.03); // as presas por cima dos palpos
    }

    // ---------------------------------------------- teia lançada por baixo
    if (P.web > 0.08) {
      const w = P.web, o0 = add3(rear, sc3(axis, hz * 0.6));
      const end = [[-0.2, 0.34, 0.8], [0, 0.22, 0.86], [0.2, 0.36, 0.78], [-0.07, 0.48, 0.82], [0.12, 0.14, 0.8]].map(p => Q(lerp3(o0, p, w)));
      const mid = Q([0, 0.2, 0.42]);
      pen.add(Q([0, 0.25, 0.75]), () => {
        for (const e of end) { pen.stroke([o0, lerp3(mid, e, 0.25), e], INK, 0.022); pen.stroke([o0, lerp3(mid, e, 0.25), e], '#f2f4f8', 0.011); }
        const ring = [3, 0, 1, 2, 4];
        for (let i = 0; i < 5; i++) { const a = lerp3(o0, end[ring[i]], 0.75), b = lerp3(o0, end[ring[(i + 1) % 5]], 0.75); pen.stroke([a, b], '#dfe4ec', 0.008); }
        for (const e of end) pen.spot(e, pen.view, 0.026 * w, '#f2f4f8', { min: -1 });
      }, 0.05 + over);
    }
  },
};

// ================================================================ morcego
/** Asa em coordenadas locais do ombro: [para fora, para cima, para a frente]. */
const WING = { el: [0.27, 0.09, -0.15], wr: [0.45, 0.2, -0.01], t1: [0.91, 0.1, -0.33], t2: [0.78, -0.19, -0.46], t3: [0.48, -0.33, -0.36], bk: [0.0, -0.3, -0.07] };
/** Asas largadas no chão (vista de cima): a esquerda caída e aberta, a direita dobrada por cima do corpo. */
const WING_DEAD = [
  { el: [0.3, -0.04, 0], wr: [0.52, 0.1, 0], t1: [0.86, -0.18, 0], t2: [0.66, -0.42, 0], t3: [0.34, -0.46, 0], bk: [0.0, -0.3, 0] },
  { el: [0.3, -0.1, 0], wr: [0.07, 0.04, 0], t1: [-0.36, -0.1, 0], t2: [-0.3, -0.36, 0], t3: [-0.04, -0.46, 0], bk: [0.06, -0.34, 0] },
];

function batPose(anim, t, ph, frame) {
  // a = batida do braço da asa; b = atraso das pontas; fold = asa recolhida; sweep = asa jogada para a frente
  const P = { x: 0, y: 0, z: 0, a: 0.08, b: 0, fold: 0, sweep: 0, lean: 0, jaw: 0.22, yaw: 0, ear: 0, closed: 0, tuck: 0, screech: 0, k: 0 };
  const flap = (beat, amp, lag) => { P.a = 0.08 + amp * Math.sin(beat); P.b = lag * (Math.sin(beat - 1.2) - Math.sin(-1.2)) * 0.55; P.y = -0.035 * Math.sin(beat); };
  if (anim === 'cr_idle') {
    flap(ph * 2, 0.32, 0.22);
    P.yaw = 0.34 * Math.sin(ph); P.ear = Math.sin(ph * 3); P.jaw = 0.22 + 0.3 * Math.max(0, Math.sin(ph)); P.x = 0.02 * Math.sin(ph); P.closed = frame === 11 ? 1 : 0;
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run';
    flap(ph * 3, run ? 0.36 : 0.33, 0.24);
    P.lean = run ? 0.13 : 0.06; P.tuck = run ? 0.7 : 0.35; P.jaw = run ? 0.5 : 0.25; P.ear = Math.sin(ph * 2) * 0.6; P.x = 0.015 * Math.sin(ph);
  } else if (anim === 'cr_attack') { // sobe as asas e mergulha com a boca aberta
    const wind = bell(t, 0, 0.22, 0.47), hit = bell(t, 0.22, 0.45, 1);
    P.a = 0.08 + 0.34 * wind - 0.55 * hit; P.b = 0.12 * wind - 0.16 * hit; P.y = 0.07 * wind - 0.13 * hit; P.z = -0.06 * wind + 0.2 * hit;
    P.lean = 0.2 * hit; P.jaw = 0.22 + 0.78 * Math.max(wind * 0.6, hit); P.tuck = hit; P.sweep = -0.18 * hit;
  } else if (anim === 'cr_attack2') { // joga as asas para a frente e guincha
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    P.a = 0.08 + 0.26 * wind - 0.05 * hit; P.b = 0.06 * wind; P.sweep = -0.02 * wind + 0.56 * hit; P.fold = 0.12 * wind + 0.2 * hit;
    P.z = -0.05 * wind + 0.06 * hit; P.y = 0.03 * wind; P.jaw = 0.22 + 0.78 * Math.max(wind * 0.4, hit); P.screech = hit; P.ear = -wind;
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.a = 0.08 + 0.2 * k; P.fold = 0.35 * k; P.z = -0.1 * k; P.y = -0.035 * k; P.lean = -0.09 * k; P.yaw = 0.4 * k; P.jaw = 0.22 + 0.6 * k; P.closed = k > 0.45 ? 1 : 0; P.ear = -k;
  } else if (anim === 'cr_death' || anim === 'cr_dead') {
    P.k = anim === 'cr_dead' ? 1 : smooth01(t); P.closed = P.k > 0.4 ? 1 : 0; P.jaw = 0.22 + 0.4 * P.k; P.a = 0.08 + 0.3 * bell(t, 0, 0.3, 1);
  }
  return P;
}

export const bat = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const P = batPose(anim, t, ph, o.frame), c = pen.ctx, k = P.k;
    const col = r.color || '#6b4b40', wingC = r.wing || '#8e4c56', belly = r.belly || '#a5826a', eyeC = r.eye || '#ffb62e';
    const claw = r.claw || '#e9dcc0', ear = mix(col, '#e08a8a', 0.55), fur = shade(col, -0.12);
    const mixK = (a, b) => lerp3(a, b, k);
    // morto: o corpo inteiro cai torto (gira no plano do quadro em volta do peito)
    const tilt = 0.5 * k, ct = Math.cos(tilt), st = Math.sin(tilt);
    const T = p => (k ? [p[0] * ct - (p[1] - 0.55) * st, 0.55 + p[0] * st + (p[1] - 0.55) * ct, p[2]] : p);
    const Bp = (x, y, z) => { const up = clamp((y - 0.3) * 2, 0, 1.3); return T(mixK([x + P.x, y + P.y, z + P.z + P.lean * up], [x, y - 0.04, z * 0.3])); };

    // ---------------------------------------------- asas
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lost = i ? limbs.armR : limbs.armL, noTip = i ? limbs.handR : limbs.handL;
      const sh = Bp(0.11 * s, 0.66, -0.03);
      if (lost) { cut(pen, sh, 0.07, col, -0.02); continue; }
      const A = P.a, ca = Math.cos(A), sa = Math.sin(A), cb = Math.cos(P.b), sb = Math.sin(P.b);
      const rot = (u, v) => [u * ca - v * sa, u * sa + v * ca];
      const W = WING, D = WING_DEAD[i], out = {};
      for (const key of Object.keys(W)) {
        let [u, v, w] = W[key];
        const tip = key === 't1' || key === 't2' || key === 't3';
        if (tip) { const du = u - W.wr[0], dv = v - W.wr[1]; u = W.wr[0] + du * cb - dv * sb; v = W.wr[1] + du * sb + dv * cb; }
        u *= 1 - P.fold * (key === 'bk' ? 0 : 0.6);
        const q = key === 'bk' ? [u, v] : rot(u, v - P.fold * 0.05);
        const flat = T([0.11 * s + D[key][0] * s, 0.62 + D[key][1], -0.07]);
        out[key] = mixK([sh[0] + q[0] * s, sh[1] + q[1], sh[2] + w + P.sweep * u], flat);
      }
      const { el, wr, t1, t2, t3, bk } = out;
      const tips = noTip ? [lerp3(wr, t1, 0.35), lerp3(wr, t2, 0.6), t3] : [t1, t2, t3];
      const d = pen.depth([(wr[0] + t2[0] + bk[0]) / 3, 0, (wr[2] + t2[2] + bk[2]) / 3]) - 0.01;
      pen.add(k > 0.5 ? (s > 0 ? -0.3 : 0.3) : d, () => {
        const q = p => pen.pr(p);
        const Wq = q(wr);
        c.beginPath();
        const a0 = q(sh), a1 = q(el); c.moveTo(a0.x, a0.y); c.lineTo(a1.x, a1.y); c.lineTo(Wq.x, Wq.y);
        let last = q(tips[0]); c.lineTo(last.x, last.y);
        for (const p3 of [tips[1], tips[2], bk]) { // borda recortada entre os dedos
          const p = q(p3), mx = (p.x + last.x) / 2, my = (p.y + last.y) / 2;
          c.quadraticCurveTo(lerp(mx, Wq.x, 0.4), lerp(my, Wq.y, 0.4), p.x, p.y); last = p;
        }
        c.closePath();
        // ◆ furo rasgado na membrana direita (buraco de verdade, preso ao plano da asa)
        let hole = null;
        if (s < 0 && asym.tornWing) {
          const h0 = lerp3(lerp3(wr, t2, 0.5), lerp3(wr, t3, 0.5), 0.5), e1 = sub3(t2, wr), e2 = sub3(t3, wr);
          hole = [[0.13, 0.01], [0.05, 0.05], [0.04, 0.12], [-0.04, 0.05], [-0.14, 0.04], [-0.05, -0.03], [-0.03, -0.11], [0.05, -0.04]].map(([u, v]) => q(add3(add3(h0, sc3(e1, u)), sc3(e2, v))));
          c.moveTo(hole[0].x, hole[0].y); for (let j = 1; j < hole.length; j++) c.lineTo(hole[j].x, hole[j].y); c.closePath();
        }
        const lit = 0.72 - 0.16 * pen.screenX([s * 0.6, 0, 0.8]);
        const dorsal = k < 0.5 && pen.facing([0, 0, 1]) < -0.2; // o dorso da asa é pardo e escuro
        const base = dorsal ? shade(mix(wingC, col, 0.7), -0.3) : mix(shade(wingC, -0.32), wingC, clamp(lit, 0, 1));
        const L = q(t2), g = c.createLinearGradient(Wq.x, Wq.y, L.x, L.y + 1e-4);
        g.addColorStop(0, mix(base, '#fff3e2', 0.16)); g.addColorStop(0.6, base); g.addColorStop(1, mix(shade(base, -0.24), '#1d1424', 0.18));
        c.fillStyle = g; c.fill('evenodd'); c.strokeStyle = INK; c.lineWidth = pen.lw * 1.5; c.stroke();
        // veias e dobras entre os dedos
        for (const [a, b] of [[tips[0], tips[1]], [tips[1], tips[2]], [tips[2], bk]]) {
          const m = lerp3(a, b, 0.5);
          pen.stroke([lerp3(wr, m, 0.22), lerp3(wr, lerp3(a, b, 0.42), 0.55), lerp3(wr, m, 0.7)], shade(base, -0.34), pen.lw * 1.3, 0.75);
        }
        // braço e dedos curvos por cima da membrana
        const boneC = dorsal ? shade(col, 0.04) : mix(col, '#d8b09a', 0.28);
        const fingers = tips.map((tip, j) => {
          const m = add3(lerp3(wr, tip, 0.55), [0, j === 0 ? 0.07 : 0.035, 0]);
          return { Q: spline([S(wr, 0.022), S(m, 0.015), S(tip, 0.006)], 9), rim: 0 };
        });
        pen.blob([{ Q: [S(sh, 0.052), S(lerp3(sh, el, 0.5), 0.034), S(el, 0.022)], rim: 0 }, { Q: [S(el, 0.026), S(lerp3(el, wr, 0.45), 0.022), S(wr, 0.028)], rim: 0 }, ...fingers], boneC, { line: 0.85 });
        pen.cone([wr, add3(wr, [0.012 * s, 0.075, 0.02]), add3(wr, [0.04 * s, 0.085, 0.05])], 0.016, claw, { n: 5 });
        if (noTip) pen.spot(tips[0], pen.view, 0.028, GORE, { min: -1 });
      });
    }

    // ---------------------------------------------- pés pendurados com garras e a membrana entre as pernas
    const hip = s => Bp(0.085 * s, 0.38, -0.01);
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lost = i ? limbs.legR : limbs.legL;
      const h = hip(s);
      if (lost) { cut(pen, h, 0.045, col, -0.01); continue; }
      const knee = mixK(add3(Bp((0.145 + 0.02 * P.tuck) * s, 0.23, 0.03), [0, 0.05 * P.tuck, -0.05 * P.tuck]), T([0.24 * s, 0.24, 0.05]));
      const foot = mixK(add3(Bp(0.125 * s, 0.07, 0.0), [0, 0.11 * P.tuck, -0.14 * P.tuck]), T([0.19 * s, 0.09, 0.05]));
      pen.add(lerp3(h, foot, 0.5), () => {
        pen.poly([h, knee, foot, Bp(0.0, 0.24, -0.09)], shade(wingC, -0.12), { line: 1 });
        pen.blob([{ Q: [S(h, 0.043), S(lerp3(h, knee, 0.55), 0.027), S(knee, 0.019)], rim: 0 }, { Q: [S(knee, 0.023), S(lerp3(knee, foot, 0.6), 0.012), S(foot, 0.013)], rim: 0 }, { Q: [S(foot, 0.026, 0.019, 0.026)], rim: 0 }], col);
        for (const j of [-1, 0, 1]) {
          const b = add3(foot, [j * 0.022, -0.008, 0.01]);
          pen.cone([b, add3(b, [j * 0.016, -0.034, 0.03]), add3(b, [j * 0.016, -0.056, 0.008])], 0.011, claw, { n: 5, line: 0.7 });
        }
      }, -0.02);
    }

    // ---------------------------------------------- tronco peludo
    const hips = Bp(0, 0.41, -0.01), chest = Bp(0, 0.57, 0.005), neck = Bp(0, 0.69, 0.01);
    const tufts = (center, rx, ry, rz, seed, n) => {
      const R = seeded(seed);
      for (let j = 0; j < n; j++) {
        const a = R() * TAU, el = R() * 1.8 - 1.0, nv = [Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)];
        const p = [center[0] + nv[0] * rx * 0.92, center[1] + nv[1] * ry * 0.92, center[2] + nv[2] * rz * 0.92];
        const tip = add3(p, sc3(add3(nv, [0, -0.6, 0]), 0.055)), side = unit([Math.cos(a), 0, -Math.sin(a)]);
        if (pen.facing(nv) < -0.35) continue;
        pen.poly([add3(p, sc3(side, 0.022)), tip, add3(p, sc3(side, -0.022))], R() > 0.5 ? fur : shade(col, 0.1), { line: 0.6 });
      }
    };
    pen.add(chest, () => {
      pen.blob([{ Q: [S(hips, 0.095, 0.095, 0.085), S(chest, 0.16, 0.14, 0.13), S(neck, 0.125, 0.09, 0.1)] }], col);
      tufts(chest, 0.16, 0.14, 0.13, 57, det ? 30 : 12);
      if (pen.facing([0, 0, 1]) > -0.1) { // peitilho claro e felpudo
        const F = (x, y) => add3(chest, [x, y, 0.13 * Math.sqrt(Math.max(0, 1 - (x / 0.165) ** 2 - (y / 0.2) ** 2))]);
        pen.poly([F(-0.09, 0.08), F(0, 0.055), F(0.09, 0.08), F(0.07, 0.01), F(0.085, -0.01), F(0.045, -0.04), F(0.05, -0.075), F(0.01, -0.06), F(-0.015, -0.11), F(-0.03, -0.06), F(-0.065, -0.07), F(-0.055, -0.03), F(-0.09, -0.01), F(-0.07, 0.015)], belly, { line: 0.55 });
      }
      if (pen.facing([0, 0, -1]) > 0.25) { // manto escuro e felpudo no dorso, por cima das raízes das asas
        const F = (x, y) => add3(chest, [x, y, -0.135 * Math.sqrt(Math.max(0, 1 - (x / 0.24) ** 2 - (y / 0.24) ** 2))]);
        pen.poly([F(-0.2, 0.13), F(-0.06, 0.16), F(0.06, 0.16), F(0.2, 0.13), F(0.17, 0.04), F(0.205, 0.0), F(0.13, -0.02), F(0.14, -0.1), F(0.07, -0.08), F(0.05, -0.17), F(0, -0.11), F(-0.05, -0.17), F(-0.07, -0.08), F(-0.14, -0.1), F(-0.13, -0.02), F(-0.205, 0.0), F(-0.17, 0.04)], shade(col, -0.3), { line: 0.9 });
      }
      if (pen.facing([0, 0, -1]) > 0.3) for (let j = 0; j < 7; j++) { // crista de pelo no dorso
        const b = add3(chest, [0, 0.12 - j * 0.04, -0.13]);
        pen.poly([add3(b, [-0.028, 0.012, 0]), add3(b, [0, -0.05, -0.02]), add3(b, [0.028, 0.012, 0])], shade(col, 0.06), { line: 0.6 });
      }
    });

    // ---------------------------------------------- cabeça: orelhas enormes, focinho em folha, presas
    const O = k ? lerp3(Bp(0, 0.83, 0.06), T([0.06, 0.8, 0.04]), k) : Bp(0, 0.83, 0.06);
    if (limbs.head) { cut(pen, lerp3(neck, O, 0.35), 0.08, col, 0.03); return; }
    const roll = -0.75 * k, cr = Math.cos(roll), sr = Math.sin(roll), cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    const Nn = (x, y, z) => { const x1 = x * cr - y * sr, y1 = x * sr + y * cr; return [x1 * cy + z * sy, y1, -x1 * sy + z * cy]; };
    const V = (x, y, z) => add3(O, Nn(x, y, z));
    for (const s of [1, -1]) {
      const w = 0.022 * P.ear * s;
      const pts = [V(s * 0.04, 0.085, 0.04), V(s * 0.085, 0.21, 0.02), V(s * (0.2 + w), 0.34 - 0.5 * Math.abs(w), -0.035), V(s * (0.21 + w), 0.2, -0.065), V(s * 0.17, 0.08, -0.06), V(s * 0.1, 0.02, -0.03)];
      const inner = [V(s * 0.065, 0.09, 0.042), V(s * 0.105, 0.2, 0.018), V(s * (0.185 + w), 0.29, -0.022), V(s * (0.18 + w), 0.18, -0.04), V(s * 0.135, 0.075, -0.028)];
      pen.add(V(s * 0.12, 0.14, -0.03), () => {
        // cartilagem grossa na base: de quina a orelha continua com volume
        pen.chain([S(V(s * 0.075, 0.08, 0.0), 0.048, 0.05, 0.04), S(V(s * 0.125, 0.19, -0.02), 0.034), S(V(s * (0.19 + w), 0.3, -0.035), 0.009)], col, { rim: 0 });
        pen.poly(pts, col, { line: 1.5 });
        if (pen.facing(Nn(s * 0.62, 0, 0.78)) > 0.02) {
          pen.poly(inner, ear, { line: 0.7 });
          if (det) for (const v of [0.11, 0.16, 0.21]) pen.stroke([V(s * (0.075 + v * 0.18), v, 0.028 - v * 0.14), V(s * (0.135 + v * 0.14), v - 0.012, -0.022 - v * 0.04)], shade(ear, -0.35), 0.007);
        }
      });
    }
    pen.add(O, () => {
      const jaw = P.jaw, face = pen.facing(Nn(0, 0, 1));
      pen.blob([{ Q: [S(V(0, 0, -0.01), 0.128, 0.118, 0.115)] }, { Q: [S(V(0.062, -0.035, 0.045), 0.06)], rim: 0.25 }, { Q: [S(V(-0.062, -0.035, 0.045), 0.06)], rim: 0.25 }], col);
      tufts(V(0, -0.01, -0.02), 0.13, 0.12, 0.115, 83, det ? 16 : 8);
      // boca escancarada, queixo e presas
      const chin = V(0, -0.105 - 0.075 * jaw, 0.085);
      if (face > 0.02) {
        const m = pen.pr(V(0, -0.072 - 0.035 * jaw, 0.105));
        c.beginPath(); c.ellipse(m.x, m.y, 0.062 * clamp(face, 0.3, 1), 0.018 + 0.048 * jaw, 0, 0, TAU); c.fillStyle = '#3a0a10'; c.fill(); c.strokeStyle = INK; c.lineWidth = pen.lw * 1.2; c.stroke();
        if (jaw > 0.35) pen.spot(V(0, -0.095 - 0.055 * jaw, 0.105), Nn(0, 0, 1), 0.028, '#c65c66', { squash: 0.55 });
      }
      pen.chain([S(chin, 0.052, 0.026, 0.045)], mix(col, belly, 0.45), { rim: 0 });
      for (const s of [1, -1]) if (pen.facing(Nn(s * 0.45, 0, 0.9)) > -0.05) {
        pen.cone([V(s * 0.036, -0.055, 0.115), V(s * 0.036, -0.088, 0.128), V(s * 0.027, -0.11 - 0.02 * jaw, 0.125)], 0.016, '#fbf4e2', { n: 6, line: 0.9 });
        pen.cone([add3(chin, Nn(s * 0.024, 0.006, 0.026)), add3(chin, Nn(s * 0.026, 0.04, 0.032))], 0.01, '#fbf4e2', { n: 4, line: 0.8 });
      }
      if (k > 0.5 && face > 0.05) pen.poly([V(-0.022, -0.1, 0.11), V(0.022, -0.1, 0.11), V(0.05, -0.16, 0.12), V(0.035, -0.195, 0.12), V(0.012, -0.17, 0.12)], '#c65c66', { line: 0.8 }); // língua de fora
      // olhos
      for (const s of [1, -1]) {
        if (!P.closed && pen.facing(Nn(s * 0.45, 0, 0.9)) > 0.12) pen.spot(V(s * 0.058, 0.02, 0.1), Nn(s * 0.45, 0, 0.9), 0.038, rgba(INK, 0.85));
        pen.eye(V(s * 0.058, 0.02, 0.113), Nn(s * 0.45, 0.05, 0.9), 0.028, eyeC, { closed: P.closed });
        if (face > -0.3) pen.stroke([V(s * 0.1, 0.05, 0.08), V(s * 0.06, 0.066, 0.11), V(s * 0.015, 0.04, 0.125)], shade(col, -0.45), 0.02);
      }
      // focinho em folha com duas narinas
      if (face > -0.45) {
        pen.chain([S(V(0, -0.03, 0.12), 0.043, 0.032, 0.035)], mix(col, ear, 0.6), { rim: 0 });
        pen.poly([V(-0.028, -0.022, 0.158), V(-0.034, 0.012, 0.15), V(0, 0.068, 0.13), V(0.034, 0.012, 0.15), V(0.028, -0.022, 0.158), V(0, -0.008, 0.17)], ear, { line: 0.9 });
        pen.stroke([V(0, -0.006, 0.172), V(0, 0.048, 0.14)], shade(ear, -0.35), 0.007);
        for (const s of [1, -1]) pen.spot(V(s * 0.015, -0.031, 0.162), Nn(s * 0.2, 0, 1), 0.0085, '#1a080a', { squash: 1.2 });
      }
    }, 0.06);

    // ---------------------------------------------- guincho: três arcos de som à frente da boca
    if (P.screech > 0.15) {
      const s0 = V(0, -0.08, 0.14), w = P.screech;
      for (let j = 1; j <= 3; j++) {
        const rad = (0.055 + 0.052 * j) * w, z = 0.07 * j * w;
        const arcs = [-0.3, Math.PI - 0.7].map(a0 => { const arc = []; for (let i = 0; i <= 6; i++) { const a = a0 + i * 0.167 - 0.2; arc.push(add3(s0, [Math.cos(a) * rad, Math.sin(a) * rad - 0.02, z + 0.04 * Math.abs(Math.cos(a))])); } return arc; });
        pen.add(add3(s0, [0, 0, z]), () => { for (const arc of arcs) { pen.stroke(arc, INK, 0.026); pen.stroke(arc, '#cfe8ff', 0.013); } }, 0.1);
      }
    }
  },
};
