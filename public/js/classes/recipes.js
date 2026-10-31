// Pacote J — receitas de animação das magias e habilidades (uma por arquétipo, com variações por "shape").
// Cada receita recebe o efeito sincronizado (fx, igual em todos os clientes) e os parâmetros do mestre (P:
// cor, tamanho, área, nº de projéteis/alvos, partículas, duração). timing(fx) diz, sem tocar em nada, quando
// cada alvo é atingido — o lançador usa isso para aplicar dano/cura no instante do impacto.
import * as THREE from 'three';
import { SHAPE, glyph, hdr, col, rng } from './fxcore.js';

const V = a => new THREE.Vector3().fromArray(a || [0, 0, 0]);
const WHITE = new THREE.Color(1, 1, 1);
const GREY = new THREE.Color(0.45, 0.45, 0.47);
const DARK = new THREE.Color(0.05, 0.04, 0.06);

/** Parâmetros prontos (cores HDR etc.) a partir do que veio no fx. */
export function prepParams(raw = {}) {
  const P = { ...raw };
  P.color = col(raw.color || '#b46bff');
  P.color2 = col(raw.color2 || raw.color || '#ffffff');
  P.c1 = hdr(P.color, 2);
  P.c2 = hdr(P.color2, 2);
  P.hot = hdr(new THREE.Color(1, 1, 1).lerp(P.color, 0.45), 3);
  P.warm = hdr(new THREE.Color(1, 0.72, 0.3).lerp(P.color, 0.35), 2.2); // núcleo de chama (amarelo-alaranjado, não branco)
  P.dim = hdr(P.color, 0.8);
  P.size = Math.max(0.1, +raw.size || 1);
  P.area = Math.max(0.5, +raw.area || 3);
  P.count = Math.max(1, Math.round(+raw.count || 1));
  P.particles = Math.max(0.05, raw.particles ?? 1);
  return P;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], (a[1] || 0) - (b[1] || 0), a[2] - b[2]);
const THROWN = new Set(['shuriken', 'kunai', 'arrow', 'dart', 'smartbullet', 'leaf']);
function bez(p0, p1, p2, p3, t, out) {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return out.set(p0.x * a + p1.x * b + p2.x * c + p3.x * d, p0.y * a + p1.y * b + p2.y * c + p3.y * d, p0.z * a + p1.z * b + p2.z * c + p3.z * d);
}
const targetList = fx => (fx.targets || []);
const assignOf = (fx, i) => { const T = targetList(fx); if (!T.length) return -1; const a = fx.assign?.[i]; return a == null ? i % T.length : a; };

// ============================================================================ tempos de impacto
/** { main, per:[s por alvo] } — segundos desde o início do efeito. */
export function timing(fx) {
  const T = targetList(fx), P = fx.P || {}, n = Math.max(1, Math.round(P.count || 1));
  const from = fx.from || [0, 0, 0];
  const per = T.map(() => 0);
  const hit = (i, t) => { if (i >= 0) per[i] = Math.max(per[i], t); };
  let main = 0.3;
  switch (fx.anim) {
    case 'missiles': {
      const thrown = THROWN.has(fx.shape) || fx.shape === 'ofuda';
      for (let i = 0; i < n; i++) {
        const k = assignOf(fx, i); if (k < 0) continue;
        const launch = thrown ? 0.08 + i * 0.07 : 0.45 + i * 0.08;
        hit(k, launch + dist(from, T[k].pos) / (thrown ? 20 : 13) * 1.2 + 0.05);
      }
      main = Math.max(0.3, ...per);
      break;
    }
    case 'bolt': for (let i = 0; i < Math.max(n, T.length); i++) { const k = assignOf(fx, i); if (k >= 0) hit(k, 0.3 + i * 0.25 + dist(from, T[k].pos) / 18); } main = Math.max(0.4, ...per); break;
    case 'beam': for (let i = 0; i < Math.max(n, T.length); i++) { const k = assignOf(fx, i); if (k >= 0) hit(k, 0.3 + i * 0.18); } main = Math.max(0.35, ...per); break;
    case 'chain': T.forEach((t, i) => hit(i, 0.12 + i * 0.16)); main = 0.15; break;
    case 'strike': T.forEach((t, i) => hit(i, 0.5 + i * 0.12)); main = 0.5; break;
    case 'fireball': { const d = fx.point ? dist(from, fx.point) : 6; main = 0.3 + Math.max(0.45, d / 15) + (fx.shape === 'grenade' || fx.shape === 'kunai' ? 0.25 : 0); T.forEach((t, i) => hit(i, main)); break; }
    case 'volley': main = 1.15; T.forEach((t, i) => hit(i, main)); break;
    case 'cone': T.forEach((t, i) => hit(i, 0.15 + dist(from, t.pos) / 14)); main = 0.25; break;
    case 'line': T.forEach((t, i) => hit(i, 0.2 + dist(from, t.pos) / 25)); main = 0.25; break;
    case 'nova': { const o = fx.point && fx.P?.thrown ? fx.point : from; const d0 = fx.point && fx.P?.thrown ? 0.3 + Math.max(0.45, dist(from, fx.point) / 15) : (fx.shape === 'roar' || fx.shape === 'quake' ? 0.35 : 0.1); main = d0; T.forEach((t, i) => hit(i, d0 + dist(o, t.pos) / 12)); break; }
    case 'heal': T.forEach((t, i) => hit(i, 0.45)); main = 0.45; break;
    case 'buff': case 'shield': case 'aura': case 'transform': T.forEach((t, i) => hit(i, 0.3)); main = 0.3; break;
    case 'rage': main = 0.65; break;
    case 'summon': main = 1.1; break;
    case 'teleport': main = fx.shape === 'grapple' ? 0.55 : 0.35; break;
    case 'smoke': main = 0.15; break;
    case 'slash': {
      const dash = fx.dest ? Math.min(0.45, 0.1 + dist(from, fx.dest) / 30) : 0;
      const iai = fx.shape === 'iai' ? 0.4 : 0;
      T.forEach((t, i) => hit(i, dash + iai + 0.12 + (n - 1) * 0.12));
      main = dash + iai + 0.12;
      break;
    }
    case 'zone': main = 0.35; T.forEach((t, i) => hit(i, 0.4)); break;
    case 'hack': T.forEach((t, i) => hit(i, 0.25 + 0.5 + i * 0.1)); main = 0.75; break;
    case 'gunfire': {
      const sn = fx.shape === 'sniper';
      const iv = Math.min(0.12, 1.2 / n);
      for (let i = 0; i < n; i++) { const k = assignOf(fx, i); if (k >= 0) hit(k, (sn ? 0.85 : 0.1) + i * iv + 0.03); }
      main = Math.max(0.1, ...per);
      break;
    }
    case 'drain': T.forEach((t, i) => hit(i, 0.35)); main = 1.2; break;
    case 'hex': T.forEach((t, i) => hit(i, 0.5)); main = 0.5; break;
    case 'fear': T.forEach((t, i) => hit(i, 0.35 + dist(from, t.pos) / 14)); main = 0.35; break;
    case 'flash': { const d = fx.point ? dist(from, fx.point) : 5; main = 0.25 + Math.max(0.4, d / 14); T.forEach((t, i) => hit(i, main)); break; }
    case 'scan': T.forEach((t, i) => hit(i, 0.2 + dist(from, t.pos) / Math.max(1, P.area || 10) * 1.3)); main = 0.2; break;
    case 'detonate': main = 0.35; T.forEach((t, i) => hit(i, 0.4)); break;
    default: T.forEach((t, i) => hit(i, 0.3));
  }
  return { main, per };
}

// ============================================================================ ajudantes visuais
function charge(S, P, at, dur = 0.3, n = 40, color = null) {
  const c = color || P.c1;
  S.burst(P, n, { at, dir: 'sphere', spread: 0.7, shell: true, speed: [0, 0], life: [dur * 0.6, dur], size: [0.08, 0.02], c0: c, c1: P.hot, alpha: [0.2, 1] });
  // as partículas acima nascem na casca; damos velocidade para o centro com uma segunda leva
  const v = new THREE.Vector3();
  for (let i = 0; i < Math.round(n * P.particles * S.quality); i++) {
    v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const r = 0.5 + Math.random() * 0.5;
    const life = dur * (0.7 + Math.random() * 0.3);
    S.add.emit(at.x + v.x * r, at.y + v.y * r, at.z + v.z * r, -v.x * r / life, -v.y * r / life, -v.z * r / life, life, 0.06, 0.02, c, P.hot, 0.3, 1, { shape: SHAPE.glow });
  }
  const orb = S.orb(hdr(P.color, 4), 0.01);
  orb.position.copy(at);
  S.task(age => { const k = Math.min(1, age / dur); orb.scale.setScalar(0.02 + 0.13 * k * P.size); return age < dur; }, () => S.remove(orb));
}

function impact(S, P, at, k = 1, { shape = SHAPE.glow, ring = true, cloud = true, color = null } = {}) {
  const c = color || P.c1;
  S.burst(P, 26 * k, { at, dir: 'sphere', speed: [2, 6 * Math.sqrt(k)], drag: 3, life: [0.25, 0.6], size: [0.12, 0.02], c0: P.hot, c1: c, shape, stretch: shape === SHAPE.streak ? 0.05 : 0 });
  if (cloud) S.burst(P, 8 * k, { at, dir: 'sphere', speed: [0.3, 1.2], drag: 2, life: [0.3, 0.6], size: [0.5 * k, 1.1 * k], c0: hdr(P.color, 2), c1: hdr(P.color, 0.2), alpha: [0.7, 0], shape: SHAPE.cloud });
  if (ring) S.ring(at, hdr(P.color, 2.5), 0.9 * k * P.size, 0.35, { y: 0 });
}

/** Cauda por quadro de um projétil (cabeça na posição p, velocidade aproximada vel). */
function trail(S, P, look, p, vel, age) {
  const c = P.c1;
  switch (look) {
    case 'fire':
      S.add.emit(p.x, p.y, p.z, vel.x * 0.05 + (Math.random() - 0.5) * 0.4, 0.6 + Math.random() * 0.4, vel.z * 0.05 + (Math.random() - 0.5) * 0.4, 0.35, 0.3 * P.size, 0.08, P.warm, hdr(P.color, 0.9), 0.8, 0, { shape: SHAPE.cloud });
      if (Math.random() < 0.5) S.norm.emit(p.x, p.y, p.z, 0, 0.5, 0, 0.9, 0.2, 0.6, GREY, DARK, 0.35, 0, { shape: SHAPE.cloud });
      break;
    case 'frost':
      S.add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, 0.5, 0.16, 0.05, P.hot, c, 1, 0, { shape: glyph('❄'), spin: 4 });
      S.norm.emit(p.x, p.y, p.z, 0, -0.1, 0, 0.7, 0.2, 0.5, WHITE, WHITE, 0.25, 0, { shape: SHAPE.cloud });
      break;
    case 'holy':
      S.add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0.5, 0.2, 0.03, P.hot, c, 1, 0, { shape: SHAPE.star, flicker: true });
      break;
    case 'smoke':
      S.norm.emit(p.x, p.y, p.z, 0, 0.3, 0, 0.8, 0.12, 0.45, GREY, GREY, 0.3, 0, { shape: SHAPE.cloud });
      break;
    case 'none': break;
    default:
      S.add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 0.35, 0.16 * P.size, 0.02, P.hot, c, 1, 0, { shape: SHAPE.glow });
      if (Math.random() < 0.4) S.add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, 0.4, 0.05, 0.01, P.hot, c, 1, 0, { shape: SHAPE.star, flicker: true });
  }
}

/** Cabeça do projétil por quadro (partícula de vida curta: nenhuma malha nova). */
function head(S, P, shape, p, vel, age) {
  const c = P.c1;
  const sz = P.size;
  switch (shape) {
    case 'shuriken': S.norm.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.3 * sz, 0.3 * sz, hdr(P.color, 1.1), null, 1, 1, { shape: SHAPE.shuriken, rot: age * 28 }); break;
    case 'kunai': case 'arrow': case 'dart':
      S.add.emit(p.x, p.y, p.z, vel.x, vel.y, vel.z, 0.04, 0.05 * sz, 0.05 * sz, hdr(P.color, 2.5), null, 1, 1, { shape: SHAPE.streak, stretch: shape === 'arrow' ? 0.05 : 0.035 });
      break;
    case 'smartbullet': S.add.emit(p.x, p.y, p.z, vel.x, vel.y, vel.z, 0.04, 0.04 * sz, 0.04 * sz, P.hot, null, 1, 1, { shape: SHAPE.streak, stretch: 0.03 }); break;
    case 'ofuda': S.norm.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.42 * sz, 0.42 * sz, WHITE, null, 1, 1, { shape: glyph('OFUDA'), rot: Math.sin(age * 9) * 0.6 }); break;
    case 'leaf': S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.3 * sz, 0.3 * sz, c, null, 1, 1, { shape: glyph('LEAF'), rot: age * 12 }); break;
    default:
      S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.42 * sz, 0.42 * sz, c, null, 0.9, 0.9, { shape: SHAPE.glow });
      S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.16 * sz, 0.16 * sz, P.hot, null, 1, 1, { shape: SHAPE.glow });
  }
}

function lookOf(shape) {
  if (['fire', 'molotov'].includes(shape)) return 'fire';
  if (['frost'].includes(shape)) return 'frost';
  if (['holy', 'smite', 'divine'].includes(shape)) return 'holy';
  if (['grenade'].includes(shape)) return 'smoke';
  if (['shuriken', 'kunai', 'arrow', 'dart', 'smartbullet'].includes(shape)) return 'thin';
  return 'magic';
}

