// V9 (3.3): brutamontes — Troll (corcunda mais alta que a cabeça, peito e pança separados por uma dobra, braços até o joelho,
// mãos com palma, dedos e garras, tanga presa à cintura), Ogro (careca, pançudo, avental de couro e clava) e Gigante da colina
// (cabeça pequena, barba, túnica, clava maior e bolsa). Uma obra só; o que muda por bicho vem de data/brute.js.
import { S, spline, ik, add3, sub3, sc3, lerp3, unit, cross3, mix, shade, rgba, clamp, lerp, TAU, INK, bell, step, seeded, smooth01 } from './core.js';

const SKIN_BLOOD = '#6e0c12';

// medidas do corpo por estilo (alturas do corpo): cabeça, ombro, braço, quadril e perna
const FORMS = {
  troll: { head: [0, 0.79, 0.215], hs: 1.2, sh: [0.245, 0.805, -0.015], arm: [0.29, 0.275], hip: 0.435, leg: [0.215, 0.205], armW: 1, legW: 1, chest: 0.71, waist: 0.452 },
  ogre: { head: [0, 0.915, 0.14], hs: 1.14, sh: [0.252, 0.825, -0.025], arm: [0.255, 0.245], hip: 0.46, leg: [0.22, 0.212], armW: 1.08, legW: 1.14, chest: 0.73, waist: 0.47 },
  giant: { head: [0, 0.975, 0.085], hs: 1.04, sh: [0.248, 0.85, -0.02], arm: [0.265, 0.25], hip: 0.49, leg: [0.238, 0.23], armW: 1.02, legW: 1.08, chest: 0.75, waist: 0.505 },
};
const CLUB_REST = 126 * Math.PI / 180; // ângulo da clava no plano do lado (0 = para a frente, 90 = para cima): deitada no ombro

/** Parâmetros da pose: tudo parte do repouso e volta a ele nos golpes. */
function pose(anim, t, ph, frame) {
  const P = {
    br: 0, bob: 0, sway: 0, lean: 0, crouch: 0, yaw: 0, nod: 0, jaw: 0.12, ear: 0, closed: 0,
    foot: [{ z: 0.035, y: 0 }, { z: -0.015, y: 0 }], // [esquerdo (+x), direito]
    hand: [[0.4, 0.31, 0.09], [-0.4, 0.31, 0.09]], flap: 0, tilt: 0, roll: 0, dead: 0,
    club: CLUB_REST, clubX: 0.24, both: 0,
  };
  const L = P.hand[0], R = P.hand[1];
  if (anim === 'cr_idle') {
    P.br = Math.sin(ph); P.bob = 0.012 * P.br; P.sway = 0.02 * Math.sin(ph + 1.2);
    P.yaw = 0.34 * Math.sin(ph); P.nod = 0.02 * Math.sin(ph * 2); // fareja
    P.ear = Math.sin(ph * 3); P.jaw = 0.16 + 0.16 * Math.max(0, Math.sin(ph * 2 + 0.6));
    for (const [h, s] of [[L, 1], [R, -1]]) { h[2] += 0.06 * Math.sin(ph + s); h[1] += 0.022 * Math.sin(ph * 2 + s); h[0] += s * 0.02 * Math.sin(ph); }
    P.flap = Math.sin(ph); P.closed = frame === 9 ? 1 : 0;
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run', stride = run ? 0.2 : 0.13, lift = run ? 0.11 : 0.07, duty = run ? 0.46 : 0.62;
    P.foot = [step(t, 0, duty, stride, lift), step(t, 0.5, duty, stride, lift)];
    P.sway = (run ? 0.025 : 0.042) * Math.sin(ph); P.bob = (run ? 0.03 : 0.018) * Math.cos(ph * 2) - (run ? 0.01 : 0);
    P.lean = run ? 0.13 : 0.035; P.yaw = 0.08 * Math.sin(ph); P.jaw = run ? 0.45 : 0.18; P.flap = Math.sin(ph * 2); P.ear = Math.sin(ph * 2);
    const sw = run ? 0.25 : 0.17;
    L[2] -= sw * Math.sin(ph + Math.PI / 2); R[2] += sw * Math.sin(ph + Math.PI / 2);
    L[1] += 0.05 * Math.abs(Math.cos(ph)); R[1] += 0.05 * Math.abs(Math.cos(ph));
    if (run) { L[1] += 0.07; R[1] += 0.07; }
  } else if (anim === 'cr_attack') { // ergue o braço esquerdo e rasga para baixo
    const wind = bell(t, 0, 0.22, 0.46), hit = bell(t, 0.22, 0.45, 1);
    P.hand[0] = lerp3(lerp3(L, [0.43, 0.97, -0.04], wind), [0.08, 0.36, 0.5], hit);
    P.hand[1] = lerp3(R, [-0.46, 0.46, -0.1], Math.max(wind, hit));
    P.lean = 0.14 * hit - 0.07 * wind; P.crouch = 0.05 * hit; P.sway = 0.04 * wind - 0.05 * hit;
    P.jaw = 0.15 + 0.75 * Math.max(hit, wind); P.nod = -0.03 * hit; P.yaw = -0.18 * hit;
    P.foot[0] = { z: 0.035 + 0.13 * hit, y: 0.05 * wind };
  } else if (anim === 'cr_attack2') { // os dois braços juntos, de cima para baixo
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; P.hand[i] = lerp3(lerp3(P.hand[i], [0.37 * s, 0.98, 0.02], wind), [0.15 * s, 0.17, 0.46], hit); }
    P.lean = 0.17 * hit - 0.08 * wind; P.crouch = 0.12 * hit - 0.02 * wind; P.jaw = 0.15 + 0.85 * Math.max(hit, wind); P.nod = 0.03 * wind - 0.04 * hit;
    P.foot = [{ z: 0.035 + 0.05 * hit, y: 0 }, { z: -0.015 - 0.07 * hit, y: 0 }];
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.lean = -0.13 * k; P.crouch = 0.04 * k; P.nod = 0.05 * k; P.yaw = 0.3 * k; P.jaw = 0.12 + 0.7 * k; P.closed = k > 0.45 ? 1 : 0;
    for (const [h, s] of [[L, 1], [R, -1]]) { h[0] += s * 0.11 * k; h[1] += 0.2 * k; h[2] += 0.06 * k; }
  } else if (anim === 'cr_death' || anim === 'cr_dead') { // os joelhos cedem e o corpo se esparrama: braços abertos, pernas tortas, cabeça caída
    const k = anim === 'cr_dead' ? 1 : smooth01(t), fall = anim === 'cr_dead' ? 0 : bell(t, 0, 0.55, 1);
    P.hand[0] = lerp3(L, [0.46, 1.0, 0.05], k); P.hand[1] = lerp3(R, [-0.58, 0.45, 0.06], k);
    P.foot = [{ z: 0.035, y: 0.11 * k, x: 0.16 * k }, { z: -0.015, y: 0, x: 0.12 * k }];
    P.crouch = 0.14 * fall; P.lean = 0.08 * fall; P.tilt = -0.14 * k; P.roll = -0.7 * k; P.yaw = 0.22 * k; P.nod = -0.02 * k; P.jaw = 0.12 + 0.6 * k; P.closed = k > 0.5 ? 1 : 0; P.dead = k;
  }
  return P;
}

/** Ângulo da clava na descida do golpe: de trás da cabeça (`up`) salta direto para "já caindo", como um quadro de borrão. */
function swing(wind, hit, up, low) {
  return hit < 0.5 ? lerp(CLUB_REST, up, Math.max(wind, hit * 2)) : lerp(-40 * Math.PI / 180, low, (hit - 0.5) * 2);
}

/** Ogro e gigante: o braço esquerdo é o da clava, e cada um tem o próprio gesto parado. */
function armed(P, anim, t, ph, style) {
  const L = [0.37, 0.57, 0.2];
  const ang = d => d * Math.PI / 180;
  // volta do golpe: recolhe a mão junto ao quadril, gira a clava de volta ali e só depois leva a mão ao lugar
  const recover = (u, from, low, x0) => {
    const a = smooth01(u / 0.35), b = smooth01((u - 0.2) / 0.55), d = smooth01((u - 0.7) / 0.3);
    // alta enquanto a ponta está para baixo (não fura a base do quadro), baixa quando a clava passa em pé (não fura o topo)
    P.hand[0] = lerp3(lerp3(from, [0.3, lerp(0.7, 0.53, smooth01(b * 2.5)), 0.04], a), L, d);
    P.club = lerp(low, CLUB_REST, b); P.clubX = lerp(x0, 0.24, b);
  };
  if (anim === 'cr_idle') {
    P.hand[0] = [L[0], L[1] + 0.014 * Math.sin(ph * 2), L[2] + 0.015 * Math.sin(ph)];
    P.club = CLUB_REST + 0.07 * Math.sin(ph * 2);
    const k = bell(t, 0.12, 0.42, 0.9), w = Math.sin(ph * 6) * k; // coça a pança (ogro) ou a cabeça (gigante)
    P.hand[1] = style === 'ogre' ? lerp3(P.hand[1], [-0.17, 0.52 + 0.035 * w, 0.31], k) : lerp3(P.hand[1], [-0.2 - 0.02 * w, 1.05, 0.12], k);
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run';
    P.hand[0] = [L[0], L[1] + 0.025 * Math.abs(Math.cos(ph)) + (run ? 0.05 : 0), L[2] + 0.025 * Math.sin(ph)];
    P.club = CLUB_REST + (run ? 0.18 : 0) + 0.1 * Math.sin(ph * 2);
  } else if (anim === 'cr_attack') { // clava por trás da cabeça e pancada até o chão
    const wind = bell(t, 0, 0.22, 0.46), hit = bell(t, 0.22, 0.45, 1);
    P.hand[0] = lerp3(lerp3(L, [0.37, 0.93, -0.03], wind), [0.19, 0.66, 0.2], hit);
    P.club = swing(wind, hit, ang(170), ang(-62)); P.clubX = lerp(lerp(0.24, -0.1, wind), -0.12, hit);
    if (t > 0.45) recover((t - 0.45) / 0.55, [0.19, 0.66, 0.2], ang(-62), -0.12);
  } else if (anim === 'cr_attack2') { // as duas mãos na clava, de cima para baixo
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1), both = smooth01(Math.max(wind, hit) * 1.4);
    P.hand[0] = lerp3(lerp3(L, [0.09, 0.95, -0.01], wind), [0.09, 0.66, 0.21], hit);
    P.club = swing(wind, hit, ang(172), ang(-63)); P.clubX = lerp(0.24, -0.04, both); P.both = both;
    if (t > 0.5) recover((t - 0.5) / 0.5, [0.09, 0.66, 0.21], ang(-63), -0.04);
    const c = Math.cos(P.club), sn = Math.sin(P.club); // a direita segura o cabo logo abaixo
    P.hand[1] = lerp3(P.hand[1], [P.hand[0][0] - 0.1, P.hand[0][1] - 0.075 * sn, P.hand[0][2] - 0.075 * c], both);
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.hand[0] = lerp3(L, [0.45, 0.68, 0.22], k); P.club = CLUB_REST - 0.3 * k;
  } else { // caído: a clava escapa e fica ao lado; o braço direito é o que sobe
    const k = P.dead;
    P.hand[0] = lerp3(L, [0.55, 0.76, 0.06], k); P.hand[1] = lerp3([-0.4, 0.31, 0.09], [-0.5, 1.02, 0.05], k);
    P.club = lerp(CLUB_REST, ang(270), k); P.clubX = lerp(0.24, 0.12, k);
  }
}