/** Afterimages (rastro de borrão) ao longo de um caminho. */
function dashTrail(S, P, a, b, color = null) {
  const c = color || P.c1;
  const n = Math.max(6, Math.round(a.distanceTo(b) * 6));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    S.add.emit(x, y + 0.9, z, 0, 0, 0, 0.35 + t * 0.2, 0.9, 0.5, hdr(P.color, 0.9), hdr(P.color, 0.2), 0.45, 0, { shape: SHAPE.soft });
    S.add.emit(x, y + 0.3 + Math.random() * 1.4, z, (b.x - a.x) * 0.4, 0, (b.z - a.z) * 0.4, 0.25, 0.04, 0.02, c, c, 1, 0, { shape: SHAPE.streak, stretch: 0.06 });
    if (i % 2 === 0) S.norm.emit(x, y + 0.08, z, (Math.random() - 0.5) * 0.6, 0.4, (Math.random() - 0.5) * 0.6, 0.8, 0.2, 0.6, new THREE.Color(0.55, 0.5, 0.45), null, 0.35, 0, { shape: SHAPE.cloud });
  }
}

function explosion(S, P, at, R, kind = 'fire') {
  const c = P.color;
  const big = Math.max(0.6, R / 4);
  if (kind === 'grenade' || kind === 'c4') {
    S.vfx('explosion', { position: at.toArray(), color: '#' + c.getHexString(), scale: big });
    S.burst(P, 50, { pool: 'norm', at: at.clone().setY(at.y + 0.2), dir: 'up', speed: [2, 6], grav: -9.8, life: [0.6, 1.2], size: [0.07, 0.05], c0: new THREE.Color(0.25, 0.22, 0.2), c1: new THREE.Color(0.2, 0.18, 0.16), alpha: [1, 0.8], shape: SHAPE.soft });
  } else {
    // bola de fogo: esfera que cresce até o raio + chamas em toda a área
    // casca da explosão (fresnel: borda brilhante, centro transparente) + nuvem de chamas turbulenta
    const ball = S.mesh(S.geo.sphere, S.shieldMaterial(hdr(new THREE.Color(1, 0.6, 0.25).lerp(c, 0.5), 1.6), 0));
    ball.position.copy(at).setY(at.y + R * 0.25);
    const bm = ball.userData.mat;
    S.task(age => { const t = age / 0.6; const e = 1 - Math.pow(1 - Math.min(1, t), 3); ball.scale.setScalar(Math.max(0.05, R * 0.8 * e)); bm.uniforms.uFade.value = 1.3 * (1 - t); return t < 1; }, () => S.remove(ball));
    S.burst(P, 90 * Math.min(2, big), { at: at.clone().setY(at.y + 0.4), dir: 'sphere', speed: [R * 0.6, R * 1.7], drag: 3.2, life: [0.5, 1.1], size: [0.7 * big, 1.5 * big], c0: hdr(new THREE.Color(1, 0.7, 0.3), 2.2), c1: hdr(c, 0.35), alpha: [0.9, 0], shape: SHAPE.cloud });
    S.burst(P, 60 * Math.min(2, big), { at: at.clone().setY(at.y + 0.2), dir: 'up', speed: [1.5, R * 1.2], drag: 2, grav: 1.5, life: [0.4, 0.9], size: [0.6 * big, 0.1], c0: P.warm, c1: hdr(c, 0.8), alpha: [0.8, 0], shape: SHAPE.flame, spread: R * 0.6, spreadDisc: true, rot: 0 });
    S.burst(P, 60, { at: at.clone().setY(at.y + 0.3), dir: 'up', speed: [4, 10], grav: -9.8, drag: 0.4, life: [0.6, 1.4], size: [0.05, 0.03], c0: hdr(new THREE.Color(1, 0.75, 0.35), 3.5), c1: hdr(c, 1.5), shape: SHAPE.streak, stretch: 0.04 });
    S.burst(P, 40, { pool: 'norm', at: at.clone().setY(at.y + 0.6), dir: 'up', speed: [0.6, 1.8], drag: 0.8, grav: 0.6, life: [1.8, 3], size: [0.9 * big, 3 * big], c0: new THREE.Color(0.16, 0.15, 0.15), c1: new THREE.Color(0.35, 0.35, 0.36), alpha: [0.6, 0], shape: SHAPE.cloud, spread: R * 0.5 });
    S.vfx('scorch-decal', { position: at.toArray(), scale: Math.max(1, R / 2) });
  }
  S.ring(at, hdr(c, 3), R, 0.45);
  S.ring(at, hdr(c, 2), R * 0.7, 0.55, { delay: 0.08 });
  S.flash(at.clone().setY(at.y + 1.2), c, 70, R * 3 + 6, 0.55);
  S.shake(at, 0.35 * big, 0.6, 30);
  S.sound('explosion', at, 1);
}