export const brute = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const K = o.data.ids[r.id] || {}, style = K.style || 'troll', F = FORMS[style], troll = style === 'troll', giant = style === 'giant';
    const P = pose(anim, t, ph, o.frame), c = pen.ctx;
    if (K.club) armed(P, anim, t, ph, style);
    const col = r.color || '#5a7a4a', belly = r.belly || '#93a26c', spotC = r.spot || '#3d5c2e', hair = r.hair || '#2e3a22';
    const cloth = r.cloth || '#5a4428', claw = r.claw || '#e2d9b6', eyeC = r.eye || '#f0c838';
    const palm = mix(col, belly, 0.45), tunic = giant ? cloth : null, leather = giant ? '#5a3c24' : mix(cloth, '#140c10', 0.3);
    const H0 = K.hump ?? 1, gk = K.gut || 1;
    // transforma o que fica acima da cintura (inclinação, gingado, balanço, agachar)
    const U = (x, y, z) => [
      x + P.sway * clamp((y - 0.4) * 2, 0, 1.4) + P.tilt * clamp(y - 0.42, 0, 0.7),
      y + P.bob * clamp((y - 0.25) * 3, 0, 1) - P.crouch * clamp((y - 0.1) * 2.6, 0, 1),
      z + P.lean * clamp((y - 0.38) * 2.2, 0, 1.5),
    ];
    const M = (x, y, z, hw, hh, hz) => S(U(x, y, z), hw, hh, hz);
    const br = 1 + 0.045 * P.br;
    const mean = Q => Q.reduce((sum, q) => sum + pen.depth(q), 0) / Q.length; // profundidade média de uma cadeia (como o blob ordena)

    // ---------------------------------------------- manchas e verrugas (presas à superfície)
    const mottle = (ball, seed, n, warts = 0) => () => {
      if (!det || giant) return;
      const R = seeded(seed);
      if (!troll) { n = Math.ceil(n * 0.4); warts = 0; }
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, h = R() * 1.7 - 0.85, k = Math.sqrt(1 - h * h);
        const nv = [Math.sin(a) * k, h, Math.cos(a) * k];
        const p = [ball[0] + nv[0] * ball[3] * 0.9, ball[1] + nv[1] * ball[4] * 0.9, ball[2] + nv[2] * ball[5] * 0.9];
        const rad = 0.008 + 0.022 * R() * R();
        if (i < warts) { pen.spot(p, nv, 0.011 + 0.006 * R(), rgba(INK, 0.55)); pen.spot([p[0], p[1] + 0.004, p[2]], nv, 0.008, mix(col, '#c8d890', 0.35)); }
        else pen.spot(p, nv, rad, rgba(i % 3 ? spotC : mix(col, '#d8e0a0', 0.5), i % 3 ? 0.62 : 0.4), { squash: 0.6 + 0.5 * R() });
      }
    };
    const limbTex = (Q, seed, n) => () => {
      if (!det) return;
      const R = seeded(seed);
      for (let i = 0; i < n; i++) {
        const q = Q[1 + Math.floor(R() * (Q.length - 2))], a = R() * TAU, nv = [Math.sin(a), 0.25, Math.cos(a)];
        pen.spot([q[0] + nv[0] * q[3] * 0.82, q[1] + (R() - 0.5) * 0.04, q[2] + nv[2] * q[5] * 0.82], nv, 0.006 + 0.015 * R() * R(), rgba(spotC, 0.62), { squash: 0.75 });
      }
    };

    // ---------------------------------------------- tronco: bacia, pança, peito, corcunda, pescoço
    const headO = U(...F.head); headO[1] += P.nod;
    const skinHead = troll ? mix(col, '#b4c478', 0.2) : mix(col, '#e8c8a0', 0.12);
    const hk = 0.6 + 0.4 * H0, hy = -(1 - H0) * 0.075, hz = (1 - H0) * 0.04; // corcunda menor e mais baixa nos que não são troll
    const HM = (x, y, z, hw, hh, hzz) => M(x, y + hy, z + hz, hw * hk, hh * hk, hzz * hk);
    const hump = spline([HM(0, 0.67, -0.075, 0.165, 0.11, 0.1), HM(0, 0.85, -0.125, 0.2, 0.14 * (1 + 0.02 * P.br), 0.14), HM(0, 0.975, -0.095, 0.15, 0.1, 0.115), HM(0, 0.93, 0.02, 0.11, 0.075, 0.085)], 13);
    const humpMid = HM(0, 0.9, -0.11, 0.19, 0.16, 0.14);
    const chest = M(0, F.chest, 0.025, 0.218 * br, 0.112 * br, 0.152 * br);
    const gy = 0.53 + (F.waist - 0.452) * 0.5 - (gk - 1) * 0.04, gr = br * gk, gz = 0.06 + (gk - 1) * 0.1;
    const gut = M(0, gy, gz, 0.162 * gr, 0.112 * (1 + (gk - 1) * 0.5), 0.155 * gr);
    const pelvis = M(0, F.waist, -0.01, 0.13, 0.085, 0.11);
    const trapL = [M(0.04, 0.91 + hy * 0.6, -0.07, 0.09 * hk, 0.09 * hk, 0.1 * hk), M(0.23, F.sh[1] + 0.005, -0.025, 0.088, 0.08, 0.085)];
    const trapR = [M(-0.04, 0.91 + hy * 0.6, -0.07, 0.09 * hk, 0.09 * hk, 0.1 * hk), M(-0.23, F.sh[1] + 0.005, -0.025, 0.088, 0.08, 0.085)];
    const neck = [M(0, F.head[1] + 0.05 - (troll ? 0 : 0.11), 0.01, 0.1, 0.09, 0.09), S([headO[0], headO[1] + 0.01, headO[2] - 0.075], troll ? 0.08 : 0.088, 0.075, 0.07)];
    // ◆ cicatriz de três garras no flanco direito, da frente do flanco à pança: sulcos afilados, pintados DENTRO das massas (o recorte é o delas)
    const scar = () => {
      if (troll && asym.scar) for (let k = 0; k < 3; k++) {
        const at = (a, y) => U(Math.sin(a + k * 0.19) * 0.208 * br, y + k * 0.02, 0.035 + Math.cos(a + k * 0.19) * 0.168 * br);
        if (pen.facing([Math.sin(-0.86 + k * 0.19), 0, Math.cos(-0.86 + k * 0.19)]) < 0.1) continue;
        const blade = w => [at(-1.22, 0.74), at(-0.9, 0.665 + w), at(-0.56, 0.56), at(-0.9, 0.665 - w)];
        pen.poly(blade(0.015), mix(col, '#22140e', 0.5), { line: 0 });
        pen.poly(blade(0.006), mix(col, '#d8a488', 0.6), { line: 0 });
      }
    };
    pen.add(U(0, 0.68, 0), () => {
      pen.blob([
        { Q: hump, tex: mottle(humpMid, 23, 34, 8), bias: -0.03, col: tunic },
        { Q: trapL, rim: 0, col: tunic }, { Q: trapR, rim: 0, col: tunic },
        { Q: [pelvis], tex: mottle(pelvis, 41, 6), col: tunic },
        { Q: [chest], col: tunic, rim: giant ? 0.25 : undefined, tex: c2 => {
          mottle(chest, 57, 18, 2)();
          if (troll && pen.facing([0, 0, 1]) > -0.1) pen.spot(U(0, 0.69, 0.16), [0, 0, 1], 0.1, rgba('#16240f', 0.5), { min: -0.1, squash: 0.62 }); // sombra da cabeça no peito
          scar();
        } },
        { Q: [gut, M(0, gy - 0.04, gz + 0.005, 0.145 * gk, 0.085, 0.14 * gk)], col: tunic, rim: giant ? 0.25 : undefined, tex: () => {
          if (!giant && pen.facing([0, 0, 1]) > -0.75) { // pança clara, sempre dentro do contorno
            pen.spot(U(0, gy - 0.015, gz + 0.13 * gk), [0, 0, 1], 0.125 * gr, rgba(belly, 0.95), { min: -0.75, squash: 0.78 });
            pen.spot(U(0, gy, gz + 0.14 * gk), [0, 0, 1], 0.07 * gr, rgba(mix(belly, '#fff3e2', 0.2), 0.8), { min: -0.4, squash: 0.7 });
          }
          mottle(gut, 73, 14)();
          scar();
        } },
        { Q: neck, rim: 0, bias: !troll && pen.facing([0, 0, 1]) < -0.2 ? -0.08 : 0.02 },
      ], col);
      // peitorais, esterno, umbigo e a dobra entre peito e pança
      const front = (x, y, z, rx, rz) => { const a = clamp(x / rx, -1, 1); return U(x, y, z + rz * Math.sqrt(1 - a * a)); };
      if (!giant && pen.facing([0, 0, 1]) > -0.55) {
        const at = q => U(Math.sin(q) * 0.172 * br, 0.632 - 0.03 * Math.cos(q), 0.035 + Math.cos(q) * 0.15 * br);
        const seen = []; // só o trecho à vista, afilando nas duas pontas
        for (let i = 0; i < 10; i++) { const a = -1.25 + i * 0.25; if (pen.facing([Math.sin(a + 0.125), 0, Math.cos(a + 0.125)]) > 0.12) seen.push(a); }
        if (troll) seen.forEach((a, i) => pen.stroke([at(a), at(a + 0.25)], rgba(INK, 0.92), 0.004 + 0.014 * Math.sin(Math.PI * (i + 0.5) / seen.length)));
        for (const s of [1, -1]) if (pen.facing([s * 0.45, 0, 0.9]) > 0.15) pen.stroke([front(s * 0.172, 0.73, 0.025, 0.218, 0.152), front(s * 0.095, 0.655, 0.03, 0.218, 0.152), front(s * 0.014, 0.695, 0.03, 0.218, 0.152)], shade(col, -0.52), 0.012, 0.92);
        if (troll && pen.facing([0, 0, 1]) > 0.2) {
          pen.stroke([front(0, 0.7, 0.025, 0.218, 0.152), front(0, 0.66, 0.025, 0.218, 0.152)], shade(col, -0.45), 0.008, 0.8);
          pen.spot(U(0.004, 0.5, 0.208), [0, 0, 1], 0.012, rgba(INK, 0.8), { squash: 1.3 });
        }
      }
      if (giant && pen.facing([0, 0, 1]) > 0.05) { // decote em V com o peito à mostra e pregas da túnica
        const v = [U(-0.075, 0.9, 0.1), U(0, 0.93, 0.085), U(0.075, 0.9, 0.1), U(0.004, 0.75, 0.185)];
        pen.poly(v, col, { line: 1.1 });
        for (const k of [-0.015, 0.012]) pen.stroke([v[3], U(k * 2.4, 0.79, 0.17)], shade(col, -0.5), 0.006, 0.9);
        for (const s of [1, -1]) pen.stroke([U(s * 0.16, 0.72, 0.13), U(s * 0.09, 0.64, 0.19), U(s * 0.07, 0.55, 0.22)], shade(cloth, -0.4), 0.01, 0.85);
      }
      // costas: espinha, escápulas e musgo ralo na corcunda
      if (troll && pen.facing([0, 0, -1]) > -0.2) {
        const spine = [U(0, 1.02, -0.215), U(0, 0.94, -0.228), U(0, 0.8, -0.195), U(0, 0.64, -0.13), U(0, 0.5, -0.11)];
        if (pen.facing([0, 0, -1]) > 0.35) pen.stroke(spine, shade(col, -0.5), 0.012, 0.85);
        for (let i = 0; i < spine.length - 1; i++) pen.spot(spine[i], [0, 0, -1], 0.017, shade(col, 0.14), { min: 0.35, squash: 0.7 });
        for (const s of [1, -1]) if (pen.facing([s * 0.3, 0, -0.95]) > 0.2) pen.stroke([U(s * 0.17, 0.82, -0.17), U(s * 0.075, 0.75, -0.2), U(s * 0.06, 0.62, -0.16)], shade(col, -0.48), 0.011, 0.85);
      }
    });
    if (!troll && !giant && pen.facing([0, 0, -1]) > 0.1) pen.add(U(0, 0.66, -0.2), () => { // costas largas: sulco da espinha e dobra da banha
      pen.stroke([U(0, 0.88, -0.17), U(0, 0.74, -0.19), U(0, 0.6, -0.14)], shade(col, -0.45), 0.011, 0.85);
      for (const s of [1, -1]) pen.stroke([U(s * 0.19, 0.64, -0.08), U(s * 0.1, 0.58, -0.14), U(s * 0.02, 0.59, -0.14)], shade(col, -0.45), 0.01, 0.85);
    });
    if (giant && pen.facing([0, 0, -1]) > 0.1) pen.add(pen.depth(U(0, 0.68, 0)) + 0.002, () => { // costas da túnica: costura e pregas (por baixo do cabelo)
      pen.stroke([U(0, 0.93, -0.16), U(0, 0.74, -0.18), U(0, 0.56, -0.13)], shade(cloth, -0.45), 0.01, 0.9);
      for (const s of [1, -1]) pen.stroke([U(s * 0.16, 0.86, -0.12), U(s * 0.11, 0.72, -0.16), U(s * 0.12, 0.6, -0.12)], shade(cloth, -0.4), 0.009, 0.85);
    });
    if (troll) for (let i = 0; i < 6; i++) { // calombos na crista da corcunda e tufos ralos entre eles
      const x = (i - 2.5) * 0.05, b = U(x, 1.055 - Math.abs(i - 2.5) * 0.024, -0.1 - 0.012 * (i % 2));
      pen.add(b, () => {
        if (i % 2) pen.chain([S(b, 0.026, 0.022, 0.026)], col, { rim: 0 });
        else for (const k of [-1, 0, 1]) pen.stroke([add3(b, [k * 0.012, -0.004, 0]), add3(b, [k * 0.026, 0.03, -0.012]), add3(b, [k * 0.045, 0.018 - 0.01 * Math.abs(k), -0.022])], hair, 0.009);
      }, -0.01);
    }

    // ---------------------------------------------- pernas curtas e tortas, pés largos
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lost = i ? limbs.legR : limbs.legL, st = P.foot[i], fx = st.x || 0;
      const hip = U(0.092 * s, F.hip, -0.005), an = [(0.15 + fx) * s, 0.072 + st.y, st.z - 0.012];
      const J = ik(hip, an, F.leg[0], F.leg[1], [(0.55 + 0.9 * P.dead) * s, 0, 1 - 0.75 * P.dead]);
      const mid = lerp3(hip, J.k, 0.45), calf = add3(lerp3(J.k, J.f, 0.36), [0, 0, -0.016]);
      const lw = F.legW, thigh = [S(hip, 0.09 * lw), S(mid, 0.09 * lw), S(J.k, 0.043 * lw)];
      const d0 = pen.depth([0.12 * s, 0.25, st.z]), d = giant ? d0 * 0.2 - 0.03 : d0; // no gigante a perna passa por trás da túnica
      if (lost) { pen.add(d, () => stump(pen, spline([S(hip, 0.088), S(mid, 0.072)], 6), col)); continue; }
      const toe = [(0.168 + fx) * s, 0.033 + st.y, st.z + 0.072];
      const heel = [an[0], 0.036 + st.y, st.z - 0.072], arch = [(0.158 + fx) * s, 0.05 + st.y, st.z + 0.004];
      const shin = spline([S(J.k, 0.044 * lw), S(calf, 0.074 * lw), S(lerp3(J.k, J.f, 0.72), 0.039 * lw), S(J.f, 0.033 * lw)], 10);
      const Qt = spline(thigh, 9);
      pen.add(d, () => {
        pen.blob([
          { Q: Qt, tex: limbTex(Qt, 90 + i, 8), rim: 0 },
          giant ? { Q: Qt.slice(0, 4).map(q => S(q, q[3] * 1.04, q[4] * 1.04, q[5] * 1.04)), col: cloth, rim: 0, bias: 0.3 } : null,
          { Q: shin, tex: limbTex(shin, 95 + i, 6) },
          // pé: calcanhar, peito do pé mais baixo e estreito, bola larga dos dedos
          { Q: [S(J.f, 0.033), S(heel, 0.044, 0.04, 0.046)], bias: 0.02 },
          { Q: spline([S(heel, 0.04, 0.034, 0.042), S(arch, 0.034, 0.024, 0.042), S(toe, 0.08, 0.031, 0.056)], 9), bias: 0.03 },
        ], col);
        if (pen.facing([0, 0, 1]) > 0) pen.stroke([add3(J.k, [-0.035, 0.012, 0.04]), add3(J.k, [0, -0.012, 0.052]), add3(J.k, [0.035, 0.012, 0.04])], shade(col, -0.5), 0.008, 0.85);
        const toes = [-1, 0, 1].map(k => add3(toe, [k * 0.046 + 0.008 * s, -0.008, 0.052 - 0.012 * Math.abs(k)]));
        toes.sort((a, b) => pen.depth(a) - pen.depth(b));
        for (const b of toes) {
          pen.chain([S(b, 0.026, 0.022, 0.03)], col);
          if (troll) pen.cone([add3(b, [0, 0.008, 0.016]), add3(b, [0, 0.008, 0.043]), add3(b, [0, -0.016, 0.062])], 0.012, claw, { n: 5 });
          else pen.spot(add3(b, [0, 0.008, 0.026]), [0, 0.45, 0.9], 0.011, claw, { squash: 0.7 });
        }
      });
    }

    // ---------------------------------------------- tanga: saia de couro rasgada presa à cintura, com cinto e fivela de caveira
    // troll: tanga · ogro: calção de pele sob o avental · gigante: barra da túnica até a coxa
    const waistY = F.waist, rs = 1 + (gk - 1) * 0.75, ring = (a, y, rx, rz, dz = 0) => U(Math.sin(a) * rx * rs, y, Math.cos(a) * rz * rs + dz);
    const N = 14, hem = troll ? [0.27, 0.31, 0.255, 0.3, 0.285, 0.325, 0.265] : giant ? [0.325, 0.34, 0.32, 0.345, 0.33, 0.35, 0.325] : [0.29, 0.315, 0.28, 0.31, 0.3, 0.33, 0.285];
    for (let i = 0; i < N; i++) {
      const a0 = i / N * TAU, a1 = (i + 1) / N * TAU, am = (a0 + a1) / 2;
      const front = Math.max(0, Math.cos(am)), back = Math.max(0, -Math.cos(am));
      const low = hem[i % 7] - 0.05 * front * front - 0.035 * back * back + 0.014 * Math.sin(ph + i) * (P.flap ? 1 : 0.3);
      const n = [Math.sin(am), 0, Math.cos(am)];
      const top0 = ring(a0, waistY, 0.158, 0.135, 0.012), top1 = ring(a1, waistY, 0.158, 0.135, 0.012);
      const b0 = ring(a0, low + 0.022, 0.198, 0.168, 0.01), bm = ring(am, low - (giant ? 0.004 : 0.015), 0.205, 0.172, 0.01), b1 = ring(a1, low + 0.022, 0.198, 0.168, 0.01);
      const lit = -pen.screenX(n) * 0.22 + (i % 2 ? 0.03 : -0.05);
      pen.add(ring(am, 0.36, 0.175, 0.15), () => {
        const tone = lit > 0 ? mix(cloth, '#fff3e2', lit * 0.7) : mix(cloth, '#1d1424', -lit * 1.6);
        pen.poly([top0, top1, b1, bm, b0], tone, { line: 0.5, ink: tone });
        pen.stroke([b0, bm, b1], INK, 0.008);
        if (det && i % 2 === 0) pen.stroke([lerp3(top0, top1, 0.5), lerp3(bm, lerp3(top0, top1, 0.5), 0.2)], shade(cloth, -0.45), 0.006, 0.9);
      });
      pen.add(ring(am, waistY, 0.178, 0.156), () => {
        const belt = mix(cloth, '#140c10', 0.55);
        pen.poly([ring(a0, waistY + 0.022, 0.164, 0.142, 0.012), ring(a1, waistY + 0.022, 0.164, 0.142, 0.012), ring(a1, waistY - 0.02, 0.168, 0.146, 0.012), ring(a0, waistY - 0.02, 0.168, 0.146, 0.012)], belt, { line: 0.4, ink: belt });
        pen.stroke([ring(a0, waistY + 0.022, 0.164, 0.142, 0.012), ring(a1, waistY + 0.022, 0.164, 0.142, 0.012)], INK, 0.007);
        pen.stroke([ring(a0, waistY - 0.02, 0.168, 0.146, 0.012), ring(a1, waistY - 0.02, 0.168, 0.146, 0.012)], INK, 0.007);
      }, 0.004);
    }
    if (troll) { // fivela de caveira (fora do centro)
      const a = asym.buckle ? 0.32 : 0, b = ring(a, waistY - 0.004, 0.172, 0.152, 0.012), n = [Math.sin(a), 0, Math.cos(a)];
      pen.add(b, () => {
        if (pen.facing(n) < 0.5) return;
        pen.spot(b, n, 0.047, INK, { squash: 1.08 }); pen.spot(b, n, 0.039, '#e8dfc8', { squash: 1.05 });
        pen.spot(add3(b, [0, -0.034, 0]), n, 0.022, '#d8ceb4', { squash: 0.8 });
        for (const e of [-1, 1]) pen.spot(add3(b, [e * 0.015, 0.003, 0]), n, 0.011, '#1a1210');
        pen.spot(add3(b, [0, -0.015, 0]), n, 0.005, '#1a1210');
      }, 0.03);
    } else if (giant) { // fivela de ferro
      const b = ring(0.12, waistY, 0.172, 0.152, 0.012), n = [Math.sin(0.12), 0, Math.cos(0.12)];
      pen.add(b, () => { if (pen.facing(n) < 0.4) return; pen.spot(b, n, 0.036, INK); pen.spot(b, n, 0.028, '#b8b4a8'); pen.spot(b, n, 0.013, '#4a3018'); }, 0.03);
    }

    // ---------------------------------------------- ogro: avental de couro (◆ a alça vai num ombro só) · gigante: ◆ alça e bolsa
    // de frente a tira passa atrás do queixo/barba; `over` força a profundidade (de costas, por baixo do cabelo)
    const band = (pts, n, dp, over) => {
      const d = over ?? (pen.facing([0, 0, 1]) > 0.2 ? Math.min(pen.depth(dp), pen.depth(headO) + 0.05) : pen.depth(dp));
      pen.add(d + 0.015, () => { // tira de couro com contorno
        if (pen.facing(n) < -0.15) return;
        if (style === 'ogre') { // chata: curva suave, pontas retas, pesponto e mais fina quando vista de perfil nas costas
          const line = spline(pts.map(p => S(p, 0.01)), 14).map(q => [q[0], q[1], q[2]]), w = n[2] < -0.9 ? 0.35 + 0.65 * Math.abs(pen.facing(n)) : 1;
          c.save(); c.lineCap = 'butt'; c.lineJoin = 'round';
          pen.stroke(line, INK, 0.056 * w); pen.stroke(line, '#7a4c28', 0.042 * w);
          c.setLineDash([pen.lw * 2.2, pen.lw * 2.6]); pen.stroke(line, '#c49a64', 0.006, 0.9);
          c.restore();
          return;
        }
        pen.stroke(pts, INK, 0.04); pen.stroke(pts, '#7a4c28', 0.027); pen.stroke(pts, '#a87440', 0.006);
      });
    };
    let apronD = null; // profundidade do avental: a clava que desce pela frente passa por cima dele
    if (style === 'ogre') {
      const zf = y => gz + 0.155 * gk * Math.sqrt(Math.max(0.15, 1 - ((y - gy) / 0.2) ** 2)) + 0.022;
      const hide = '#8a5c34', A = (x, y) => U(x, y, zf(y) - 2.6 * x * x);
      apronD = pen.depth(U(0, 0.45, zf(0.5))) + 0.04;
      pen.add(U(0, 0.45, zf(0.5)), () => {
        const front = pen.facing([0, 0, 1]);
        if (front < -0.12) return;
        if (front < 0.4) { // quase de lado: só o perfil do couro sobre a pança
          const ys = [0.585, 0.5, 0.42, 0.34, 0.26];
          pen.poly([...ys.map(y => U(0, y, zf(y))), ...ys.slice().reverse().map(y => U(0, y, zf(y) - 0.045))], hide, { line: 1.2 });
          return;
        }
        pen.poly([A(-0.14, 0.585), A(-0.05, 0.572), A(0.05, 0.572), A(0.14, 0.585), A(0.16, 0.43), A(0.175, 0.265), A(0.09, 0.24), A(0.03, 0.275), A(-0.05, 0.235), A(-0.175, 0.27), A(-0.16, 0.43)], hide, { line: 1.4 });
        pen.stroke([A(-0.13, 0.545), A(0, 0.53), A(0.13, 0.545)], shade(hide, -0.4), 0.01, 0.9);
        pen.poly([A(0.01, 0.43), A(0.12, 0.425), A(0.11, 0.33), A(0.02, 0.33)], shade(hide, -0.16), { line: 0.9 }); // remendo
        for (const [x, y] of [[0.025, 0.415], [0.105, 0.41], [0.098, 0.345], [0.035, 0.345]]) pen.spot(A(x, y), [0, 0, 1], 0.007, '#e8d8a8', { min: 0.1 });
        for (const x of [-0.11, 0.11]) pen.spot(A(x, 0.565), [0, 0, 1], 0.015, '#c8c0b0', { min: 0.1 });
      }, 0.04);
      if (asym.strap) {
        // sobe do avental pelo peito, passa por cima do ombro (atrás do queixo) e desce cruzando as costas
        band([A(-0.1, 0.575), U(-0.15, 0.73, 0.15), U(-0.19, 0.855, 0.1), U(-0.2, 0.92, 0.01), U(-0.17, 0.925, -0.08)], [-0.4, 0.45, 0.6], U(-0.17, 0.72, 0.22));
        band([U(-0.17, 0.925, -0.08), U(-0.13, 0.86, -0.15), U(0.0, 0.72, -0.17), U(0.13, 0.56, -0.135), U(0.15, 0.495, -0.12)], [0, 0, -1], U(0, 0.72, -0.22));
      }
    }
    if (giant && asym.bag) {
      band([U(0.17, 0.915, 0.04), U(0.04, 0.75, 0.178), U(-0.11, 0.57, 0.19)], [0, 0, 1], U(0, 0.74, 0.22));
      band([U(-0.11, 0.57, 0.19), U(-0.19, 0.49, 0.14), U(-0.235, 0.41, 0.09)], [-0.5, 0, 1], U(-0.22, 0.47, 0.2));
      band([U(0.17, 0.915, 0.04), U(0.14, 0.915, -0.1), U(0.03, 0.76, -0.17)], [0, 0, -1], U(0.1, 0.85, -0.18), pen.facing([0, 0, 1]) < -0.2 ? pen.depth(U(0, 0.68, 0)) - 0.012 : undefined);
      band([U(0.03, 0.76, -0.17), U(-0.12, 0.57, -0.15), U(-0.235, 0.42, -0.02)], [-0.2, 0, -1], U(-0.14, 0.56, -0.2));
      const bag = U(-0.25, 0.38, 0.075);
      pen.add(bag, () => {
        pen.blob([{ Q: [S(add3(bag, [0, 0.03, 0]), 0.055, 0.04, 0.062), S(add3(bag, [-0.012, -0.045, 0]), 0.082, 0.07, 0.088)] }], '#9a6a38');
        const best = [[-1, 0, 0.2], [0, 0, 1], [0, 0, -1]].sort((a, b) => pen.facing(b) - pen.facing(a))[0]; // uma aba só: a da face mais virada à câmera
        for (const n of [best]) {
          if (pen.facing(n) < 0.3) continue;
          const u = unit([n[2], 0, -n[0]]), at = (a, y) => add3(add3(bag, [n[0] * 0.085, y, n[2] * 0.09]), sc3(u, a));
          pen.poly([at(-0.062, 0.045), at(0.062, 0.045), at(0.05, -0.012), at(0, -0.04), at(-0.05, -0.012)], '#6a4222', { line: 0.9 });
          pen.spot(at(0, -0.018), n, 0.015, '#d8c070', { min: 0.3 });
        }
      }, 0.06);
    }


    // ---------------------------------------------- braços até o joelho: ombro, bíceps, cotovelo, antebraço, punho, mão
    for (const i of [0, 1]) {
      const s = i ? -1 : 1, lost = i ? limbs.armR : limbs.armL, noHand = i ? limbs.handR : limbs.handL;
      const sh = U(F.sh[0] * s, F.sh[1], F.sh[2]);
      const hand = U(P.hand[i][0], P.hand[i][1], P.hand[i][2]);
      const low = K.club && !i ? 1 - Math.max(P.both, clamp((P.hand[0][1] - 0.7) * 4, 0, 1)) : 0; // no ombro, o cotovelo da clava fica baixo (não tapa o rosto)
      const J = ik(sh, hand, F.arm[0], F.arm[1], [0.85 * s, -0.12 - 0.75 * low, -0.55 + 0.3 * low]);
      const aw = F.armW, club = K.club && !i && !noHand && !lost, grip = (K.club && !i) || (i === 1 && P.both > 0.5);
      const E = J.k, W = J.f, u = unit(sub3(W, E));
      const bic = add3(lerp3(sh, E, 0.45), [0.004 * s, 0, 0.008]), fore = lerp3(E, W, 0.3);
      const dUp = pen.depth(lerp3(sh, E, 0.45)) + 0.03, dLow = Math.max(pen.depth(lerp3(E, W, 0.6)) + 0.035, dUp + 0.002);
      const upperQ = spline([S(sh, 0.104 * aw, 0.1 * aw, 0.098 * aw), S(bic, 0.088 * aw), S(lerp3(sh, E, 0.83), 0.044 * aw), S(E, 0.043 * aw)], 12);
      if (lost) { pen.add(dUp, () => stump(pen, spline([S(sh, 0.1), S(bic, 0.072)], 7), col)); continue; }
      const foreQ = spline([S(E, 0.043 * aw), S(fore, 0.092 * aw, 0.086 * aw, 0.086 * aw), S(lerp3(E, W, 0.66), 0.054 * aw), S(W, 0.032 * aw)], 13);
      // ogro visto de frente com a clava apontando para baixo: ela passa na frente do avental (as mãos ficam onde estão)
      const over = apronD !== null && Math.sin(P.club) < 0 && !P.dead && pen.facing([0, 0, 1]) > 0.2 ? apronD + 0.06 : null;
      if (club) drawClub(pen, add3(W, sc3(u, 0.075)), P, K.club, dLow, over);
      pen.add(dLow, () => {
        // palma larga e achatada; três dedos e o polegar, cada um com garra
        const side = unit([1, 0, 0.55 * s]);
        const pc = add3(W, sc3(u, 0.062));
        const chains = [{ Q: upperQ, tex: limbTex(upperQ, 120 + i, 10) }];
        chains.push({ Q: noHand ? foreQ.slice(0, 11) : foreQ, tex: limbTex(foreQ, 140 + i, 9), rim: 0.35, bias: 0.001 });
        if (!noHand) chains.push({ Q: [S(add3(W, sc3(u, 0.02)), 0.046, 0.046, 0.036), S(add3(pc, sc3(u, 0.012)), 0.072, 0.064, 0.046)], rim: 0.4, bias: 0.2 });
        if (giant) { // manga curta: o começo do próprio braço, um pouco mais grosso, pintado logo acima dele em qualquer vista
          const sleeve = upperQ.slice(0, 5).map(q => S(q, q[3] * 1.07, q[4] * 1.07, q[5] * 1.07));
          chains.push({ Q: sleeve, col: cloth, rim: 0.35, bias: mean(upperQ) - mean(sleeve) + 0.0005 });
        }
        pen.blob(chains, col);
        // cotovelo, bíceps e tendões
        if (det) {
          pen.stroke([add3(sh, [0.07 * s, -0.045, 0.045]), add3(bic, [0.02 * s, 0.015, 0.072]), add3(lerp3(bic, E, 0.45), [-0.02 * s, 0, 0.06])], shade(col, -0.42), 0.007, 0.8);
          pen.stroke([add3(E, [-0.028, 0.02, 0.04]), add3(E, [0.004 * s, -0.006, 0.052]), add3(E, [0.028, 0.02, 0.04])], shade(col, -0.45), 0.007, 0.85);
        }
        if (troll && asym.moss && s > 0) moss(pen, sh, bic);
        if (noHand) { stump(pen, foreQ.slice(7, 11), col); return; }
        if (grip) { // punho fechado no cabo: quatro dedos dobrados e o polegar por cima
          const h = add3(W, sc3(u, 0.075)), d = clubDir(P);
          pen.chain([S(h, 0.068, 0.062, 0.062)], col);
          const out = unit(cross3(d, [s, 0, 0]));
          for (let n = -1; n <= 2; n++) pen.chain([S(add3(add3(h, sc3(d, (n - 0.5) * 0.031)), sc3(out, out[2] < 0 ? -0.05 : 0.05)), 0.023)], mix(col, belly, 0.3), { rim: 0 });
          return;
        }
        const curl = [0, 0, 0.026], fl = troll ? 1 : 0.62, fr = troll ? 1 : 1.18;
        const fingers = [-1.15, 0, 1.15].map(k => {
          const f0 = add3(add3(pc, sc3(side, k * 0.042)), sc3(u, 0.042));
          const f1 = add3(add3(add3(f0, sc3(u, 0.056 * fl)), sc3(side, k * 0.016)), curl);
          const f2 = add3(add3(add3(f1, sc3(u, 0.038 * fl)), sc3(side, k * 0.008)), sc3(curl, 0.8));
          return [f0, f1, f2];
        });
        const t0 = add3(add3(pc, sc3(side, -0.062 * s)), [0, 0.004, 0.024]);
        const t1 = add3(add3(add3(t0, sc3(u, 0.046)), sc3(side, -0.024 * s)), [0, 0, 0.022]);
        fingers.push([t0, t1, add3(add3(t1, sc3(u, 0.03)), [0, 0, 0.022])]);
        pen.spot(add3(pc, [0, 0, 0.044]), [0, 0, 1], 0.04, rgba(palm, 0.9), { min: 0.35 });
        fingers.sort((a, b) => pen.depth(a[1]) - pen.depth(b[1]));
        for (const [f0, f1, f2] of fingers) {
          pen.chain(spline([S(f0, 0.027 * fr), S(f1, 0.02 * fr), S(f2, 0.016 * fr)], 7), col, { rim: 0 });
          const tip = unit(sub3(f2, f1));
          if (troll) pen.cone([f2, add3(add3(f2, sc3(tip, 0.026)), [0, 0, 0.006]), add3(add3(f2, sc3(tip, 0.048)), [0, -0.004, 0.022])], 0.014, claw, { n: 5 });
          else pen.spot(add3(add3(f2, sc3(tip, 0.006)), [0, 0, 0.016]), [0, 0, 1], 0.009, claw, { squash: 0.8 });
        }
        pen.stroke([add3(W, sc3(side, -0.045)), add3(add3(W, sc3(u, 0.01)), [0, 0, 0.036]), add3(W, sc3(side, 0.045))], shade(col, -0.45), 0.006, 0.8);
      });
    }

    // ---------------------------------------------- cabeça baixa, projetada à frente
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw), hs = F.hs, cr = Math.cos(P.roll), sr = Math.sin(P.roll);
    const Nn = (x0, y0, z) => { const x = x0 * cr - y0 * sr, y = x0 * sr + y0 * cr; return [x * cy + z * sy, y, -x * sy + z * cy]; };
    const V = (x, y, z) => add3(headO, sc3(Nn(x, y, z), hs));
    const H = (p, hw, hh = hw, hz = hw) => S(p, hw * hs, hh * hs, hz * hs);
    if (limbs.head) {
      pen.add(headO, () => stump(pen, spline([M(0, 0.84, 0.01, 0.1, 0.09, 0.09), S(V(0, -0.01, -0.05), 0.075)], 5), col), 0.05);
      return;
    }
    if (!troll) { // o gigante tem a cabeça acima dos ombros: de costas, o pescoço (no tronco) não pode passar por cima do cabelo
      const dHead = pen.depth(headO) + 0.08;
      pen.add(giant ? Math.max(dHead, pen.depth(U(0, 0.68, 0)) + 0.005) : dHead, () => (giant ? giantHead : ogreHead)());
      return;
    }
    // dreads grossos e desgrenhados: caem da nuca pelos lados do queixo (a cabeça cobre a raiz)
    const locks = [-0.095, -0.062, -0.022, 0.022, 0.062, 0.095].map((x, i) => {
      const w = 0.012 * Math.sin(ph + i * 1.7), len = 0.11 + 0.035 * ((i * 5) % 3);
      return { Q: spline([S(V(x * 0.85, 0.035, -0.055), 0.028), S(V(x * 1.45, -0.03, -0.078), 0.027), S(V(x * 1.6 + w, -len, -0.062), 0.013)], 8), rim: 0.45 };
    });
    pen.add(headO, () => pen.blob(locks, hair, { line: 0.8 }), -0.02);
    pen.add(headO, () => head(), 0.08);

    function head() {
      const jaw = P.jaw, drop = -0.068 - 0.048 * jaw;
      const face = pen.facing(Nn(0, 0, 1));
      // orelhas longas para os lados (a direita é rasgada)
      const ears = [1, -1].map(k => {
        const w = 0.014 * P.ear * k, torn = k < 0 && asym.tornEar;
        const pts = torn
          ? [V(k * 0.07, 0.052, 0), V(k * 0.15, 0.085 + w, -0.035), V(k * 0.19, 0.084 + w, -0.055), V(k * 0.142, 0.05 + w, -0.042), V(k * 0.185, 0.032 + w, -0.055), V(k * 0.14, -0.002, -0.03), V(k * 0.07, -0.028, 0)]
          : [V(k * 0.07, 0.052, 0), V(k * 0.17, 0.095 + w, -0.04), V(k * 0.27, 0.094 + w, -0.085), V(k * 0.18, 0.036 + w, -0.048), V(k * 0.14, -0.002, -0.03), V(k * 0.07, -0.028, 0)];
        return { k, w, pts, d: pen.depth(V(k * 0.15, 0.03, -0.04)) };
      }).sort((a, b) => a.d - b.d);
      const drawEar = e => {
        const { k, w, pts } = e;
        pen.poly(pts, skinHead, { line: 1.3 });
        if (pen.facing(Nn(k * 0.3, 0, 0.95)) > 0.05) pen.poly([V(k * 0.085, 0.038, -0.002), V(k * 0.165, 0.072 + w, -0.038), V(k * 0.14, 0.022, -0.028), V(k * 0.085, -0.006, -0.002)], mix(col, '#b0604a', 0.5), { line: 0 });
      };
      const zHead = pen.depth(headO);
      for (const e of ears) if (e.d < zHead) drawEar(e);
      const skull = H(V(0, 0.012, -0.012), 0.096, 0.086, 0.092);
      pen.blob([
        { Q: [skull], tex: () => { if (!det) return; pen.spot(V(0.05, 0.075, 0.03), Nn(0.4, 0.8, 0.4), 0.018, rgba(spotC, 0.7)); pen.spot(V(-0.03, 0.082, -0.04), Nn(-0.3, 0.9, -0.3), 0.025, rgba(spotC, 0.7)); pen.spot(V(0.085, 0.01, -0.04), Nn(0.9, 0, -0.4), 0.02, rgba(spotC, 0.7)); } },
        { Q: [H(V(0.056, -0.022, 0.048), 0.042, 0.037, 0.042)], rim: 0.3 }, { Q: [H(V(-0.056, -0.022, 0.048), 0.042, 0.037, 0.042)], rim: 0.3 },
      ], skinHead);
      for (const e of ears) if (e.d >= zHead) drawEar(e);
      // boca aberta, depois o queixo saliente (prognata) com as presas
      if (face > 0.05) {
        const m = V(0, -0.046 - 0.022 * jaw, 0.084), a = pen.pr(m);
        c.beginPath(); c.ellipse(a.x, a.y, 0.074 * clamp(face, 0.3, 1), 0.014 + 0.042 * jaw, 0, 0, TAU); c.fillStyle = '#3a0e12'; c.fill(); c.strokeStyle = INK; c.lineWidth = pen.lw * 1.2; c.stroke();
        if (jaw > 0.3) for (const k of [-0.022, 0.022]) pen.poly([V(k - 0.009, -0.036, 0.096), V(k + 0.009, -0.036, 0.096), V(k, -0.062, 0.1)], '#efe6cc', { line: 0.5 });
      }
      pen.chain([H(V(0, drop, 0.036), 0.086, 0.038, 0.07)], mix(skinHead, belly, 0.4));
      for (const k of [1, -1]) if (pen.facing(Nn(k * 0.55, 0, 0.83)) > -0.05) pen.cone([V(k * 0.052, drop + 0.02, 0.092), V(k * 0.068, drop + 0.06, 0.108), V(k * 0.066, drop + 0.106, 0.098)], 0.017, '#f8f0d8', { n: 6 });
      // olhos fundos sob uma sobrancelha única
      for (const k of [1, -1]) pen.eye(V(k * 0.042, 0.018, 0.082), Nn(k * 0.4, 0.05, 0.92), 0.0235, eyeC, { closed: P.closed, socket: rgba(INK, 0.8) });
      if (face > -0.4) pen.chain(spline([H(V(-0.088, 0.056, 0.052), 0.018, 0.015), H(V(-0.044, 0.056, 0.084), 0.024, 0.019), H(V(0, 0.038, 0.096), 0.02, 0.017), H(V(0.044, 0.056, 0.084), 0.024, 0.019), H(V(0.088, 0.056, 0.052), 0.018, 0.015)], 11), shade(skinHead, -0.18), { rim: 0 });
      // narigão curto e grosso, de ponta caída
      if (face > -0.5) {
        const Q = spline([H(V(0, 0.03, 0.086), 0.019), H(V(0, 0.008, 0.105), 0.027), H(V(0, -0.015, 0.113), 0.042, 0.035), H(V(0, -0.037, 0.111), 0.022, 0.019)], 11);
        pen.chain(Q, mix(skinHead, '#b0604a', 0.3), { rim: 0 });
        for (const k of [1, -1]) pen.spot(V(k * 0.02, -0.031, 0.143), Nn(k * 0.45, -0.2, 0.87), 0.0075, INK);
        pen.spot(V(0.014, -0.002, 0.14), Nn(0.3, 0.2, 0.9), 0.008, mix(col, '#c8d890', 0.3));
      }
      if (P.dead > 0.6 && face > 0) pen.chain(spline([H(V(0.012, -0.066, 0.09), 0.024, 0.012), H(V(0.04, -0.1, 0.112), 0.022, 0.012), H(V(0.055, -0.142, 0.11), 0.016, 0.01)], 7), '#c85064', { rim: 0 }); // língua de fora
    }

    /** Boca (fechada = traço caído; aberta = cova escura com dentes). */
    function mouth(z, y, w) {
      const jaw = P.jaw, face = pen.facing(Nn(0, 0, 1));
      if (face <= 0.05) return;
      if (jaw > 0.22) {
        const a = pen.pr(V(0, y - 0.02 * jaw, z));
        c.save(); c.translate(a.x, a.y); c.rotate(-P.roll * face); c.beginPath(); c.ellipse(0, 0, w * hs * clamp(face, 0.3, 1), (0.01 + 0.04 * jaw) * hs, 0, 0, TAU); c.restore();
        c.fillStyle = '#3a0e12'; c.fill(); c.strokeStyle = INK; c.lineWidth = pen.lw * 1.2; c.stroke();
        for (const k of [-0.5, 0.5]) pen.poly([V(k * w - 0.01, y + 0.012, z + 0.004), V(k * w + 0.01, y + 0.012, z + 0.004), V(k * w, y - 0.014, z + 0.006)], '#efe6cc', { line: 0.6 });
      } else pen.stroke([V(-w, y - 0.012, z - 0.012), V(0, y + 0.006, z + 0.008), V(w, y - 0.012, z - 0.012)], INK, 0.011);
      if (P.dead > 0.6) pen.chain(spline([H(V(0.02, y - 0.03, z), 0.022, 0.012), H(V(0.045, y - 0.065, z + 0.012), 0.02, 0.012), H(V(0.058, y - 0.1, z + 0.008), 0.014, 0.01)], 7), '#c85064', { rim: 0 });
    }

    /** Ogro: careca com um tufo, queixada larga, presas pequenas e nariz chato. */
    function ogreHead() {
      const face = pen.facing(Nn(0, 0, 1)), jaw = P.jaw, lip = mix(skinHead, belly, 0.35);
      const zHead = pen.depth(headO);
      const ears = [1, -1].map(k => ({ k, d: pen.depth(V(k * 0.11, 0, -0.01)) })).sort((a, b) => a.d - b.d);
      const ear = ({ k }) => { pen.chain([H(V(k * 0.104, 0.002, -0.016), 0.03, 0.036, 0.02)], skinHead); pen.spot(V(k * 0.126, 0.0, -0.01), Nn(k * 0.85, 0, 0.5), 0.017, mix(col, '#8a3a28', 0.45), { squash: 1.3 }); };
      for (const e of ears) if (e.d < zHead) ear(e);
      pen.blob([
        { Q: [H(V(0, 0.022, -0.012), 0.092, 0.09, 0.09)], tex: () => { pen.spot(V(0.04, 0.098, 0.0), Nn(0.3, 0.9, 0.3), 0.02, rgba(spotC, 0.55)); pen.spot(V(-0.055, 0.06, -0.06), Nn(-0.6, 0.6, -0.5), 0.016, rgba(spotC, 0.55)); } },
        { Q: [H(V(0, -0.048 - 0.02 * jaw, 0.026), 0.098, 0.052, 0.078)], rim: 0.25 },
      ], skinHead);
      for (const e of ears) if (e.d >= zHead) ear(e);
      pen.stroke([V(-0.03, 0.106, -0.01), V(-0.012, 0.15, -0.02), V(0.012, 0.172, 0.005)], hair, 0.018); // tufo
      pen.stroke([V(0.008, 0.108, -0.02), V(0.02, 0.142, -0.035), V(0.048, 0.15, -0.03)], hair, 0.015);
      pen.stroke([V(-0.01, 0.106, 0.012), V(-0.022, 0.134, 0.028), V(-0.046, 0.138, 0.03)], hair, 0.012);
      if (face < 0.1) for (const y of [-0.012, -0.038]) pen.stroke([V(-0.05, y, -0.082), V(0, y - 0.012, -0.102), V(0.05, y, -0.082)], shade(col, -0.42), 0.01, 0.9); // dobras da nuca
      if (det && face > -0.4) { const R = seeded(77); for (let i = 0; i < 16; i++) { const x = (R() - 0.5) * 0.15, y = -0.07 - R() * 0.022; pen.spot(V(x, y, 0.097 - x * x * 3), Nn(x * 5, -0.2, 0.85), 0.0035, rgba(hair, 0.75)); } }
      mouth(0.108, -0.052 - 0.01 * jaw, 0.052);
      for (const k of [1, -1]) if (pen.facing(Nn(k * 0.55, 0, 0.83)) > -0.05) pen.cone([V(k * 0.044, -0.07 - 0.02 * jaw, 0.1), V(k * 0.052, -0.05 - 0.02 * jaw, 0.112), V(k * 0.051, -0.031 - 0.02 * jaw, 0.108)], 0.012, '#f8f0d8', { n: 6 });
      for (const k of [1, -1]) pen.eye(V(k * 0.036, 0.026, 0.08), Nn(k * 0.4, 0.05, 0.92), 0.0195, eyeC, { closed: P.closed, socket: rgba(INK, 0.7) });
      if (face > -0.4) pen.chain(spline([H(V(-0.077, 0.052, 0.052), 0.016, 0.014), H(V(-0.036, 0.06, 0.08), 0.022, 0.018), H(V(0, 0.048, 0.086), 0.018, 0.015), H(V(0.036, 0.06, 0.08), 0.022, 0.018), H(V(0.077, 0.052, 0.052), 0.016, 0.014)], 11), shade(skinHead, -0.14), { rim: 0 });
      if (face > -0.35) {
        pen.chain([H(V(0, -0.006, 0.096), 0.036, 0.027, 0.024)], mix(skinHead, '#b0604a', 0.34), { rim: 0 });
        for (const k of [1, -1]) pen.spot(V(k * 0.017, -0.014, 0.122), Nn(k * 0.35, -0.1, 0.93), 0.0085, INK, { squash: 0.75 });
      }
      if (face > 0.1) pen.stroke([V(-0.02, -0.084, 0.098), V(0, -0.078, 0.104), V(0.02, -0.084, 0.098)], shade(lip, -0.4), 0.008, 0.85);
    }

    /** Gigante da colina: cabeça pequena, cabelo desgrenhado, barba castanha cheia. */
    function giantHead() {
      const face = pen.facing(Nn(0, 0, 1)), zHead = pen.depth(headO), dark = shade(hair, -0.16);
      const ears = [1, -1].map(k => ({ k, d: pen.depth(V(k * 0.1, 0, -0.01)) })).sort((a, b) => a.d - b.d);
      const ear = ({ k }) => { pen.chain([H(V(k * 0.098, 0.006, -0.008), 0.028, 0.035, 0.018)], skinHead); pen.spot(V(k * 0.12, 0.004, -0.002), Nn(k * 0.85, 0, 0.5), 0.015, mix(col, '#8a3a28', 0.45), { squash: 1.3 }); };
      const mane = () => pen.blob([-1, -0.5, 0, 0.5, 1].map((u, i) => ({ Q: spline([S(V(u * 0.05, 0.05, -0.045), 0.05), S(V(u * 0.085, -0.015, -0.07), 0.038), S(V(u * 0.098 + 0.012 * Math.sin(ph + i), -0.085 - 0.012 * (i % 2), -0.058), 0.012)], 7), rim: 0.4 })), dark, { line: 0.9 });
      if (face > -0.1) mane();
      for (const e of ears) if (e.d < zHead) ear(e);
      pen.blob([{ Q: [H(V(0, 0.012, -0.008), 0.084, 0.086, 0.084)] }], skinHead);
      for (const e of ears) if (e.d >= zHead) ear(e);
      if (face <= -0.1) mane();
      pen.blob([
        { Q: [H(V(0, 0.072, -0.02), 0.09, 0.043, 0.086)] },
        { Q: [H(V(0.042, 0.082, 0.03), 0.042, 0.024, 0.04)], rim: 0.35 }, { Q: [H(V(-0.036, 0.086, 0.028), 0.048, 0.027, 0.042)], rim: 0.35 },
        face < 0.1 ? { Q: spline([H(V(0, 0.018, -0.042), 0.088, 0.085, 0.068), H(V(0, -0.045, -0.05), 0.08, 0.06, 0.056), H(V(0, -0.092, -0.056), 0.05, 0.036, 0.034)], 8), rim: 0.2 } : null,
      ], hair);
      if (face > -0.55) { // barba cheia com a ponta em mechas
        const sway = 0.008 * Math.sin(ph);
        pen.blob([
          { Q: spline([H(V(-0.082, -0.004, 0.026), 0.018), H(V(-0.058, -0.056, 0.062), 0.034), H(V(0, -0.072, 0.074), 0.044), H(V(0.058, -0.056, 0.062), 0.034), H(V(0.082, -0.004, 0.026), 0.018)], 11) },
          ...[-1, 0, 1].map(k => ({ Q: spline([H(V(k * 0.042, -0.072, 0.062), 0.034), H(V(k * 0.05 + sway, -0.135 + 0.016 * Math.abs(k), 0.072), 0.008)], 6), rim: 0.3 })),
        ], hair);
      }
      mouth(0.116, -0.048, 0.033);
      if (face > -0.1) for (const k of [1, -1]) pen.chain(spline([H(V(k * 0.004, -0.026, 0.11), 0.017, 0.013), H(V(k * 0.038, -0.034, 0.1), 0.016, 0.012), H(V(k * 0.066, -0.058, 0.076), 0.006)], 6), dark, { rim: 0 });
      for (const k of [1, -1]) pen.eye(V(k * 0.034, 0.024, 0.078), Nn(k * 0.4, 0.05, 0.92), 0.0185, eyeC, { closed: P.closed, socket: rgba(INK, 0.55) });
      if (face > -0.4) for (const k of [1, -1]) pen.chain(spline([H(V(k * 0.008, 0.042, 0.088), 0.014, 0.012), H(V(k * 0.038, 0.056, 0.08), 0.018, 0.014), H(V(k * 0.068, 0.044, 0.058), 0.009)], 6), dark, { rim: 0 });
      if (face > -0.35) {
        pen.chain(spline([H(V(0, 0.022, 0.082), 0.012), H(V(0, -0.006, 0.106), 0.027, 0.023)], 6), mix(skinHead, '#b0604a', 0.35), { rim: 0 });
        for (const k of [1, -1]) pen.spot(V(k * 0.012, -0.018, 0.128), Nn(k * 0.35, -0.2, 0.9), 0.0065, INK, { squash: 0.75 });
      }
    }

    function moss(pen, sh, bic) { // ◆ placa de musgo com cogumelos no ombro e braço esquerdos
      const R = seeded(211), clumps = [];
      const patch = [[sh, [1, 0.35, 0], 0.1], [sh, [0.72, 0.66, 0.2], 0.098], [sh, [0.72, 0.42, -0.55], 0.096], [sh, [0.85, -0.05, 0.5], 0.098], [lerp3(sh, bic, 0.55), [0.98, 0.1, 0.18], 0.086], [bic, [0.95, -0.1, -0.3], 0.078]];
      patch.forEach(([base, nv, rad], j) => {
        const n = unit(nv);
        for (let i = 0; i < (j < 4 ? 6 : 4); i++) {
          const d = [(R() - 0.5) * 0.055, (R() - 0.5) * 0.065, (R() - 0.5) * 0.055];
          clumps.push([add3(add3(base, sc3(n, rad * 0.93)), d), n, 0.017 + 0.016 * R(), R()]);
        }
      });
      for (const [p, n, size] of clumps) pen.spot(p, n, size + 0.007, '#26341c', { min: -0.05 });
      for (const [p, n, size, v] of clumps) pen.spot(p, n, size, v > 0.6 ? '#8a9a34' : '#67782a', { min: -0.05 });
      for (const [p, n, size, v] of clumps) if (v > 0.45) pen.spot(add3(p, [-0.005, 0.008, 0]), n, size * 0.4, '#b4bc58', { min: 0.05 });
      for (const [nv, k] of [[[0.8, 0.6, 0.1], 0.85], [[0.95, 0.3, -0.2], 0.68], [[0.65, 0.72, -0.25], 0.55]]) {
        const n = unit(nv), base = add3(sh, sc3(n, 0.094)), top = add3(add3(base, sc3(n, 0.042 * k)), [0, 0.016 * k, 0]);
        if (pen.facing(n) < -0.25) continue;
        pen.chain(spline([S(base, 0.012 * k), S(top, 0.01 * k)], 4), '#e8e0c8', { rim: 0 });
        pen.chain([S(add3(top, [0, 0.008 * k, 0]), 0.031 * k, 0.018 * k, 0.031 * k)], '#b85e30', { rim: 0 });
        pen.spot(add3(top, [0, 0.013 * k, 0]), n, 0.0065 * k, '#f4e4c0', { min: -1 });
      }
    }
  },
};

/** Direção da clava (do cabo para a ponta). */
const clubDir = P => unit([P.clubX, Math.sin(P.club), Math.cos(P.club)]);

/** Clava de tronco com três cravos; o cabo e a ponta têm profundidades próprias (a ponta pode ficar atrás do ombro). */
function drawClub(pen, grip, P, size, dHand, over = null) {
  const d = clubDir(P), len = 0.5 * size, at = u => add3(grip, sc3(d, u)), wood = '#7a5230';
  const side = unit(cross3(d, [1, 0, 0])), side2 = unit(cross3(d, side));
  const tip = at(len * 0.82);
  pen.add(dHand - 0.004, () => pen.blob([{ Q: spline([S(at(-0.085), 0.032 * size), S(at(-0.05), 0.022 * size), S(at(len * 0.45), 0.031 * size)], 8) }], wood));
  if (over !== null) pen.add(over - 0.001, () => pen.blob([{ Q: spline([S(at(len * 0.15), 0.025 * size), S(at(len * 0.45), 0.031 * size)], 6) }], wood)); // a haste logo abaixo do punho
  pen.add(Math.max(Math.min(pen.depth(tip), dHand + 0.01), over ?? -Infinity), () => {
    const spikes = [[side, 0.6], [side2, 0.82], [sc3(side, -1), 0.95]].map(([n, u]) => ({ n, b: at(len * u) })).sort((a, b) => pen.depth(a.n) - pen.depth(b.n));
    const spike = ({ n, b }) => pen.cone([add3(b, sc3(n, 0.03 * size)), add3(b, sc3(n, 0.082 * size)), add3(add3(b, sc3(n, 0.128 * size)), sc3(d, 0.012))], 0.022 * size, '#c2c6cc', { n: 4, tip: 0.1 });
    for (const q of spikes) if (pen.depth(q.n) < 0) spike(q);
    pen.blob([{ Q: spline([S(at(len * 0.4), 0.03 * size), S(at(len * 0.66), 0.058 * size), S(at(len * 0.88), 0.074 * size), S(at(len), 0.058 * size)], 12) }], wood);
    for (const u of [0.52, 0.99]) pen.chain([S(at(len * u), (u > 0.9 ? 0.03 : 0.045) * size)], u > 0.9 ? '#a8845a' : '#5a5e66', { rim: 0 });
    pen.stroke([at(len * 0.62), add3(at(len * 0.76), sc3(side2, 0.022)), at(len * 0.93)], shade(wood, -0.45), 0.008, 0.9);
    for (const q of spikes) if (pen.depth(q.n) >= 0) spike(q);
  });
}

/** Toco de um membro perdido: a parte que sobrou e a carne viva com o osso na ponta. */
function stump(pen, Q, col) {
  const e = Q[Q.length - 1], p = [e[0], e[1], e[2]];
  pen.blob([{ Q }, { Q: [S(p, e[3] * 0.82, e[4] * 0.72, e[5] * 0.82)], col: SKIN_BLOOD, rim: 0 }], col);
  pen.spot(p, pen.view, e[3] * 0.3, '#e8dcc0', { min: -1 });
}
export { stump };