// ============================================================================ receitas
export const RECIPES = {
  // ------------------------------------------------ mísseis teleguiados (mísseis mágicos, shurikens, adagas, ofudas…)
  missiles(S, fx, P) {
    const T = targetList(fx);
    if (!T.length) return;
    const R = rng(fx.seed);
    const thrown = THROWN.has(fx.shape) || fx.shape === 'ofuda';
    const src = S.chest(fx.caster, fx.from, fx.h);
    const t0p = S.chest(T[0].id, T[0].pos, T[0].h);
    const fwd = t0p.clone().sub(src).setY(0);
    if (fwd.lengthSq() < 1e-4) fwd.set(1, 0, 0);
    fwd.normalize();
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const n = P.count;
    const look = lookOf(fx.shape);
    if (!thrown) { S.sigil('arcane', S.base(fx.caster, fx.from), hdr(P.color, 1.6), 0.9 * P.size, 0.4 + n * 0.08 + 0.5, { spin: 2 }); S.sound('magic', src, 0.6); }
    else S.sound(fx.shape === 'arrow' ? 'swish' : 'swish', src, 0.7);
    const lastHit = new Map();
    for (let i = 0; i < n; i++) {
      const k = assignOf(fx, i);
      if (k < 0) continue;
      const tg = T[k];
      const spread = n === 1 ? 0 : (i / (n - 1) - 0.5);
      // arremessados saem da mão; os mágicos formam um halo atrás dos ombros e só então disparam
      const ang = n === 1 ? Math.PI / 2 : Math.PI * (0.1 + 0.8 * (i / (n - 1)));
      const halo = n >= 5 ? (i / n) * Math.PI * 2 : ang;
      const rad = 0.55 + Math.min(0.6, n * 0.05);
      const launch = thrown
        ? src.clone().addScaledVector(fwd, 0.35).addScaledVector(side, spread * 0.4)
        : src.clone().addScaledVector(fwd, -0.35).addScaledVector(side, Math.cos(halo) * rad).add(new THREE.Vector3(0, 0.35 + Math.sin(halo) * rad * (n >= 5 ? 1 : 0.6) + (n >= 5 ? 0.25 : 0), 0));
      const appear = thrown ? 0 : i * 0.06;
      const go = thrown ? 0.08 + i * 0.07 : 0.45 + i * 0.08;
      const d = dist(fx.from, tg.pos);
      const travel = d / (thrown ? 20 : 13) * 1.2 + 0.05;
      const c1 = launch.clone().addScaledVector(launch.clone().sub(src).setY(0.4).normalize(), thrown ? 0.5 : 2 + R()).add(new THREE.Vector3(0, thrown ? 0.2 : 0.6 + R() * 1.2, 0));
      const sideOff = (R() - 0.5) * (thrown ? 1.2 : 3);
      const p = new THREE.Vector3(), prev = new THREE.Vector3().copy(launch), vel = new THREE.Vector3(), end = new THREE.Vector3(), c2 = new THREE.Vector3();
      let landed = false;
      lastHit.set(k, Math.max(lastHit.get(k) || 0, go + travel));
      S.task(age => {
        if (age < appear) return true;
        if (age < go) { // pairando ao redor do conjurador (orbes pulsando)
          if (!thrown) { p.copy(launch); p.y += Math.sin(age * 9 + i) * 0.05; head(S, P, fx.shape, p, vel.set(0, 0, 0), age); if (Math.random() < 0.5) trail(S, P, look, p, vel, age); }
          return true;
        }
        const u = Math.min(1, (age - go) / travel);
        S.chest(tg.id, tg.pos, tg.h, end);
        c2.copy(end).addScaledVector(side, sideOff).y += thrown ? 0.3 : 1.2;
        bez(launch, c1, c2, end, u * u * (3 - 2 * u) * 0.35 + u * 0.65, p);
        vel.copy(p).sub(prev).multiplyScalar(60);
        prev.copy(p);
        head(S, P, fx.shape, p, vel, age);
        trail(S, P, thrown ? 'none' : look, p, vel, age);
        if (thrown && Math.random() < 0.5) S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.12, 0.05, 0.01, P.c1, P.c1, 0.6, 0, { shape: SHAPE.glow });
        if (u >= 1 && !landed) {
          landed = true;
          impact(S, P, end, thrown ? 0.6 : 0.8, { shape: thrown ? SHAPE.streak : SHAPE.glow, ring: !thrown, cloud: !thrown });
          if (fx.shape === 'ofuda') { S.burst(P, 30, { at: end, dir: 'sphere', speed: [2, 5], drag: 2.5, life: [0.3, 0.7], size: [0.4, 0.9], c0: hdr(new THREE.Color(1, 0.7, 0.3), 4), c1: hdr(P.color, 0.5), shape: SHAPE.cloud }); S.sound('explosion', end, 0.35); }
          else S.sound(thrown ? 'punch' : 'pop', end, 0.5);
          return false;
        }
        return true;
      });
    }
    if (!thrown) S.after(0.45, () => S.sound('missile', src, 0.5));
  },

  // ------------------------------------------------ projétil único (raio de fogo, raio guia, chamas)
  bolt(S, fx, P) {
    const T = targetList(fx);
    if (!T.length) return;
    const src = S.chest(fx.caster, fx.from, fx.h);
    const look = lookOf(fx.shape);
    const n = Math.max(P.count, 1);
    charge(S, P, src, 0.3, 30);
    S.sound(look === 'fire' ? 'fireburst' : look === 'frost' ? 'ice' : look === 'holy' ? 'chime' : 'magic', src, 0.6);
    for (let i = 0; i < n; i++) {
      const k = assignOf(fx, i);
      if (k < 0) continue;
      const tg = T[k];
      const go = 0.3 + i * 0.25, travel = dist(fx.from, tg.pos) / 18;
      const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), vel = new THREE.Vector3(), prev = new THREE.Vector3();
      let done = false;
      S.task(age => {
        if (age < go) return true;
        const u = Math.min(1, (age - go) / travel);
        S.chest(fx.caster, fx.from, fx.h, a); S.chest(tg.id, tg.pos, tg.h, b);
        p.lerpVectors(a, b, u); p.y += Math.sin(u * Math.PI) * 0.4;
        vel.copy(p).sub(prev).multiplyScalar(60); prev.copy(p);
        for (let j = 0; j < 2; j++) trail(S, P, look, p, vel, age);
        S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.5 * P.size, 0.5 * P.size, look === 'fire' ? P.warm : P.c1, null, 0.9, 0.9, { shape: SHAPE.glow });
        S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.2 * P.size, 0.2 * P.size, P.hot, null, 1, 1, { shape: look === 'holy' ? SHAPE.star : SHAPE.glow });
        if (u >= 1 && !done) {
          done = true;
          impact(S, P, b, 1.3);
          if (look === 'fire') S.vfx('fire', { position: S.base(tg.id, tg.pos).toArray(), color: '#' + P.color.getHexString(), duration: 0.8, scale: 0.7 * P.size });
          else if (look === 'frost') S.vfx('frost', { position: S.base(tg.id, tg.pos).toArray(), color: '#' + P.color.getHexString(), scale: 0.7 * P.size });
          else if (look === 'holy') S.vfx('radiant', { position: S.base(tg.id, tg.pos).toArray(), color: '#' + P.color.getHexString(), scale: 0.8 * P.size });
          S.flash(b, P.color, 30, 9, 0.35);
          S.sound(look === 'fire' ? 'explosion' : 'hit', b, look === 'fire' ? 0.45 : 0.6);
          return false;
        }
        return true;
      });
    }
  },

  // ------------------------------------------------ raio contínuo (rajada mística, raio de gelo, laser, arpão)
  beam(S, fx, P) {
    const T = targetList(fx);
    if (!T.length) return;
    const n = Math.max(1, P.count);
    const dur = P.duration ?? (fx.shape === 'harpoon' ? 0.9 : 0.85);
    const shape = fx.shape;
    const w = (shape === 'laser' ? 0.022 : shape === 'harpoon' ? 0.012 : shape === 'eldritch' ? 0.09 : 0.075) * P.size;
    const src0 = S.chest(fx.caster, fx.from, fx.h);
    charge(S, P, src0, 0.28, 24);
    S.sound(shape === 'laser' ? 'laser' : shape === 'frost' ? 'ice' : shape === 'harpoon' ? 'swish' : 'beamhum', src0, 0.6);
    for (let i = 0; i < n; i++) {
      const k = assignOf(fx, i);
      if (k < 0) continue;
      const tg = T[k];
      const go = 0.3 + i * 0.18;
      const core = shape === 'eldritch' ? hdr(P.color2, 5) : shape === 'harpoon' ? hdr(WHITE, 0.6) : hdr(WHITE.clone().lerp(P.color, 0.25), 6);
      const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, shape === 'harpoon' ? 0.4 : 2.2), core, { scroll: shape === 'frost' ? 3 : 9, noise: shape === 'laser' || shape === 'harpoon' ? 0.1 : 0.7 }));
      m.visible = false;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3();
      let hitDone = false;
      S.task(age => {
        const t = age - go;
        if (t < 0) return true;
        S.chest(fx.caster, fx.from, fx.h, a); S.chest(tg.id, tg.pos, tg.h, b);
        // arpão: a ponta viaja e depois o cabo fica esticado
        const reach = shape === 'harpoon' ? Math.min(1, t / 0.18) : Math.min(1, t / 0.07);
        p.lerpVectors(a, b, reach);
        m.visible = true;
        S.setBeam(m, a, p, w * (1 + 0.25 * Math.sin(age * 40)));
        const u = m.userData.mat.uniforms;
        u.uTime.value = age;
        u.uFade.value = Math.min(1, t / 0.06) * (1 - Math.max(0, (t - (dur - 0.25)) / 0.25));
        if (shape === 'harpoon') S.norm.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.12, 0.12, new THREE.Color(0.7, 0.7, 0.72), null, 1, 1, { shape: SHAPE.shuriken, rot: 0.78 });
        if (reach >= 1) {
          if (!hitDone) { hitDone = true; impact(S, P, b, shape === 'laser' ? 0.4 : 0.9, { ring: shape !== 'laser' }); if (shape === 'frost') S.vfx('frost', { position: S.base(tg.id, tg.pos).toArray(), color: '#' + P.color.getHexString(), scale: 0.6 }); S.flash(b, P.color, 18, 7, dur); }
          if (Math.random() < 0.7) S.add.emit(b.x, b.y, b.z, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, 0.3, 0.06, 0.01, P.hot, P.c1, 1, 0, { shape: SHAPE.streak, stretch: 0.04, grav: -6 });
          const f = Math.random();
          const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f;
          if (shape === 'frost') S.add.emit(x, y, z, (Math.random() - 0.5) * 0.4, -0.2, (Math.random() - 0.5) * 0.4, 0.6, 0.14, 0.04, P.hot, P.c1, 1, 0, { shape: glyph('❄'), spin: 3 });
          else if (shape === 'eldritch') { S.add.emit(x, y, z, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, 0.35, 0.09, 0.02, P.c2, P.c1, 1, 0, { shape: SHAPE.star, flicker: true }); if (Math.random() < 0.08) S.arc(a, b, P.c2, { jitter: 0.06, width: 0.03, life: 0.08, branches: 0 }); }
          else if (shape === 'laser') { if (Math.random() < 0.4) S.norm.emit(b.x, b.y, b.z, 0, 0.6, 0, 0.8, 0.05, 0.3, GREY, null, 0.4, 0, { shape: SHAPE.cloud }); }
          else if (shape !== 'harpoon') S.add.emit(x, y, z, 0, 0.3, 0, 0.4, 0.08, 0.01, P.hot, P.c1, 0.8, 0, { shape: SHAPE.glow });
        }
        return t < dur;
      }, () => S.remove(m));
    }
  },

  // ------------------------------------------------ corrente que salta entre alvos (contágio, ricochete)
  chain(S, fx, P) {
    const T = targetList(fx);
    if (!T.length) return;
    const pts = [S.chest(fx.caster, fx.from, fx.h), ...T.map(t => S.chest(t.id, t.pos, t.h))];
    const shape = fx.shape;
    for (let i = 0; i < T.length; i++) {
      const a = pts[i], b = pts[i + 1];
      S.after(0.12 + i * 0.16 - 0.1, () => {
        if (shape === 'ricochet') {
          S.vfx('tracer', { position: a.toArray(), target: b.toArray(), color: '#' + P.color.getHexString() });
          S.vfx('metal-sparks', { position: b.toArray() });
          if (i === 0) { S.vfx('muzzle', { position: a.toArray(), target: b.toArray() }); S.sound('sniper', a, 0.8); } else S.sound('metal-hit', b, 0.5);
          return;
        }
        let k = 0;
        S.task(() => {
          if (k++ % 3 === 0) {
            if (shape === 'virus') {
              const n = Math.round(a.distanceTo(b) * 8 * P.particles);
              for (let j = 0; j < n; j++) { const f = j / n; S.add.emit(a.x + (b.x - a.x) * f + (Math.random() - 0.5) * 0.15, a.y + (b.y - a.y) * f + Math.sin(f * 12 + k) * 0.12, a.z + (b.z - a.z) * f + (Math.random() - 0.5) * 0.15, 0, 0, 0, 0.12, 0.11, 0.08, P.c1, P.c1, 1, 0, { shape: Math.random() < 0.5 ? glyph('0') : glyph('1') }); }
            } else S.arc(a, b, P.c1, { jitter: 0.12, width: 0.07 * P.size });
          }
          return k < 12;
        });
        impact(S, P, b, 0.8, { shape: shape === 'virus' ? SHAPE.pixel : SHAPE.glow });
        if (shape === 'virus') S.burst(P, 24, { at: b, dir: 'sphere', speed: [0.5, 2], drag: 2, life: [0.4, 0.9], size: [0.06, 0.03], c0: P.c1, shape: SHAPE.pixel, flicker: true });
        S.sound(shape === 'virus' ? 'hack' : 'zap', b, 0.6);
        if (i === 0) S.flash(b, P.color, 25, 8, 0.4);
      });
    }
  },

  // ------------------------------------------------ do céu (chama sagrada, relâmpago, desfibrilador)
  strike(S, fx, P) {
    const T = targetList(fx);
    const spots = T.length ? T.map(t => ({ id: t.id, pos: t.pos, h: t.h })) : (fx.point ? [{ id: null, pos: fx.point, h: 1.7 }] : []);
    const shape = fx.shape;
    spots.forEach((sp, i) => {
      const base = S.base(sp.id, sp.pos);
      const delay = i * 0.12;
      if (shape === 'defib') {
        const src = S.chest(fx.caster, fx.from, fx.h);
        S.after(0.3 + delay, () => {
          const b = S.chest(sp.id, sp.pos, sp.h);
          for (let k = 0; k < 3; k++) S.after(k * 0.07, () => S.arc(src, b, P.c1, { jitter: 0.25, width: 0.05 }));
          S.burst(P, 30, { at: b, dir: 'sphere', speed: [1, 3], drag: 2, life: [0.3, 0.6], size: [0.06, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.star, flicker: true });
          S.burst(P, 6, { at: b.clone().setY(b.y + 0.5), dir: 'up', speed: [0.4, 0.8], life: [0.8, 1.2], size: [0.3, 0.3], c0: hdr(new THREE.Color(1, 0.3, 0.35), 2.5), alpha: [1, 0], shape: glyph('♥') });
          S.sound('zap', b, 0.8); S.after(0.25, () => S.sound('heartbeat', b, 0.7));
          S.flash(b, P.color, 20, 6, 0.25);
        });
        return;
      }
      S.sigil(shape === 'holy' ? 'holy' : 'arcane', base, hdr(P.color, 1.8), (shape === 'lightning' ? 1.4 : 0.9) * Math.max(P.size, P.area / 3), 1.4, { delay, spin: 1.5 });
      S.after(0.5 + delay - 0.05, () => {
        const top = base.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 14, (Math.random() - 0.5) * 2));
        if (shape === 'lightning') {
          const hit = base.clone().setY(base.y + 0.2);
          for (let k = 0; k < 4; k++) S.after(k * 0.06, () => S.arc(top, hit, P.c1, { jitter: 0.1, width: 0.12 * P.size, branches: 2, life: 0.12 }));
          S.burst(P, 50, { at: hit, dir: 'up', speed: [3, 7], grav: -9.8, life: [0.4, 0.9], size: [0.04, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.streak, stretch: 0.03 });
          S.ring(base, hdr(P.color, 3), 2.6 * Math.max(1, P.area / 2), 0.4);
          S.vfx('shockwave', { position: base.toArray(), color: '#' + P.color.getHexString() });
          S.flash(hit.clone().setY(hit.y + 2), P.color, 90, 20, 0.4);
          S.shake(base, 0.3, 0.45);
          S.sound('thunder', base, 1);
        } else {
          // pilar de luz descendo
          const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, 2), hdr(WHITE, 4), { scroll: -6, noise: 0.5 }));
          const r = 0.55 * P.size * Math.max(1, P.area / 3);
          const tp = base.clone().setY(base.y + 9);
          S.task(age => {
            const t = age / 0.9;
            const grow = Math.min(1, age / 0.12);
            m.position.copy(base); m.quaternion.identity();
            m.scale.set(r * (1 - t * 0.6), 9 * grow, r * (1 - t * 0.6));
            m.userData.mat.uniforms.uTime.value = age; m.userData.mat.uniforms.uFade.value = Math.min(1, age / 0.08) * (1 - t);
            return t < 1;
          }, () => S.remove(m));
          S.burst(P, 70, { at: base, dir: 'up', speed: [1, 3.5], drag: 0.6, life: [0.7, 1.3], size: [0.07, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.star, flicker: true, spread: r, spreadDisc: true });
          S.ring(base, hdr(P.color, 3), 2 * r + 0.8, 0.5);
          S.flash(tp.setY(base.y + 2), P.color, 35, 12, 0.6);
          S.sound('holy', base, 0.8);
        }
      });
    });
  },

  // ------------------------------------------------ bola de fogo / granada / molotov / kunai explosiva
  fireball(S, fx, P) {
    const pt = V(fx.point || fx.from);
    const src = S.chest(fx.caster, fx.from, fx.h);
    const shape = fx.shape;
    const d = dist(fx.from, fx.point || fx.from);
    const travel = Math.max(0.45, d / 15);
    const bounce = shape === 'grenade' || shape === 'kunai';
    const go = 0.3;
    if (shape === 'fire') { charge(S, P, src, 0.3, 40); S.sound('fireburst', src, 0.6); }
    else S.sound('swish', src, 0.6);
    const p = new THREE.Vector3(), vel = new THREE.Vector3(), prev = src.clone();
    const end = pt.clone().setY(pt.y + 0.15);
    const hArc = shape === 'fire' ? d * 0.12 + 0.5 : d * 0.22 + 0.8;
    let boom = false;
    S.task(age => {
      if (age < go) return true;
      let u = (age - go) / travel;
      if (u <= 1) {
        p.lerpVectors(src, end, u); p.y += Math.sin(u * Math.PI) * hArc;
      } else if (bounce && u < 1 + 0.25 / travel) {
        const b = (u - 1) * travel / 0.25;
        p.copy(end); p.y += Math.sin(b * Math.PI) * 0.35;
      } else if (!boom) {
        boom = true;
        explosion(S, P, pt, P.area, shape === 'grenade' ? 'grenade' : 'fire');
        if (shape === 'molotov') { S.burst(P, 60, { at: pt.clone().setY(pt.y + 0.1), dir: 'disc', speed: [1, P.area * 1.2], drag: 2.5, life: [0.6, 1.2], size: [0.5, 0.2], c0: P.hot, c1: P.c1, shape: SHAPE.flame }); S.sound('glass', pt, 0.7); }
        return false;
      }
      vel.copy(p).sub(prev).multiplyScalar(60); prev.copy(p);
      if (shape === 'grenade') { S.norm.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.16, 0.16, new THREE.Color(0.18, 0.2, 0.16), null, 1, 1, { shape: SHAPE.soft }); trail(S, P, 'smoke', p, vel, age); }
      else if (shape === 'molotov') { S.norm.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.2, 0.2, new THREE.Color(0.35, 0.5, 0.25), null, 1, 1, { shape: glyph('DROP'), rot: age * 12 }); trail(S, P, 'fire', p, vel, age); }
      else if (shape === 'kunai') { head(S, P, 'kunai', p, vel, age); S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.2, 0.08, 0.02, hdr(new THREE.Color(1, 0.6, 0.2), 4), null, 1, 0, { shape: SHAPE.star, flicker: true }); }
      else { S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.45 * P.size, 0.45 * P.size, P.warm, null, 1, 1, { shape: SHAPE.glow }); S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.16 * P.size, 0.16 * P.size, P.hot, null, 1, 1, { shape: SHAPE.glow }); trail(S, P, 'fire', p, vel, age); trail(S, P, 'fire', p, vel, age); }
      return true;
    });
  },

  // ------------------------------------------------ saraivada (chuva de flechas)
  volley(S, fx, P) {
    const pt = V(fx.point || fx.from);
    const src = S.chest(fx.caster, fx.from, fx.h);
    const R = rng(fx.seed);
    const n = Math.max(4, P.count);
    S.sound('swish', src, 0.8);
    for (let i = 0; i < n; i++) {
      const up = src.clone().add(new THREE.Vector3((R() - 0.5) * 1.5, 9 + R() * 2, (R() - 0.5) * 1.5)).lerp(pt, 0.35);
      const land = pt.clone().add(new THREE.Vector3((R() - 0.5) * 2 * P.area, 0, (R() - 0.5) * 2 * P.area));
      if (land.distanceTo(pt) > P.area) land.sub(pt).setLength(P.area * R()).add(pt);
      const t1 = 0.35 + R() * 0.15, t2 = 1.0 + R() * 0.2;
      const p = new THREE.Vector3(), vel = new THREE.Vector3();
      let hit = false;
      S.task(age => {
        if (age < t1) { const u = age / t1; p.lerpVectors(src, up, u); vel.copy(up).sub(src); }
        else if (age < t2) { const u = (age - t1) / (t2 - t1); p.lerpVectors(up, land, u * u); vel.copy(land).sub(up); }
        else if (!hit) {
          hit = true;
          S.burst(P, 6, { pool: 'norm', at: land, dir: 'up', speed: [0.5, 1.5], drag: 2, life: [0.5, 0.9], size: [0.2, 0.5], c0: new THREE.Color(0.5, 0.45, 0.38), alpha: [0.5, 0], shape: SHAPE.cloud });
          S.norm.emit(land.x, land.y + 0.25, land.z, 0, 0, 0, 2.5, 0.05, 0.05, new THREE.Color(0.35, 0.25, 0.15), null, 1, 1, { shape: SHAPE.streak, stretch: 0.0001 });
          if (i % 3 === 0) S.sound('wood-hit', land, 0.3);
          return false;
        }
        S.add.emit(p.x, p.y, p.z, vel.x, vel.y, vel.z, 0.04, 0.05, 0.05, P.c1, null, 1, 1, { shape: SHAPE.streak, stretch: 0.03 });
        return true;
      });
    }
    S.after(1.0, () => S.ring(pt, hdr(P.color, 1.5), P.area, 0.4, { thin: true }));
  },

  // ------------------------------------------------ cone (mãos flamejantes, cone de frio, escopeta, lanterna)
  cone(S, fx, P) {
    const src = S.chest(fx.caster, fx.from, fx.h);
    const dir = fx.dir ? new THREE.Vector3(fx.dir[0], 0, fx.dir[1]).normalize() : new THREE.Vector3(1, 0, 0);
    const L = P.area, shape = fx.shape;
    const dur = P.duration ?? (shape === 'shotgun' ? 0.1 : 0.6);
    const half = Math.atan(0.5);
    const spreadK = Math.tan(half) * 0.95;
    if (shape === 'shotgun') {
      S.vfx('muzzle', { position: src.toArray(), target: src.clone().addScaledVector(dir, 2).toArray() });
      S.sound('shotgun', src, 1);
      const R = rng(fx.seed);
      for (let i = 0; i < 14; i++) {
        const d = dir.clone().add(new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar((R() - 0.5) * 2 * spreadK)).setY((R() - 0.5) * 0.15).normalize();
        const end = src.clone().addScaledVector(d, L * (0.6 + R() * 0.4));
        S.vfx('tracer', { position: src.toArray(), target: end.toArray(), color: '#' + P.color.getHexString(), speed: 120 });
        if (i % 3 === 0) S.after(L / 120, () => S.vfx('bullet-impact', { position: end.toArray() }));
      }
      S.burst(P, 20, { pool: 'norm', at: src, dir: 'cone', axis: dir, cone: 0.4, speed: [1, 3], drag: 2, life: [0.6, 1.2], size: [0.2, 0.8], c0: GREY, alpha: [0.5, 0], shape: SHAPE.cloud });
      S.shake(src, 0.12, 0.2);
      return;
    }
    if (shape === 'light') {
      const m = S.mesh(S.geo.cone, S._basic(hdr(P.color, 1.2), { opacity: 0.5 }));
      m.position.copy(src);
      m.lookAt(src.clone().add(dir));
      S.task(age => { const t = age / 0.7; m.scale.set(L * spreadK, L * spreadK, L); m.userData.mat.opacity = 0.35 * (t < 0.15 ? t / 0.15 : (1 - t)) * (0.7 + 0.3 * Math.sin(age * 60)); return t < 1; }, () => S.remove(m));
      S.flash(src.clone().addScaledVector(dir, 1.5), P.color, 40, L * 1.5, 0.5);
      S.sound('click', src, 0.5);
      return;
    }
    S.sound(shape === 'frost' ? 'ice' : 'fireburst', src, 0.9);
    const speed = L / 0.45;
    const sd = new THREE.Vector3(-dir.z, 0, dir.x);
    const v = new THREE.Vector3();
    S.task((age, dt) => {
      const per = Math.round(220 * dt * P.particles * S.quality * Math.max(1, L / 6));
      for (let i = 0; i < per; i++) {
        v.copy(dir).addScaledVector(sd, (Math.random() - 0.5) * 2 * spreadK).setY((Math.random() - 0.5) * spreadK * 0.8).normalize();
        const s = speed * (0.7 + Math.random() * 0.4);
        if (shape === 'frost') {
          if (Math.random() < 0.5) S.norm.emit(src.x, src.y, src.z, v.x * s, v.y * s, v.z * s, 0.5, 0.2 * P.size, 1.3 * P.size, WHITE, P.color, 0.4, 0, { shape: SHAPE.cloud, drag: 1.2 });
          else S.add.emit(src.x, src.y, src.z, v.x * s, v.y * s, v.z * s, 0.5, 0.1, 0.18, P.hot, P.c1, 1, 0, { shape: Math.random() < 0.3 ? glyph('❄') : SHAPE.streak, stretch: 0.03, spin: 6, drag: 1.2 });
        } else {
          if (Math.random() < 0.55) S.add.emit(src.x, src.y, src.z, v.x * s, v.y * s, v.z * s, 0.5, 0.2 * P.size, 1.0 * P.size, P.warm, hdr(P.color, 0.5), 0.75, 0, { shape: SHAPE.cloud, drag: 1.4, grav: 1 });
          else S.add.emit(src.x, src.y, src.z, v.x * s, v.y * s, v.z * s, 0.45, 0.35 * P.size, 0.7 * P.size, P.warm, hdr(P.color, 0.8), 0.8, 0, { shape: SHAPE.flame, drag: 1.4, grav: 1.5, rot: 0 });
          if (Math.random() < 0.3) S.add.emit(src.x, src.y, src.z, v.x * s, v.y * s, v.z * s, 0.7, 0.05, 0.02, P.hot, P.c1, 1, 0, { shape: SHAPE.streak, stretch: 0.03, grav: -2 });
        }
      }
      return age < dur;
    });
    S.flash(src.clone().addScaledVector(dir, L * 0.4), P.color, 40, L * 1.4, dur + 0.3);
  },

  // ------------------------------------------------ linha (relâmpago, corte do vento, onda de ki)
  line(S, fx, P) {
    const src = S.chest(fx.caster, fx.from, fx.h);
    const dir = fx.dir ? new THREE.Vector3(fx.dir[0], 0, fx.dir[1]).normalize() : new THREE.Vector3(1, 0, 0);
    const L = P.area;
    const end = src.clone().addScaledVector(dir, L);
    const shape = fx.shape;
    if (shape === 'lightning') {
      charge(S, P, src, 0.18, 20);
      for (let k = 0; k < 5; k++) S.after(0.18 + k * 0.06, () => S.arc(src, end, P.c1, { jitter: 0.05, width: 0.11 * P.size, branches: 3, life: 0.12 }));
      S.after(0.2, () => { S.flash(src.clone().lerp(end, 0.5), P.color, 70, L, 0.4); S.sound('thunder', src, 0.8); S.shake(src, 0.2, 0.35); impact(S, P, end, 1); });
      return;
    }
    if (shape === 'wind') {
      S.sound('swishheavy', src, 1);
      const sd = new THREE.Vector3(-dir.z, 0, dir.x);
      const p = new THREE.Vector3();
      S.task(age => {
        const u = Math.min(1, age / (L / 25));
        p.copy(src).addScaledVector(dir, L * u);
        for (let j = -6; j <= 6; j++) {
          const f = j / 6;
          const x = p.x + sd.x * f * 1.1 - dir.x * f * f * 0.6, z = p.z + sd.z * f * 1.1 - dir.z * f * f * 0.6;
          S.add.emit(x, p.y + f * 0.15, z, dir.x * 6, 0, dir.z * 6, 0.18, 0.05, 0.02, hdr(P.color, 2.5), P.c1, 1, 0, { shape: SHAPE.streak, stretch: 0.03 });
        }
        S.norm.emit(p.x, src.y - 1.0, p.z, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), 0.9, 0.3, 1, new THREE.Color(0.6, 0.57, 0.5), null, 0.35, 0, { shape: SHAPE.cloud });
        if (Math.random() < 0.6) S.add.emit(p.x, p.y, p.z, dir.x * 3 + (Math.random() - 0.5), Math.random(), dir.z * 3 + (Math.random() - 0.5), 1, 0.12, 0.08, hdr(new THREE.Color(1, 0.75, 0.85), 1.5), null, 1, 0, { shape: SHAPE.petal, spin: 6, sway: 1.5 });
        return u < 1;
      });
      return;
    }
    // onda de ki / feixe grosso
    charge(S, P, src, 0.45, 60);
    S.sound('beamhum', src, 1);
    const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, 1.1), hdr(WHITE.clone().lerp(P.color, 0.4), 1.7), { scroll: 14, noise: 0.5 }));
    m.visible = false;
    const dur = P.duration ?? 1;
    const p = new THREE.Vector3();
    S.task(age => {
      const t = age - 0.45;
      if (t < 0) return true;
      m.visible = true;
      const reach = Math.min(1, t / 0.25);
      p.lerpVectors(src, end, reach);
      S.setBeam(m, src, p, 0.26 * P.size * (1 + 0.1 * Math.sin(age * 50)));
      m.userData.mat.uniforms.uTime.value = age;
      m.userData.mat.uniforms.uFade.value = 1 - Math.max(0, (t - (dur - 0.3)) / 0.3);
      S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.05, 0.8 * P.size, 0.8 * P.size, P.c1, null, 0.8, 0.8, { shape: SHAPE.glow });
      S.add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, 0.35, 0.08, 0.02, P.hot, P.c1, 1, 0, { shape: SHAPE.streak, stretch: 0.04 });
      return t < dur;
    }, () => S.remove(m));
    S.after(0.5, () => { S.flash(src, P.color, 50, 10, dur); S.shake(src, 0.18, dur); });
  },

  // ------------------------------------------------ onda ao redor (rugido, trovão, tentáculos, giro, PEM, sino…)
  nova(S, fx, P) {
    const thrown = fx.P?.thrown && fx.point;
    const center = thrown ? V(fx.point) : S.base(fx.caster, fx.from);
    const R = P.area, shape = fx.shape;
    const run = () => {
      const mid = center.clone().setY(center.y + 1);
      switch (shape) {
        case 'roar': case 'quake': {
          S.ring(center, hdr(P.color, 3), R, 0.5); S.ring(center, hdr(P.color, 2), R * 0.75, 0.6, { delay: 0.1 }); S.ring(center, hdr(P.color, 1.5), R * 0.5, 0.6, { delay: 0.2 });
          S.burst(P, 50, { at: mid, dir: 'disc', speed: [R * 1.5, R * 2.5], drag: 2.5, life: [0.3, 0.6], size: [0.06, 0.03], c0: P.hot, c1: P.c1, shape: SHAPE.streak, stretch: 0.06 });
          S.burst(P, 40, { pool: 'norm', at: center.clone().setY(center.y + 0.15), dir: 'disc', speed: [2, R * 1.4], drag: 2.2, grav: 0.3, life: [0.8, 1.4], size: [0.5, 1.6], c0: new THREE.Color(0.55, 0.5, 0.42), alpha: [0.55, 0], shape: SHAPE.cloud });
          S.burst(P, shape === 'quake' ? 60 : 24, { pool: 'norm', at: center, dir: 'up', speed: [3, 7], grav: -9.8, life: [0.8, 1.4], size: [0.12, 0.1], c0: new THREE.Color(0.32, 0.28, 0.24), alpha: [1, 1], shape: SHAPE.soft, spread: R * 0.8, spreadDisc: true });
          S.shake(center, shape === 'quake' ? 0.6 : 0.35, 0.7, 35);
          S.sound(shape === 'quake' ? 'slam' : 'roar', center, 1);
          if (shape === 'quake') S.vfx('shockwave', { position: center.toArray(), color: '#' + P.color.getHexString(), scale: R / 2.5 });
          break;
        }
        case 'tentacles': {
          S.ring(center, hdr(P.color, 2), R, 0.6);
          for (let i = 0; i < Math.round(9 * P.particles); i++) {
            const a = i / 9 * Math.PI * 2, r = R * (0.5 + Math.random() * 0.45);
            const bx = center.x + Math.cos(a) * r, bz = center.z + Math.sin(a) * r;
            for (let k = 0; k < 14; k++) S.add.emit(bx, center.y, bz, -Math.cos(a) * 0.6, 1.5 + k * 0.15, -Math.sin(a) * 0.6, 0.9, 0.26 - k * 0.012, 0.05, hdr(P.color, 2), DARK, 1, 0, { shape: SHAPE.soft, sway: 3, drag: 0.5 });
          }
          S.burst(P, 40, { pool: 'norm', at: center.clone().setY(center.y + 0.3), dir: 'up', speed: [0.3, 1], life: [1.2, 2], size: [0.8, 2], c0: DARK, c1: new THREE.Color(0.1, 0.05, 0.14), alpha: [0.7, 0], shape: SHAPE.cloud, spread: R * 0.7, spreadDisc: true });
          S.vfx('necrotic', { position: center.toArray(), color: '#' + P.color.getHexString(), scale: R / 2 });
          S.sound('whisper', center, 0.8);
          break;
        }
        case 'spin': {
          for (let k = 0; k < 4; k++) {
            const a = k / 4 * Math.PI * 2;
            S.after(k * 0.06, () => S.vfx('slash-arc', { position: mid.toArray(), target: [mid.x + Math.cos(a), mid.y, mid.z + Math.sin(a)], color: '#' + P.color.getHexString(), scale: R / 1.6 }));
          }
          S.burst(P, 40, { at: mid, dir: 'disc', speed: [3, 6], drag: 3, life: [0.25, 0.5], size: [0.04, 0.02], c0: P.hot, shape: SHAPE.streak, stretch: 0.05 });
          S.ring(center, hdr(P.color, 2), R, 0.35, { thin: true });
          S.sound('swishheavy', center, 1);
          break;
        }
        case 'emp': {
          S.ring(center, hdr(P.color, 3), R, 0.5); S.ring(center, hdr(P.color, 2), R, 0.7, { delay: 0.15, thin: true });
          S.sigil('tech', center, hdr(P.color, 2), R * 0.6, 1.2, { spin: 3 });
          S.burst(P, 60, { at: mid, dir: 'disc', speed: [R, R * 2], drag: 2, life: [0.4, 0.8], size: [0.08, 0.05], c0: P.c1, shape: SHAPE.pixel, flicker: true });
          for (let k = 0; k < 5; k++) S.after(k * 0.07, () => { const a = Math.random() * 6.28, r = Math.random() * R; S.arc(mid, center.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.3, Math.sin(a) * r)), P.c1, { width: 0.05 }); });
          S.flash(mid, P.color, 50, R * 2.5, 0.35);
          S.sound('emp', center, 1);
          break;
        }
        case 'bell': case 'command': case 'mantra': {
          for (let k = 0; k < 3; k++) S.ring(center, hdr(P.color, 2.2), R, 0.9, { delay: k * 0.3, thin: true });
          S.sigil(shape === 'bell' ? 'holy' : shape === 'mantra' ? 'seal' : 'target', center, hdr(P.color, 1.6), R * 0.5, 1.6, { spin: 0.6 });
          S.burst(P, 40, { at: mid, dir: 'up', speed: [0.5, 1.4], life: [1, 1.6], size: [0.18, 0.08], c0: P.c1, shape: shape === 'mantra' ? glyph('✦') : shape === 'bell' ? SHAPE.star : glyph('✶'), spread: R * 0.7, spreadDisc: true, flicker: true });
          S.sound(shape === 'bell' ? 'bigbell' : shape === 'mantra' ? 'chant' : 'hit', center, 1);
          break;
        }
        default: { // trovão / sagrado / genérico
          S.ring(center, hdr(P.color, 3), R, 0.4); S.ring(center, hdr(P.color, 2), R * 0.8, 0.5, { delay: 0.08 });
          const sh = S.mesh(S.geo.sphere, S.shieldMaterial(hdr(P.color, 1.4), 0));
          sh.position.copy(mid);
          S.task(age => { const t = age / 0.45; sh.scale.setScalar(Math.max(0.05, R * t)); sh.userData.mat.uniforms.uFade.value = 1 - t; return t < 1; }, () => S.remove(sh));
          S.burst(P, 50, { at: mid, dir: 'disc', speed: [R * 1.2, R * 2], drag: 2.5, life: [0.3, 0.6], size: [0.06, 0.02], c0: P.hot, c1: P.c1, shape: shape === 'holy' ? SHAPE.star : SHAPE.streak, stretch: 0.05 });
          S.burst(P, 26, { pool: 'norm', at: center.clone().setY(center.y + 0.1), dir: 'disc', speed: [2, R], drag: 2.5, life: [0.6, 1], size: [0.4, 1.2], c0: new THREE.Color(0.6, 0.58, 0.55), alpha: [0.4, 0], shape: SHAPE.cloud });
          S.flash(mid, P.color, 35, R * 2.5, 0.35);
          S.shake(center, 0.2, 0.35);
          S.sound(shape === 'holy' ? 'holy' : 'thunder', center, shape === 'holy' ? 0.8 : 0.7);
        }
      }
    };
    if (thrown) {
      const src = S.chest(fx.caster, fx.from, fx.h);
      const end = center.clone().setY(center.y + 0.15);
      const travel = Math.max(0.45, dist(fx.from, fx.point) / 15);
      const p = new THREE.Vector3();
      S.task(age => {
        if (age < 0.3) return true;
        const u = (age - 0.3) / travel;
        if (u >= 1) { run(); return false; }
        p.lerpVectors(src, end, u); p.y += Math.sin(u * Math.PI) * 1.2;
        S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, 0.18, 0.18, P.c1, null, 1, 1, { shape: SHAPE.glow });
        S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.25, 0.05, 0.02, P.c1, null, 1, 0, { shape: SHAPE.pixel, flicker: true });
        return true;
      });
    } else if (shape === 'roar' || shape === 'quake') {
      charge(S, P, S.chest(fx.caster, fx.from, fx.h), 0.35, 40);
      S.after(0.35, run);
    } else run();
  },

  // ------------------------------------------------ cura
  heal(S, fx, P) {
    const T = targetList(fx);
    const shape = fx.shape;
    const gl = shape === 'notes' ? glyph('♪') : shape === 'nature' || shape === 'wind' ? glyph('LEAF') : shape === 'nanites' ? SHAPE.pixel : glyph('✚');
    const src = S.chest(fx.caster, fx.from, fx.h);
    S.sound(shape === 'notes' ? 'notes' : shape === 'nanites' ? 'hack' : 'heal', src, 0.7);
    (T.length ? T : [{ id: fx.caster, pos: fx.from, h: fx.h }]).forEach((t, i) => {
      const b = S.base(t.id, t.pos);
      const h = S.height(t.id, t.h || 1.7);
      if (t.id !== fx.caster) {
        // filete de luz do curandeiro até o alvo
        const e = S.chest(t.id, t.pos, t.h);
        const n = Math.round(src.distanceTo(e) * 6 * P.particles);
        for (let k = 0; k < n; k++) { const f = k / n; S.add.emit(src.x + (e.x - src.x) * f, src.y + (e.y - src.y) * f + Math.sin(f * Math.PI) * 0.4, src.z + (e.z - src.z) * f, 0, 0.2, 0, 0.2 + f * 0.25, 0.1, 0.03, P.hot, P.c1, 1, 0, { shape: shape === 'nanites' ? SHAPE.pixel : SHAPE.glow }); }
      }
      S.after(0.35 + i * 0.05, () => {
        const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, 1.2), hdr(WHITE, 2.5), { scroll: -3, noise: 0.8 }));
        S.task(age => { const k = age / 1.1; m.position.copy(S.base(t.id, t.pos)); m.quaternion.identity(); m.scale.set(0.45 * P.size, h * 1.5 * Math.min(1, age / 0.2), 0.45 * P.size); m.userData.mat.uniforms.uTime.value = age; m.userData.mat.uniforms.uFade.value = Math.min(1, age / 0.15) * (1 - k); return k < 1; }, () => S.remove(m));
        S.burst(P, 50, { at: b, dir: 'up', speed: [0.6, 1.6], drag: 0.4, life: [0.8, 1.4], size: [0.07, 0.03], c0: P.hot, c1: P.c1, shape: SHAPE.star, flicker: true, spread: 0.5, spreadDisc: true });
        S.burst(P, 12, { at: b.clone().setY(b.y + 0.4), dir: 'up', speed: [0.4, 0.9], life: [0.9, 1.4], size: [0.24, 0.16], c0: P.c1, alpha: [1, 0], shape: gl, spread: 0.45, spreadDisc: true, sway: 1 });
        S.ring(b, hdr(P.color, 2.5), 1.3, 0.7);
        S.ring(b, hdr(P.color, 2), 0.9, 0.7, { delay: 0.2 });
      });
    });
    if (T[0]) S.flash(S.chest(T[0].id, T[0].pos, T[0].h), P.color, 12, 6, 1);
  },

  // ------------------------------------------------ reforço / bênção
  buff(S, fx, P) {
    const T = targetList(fx);
    const list = T.length ? T : [{ id: fx.caster, pos: fx.from, h: fx.h }];
    const shape = fx.shape;
    const kind = { notes: 'music', seal: 'seal', focus: 'tech', overclock: 'tech', surge: 'holy', arcane: 'arcane', evasion: 'arcane' }[shape] || 'arcane';
    S.sound(shape === 'notes' ? 'notes' : shape === 'overclock' ? 'hack' : shape === 'surge' ? 'whoosh' : 'magic', S.chest(fx.caster, fx.from, fx.h), 0.7);
    list.forEach(t => {
      const b = S.base(t.id, t.pos);
      S.sigil(kind, b, hdr(P.color, 1.8), 0.9 * P.size, 1.3, { spin: 2 });
      const sh = S.mesh(S.geo.lathe, S.shellMaterial(hdr(P.color, 1.8), hdr(P.color2, 3), { speed: 3, strength: 0.9 }));
      const h = S.height(t.id, t.h || 1.7);
      S.task(age => { const k = age / 0.9; sh.position.copy(S.base(t.id, t.pos)); sh.scale.set(0.8 * P.size, h * 1.1, 0.8 * P.size); sh.userData.mat.uniforms.uTime.value = age; sh.userData.mat.uniforms.uFade.value = Math.sin(Math.min(1, k) * Math.PI); return k < 1; }, () => S.remove(sh));
      if (shape === 'overclock') S.burst(P, 50, { at: b.clone().setY(b.y + h * 0.5), dir: 'sphere', speed: [0.5, 2], drag: 2, life: [0.4, 0.9], size: [0.07, 0.04], c0: Math.random() < 0.5 ? P.c1 : P.c2, shape: SHAPE.pixel, flicker: true, spread: 0.5 });
      else if (shape === 'surge') S.burst(P, 60, { at: b, dir: 'up', speed: [3, 7], life: [0.3, 0.6], size: [0.05, 0.03], c0: P.hot, c1: P.c1, shape: SHAPE.streak, stretch: 0.05, spread: 0.4, spreadDisc: true });
      else S.burst(P, 40, { at: b, dir: 'up', speed: [0.8, 2], life: [0.7, 1.2], size: [0.16, 0.06], c0: P.c1, shape: shape === 'notes' ? glyph('♫') : SHAPE.star, flicker: true, spread: 0.5, spreadDisc: true });
    });
  },

  // ------------------------------------------------ escudo (aparece; o persistente fica no token)
  shield(S, fx, P) {
    const T = targetList(fx);
    const list = T.length ? T : [{ id: fx.caster, pos: fx.from, h: fx.h }];
    S.sound('magic', S.chest(fx.caster, fx.from, fx.h), 0.6);
    list.forEach(t => {
      const h = S.height(t.id, t.h || 1.7);
      const m = S.mesh(S.geo.sphere, S.shieldMaterial(hdr(P.color, 1.6), fx.shape === 'tech' ? 1 : 0.4));
      S.task(age => {
        const k = age / 0.8;
        const s = (age < 0.25 ? (age / 0.25) * 1.15 : 1.15 - 0.15 * Math.min(1, (age - 0.25) / 0.2)) * h * 0.62 * P.size;
        m.position.copy(S.base(t.id, t.pos)).y += h * 0.5;
        m.scale.setScalar(Math.max(0.01, s));
        m.userData.mat.uniforms.uTime.value = age; m.userData.mat.uniforms.uFade.value = 1.4 * (1 - k);
        return k < 1;
      }, () => S.remove(m));
      const b = S.base(t.id, t.pos);
      S.ring(b, hdr(P.color, 2.5), 1.4 * P.size, 0.5);
      const kind = fx.shape === 'seal' ? 'seal' : fx.shape === 'occult' ? 'occult' : fx.shape === 'tech' ? 'tech' : 'arcane';
      S.sigil(kind, b, hdr(P.color, 1.6), 0.8 * P.size, 1.2, { spin: 1.5 });
      S.burst(P, 30, { at: b.clone().setY(b.y + h * 0.5), dir: 'sphere', speed: [0.1, 0.4], life: [0.6, 1], size: [0.06, 0.02], c0: P.hot, c1: P.c1, shape: fx.shape === 'tech' ? glyph('HEXCELL') : SHAPE.star, spread: h * 0.6, shell: true, flicker: true });
    });
  },

  // ------------------------------------------------ explosão de aura (fúria de ki, espírito de luta, guardiões…)
  aura(S, fx, P) {
    const b = S.base(fx.caster, fx.from);
    const h = S.height(fx.caster, fx.h || 1.7);
    const shape = fx.shape;
    const mid = b.clone().setY(b.y + h * 0.5);
    charge(S, P, mid, 0.3, 40);
    S.after(0.3, () => {
      S.ring(b, hdr(P.color, 3), 2.5 * P.size, 0.5);
      S.ring(b, hdr(P.color2, 2), 1.6 * P.size, 0.6, { delay: 0.1 });
      S.burst(P, 60, { at: b, dir: 'up', speed: [2, 5], drag: 1, life: [0.4, 0.9], size: [0.3, 0.05], c0: P.hot, c1: P.c1, shape: SHAPE.flame, spread: 0.4, spreadDisc: true });
      if (shape === 'bushido') S.burst(P, 40, { at: mid, dir: 'sphere', speed: [1, 3], drag: 1.5, life: [1.5, 2.5], size: [0.12, 0.1], c0: hdr(new THREE.Color(1, 0.72, 0.82), 1.6), alpha: [1, 0], shape: SHAPE.petal, spin: 8, sway: 1.5 });
      if (shape === 'spirits') S.burst(P, 30, { at: mid, dir: 'disc', speed: [2, 4], drag: 2, life: [0.8, 1.2], size: [0.25, 0.1], c0: P.hot, c1: P.c1, shape: SHAPE.star, flicker: true });
      if (shape === 'adrenaline') { S.sound('heartbeat', mid, 1); S.after(0.5, () => S.sound('heartbeat', mid, 1)); }
      S.burst(P, 20, { pool: 'norm', at: b.clone().setY(b.y + 0.1), dir: 'disc', speed: [2, 4], drag: 2.5, life: [0.6, 1], size: [0.4, 1.2], c0: new THREE.Color(0.55, 0.52, 0.48), alpha: [0.45, 0], shape: SHAPE.cloud });
      S.flash(mid, P.color, 30, 9, 0.6);
      S.shake(b, 0.15, 0.4);
      S.sound(shape === 'spirits' || shape === 'holy' ? 'holy' : shape === 'ki' || shape === 'sohei' ? 'growl' : 'fireburst', mid, 0.8);
    });
  },

  // ------------------------------------------------ FÚRIA do bárbaro: inspira, grita, onda de choque, câmera treme
  rage(S, fx, P) {
    const b = S.base(fx.caster, fx.from);
    const h = S.height(fx.caster, fx.h || 1.7);
    const chest = b.clone().setY(b.y + h * 0.62);
    const head = b.clone().setY(b.y + h * 0.9);
    // inspiração: o ar e as brasas são puxados para o peito
    const v = new THREE.Vector3();
    for (let i = 0; i < Math.round(90 * P.particles * S.quality); i++) {
      v.set(Math.random() - 0.5, Math.random() * 0.8 - 0.2, Math.random() - 0.5).normalize();
      const r = 1.6 + Math.random() * 1.4, life = 0.45 + Math.random() * 0.15;
      S.add.emit(chest.x + v.x * r, chest.y + v.y * r, chest.z + v.z * r, -v.x * r / life, -v.y * r / life, -v.z * r / life, life, 0.05, 0.12, P.c1, P.hot, 0.2, 1, { shape: SHAPE.streak, stretch: 0.03 });
    }
    S.sound('breath', head, 0.9);
    const sh = S.mesh(S.geo.lathe, S.shellMaterial(hdr(P.color, 1.4), hdr(P.color2, 1.8), { speed: 3.2, strength: 1, wobble: 0.14 }));
    S.task(age => {
      const k = Math.min(1, age / 0.6);
      sh.position.copy(S.base(fx.caster, fx.from));
      const s = age < 0.6 ? 0.5 + 0.3 * k : 0.8 + 0.6 * Math.max(0, 1 - (age - 0.6) / 0.5);
      sh.scale.set(s * P.size, h * (1 + (age > 0.6 ? 0.3 * Math.max(0, 1 - (age - 0.6) / 0.6) : 0)), s * P.size);
      sh.userData.mat.uniforms.uTime.value = age;
      sh.userData.mat.uniforms.uFade.value = age < 0.6 ? k : Math.max(0, 1 - (age - 0.9) / 0.5);
      return age < 1.4;
    }, () => S.remove(sh));
    // GRITO
    S.after(0.6, () => {
      S.sound('roar', head, 1);
      S.ring(b, hdr(P.color, 4), 4.5 * P.size, 0.45);
      S.ring(b, hdr(P.color2, 3), 3 * P.size, 0.55, { delay: 0.08 });
      S.ring(b, hdr(P.color, 2), 6 * P.size, 0.8, { delay: 0.15, thin: true });
      // ondas de choque a partir da boca + linhas de velocidade
      S.burst(P, 70, { at: chest, dir: 'disc', speed: [10, 16], drag: 3.5, life: [0.25, 0.5], size: [0.05, 0.03], c0: P.hot, c1: P.c1, shape: SHAPE.streak, stretch: 0.07, lift: 0.4 });
      S.burst(P, 70, { at: b, dir: 'up', speed: [3, 7], drag: 1.2, life: [0.4, 0.9], size: [0.32, 0.06], c0: hdr(P.color2, 2), c1: hdr(P.color, 1.4), alpha: [0.7, 0], shape: SHAPE.flame, spread: 0.55, spreadDisc: true });
      // poeira e pedras levitando (estilo anime)
      S.burst(P, 40, { pool: 'norm', at: b.clone().setY(b.y + 0.15), dir: 'disc', speed: [3, 6], drag: 2.4, grav: 0.4, life: [0.8, 1.4], size: [0.5, 1.8], c0: new THREE.Color(0.58, 0.52, 0.44), alpha: [0.6, 0], shape: SHAPE.cloud });
      S.burst(P, 26, { pool: 'norm', at: b, dir: 'up', speed: [2, 5], grav: -7, life: [0.9, 1.5], size: [0.1, 0.09], c0: new THREE.Color(0.3, 0.26, 0.22), alpha: [1, 1], shape: SHAPE.soft, spread: 1.4, spreadDisc: true });
      // vapor saindo da boca/nariz
      S.burst(P, 14, { pool: 'norm', at: head, dir: 'up', speed: [0.4, 1.2], drag: 1.2, grav: 0.4, life: [0.8, 1.3], size: [0.12, 0.6], c0: new THREE.Color(0.95, 0.95, 0.95), alpha: [0.5, 0], shape: SHAPE.cloud });
      S.flash(chest, P.color, 60, 14, 0.7);
      S.shake(b, 0.55, 0.9, 30);
      S.vfx('shockwave', { position: b.toArray(), color: '#' + P.color.getHexString(), scale: 0.9 * P.size });
      // quadro de impacto avermelhado só para quem está perto (a câmera)
      const tgt = S.app.cameras?.target;
      if (tgt && Math.hypot(tgt.x - b.x, tgt.z - b.z) < 18) S.app.impactFrame?.(0.55, 140, [1, 0.25, 0.15]);
    });
  },

  // ------------------------------------------------ invocação
  summon(S, fx, P) {
    const pts = (fx.points && fx.points.length ? fx.points : [fx.point || fx.from]).map(V);
    const shape = fx.shape;
    const kind = { nature: 'nature', tech: 'tech', seal: 'seal', shadow: 'occult', occult: 'occult' }[shape] || 'arcane';
    S.sound(shape === 'tech' ? 'hack' : 'summon', pts[0], 0.9);
    pts.forEach((p, i) => {
      const d = i * 0.12;
      S.sigil(kind, p, hdr(P.color, 2), 0.9 * P.size, 1.8, { delay: d, spin: 2.5 });
      S.after(d, () => {
        const mid = p.clone().setY(p.y + 0.9);
        const v = new THREE.Vector3();
        for (let k = 0; k < Math.round(50 * P.particles * S.quality); k++) {
          v.set(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5).normalize();
          const r = 1.5, life = 0.8;
          S.add.emit(mid.x + v.x * r, mid.y + v.y * r, mid.z + v.z * r, -v.x * r / life, -v.y * r / life, -v.z * r / life, life, 0.05, 0.1, P.c1, P.hot, 0.2, 1, { shape: shape === 'shadow' ? SHAPE.soft : SHAPE.star });
        }
      });
      S.after(0.85 + d, () => {
        const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, 1.6), hdr(WHITE, 3), { scroll: -8, noise: 0.6 }));
        S.task(age => { const k = age / 0.7; m.position.copy(p); m.quaternion.identity(); m.scale.set(0.6 * P.size * (1 - k * 0.5), 5 * Math.min(1, age / 0.1), 0.6 * P.size * (1 - k * 0.5)); m.userData.mat.uniforms.uTime.value = age; m.userData.mat.uniforms.uFade.value = 1 - k; return k < 1; }, () => S.remove(m));
        S.burst(P, 40, { at: p.clone().setY(p.y + 0.5), dir: 'sphere', speed: [1, 3], drag: 2, life: [0.4, 0.8], size: [0.12, 0.03], c0: P.hot, c1: P.c1, shape: SHAPE.star });
        if (shape === 'shadow') S.burst(P, 20, { pool: 'norm', at: p.clone().setY(p.y + 0.6), dir: 'sphere', speed: [0.5, 1.5], drag: 2, life: [0.8, 1.2], size: [0.4, 1.2], c0: DARK, alpha: [0.7, 0], shape: SHAPE.cloud });
        if (i === 0) S.flash(p.clone().setY(p.y + 1.2), P.color, 30, 9, 0.5);
      });
    });
  },

  // ------------------------------------------------ teleporte (passo nebuloso, shunshin, arpéu, camuflagem)
  teleport(S, fx, P) {
    const a = V(fx.from);
    const b = fx.dest ? V(fx.dest) : a.clone();
    const shape = fx.shape;
    const h = fx.h || 1.7;
    const puff = (at, out) => {
      const mid = at.clone().setY(at.y + h * 0.5);
      if (shape === 'leaves' || shape === 'wind') {
        S.burst(P, 40, { at: mid, dir: 'sphere', speed: [1.5, 3.5], drag: 2, life: [0.8, 1.4], size: [0.16, 0.12], c0: shape === 'wind' ? hdr(P.color, 1.3) : hdr(P.color, 1.4), alpha: [1, 0], shape: shape === 'wind' ? SHAPE.streak : glyph('LEAF'), spin: 10, sway: 2, stretch: shape === 'wind' ? 0.04 : 0 });
        S.burst(P, 16, { pool: 'norm', at: mid, dir: 'sphere', speed: [0.5, 1.5], drag: 2, life: [0.6, 1], size: [0.4, 1.2], c0: new THREE.Color(0.85, 0.85, 0.82), alpha: [0.5, 0], shape: SHAPE.cloud });
      } else if (shape === 'glitch') {
        S.burst(P, 60, { at: mid, dir: 'sphere', speed: [0.2, 1.2], drag: 2, life: [0.3, 0.8], size: [0.08, 0.04], c0: P.c1, shape: SHAPE.pixel, flicker: true, box: [0.6, h, 0.6] });
      } else if (shape === 'shadow') {
        S.burst(P, 30, { pool: 'norm', at: mid, dir: 'sphere', speed: [0.4, 1.4], drag: 2, life: [0.8, 1.4], size: [0.5, 1.4], c0: DARK, alpha: [0.75, 0], shape: SHAPE.cloud });
        S.burst(P, 20, { at: mid, dir: 'sphere', speed: [1, 2.5], drag: 2, life: [0.5, 0.9], size: [0.06, 0.03], c0: hdr(new THREE.Color(0.6, 0.4, 1), 2), shape: SHAPE.star });
      } else {
        S.burst(P, 40, { pool: 'norm', at: mid, dir: 'sphere', speed: [0.6, 2], drag: 2, life: [0.8, 1.3], size: [0.4, 1.3], c0: hdr(P.color, 0.9), alpha: [0.55, 0], shape: SHAPE.cloud });
        S.burst(P, 40, { at: mid, dir: out ? 'sphere' : 'sphere', speed: [1, 3], drag: 2.5, life: [0.4, 0.8], size: [0.07, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.star, flicker: true });
      }
      S.ring(at, hdr(P.color, 2.2), 1.2, 0.4);
    };
    if (shape === 'grapple') {
      const src = a.clone().setY(a.y + h * 0.7), hook = b.clone().setY(b.y + h * 0.7);
      S.sound('swish', src, 0.8);
      const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(WHITE, 0.4), hdr(WHITE, 0.6), { scroll: 0, noise: 0 }));
      const p = new THREE.Vector3();
      S.task(age => {
        const u = Math.min(1, age / 0.25);
        p.lerpVectors(src, hook, u);
        const me = S.chest(fx.caster, fx.from, h);
        S.setBeam(m, me, p, 0.012);
        m.userData.mat.uniforms.uFade.value = age < 0.9 ? 1 : 1 - (age - 0.9) / 0.2;
        return age < 1.1;
      }, () => S.remove(m));
      S.after(0.25, () => { S.vfx('metal-sparks', { position: hook.toArray() }); S.sound('metal-hit', hook, 0.6); });
      S.after(0.55, () => dashTrail(S, P, a, b, hdr(WHITE, 1.2)));
      return;
    }
    S.sound(shape === 'glitch' ? 'hack' : shape === 'leaves' || shape === 'wind' ? 'whoosh' : 'teleport', a, 0.8);
    puff(a, true);
    if (fx.dest) S.after(0.35, () => { puff(b, false); S.sound(shape === 'glitch' ? 'zap' : 'pop', b, 0.6); });
  },

  // ------------------------------------------------ fumaça
  smoke(S, fx, P) {
    const at = V(fx.point || fx.from);
    const R = P.area;
    const dur = P.duration ?? 4;
    S.sound('smokepuff', at, 1);
    S.burst(P, 8, { at: at.clone().setY(at.y + 0.3), dir: 'sphere', speed: [1, 3], drag: 3, life: [0.15, 0.3], size: [0.6, 0.2], c0: hdr(WHITE, 3), shape: SHAPE.glow });
    S.task((age, dt) => {
      const per = Math.round((age < 0.3 ? 260 : 26) * dt * P.particles * S.quality * Math.max(1, R / 3));
      for (let i = 0; i < per; i++) {
        const a = Math.random() * 6.28, r = Math.random() * R * (age < 0.3 ? 0.4 : 0.9);
        S.norm.emit(at.x + Math.cos(a) * r, at.y + 0.2 + Math.random() * 0.8, at.z + Math.sin(a) * r, Math.cos(a) * (age < 0.3 ? R * 1.2 : 0.2), 0.15 + Math.random() * 0.3, Math.sin(a) * (age < 0.3 ? R * 1.2 : 0.2),
          2.4 + Math.random() * 1.4, 1.3 * P.size, 3.6 * P.size, P.color, new THREE.Color(P.color).multiplyScalar(1.15), 0.5, 0, { shape: SHAPE.cloud, drag: 2.2 });
      }
      return age < dur;
    });
  },

  // ------------------------------------------------ golpes corpo a corpo (com investida opcional)
  slash(S, fx, P) {
    const T = targetList(fx);
    const shape = fx.shape;
    const a = V(fx.from);
    let t0 = 0;
    if (fx.dest) {
      const b = V(fx.dest);
      t0 = Math.min(0.45, 0.1 + a.distanceTo(b) / 30);
      S.after(0.05, () => {
        dashTrail(S, P, a, b, shape === 'iai' ? hdr(WHITE, 2) : null);
        if (shape === 'charge') S.burst(P, 50, { at: a.clone().setY(a.y + 0.6), dir: 'cone', axis: a.clone().sub(b).normalize(), cone: 0.5, speed: [3, 7], drag: 1.5, life: [0.4, 0.8], size: [0.4, 0.1], c0: P.hot, c1: P.c1, shape: SHAPE.flame });
        S.sound(shape === 'iai' ? 'swish' : 'whoosh', a, 0.8);
      });
      if (shape === 'iai') {
        // linha branca do corte, um instante de silêncio e então o corte aparece
        S.after(t0, () => {
          const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(WHITE, 3), hdr(WHITE, 8), { scroll: 0, noise: 0 }));
          const p0 = a.clone().setY(a.y + 1), p1 = b.clone().setY(b.y + 1);
          S.task(age => { const k = age / 0.35; S.setBeam(m, p0, p1, 0.02 * (1 - k)); m.userData.mat.uniforms.uFade.value = 1 - k; return k < 1; }, () => S.remove(m));
        });
        t0 += 0.4;
      }
    }
    const n = Math.max(1, P.count);
    T.forEach((tg, ti) => {
      for (let i = 0; i < n; i++) {
        S.after(t0 + 0.12 + i * 0.12, () => {
          const b = S.base(tg.id, tg.pos);
          const mid = S.chest(tg.id, tg.pos, tg.h);
          const from = S.base(fx.caster, fx.from).setY(mid.y);
          const color = '#' + P.color.getHexString();
          switch (shape) {
            case 'fist':
              S.ring(mid, hdr(P.color, 3), 0.8, 0.25, { y: 0 });
              S.burst(P, 20, { at: mid, dir: 'sphere', speed: [2, 5], drag: 3, life: [0.2, 0.4], size: [0.12, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.star });
              S.vfx('shockwave', { position: b.toArray(), color, scale: 0.6 });
              S.sound('punch', mid, 0.9);
              break;
            case 'pipe': case 'slam': case 'charge':
              S.vfx('shockwave', { position: b.toArray(), color, scale: shape === 'pipe' ? 0.8 : 1.3 });
              S.vfx('dust-impact', { position: mid.toArray() });
              if (shape !== 'pipe') S.burst(P, 26, { pool: 'norm', at: b, dir: 'up', speed: [2, 5], grav: -8, life: [0.6, 1.1], size: [0.1, 0.08], c0: new THREE.Color(0.3, 0.27, 0.23), alpha: [1, 1], shape: SHAPE.soft, spread: 0.8, spreadDisc: true });
              S.shake(b, shape === 'pipe' ? 0.12 : 0.3, 0.35);
              S.sound(shape === 'pipe' ? 'metal-hit' : 'slam', mid, 0.9);
              break;
            case 'needle':
              S.vfx('pierce', { position: mid.toArray(), target: from.toArray(), color });
              S.sound('swish', mid, 0.4);
              break;
            case 'takedown':
              S.vfx('dust-impact', { position: b.toArray() });
              for (let k = 0; k < 5; k++) S.add.emit(mid.x, mid.y + 0.55, mid.z, Math.cos(k * 1.25) * 0.5, 0.2, Math.sin(k * 1.25) * 0.5, 1.2, 0.18, 0.12, hdr(new THREE.Color(1, 0.9, 0.3), 2.5), null, 1, 0, { shape: glyph('✦'), spin: 6, drag: 1.5 });
              S.sound('punch', mid, 0.7);
              break;
            default: {
              const big = shape === 'cleave' || shape === 'iai' || shape === 'smite' || shape === 'naginata';
              // V5 (41): cortes de lâmina japonesa (iaijutsu, katana, naginata) em tinta sumi-e, cruzando o alvo
              const inkArc = (shape === 'iai' || shape === 'katana' || shape === 'naginata') && S.app?.inkTrails?.enabled;
              if (inkArc) {
                const dx = mid.x - from.x, dz = mid.z - from.z, dl = Math.hypot(dx, dz) || 1, R = shape === 'naginata' ? 1.25 : shape === 'iai' ? 1.0 : 0.8;
                S.app.inkTrails.arc({ center: [mid.x - dx / dl * R * 0.8, mid.y + (shape === 'iai' ? 0.05 : 0), mid.z - dz / dl * R * 0.8], dir: [dx, dz], style: 'slash', radius: R, dur: shape === 'iai' ? 0.09 : 0.14, ground: b.y, tilt: (Math.random() - 0.5) * 1.2 });
              } else S.vfx(big ? 'slash' : 'slash-arc', big ? { position: from.toArray(), target: b.toArray(), color, scale: shape === 'naginata' ? 1.6 : 1.3 } : { position: mid.toArray(), target: [mid.x + (mid.x - from.x), mid.y, mid.z + (mid.z - from.z)], color, scale: shape === 'dagger' ? 0.7 : 1 });
              S.vfx('metal-sparks', { position: mid.toArray() });
              S.sound(big ? 'swishheavy' : 'swish', mid, 0.8);
              if (shape === 'cleave') { S.burst(P, 20, { pool: 'norm', at: b, dir: 'disc', speed: [1.5, 3], drag: 2.5, life: [0.6, 1], size: [0.3, 0.9], c0: new THREE.Color(0.55, 0.5, 0.42), alpha: [0.5, 0], shape: SHAPE.cloud }); S.shake(b, 0.2, 0.3); }
              if (shape === 'iai') { S.burst(P, 40, { at: mid, dir: 'sphere', speed: [1, 3], drag: 1.5, life: [1.2, 2], size: [0.12, 0.1], c0: hdr(P.color2, 1.5), alpha: [1, 0], shape: SHAPE.petal, spin: 8, sway: 1.5 }); S.app.impactFrame?.(0.35, 90); }
              if (shape === 'smite') RECIPES.strike(S, { ...fx, shape: 'holy', targets: [tg] }, P);
            }
          }
        });
      }
    });
  },

  // ------------------------------------------------ área persistente (aparecendo)
  zone(S, fx, P) {
    const at = V(fx.point || fx.from);
    const R = P.area, shape = fx.shape;
    S.ring(at, hdr(P.color, 2.5), R, 0.5);
    if (shape === 'c4' || shape === 'mine') { S.sound('click', at, 0.8); S.burst(P, 8, { at: at.clone().setY(at.y + 0.1), dir: 'up', speed: [0.3, 0.8], life: [0.3, 0.6], size: [0.06, 0.02], c0: P.c1, shape: SHAPE.glow }); return; }
    const kind = { seal: 'seal', occult: 'occult', vines: 'nature', hypno: 'music', nanites: 'tech' }[shape] || 'arcane';
    S.sigil(kind, at, hdr(P.color, 2.2), R, 1.4, { spin: 2 });
    const gl = shape === 'vines' ? glyph('LEAF') : shape === 'nanites' ? SHAPE.pixel : shape === 'hypno' ? SHAPE.star : SHAPE.glow;
    S.burst(P, 60, { at: at.clone().setY(at.y + 0.1), dir: 'up', speed: [0.6, 2], life: [0.7, 1.3], size: [0.14, 0.05], c0: P.hot, c1: P.c1, shape: gl, spread: R, spreadDisc: true, flicker: shape !== 'vines', spin: 5 });
    S.flash(at.clone().setY(at.y + 1), P.color, 25, R * 2 + 4, 0.5);
    S.sound(shape === 'vines' ? 'stone-slide' : shape === 'nanites' ? 'hack' : shape === 'hypno' ? 'notes' : 'chant', at, 0.8);
  },

  // ------------------------------------------------ invasão digital (quickhacks)
  hack(S, fx, P) {
    const T = targetList(fx);
    const src = S.base(fx.caster, fx.from).setY(fx.from[1] + (fx.h || 1.7) * 0.9);
    const shape = fx.shape;
    const glyphs = [glyph('0'), glyph('1'), glyph('{'), glyph('}'), glyph('<'), glyph('>'), glyph('#')];
    S.sound('hack', src, 0.8);
    S.sigil('tech', S.base(fx.caster, fx.from), hdr(P.color, 1.6), 0.8, 1, { spin: 4 });
    T.forEach((tg, i) => {
      const go = 0.25 + i * 0.1;
      const e = new THREE.Vector3(), c1 = new THREE.Vector3(), p = new THREE.Vector3();
      S.task((age, dt) => {
        const t = age - go;
        if (t < 0) return true;
        S.chest(tg.id, tg.pos, tg.h, e); e.y += 0.3;
        c1.copy(src).lerp(e, 0.5).y += 1.2;
        const per = Math.round(70 * dt * 6 * P.particles * S.quality);
        for (let k = 0; k < per; k++) {
          const u = Math.min(1, t / 0.5) * Math.random();
          const w = 1 - u;
          p.set(src.x * w * w + c1.x * 2 * w * u + e.x * u * u, src.y * w * w + c1.y * 2 * w * u + e.y * u * u, src.z * w * w + c1.z * 2 * w * u + e.z * u * u);
          S.add.emit(p.x + (Math.random() - 0.5) * 0.2, p.y + (Math.random() - 0.5) * 0.2, p.z + (Math.random() - 0.5) * 0.2, 0, 0, 0, 0.18, 0.13, 0.1, P.c1, P.c1, 1, 0, { shape: glyphs[(Math.random() * glyphs.length) | 0] });
        }
        return t < 0.55;
      });
      S.after(go + 0.5, () => {
        const b = S.base(tg.id, tg.pos), c = S.chest(tg.id, tg.pos, tg.h);
        const above = b.clone().setY(b.y + S.height(tg.id, tg.h || 1.7) + 0.35);
        S.sigil('tech', above, hdr(P.color, 2), 0.35, 1.2, { y: 0, spin: 5 });
        S.burst(P, 40, { at: c, dir: 'sphere', speed: [0.5, 2.5], drag: 2, life: [0.3, 0.8], size: [0.08, 0.05], c0: P.c1, shape: SHAPE.pixel, flicker: true, box: [0.5, 0.8, 0.5] });
        switch (shape) {
          case 'short': for (let k = 0; k < 4; k++) S.after(k * 0.08, () => S.arc(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.6, (Math.random() - 0.5) * 0.6)), c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, -0.6, (Math.random() - 0.5) * 0.6)), P.c1, { width: 0.04 })); S.vfx('metal-sparks', { position: c.toArray() }); S.sound('zap', c, 0.8); break;
          case 'overheat': S.vfx('fire', { position: b.toArray(), color: '#' + P.color.getHexString(), duration: 1.2, scale: 0.6 }); S.sound('fireburst', c, 0.7); break;
          case 'blind': S.burst(P, 30, { pool: 'norm', at: c.clone().setY(c.y + 0.35), dir: 'sphere', speed: [0.1, 0.4], life: [1, 1.6], size: [0.1, 0.08], c0: DARK, alpha: [0.9, 0], shape: SHAPE.pixel, box: [0.5, 0.3, 0.5] }); S.burst(P, 3, { at: c.clone().setY(c.y + 0.4), dir: 'up', speed: [0.1, 0.2], life: [1, 1.3], size: [0.3, 0.3], c0: P.c1, alpha: [1, 0], shape: glyph('EYE') }); break;
          case 'synapse': S.vfx('psychic', { position: b.toArray(), color: '#' + P.color.getHexString() }); S.flash(c, P.color, 30, 8, 0.4); break;
          default: S.vfx('metal-sparks', { position: c.toArray() });
        }
      });
    });
  },

  // ------------------------------------------------ disparos (rajada, sniper, silenciada, torreta)
  gunfire(S, fx, P) {
    const T = targetList(fx);
    if (!T.length) return;
    const shape = fx.shape;
    const n = Math.max(1, P.count);
    const iv = Math.min(0.12, 1.2 / n);
    const src0 = fx.fromSummon ? V(fx.fromSummon) : null;
    const hand = () => src0 ? src0.clone() : S.chest(fx.caster, fx.from, fx.h).add(new THREE.Vector3(0, 0.05, 0));
    const sniper = shape === 'sniper';
    const R = rng(fx.seed);
    if (sniper) {
      const tg = T[0];
      const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, 3), hdr(P.color, 6), { scroll: 0, noise: 0 }));
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      S.task(age => {
        a.copy(hand()); S.chest(tg.id, tg.pos, tg.h, b); b.y += 0.25 + Math.sin(age * 9) * 0.05 * (1 - age);
        S.setBeam(m, a, b, 0.008);
        m.userData.mat.uniforms.uFade.value = age < 0.85 ? 0.8 : 0;
        S.add.emit(b.x, b.y, b.z, 0, 0, 0, 0.04, 0.09, 0.09, hdr(P.color, 6), null, 1, 1, { shape: SHAPE.glow });
        return age < 0.86;
      }, () => S.remove(m));
      S.sound('click', hand(), 0.4);
    }
    for (let i = 0; i < n; i++) {
      const k = assignOf(fx, i);
      if (k < 0) continue;
      const tg = T[k];
      S.after((sniper ? 0.85 : 0.1) + i * iv, () => {
        const a = hand();
        const b = S.chest(tg.id, tg.pos, tg.h).add(new THREE.Vector3((R() - 0.5) * 0.25, (R() - 0.3) * 0.4, (R() - 0.5) * 0.25));
        if (shape !== 'silenced') S.vfx('muzzle', { position: a.toArray(), target: b.toArray(), scale: sniper ? 1.6 : 1 });
        else S.add.emit(a.x, a.y, a.z, 0, 0, 0, 0.06, 0.15, 0.05, hdr(new THREE.Color(1, 0.8, 0.5), 3), null, 1, 0, { shape: SHAPE.glow });
        S.vfx('tracer', { position: a.toArray(), target: b.toArray(), color: '#' + P.color.getHexString() });
        S.after(0.02, () => S.vfx('bullet-impact', { position: b.toArray() }));
        // cápsula ejetada
        S.norm.emit(a.x, a.y, a.z, (R() - 0.5) * 2, 1.5 + R(), (R() - 0.5) * 2, 0.8, 0.035, 0.035, new THREE.Color(0.85, 0.65, 0.25), null, 1, 1, { shape: SHAPE.soft, grav: -9.8 });
        if (n <= 6 || i % 2 === 0) S.sound(sniper ? 'sniper' : shape === 'silenced' ? 'silenced' : 'gun', a, sniper ? 1 : 0.7);
        if (sniper) { S.ring(a, hdr(WHITE, 1.5), 1.6, 0.3, { y: -0.6 }); S.shake(a, 0.15, 0.25); S.burst(P, 14, { pool: 'norm', at: a, dir: 'sphere', speed: [0.5, 1.5], drag: 2, life: [0.8, 1.3], size: [0.2, 0.8], c0: GREY, alpha: [0.5, 0], shape: SHAPE.cloud }); }
      });
    }
  },

  // ------------------------------------------------ dreno de vida
  drain(S, fx, P) {
    const T = targetList(fx);
    if (!T.length) return;
    const dur = P.duration ?? 1.2;
    const shape = fx.shape;
    S.sound(shape === 'blood' ? 'whisper' : 'magic', S.chest(fx.caster, fx.from, fx.h), 0.8);
    T.forEach(tg => {
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
      S.after(0.3, () => { const e = S.chest(tg.id, tg.pos, tg.h); S.burst(P, 30, { at: e, dir: 'sphere', speed: [1, 3], drag: 2, life: [0.4, 0.8], size: [0.12, 0.05], c0: P.c1, shape: shape === 'blood' ? glyph('DROP') : SHAPE.soft }); S.vfx('necrotic', { position: S.base(tg.id, tg.pos).toArray(), color: '#' + P.color.getHexString(), scale: 0.6 }); });
      S.task((age, dt) => {
        if (age < 0.3) return true;
        S.chest(tg.id, tg.pos, tg.h, a); S.chest(fx.caster, fx.from, fx.h, b);
        c.copy(a).lerp(b, 0.5).y += 0.8;
        const per = Math.round(160 * dt * P.particles * S.quality);
        for (let k = 0; k < per; k++) {
          const u = Math.random(), w = 1 - u;
          p.set(a.x * w * w + c.x * 2 * w * u + b.x * u * u, a.y * w * w + c.y * 2 * w * u + b.y * u * u, a.z * w * w + c.z * 2 * w * u + b.z * u * u);
          const dx = b.x - a.x, dz = b.z - a.z;
          S.add.emit(p.x + (Math.random() - 0.5) * 0.25, p.y + (Math.random() - 0.5) * 0.25, p.z + (Math.random() - 0.5) * 0.25, dx * 0.6, 0, dz * 0.6, 0.3, 0.12, 0.04, P.c1, P.hot, 1, 0, { shape: shape === 'blood' ? glyph('DROP') : SHAPE.glow });
        }
        return age < 0.3 + dur;
      });
    });
    S.after(0.3 + dur, () => { const b = S.base(fx.caster, fx.from); S.ring(b, hdr(P.color, 2.5), 1.3, 0.6); S.burst(P, 30, { at: b, dir: 'up', speed: [0.5, 1.5], life: [0.7, 1.1], size: [0.07, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.star, spread: 0.5, spreadDisc: true }); });
  },

  // ------------------------------------------------ marca / maldição / charme
  hex(S, fx, P) {
    const T = targetList(fx);
    const shape = fx.shape;
    const src = S.chest(fx.caster, fx.from, fx.h);
    S.sound(shape === 'charm' ? 'notes' : shape === 'laser' ? 'laser' : shape === 'notes' ? 'notes' : shape === 'hunter' ? 'swish' : 'whisper', src, 0.7);
    T.forEach(tg => {
      const b = S.base(tg.id, tg.pos);
      const h = S.height(tg.id, tg.h || 1.7);
      const above = b.clone().setY(b.y + h + 0.45);
      if (shape === 'laser') {
        const m = S.mesh(S.geo.beam, S.beamMaterial(hdr(P.color, 3), hdr(P.color, 6), { scroll: 0, noise: 0 }));
        const a = new THREE.Vector3(), e = new THREE.Vector3();
        S.task(age => { S.chest(fx.caster, fx.from, fx.h, a); S.chest(tg.id, tg.pos, tg.h, e); e.y += 0.25; S.setBeam(m, a, e, 0.008); m.userData.mat.uniforms.uFade.value = 1 - age / 0.9; S.add.emit(e.x, e.y, e.z, 0, 0, 0, 0.04, 0.12, 0.12, hdr(P.color, 6), null, 1, 1, { shape: SHAPE.glow }); return age < 0.9; }, () => S.remove(m));
        return;
      }
      const kind = shape === 'hunter' || shape === 'weakness' ? 'target' : shape === 'notes' || shape === 'charm' ? 'music' : 'hex';
      S.sigil(kind, above, hdr(P.color, 2.2), 0.45, 1.6, { y: 0, spin: 2.5 });
      const gl = shape === 'charm' ? glyph('♥') : shape === 'notes' ? glyph('♪') : shape === 'hex' ? glyph('EYE') : shape === 'weakness' ? glyph('✦') : SHAPE.star;
      // espiral se fechando em volta do alvo
      for (let k = 0; k < Math.round(36 * P.particles * S.quality); k++) {
        const a0 = k / 36 * Math.PI * 4, r = 0.9;
        S.add.emit(b.x + Math.cos(a0) * r, b.y + 0.2 + k / 36 * h, b.z + Math.sin(a0) * r, -Math.cos(a0) * 1.2 - Math.sin(a0) * 1.2, 0.3, -Math.sin(a0) * 1.2 + Math.cos(a0) * 1.2, 0.7, 0.2, 0.05, P.c1, P.hot, 1, 0, { shape: gl, drag: 1.2 });
      }
      if (shape === 'hunter') { const p = new THREE.Vector3(); S.task(age => { const u = Math.min(1, age / 0.35); p.copy(above).y += 2.5 * (1 - u); S.add.emit(p.x, p.y, p.z, 0, -8, 0, 0.04, 0.05, 0.05, P.hot, null, 1, 1, { shape: SHAPE.streak, stretch: 0.04 }); return u < 1; }); }
      if (shape === 'hex') S.burst(P, 16, { pool: 'norm', at: b.clone().setY(b.y + h * 0.5), dir: 'sphere', speed: [0.2, 0.7], life: [1, 1.6], size: [0.3, 0.9], c0: DARK, alpha: [0.6, 0], shape: SHAPE.cloud });
      S.after(0.45, () => S.ring(b, hdr(P.color, 2), 1.1, 0.5));
    });
  },

  // ------------------------------------------------ medo (olhar do lobo, sussurros)
  fear(S, fx, P) {
    const T = targetList(fx);
    const c0 = S.base(fx.caster, fx.from);
    const src = S.chest(fx.caster, fx.from, fx.h);
    const whispers = fx.shape === 'whispers';
    S.sound(whispers ? 'whisper' : 'scream', src, 0.8);
    S.ring(c0, hdr(P.color, 2), P.area || 6, 0.8, { thin: true });
    S.burst(P, 30, { pool: 'norm', at: c0.clone().setY(c0.y + 0.3), dir: 'disc', speed: [2, 5], drag: 1.5, life: [1, 1.6], size: [0.6, 1.8], c0: DARK, c1: new THREE.Color(0.12, 0.04, 0.12), alpha: [0.6, 0], shape: SHAPE.cloud });
    T.forEach(tg => {
      const e = S.chest(tg.id, tg.pos, tg.h);
      const d = e.clone().sub(src);
      const life = 0.35 + d.length() / 14;
      for (let k = 0; k < 6; k++) S.add.emit(src.x, src.y, src.z, d.x / life + (Math.random() - 0.5), d.y / life + (Math.random() - 0.5), d.z / life + (Math.random() - 0.5), life, 0.35, 0.25, P.c1, hdr(P.color, 0.6), 1, 0, { shape: whispers ? glyph('EYE') : glyph('SKULL'), sway: 2 });
      S.after(life, () => {
        S.burst(P, 20, { at: e.clone().setY(e.y + 0.4), dir: 'disc', speed: [0.6, 1.2], life: [0.8, 1.2], size: [0.18, 0.1], c0: P.c1, shape: whispers ? glyph('EYE') : SHAPE.soft, flicker: true });
        // tremor local do alvo (só visual, volta ao normal)
        const v = S.view(tg.id);
        if (v?.anim) { const x0 = v.anim.position.x; S.task(age => { v.anim.position.x = x0 + Math.sin(age * 70) * 0.025 * (1 - age); return age < 1; }, () => { v.anim.position.x = x0; }); }
      });
    });
  },

  // ------------------------------------------------ clarão (granada de atordoamento, sinalizador)
  flash(S, fx, P) {
    const pt = V(fx.point || fx.from);
    const src = S.chest(fx.caster, fx.from, fx.h);
    const flare = fx.shape === 'flare';
    const travel = Math.max(0.4, dist(fx.from, fx.point || fx.from) / 14);
    const p = new THREE.Vector3();
    S.sound(flare ? 'fireburst' : 'swish', src, 0.6);
    S.task(age => {
      if (age < 0.25) return true;
      const u = (age - 0.25) / travel;
      if (u >= 1) {
        if (flare) {
          S.flash(pt.clone().setY(pt.y + 0.5), P.color, 40, P.area * 2.5, 1.2);
          S.burst(P, 50, { at: pt.clone().setY(pt.y + 0.2), dir: 'up', speed: [1, 4], grav: -4, life: [0.6, 1.2], size: [0.06, 0.02], c0: P.hot, c1: P.c1, shape: SHAPE.streak, stretch: 0.03 });
          S.sound('fireburst', pt, 0.8);
        } else {
          const ball = S.orb(hdr(WHITE, 8), 0.1);
          ball.position.copy(pt).setY(pt.y + 0.6);
          S.task(a2 => { const t = a2 / 0.3; ball.scale.setScalar(Math.max(0.05, P.area * 0.5 * t)); ball.userData.mat.color.setScalar(8 * (1 - t)); return t < 1; }, () => S.remove(ball));
          S.ring(pt, hdr(WHITE, 4), P.area, 0.35);
          S.burst(P, 50, { at: pt.clone().setY(pt.y + 0.5), dir: 'sphere', speed: [4, 9], drag: 2, life: [0.2, 0.4], size: [0.05, 0.02], c0: hdr(WHITE, 8), shape: SHAPE.streak, stretch: 0.05 });
          S.flash(pt.clone().setY(pt.y + 1), WHITE, 140, P.area * 4, 0.3);
          S.sound('explosion', pt, 0.7);
          S.shake(pt, 0.25, 0.4);
          // cegueira na tela de quem está dentro da área (meu token)
          const mine = S.app.store?.myTokens?.() || [];
          if (mine.some(t => Math.hypot(t.position[0] - pt.x, t.position[2] - pt.z) <= P.area)) S.app.impactFrame?.(1, 450, [1, 1, 1]);
        }
        return false;
      }
      p.lerpVectors(src, pt, u); p.y += Math.sin(u * Math.PI) * 1.4;
      S.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.04, flare ? 0.3 : 0.14, flare ? 0.3 : 0.14, flare ? P.hot : hdr(WHITE, 1.2), null, 1, 1, { shape: SHAPE.glow });
      if (flare) S.norm.emit(p.x, p.y, p.z, 0, 0.3, 0, 1, 0.1, 0.5, hdr(P.color, 0.6), null, 0.4, 0, { shape: SHAPE.cloud });
      return true;
    });
  },

  // ------------------------------------------------ varredura (sentido divino, câmeras, pistas)
  scan(S, fx, P) {
    const c = S.base(fx.caster, fx.from);
    const R = P.area, shape = fx.shape;
    S.sound(shape === 'divine' ? 'holy' : 'radar', c, 0.7);
    S.sigil(shape === 'divine' ? 'holy' : shape === 'clues' ? 'target' : 'tech', c, hdr(P.color, 1.8), 1.2, 1.6, { spin: 2 });
    for (let k = 0; k < 2; k++) S.ring(c, hdr(P.color, 2.5), R, 1.3, { delay: k * 0.35, thin: true, from: 0.02 });
    for (const tg of targetList(fx)) {
      const d = dist(fx.from, tg.pos);
      S.after(0.2 + d / Math.max(1, R) * 1.3, () => {
        const b = S.base(tg.id, tg.pos);
        const above = b.clone().setY(b.y + S.height(tg.id, tg.h || 1.7) + 0.5);
        S.sigil('target', b, hdr(P.color, 2.2), 0.6, 1.6, { spin: 3 });
        S.burst(P, 4, { at: above, dir: 'up', speed: [0.1, 0.3], life: [1.2, 1.6], size: [0.35, 0.35], c0: P.c1, alpha: [1, 0], shape: glyph(shape === 'cams' ? 'EYE' : '✦') });
        S.sound('ping', b, 0.3);
      });
    }
    if (shape === 'clues') S.burst(P, 30, { at: c.clone().setY(c.y + 0.05), dir: 'up', speed: [0.05, 0.15], life: [2, 3], size: [0.12, 0.08], c0: P.c1, shape: glyph('✦'), spread: R, spreadDisc: true, flicker: true });
  },

  // ------------------------------------------------ transformação (forma selvagem)
  transform(S, fx, P) {
    const b = S.base(fx.caster, fx.from);
    const h = S.height(fx.caster, fx.h || 1.7);
    const mid = b.clone().setY(b.y + h * 0.5);
    S.sound('growl', mid, 1);
    S.burst(P, 40, { pool: 'norm', at: mid, dir: 'sphere', speed: [1, 3], drag: 2.2, life: [0.8, 1.3], size: [0.5, 1.5], c0: new THREE.Color(0.8, 0.82, 0.78), alpha: [0.6, 0], shape: SHAPE.cloud });
    S.burst(P, 40, { at: b, dir: 'up', speed: [1, 3], drag: 0.5, life: [1, 1.6], size: [0.18, 0.12], c0: hdr(P.color, 1.4), alpha: [1, 0], shape: glyph('LEAF'), spin: 10, sway: 2.5, spread: 0.8, spreadDisc: true });
    S.ring(b, hdr(P.color, 2.5), 2, 0.6);
    const em = S.emojiMesh(fx.P?.emoji || '🐻', 1.4 * h * 0.8, hdr(P.color, 1.6));
    S.task(age => {
      const k = age / 1.3;
      em.position.copy(S.base(fx.caster, fx.from)).y += h * 0.6;
      S.billboard(em);
      em.scale.setScalar(0.4 + 0.9 * Math.min(1, age / 0.3));
      const a = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
      em.userData.mats[0].opacity = 0.9 * a; em.userData.mats[1].opacity = 0.6 * a;
      return k < 1;
    }, () => S.disposeGroup(em));
  },

  // ------------------------------------------------ detonar cargas de C4/minas
  detonate(S, fx, P) {
    const pts = (fx.points || []).map(V);
    if (!pts.length) { S.sound('click', S.chest(fx.caster, fx.from, fx.h), 0.8); return; }
    S.sound('click', S.chest(fx.caster, fx.from, fx.h), 0.6);
    pts.forEach((p, i) => {
      S.after(0.1 + i * 0.15, () => S.burst(P, 6, { at: p.clone().setY(p.y + 0.1), dir: 'up', speed: [0.1, 0.2], life: [0.2, 0.25], size: [0.2, 0.1], c0: hdr(new THREE.Color(1, 0.1, 0.1), 6), shape: SHAPE.glow }));
      S.after(0.35 + i * 0.15, () => explosion(S, P, p, P.area, 'c4'));
    });
  },

  reload(S, fx, P) {
    const a = S.chest(fx.caster, fx.from, fx.h);
    S.sound('click', a, 0.8);
    S.burst(P, 6, { pool: 'norm', at: a, dir: 'up', speed: [1, 2], grav: -9.8, life: [0.6, 0.9], size: [0.035, 0.035], c0: new THREE.Color(0.85, 0.65, 0.25), alpha: [1, 1], shape: SHAPE.soft });
    S.burst(P, 10, { at: a, dir: 'sphere', speed: [0.2, 0.6], life: [0.4, 0.7], size: [0.05, 0.02], c0: P.c1, shape: SHAPE.star, flicker: true });
  },
};

/** Executa a receita de um efeito sincronizado. */
export function playRecipe(S, fx) {
  const fn = RECIPES[fx.anim];
  if (!fn) return;
  const P = prepParams(fx.P || {});
  // registro de sons do mestre (V5): som próprio da habilidade ("classe.<classe>.<habilidade>")
  const rec = fx.ab ? S.app?.audio?.sfxOf?.('classe.' + String(fx.ab).replace('--', '.')) : null;
  fn(rec ? soundProxy(S, fx, rec) : S, fx, P);
}

/**
 * Mesmo motor de efeitos, com os sons desta habilidade trocados conforme o mestre: mudo; arquivo/outro som
 * tocado uma vez por uso (no 1º som da animação) ou em cada som; ou só volume/tom dos sons originais.
 * Object.create: as outras funções do motor (partículas, tarefas) continuam as mesmas.
 */
function soundProxy(S, fx, rec) {
  const P = Object.create(S);
  const au = S.app.audio;
  const replace = !!(rec.url || rec.synth);
  let first = true;
  P.sound = (name, pos, volume = 1) => {
    if (rec.mute || rec.volume <= 0) return;
    if (replace) {
      if (rec.mode !== 'each' && !first) return;
      first = false;
      const at = pos ? (pos.toArray ? pos.toArray() : pos) : fx.from || undefined;
      au.sfxRoute(rec, { position: at, volume: rec.mode === 'each' ? volume : 1, refDistance: 2, maxDistance: 55 });
      return;
    }
    S.sound(name, pos, volume * rec.volume, rec.rate);
  };
  return P;
}
