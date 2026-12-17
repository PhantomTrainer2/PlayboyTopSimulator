// Pacote J — efeitos de classe persistentes, desenhados a partir do estado sincronizado do token
// (token.class.active / zones / summons / marks): todo cliente vê o mesmo, inclusive quem entra depois.
//  - auras no próprio token (Fúria estilo Dragon Ball: concha de chamas, labaredas, faíscas, pedras
//    levitando, vapor da respiração ofegante, peito arfando, tremor; ki, chama do templo, bênçãos, escudos…);
//  - áreas no chão (fogo, vinhas, escuridão, selos, fumaça, C4/minas piscando), invocações (espíritos em
//    billboard) e marcas sobre alvos (maldição, presa, mira laser).
// Nada de luzes; partículas nos dois pools compartilhados (âncoras seguem o token sem alocar por quadro).
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { SHAPE, glyph, hdr, col } from './fxcore.js';
import { getSigilTexture } from './pool.js';
import { snowLift } from '../engine/groundCover.js';

const WHITE = new THREE.Color(1, 1, 1);
const DARK = new THREE.Color(0.04, 0.03, 0.05);
const ROCK = new THREE.Color(0.32, 0.27, 0.22);
const STEAM = new THREE.Color(0.95, 0.95, 0.96);

// receitas das auras (o que cada "look" liga)
export const LOOKS = {
  rage: { c: '#ff2a12', c2: '#ffb347', shell: { strength: 0.7, wobble: 0.14, speed: 3.2 }, flames: 130, sparks: 28, rocks: 3.5, breath: true, pulse: 0.9, arcs: 0.35, screen: { vignette: 1.35, saturation: 1.2, contrast: 1.12 }, heave: 1 },
  ki: { c: '#fff2b0', c2: '#7fd8ff', shell: { strength: 0.9, wobble: 0.1, speed: 3 }, flames: 110, sparks: 30, rocks: 1.5, pulse: 1.2, heave: 0.5 },
  sohei: { c: '#5fb8ff', c2: '#ffffff', shell: { strength: 0.85, wobble: 0.1, speed: 2.6 }, flames: 100, sparks: 18, pulse: 1.4, heave: 0.4 },
  bushido: { c: '#ff1e3c', c2: '#ffb3c7', shell: { strength: 0.55, wobble: 0.08, speed: 2 }, flames: 45, petals: 8 },
  lastbreath: { c: '#c0392b', c2: '#2d0a0a', shell: { strength: 0.45, wobble: 0.06, speed: 1.6 }, embers: 30, smoke: 6, heave: 0.7, breath: true },
  adrenaline: { c: '#ff3838', c2: '#ff9f9f', heartbeat: true, embers: 8 },
  holy: { c: '#ffe066', c2: '#ffffff', sigil: 'holy', motes: 14, sigilSize: 1.6 },
  spirits: { c: '#ffe8a3', c2: '#ffffff', orbit: 6, motes: 6, ring: true },
  quicken: { c: '#ff9f43', c2: '#ffd8a8', streaks: 35, runes: true },
  surge: { c: '#ffd166', c2: '#ffffff', shell: { strength: 0.7, wobble: 0.05, speed: 4 }, streaks: 55 },
  inspired: { c: '#f9ca24', c2: '#fff6c8', notes: 2.5 },
  shield: { c: '#6fa8ff', c2: '#ffffff', bubble: 0.35 },
  hexshield: { c: '#4fc3f7', c2: '#ffffff', bubble: 1 },
  kekkai: { c: '#ffda79', c2: '#ffffff', bubble: 0.3, sigil: 'seal', sigilSize: 1.1 },
  ward: { c: '#a55eea', c2: '#ffffff', bubble: 0.2, sigil: 'occult', sigilSize: 1.0 },
  beast: { c: '#6ab04c', c2: '#ffffff', emoji: '🐻', leaves: 4 },
  stealth: { c: '#9aa7b8', c2: '#ffffff', shimmer: true },
  camo: { c: '#7efff5', c2: '#ffffff', shimmer: true, pixels: 10 },
  overclock: { c: '#ff2e63', c2: '#00e5ff', pixels: 24, afterimage: true, arcs: 0.6 },
  evasion: { c: '#b2bec3', c2: '#ffffff', afterimage: true },
  blessing: { c: '#ffeaa7', c2: '#ffffff', motes: 8, pulse: 1.6 },
  focus: { c: '#74b9ff', c2: '#ffffff', motes: 5, pulse: 2.4 },
  stance: { c: '#e63946', c2: '#ffffff', sigil: 'seal', sigilSize: 0.9 },
};

const serverNow = app => (app.socket?.serverNow ? app.socket.serverNow() : Date.now());
const alive = (app, rec) => rec && (!rec.until || rec.until > serverNow(app));

// ============================================================================ aura de um token
class TokenAura {
  constructor(S, view, key, rec) {
    this.S = S; this.view = view; this.key = key;
    this.setRec(rec);
    this.t = 0; this.fade = 0; this.ending = false;
    this.acc = {};
    this.aAdd = S.add.allocAnchor();
    this.aNorm = S.norm.allocAnchor();
    const L = this.L;
    const h = this.h();
    if (L.shell) {
      this.shellMat = S.shellMaterial(this.c1, this.c2h, { speed: L.shell.speed, strength: L.shell.strength, wobble: L.shell.wobble });
      this.shell = new THREE.Mesh(S.geo.lathe, this.shellMat);
      this._prep(this.shell, 13);
      view.root.add(this.shell);
    }
    if (L.bubble) {
      this.bubbleMat = S.shieldMaterial(hdr(this.color, 1.4), L.bubble);
      this.bubble = new THREE.Mesh(S.geo.sphere, this.bubbleMat);
      this._prep(this.bubble, 13);
      view.root.add(this.bubble);
    }
    if (L.sigil) {
      this.sigilMat = S._basic(hdr(this.color, 1.3), { map: getSigilTexture(L.sigil) });
      this.sigil = new THREE.Mesh(S.geo.flat, this.sigilMat);
      this._prep(this.sigil, 9);
      this.sigil.position.y = 0.035;
      view.root.add(this.sigil);
    }
    if (L.emoji || rec.emoji) {
      this.emoji = S.emojiMesh(rec.emoji || L.emoji, h * 1.05, hdr(this.color, 1.2));
      this.emoji.removeFromParent();
      view.root.add(this.emoji);
    }
    if (L.orbit) this.orbs = Array.from({ length: Math.max(1, Math.min(16, rec.count || L.orbit)) }, (_, i) => i);
    this._last = new THREE.Vector3().copy(view.displayPos);
    this._dir = new THREE.Vector3();
    this.scale0 = view.anim ? view.anim.scale.clone() : null;
    if (L.screen && this.isMine()) S.app.screenFx?.set?.('class-' + key, L.screen);
  }

  setRec(rec) {
    this.rec = rec;
    this.L = LOOKS[rec.look] || LOOKS.ki;
    this.color = col(rec.color || this.L.c);
    this.color2 = col(rec.color2 || this.L.c2);
    this.c1 = hdr(this.color, 1.25);
    this.c2h = hdr(this.color2, 1.6);
    this.hot = hdr(WHITE.clone().lerp(this.color2, 0.6).lerp(this.color, 0.25), 1.7);
    this.size = Math.max(0.3, rec.size || 1);
    if (this.shellMat) { this.shellMat.uniforms.uColor.value.copy(this.c1); this.shellMat.uniforms.uColor2.value.copy(this.c2h); }
  }
  _prep(m, ro) { m.renderOrder = ro; m.frustumCulled = false; Object.assign(m.userData, { noPick: true, noAO: true, noDepth: true }); }
  h() { return this.view.e?.size?.[1] || 1.7; }
  w() { return Math.max(0.6, (this.view.e?.size?.[0] || 0.9)); }
  isMine() { const st = this.S.app.store; return !!st && (st.myTokens?.() || []).some(t => t.id === this.view.e?.id); }
  /** quantas partículas emitir agora para uma taxa (por segundo) */
  rate(name, perSec, dt) {
    const q = this.S.quality * (this.rec.particles ?? 1);
    const v = (this.acc[name] || 0) + perSec * q * dt;
    const n = Math.floor(v);
    this.acc[name] = v - n;
    return n;
  }

  end() { this.ending = true; }

  tick(dt, t) {
    const S = this.S, v = this.view, L = this.L;
    this.t += dt;
    this.fade = this.ending ? Math.max(0, this.fade - dt * 1.5) : Math.min(1, this.fade + dt * 2);
    if (this.ending && this.fade <= 0) return false;
    const vis = v.root.visible;
    const p = v.displayPos, h = this.h(), w = this.w() * this.size, sz = this.size;
    S.add.setAnchor(this.aAdd, p.x, p.y, p.z);
    S.norm.setAnchor(this.aNorm, p.x, p.y, p.z);
    const f = this.fade;
    if (this.shell) {
      this.shell.scale.set(w * 0.95, h * (1 + 0.04 * Math.sin(this.t * 9)), w * 0.95);
      this.shellMat.uniforms.uTime.value = this.t;
      this.shellMat.uniforms.uFade.value = f * (0.8 + 0.2 * Math.sin(this.t * 17));
    }
    if (this.bubble) {
      this.bubble.position.y = h * 0.5;
      this.bubble.scale.setScalar(h * 0.62 * sz * (1 + 0.015 * Math.sin(this.t * 3)));
      this.bubbleMat.uniforms.uTime.value = this.t;
      this.bubbleMat.uniforms.uFade.value = f * 0.85;
    }
    if (this.sigil) {
      const s = (L.sigilSize || 1) * 2 * sz;
      this.sigil.scale.set(s, 1, s);
      // V9 (1.4c): o sigilo no chão segue a altura da neve acumulada (derrete/acumula); consulta a cada ~0,5 s
      if ((this._liftT = (this._liftT ?? 9) + dt) > 0.5) { this._liftT = 0; this.sigil.position.y = 0.035 + snowLift(p.x, p.z, p.y, s * 0.5); }
      this.sigil.rotation.y += dt * 0.4;
      this.sigilMat.color.copy(this.color).multiplyScalar(1.3 * f * (0.8 + 0.2 * Math.sin(this.t * 2)));
    }
    if (this.emoji) {
      this.emoji.position.set(0, h * 0.62 + Math.sin(this.t * 2) * 0.05, 0);
      const c = S.camera.position;
      this.emoji.rotation.set(0, Math.atan2(c.x - p.x, c.z - p.z), 0);
      // atrás do token, do ponto de vista da câmera
      const dx = c.x - p.x, dz = c.z - p.z, dl = Math.hypot(dx, dz) || 1;
      this.emoji.position.x = -dx / dl * 0.25; this.emoji.position.z = -dz / dl * 0.25;
      this.emoji.userData.mats[0].opacity = 0.55 * f; this.emoji.userData.mats[1].opacity = 0.3 * f;
    }
    // peito arfando (respiração ofegante): escala da camada livre do token
    if (L.heave && v.anim && this.scale0) {
      const b = Math.pow(Math.max(0, Math.sin(this.t * Math.PI * 2 / 2.4)), 3);
      const k = L.heave * f;
      v.anim.scale.set(this.scale0.x * (1 - 0.012 * b * k), this.scale0.y * (1 + 0.035 * b * k), this.scale0.z * (1 - 0.012 * b * k));
    }
    if (!vis || f < 0.05) return true;
    const A = this.aAdd, N = this.aNorm;
    // labaredas (estilo anime): sobem do chão em volta do corpo
    if (L.flames) {
      const n = this.rate('fl', L.flames * f, dt);
      for (let i = 0; i < n; i++) {
        // nascem na silhueta (mais nas laterais do que na frente) e sobem afinando
        const a = Math.random() * 6.283, r = w * (0.4 + Math.random() * 0.18);
        const y = Math.random() * h * 0.3;
        S.add.emit(Math.cos(a) * r, y, Math.sin(a) * r, -Math.cos(a) * 0.2, 1.8 + Math.random() * 2.4, -Math.sin(a) * 0.2, 0.4 + Math.random() * 0.35,
          (0.22 + Math.random() * 0.16) * sz, 0.05, this.hot, this.c1, 0.55, 0, { shape: SHAPE.flame, rot: 0, anchor: A, drag: 0.6 });
      }
    }
    if (L.sparks) {
      const n = this.rate('sp', L.sparks, dt);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r = w * 0.45;
        S.add.emit(Math.cos(a) * r, Math.random() * h, Math.sin(a) * r, (Math.random() - 0.5) * 0.6, 2.5 + Math.random() * 3, (Math.random() - 0.5) * 0.6, 0.4, 0.05, 0.02, this.hot, this.c1, 1, 0, { shape: SHAPE.streak, stretch: 0.03, anchor: A, flicker: true });
      }
    }
    if (L.rocks) {
      const n = this.rate('rk', L.rocks, dt);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r = 0.5 + Math.random() * 1.2;
        S.norm.emit(Math.cos(a) * r, 0.05, Math.sin(a) * r, 0, 0.5 + Math.random() * 0.7, 0, 1.6 + Math.random(), 0.06 + Math.random() * 0.07, 0.04, ROCK, ROCK, 1, 0.6, { shape: SHAPE.soft, anchor: N, spin: 3 });
        if (Math.random() < 0.5) S.norm.emit(Math.cos(a) * r, 0.05, Math.sin(a) * r, 0, 0.2, 0, 1, 0.2, 0.7, new THREE.Color(0.55, 0.5, 0.44), null, 0.35, 0, { shape: SHAPE.cloud, anchor: N });
      }
    }
    if (L.embers) {
      const n = this.rate('em', L.embers, dt);
      for (let i = 0; i < n; i++) S.add.emit((Math.random() - 0.5) * w, Math.random() * h * 0.6, (Math.random() - 0.5) * w, (Math.random() - 0.5) * 0.3, 0.6 + Math.random(), (Math.random() - 0.5) * 0.3, 1.2, 0.05, 0.02, this.hot, this.c1, 1, 0, { shape: SHAPE.glow, anchor: A, flicker: true, sway: 1 });
    }
    if (L.smoke) {
      const n = this.rate('sm', L.smoke, dt);
      for (let i = 0; i < n; i++) S.norm.emit((Math.random() - 0.5) * w, 0.2, (Math.random() - 0.5) * w, 0, 0.5, 0, 1.6, 0.3, 1, DARK, null, 0.4, 0, { shape: SHAPE.cloud, anchor: N });
    }
    if (L.petals) {
      const n = this.rate('pt', L.petals, dt);
      for (let i = 0; i < n; i++) S.add.emit((Math.random() - 0.5) * 2, h + Math.random() * 0.5, (Math.random() - 0.5) * 2, 0, -0.6, 0, 2.2, 0.1, 0.09, hdr(this.color2, 1.3), null, 1, 0, { shape: SHAPE.petal, spin: 6, sway: 1.6, anchor: A });
    }
    if (L.motes) {
      const n = this.rate('mt', L.motes, dt);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = 0.3 + Math.random() * w; S.add.emit(Math.cos(a) * r, 0.05, Math.sin(a) * r, 0, 0.5 + Math.random() * 0.6, 0, 1.6, 0.07, 0.02, this.hot, this.c1, 1, 0, { shape: SHAPE.star, flicker: true, anchor: A }); }
    }
    if (L.streaks) {
      const n = this.rate('st', L.streaks, dt);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = w * 0.5; S.add.emit(Math.cos(a) * r, Math.random() * h * 0.5, Math.sin(a) * r, 0, 4 + Math.random() * 3, 0, 0.3, 0.04, 0.02, this.hot, this.c1, 1, 0, { shape: SHAPE.streak, stretch: 0.05, anchor: A }); }
    }
    if (L.notes) {
      const n = this.rate('nt', L.notes, dt);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; S.add.emit(Math.cos(a) * 0.6, h * 0.8, Math.sin(a) * 0.6, -Math.sin(a) * 0.5, 0.35, Math.cos(a) * 0.5, 1.8, 0.2, 0.14, this.c1, null, 1, 0, { shape: Math.random() < 0.5 ? glyph('♪') : glyph('♫'), anchor: A, rot: 0 }); }
    }
    if (L.pixels) {
      const n = this.rate('px', L.pixels, dt);
      for (let i = 0; i < n; i++) S.add.emit((Math.random() - 0.5) * w, Math.random() * h, (Math.random() - 0.5) * w, 0, 0.2, 0, 0.35, 0.06, 0.04, Math.random() < 0.5 ? this.c1 : hdr(this.color2, 2.5), null, 1, 0, { shape: SHAPE.pixel, anchor: A, flicker: true });
    }
    if (L.shimmer) {
      const n = this.rate('sh', 14, dt);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; S.add.emit(Math.cos(a) * w * 0.45, Math.random() * h, Math.sin(a) * w * 0.45, 0, 0.15, 0, 0.8, 0.25, 0.1, hdr(this.color, 0.5), null, 0.35, 0, { shape: SHAPE.ring, anchor: A }); }
    }
    if (L.runes) {
      const n = this.rate('rn', 3, dt);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283; S.add.emit(Math.cos(a) * 0.7, h * 0.5, Math.sin(a) * 0.7, -Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2, 1, 0.16, 0.1, this.c1, null, 1, 0, { shape: glyph('ᚠ'), anchor: A, rot: 0 }); }
    }
    if (L.orbit && this.orbs) {
      const R = Math.max(1, (this.rec.area || 4.5) * 0.45);
      for (const i of this.orbs) {
        const a = this.t * 1.6 + i / this.orbs.length * 6.283;
        const x = Math.cos(a) * R, z = Math.sin(a) * R, y = h * 0.55 + Math.sin(this.t * 3 + i) * 0.2;
        S.add.emit(x, y, z, 0, 0, 0, 0.05, 0.42 * sz, 0.42 * sz, this.c1, null, 0.9, 0.9, { shape: SHAPE.glow, anchor: A });
        S.add.emit(x, y, z, 0, 0, 0, 0.05, 0.3 * sz, 0.3 * sz, this.hot, null, 1, 1, { shape: SHAPE.star, anchor: A, rot: this.t * 3 });
        S.add.emit(x, y, z, -Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3, 0.45, 0.16, 0.02, this.c1, null, 0.8, 0, { shape: SHAPE.glow, anchor: A });
      }
    }
    if (L.afterimage) {
      this._dir.copy(p).sub(this._last);
      if (this._dir.lengthSq() > 0.0004 && this.rate('ai', 12, dt)) {
        for (let k = 0; k < 4; k++) S.add.emit(this._last.x, this._last.y + h * (0.2 + k * 0.2), this._last.z, 0, 0, 0, 0.35, w * 0.9, w * 0.7, hdr(this.color, 0.5), null, 0.4, 0, { shape: SHAPE.soft });
      }
      this._last.copy(p);
    }
    if (L.arcs && Math.random() < L.arcs * dt * 3) {
      const a = Math.random() * 6.283;
      const x0 = p.x + Math.cos(a) * w * 0.4, z0 = p.z + Math.sin(a) * w * 0.4;
      S.arc(this._tmpA().set(x0, p.y + h * (0.2 + Math.random() * 0.5), z0), this._tmpB().set(x0 + (Math.random() - 0.5) * 0.5, p.y + h * (0.5 + Math.random() * 0.5), z0 + (Math.random() - 0.5) * 0.5), hdr(this.color2, 3), { width: 0.025, jitter: 0.25, life: 0.1, branches: 0, step: 0.04 });
    }
    // pulsos no chão
    if (L.pulse) {
      this.acc.pu = (this.acc.pu || 0) + dt;
      if (this.acc.pu > L.pulse) { this.acc.pu = 0; S.ring(p, hdr(this.color, 1.8), 1.4 * sz + 0.4, 0.6, { thin: true, opacity: f }); }
    }
    if (L.ring) {
      this.acc.rg = (this.acc.rg || 0) + dt;
      if (this.acc.rg > 1.2) { this.acc.rg = 0; S.ring(p, hdr(this.color, 1.2), Math.max(1, (this.rec.area || 4.5)), 1.2, { thin: true, opacity: 0.6 * f, from: 0.9 }); }
    }
    // coração disparado (aura de adrenalina): batida dupla
    if (L.heartbeat) {
      this.acc.hb = (this.acc.hb || 0) + dt;
      if (this.acc.hb > 0.75) {
        this.acc.hb = 0;
        S.ring(p, hdr(this.color, 2.4), 1.2, 0.35, { thin: true }); S.after(0.18, () => S.ring(p, hdr(this.color, 1.8), 1.0, 0.35, { thin: true }));
        if (this.isMine()) S.sound('heartbeat', null, 0.35);
      }
    }
    // bufando: vapor saindo pela boca/nariz a cada respiração + som baixo
    if (L.breath) {
      this.acc.br = (this.acc.br || 0) + dt;
      if (this.acc.br > 2.4) {
        this.acc.br = 0;
        const fa = v.e?.facing || 0, fx = Math.cos(fa), fz = Math.sin(fa);
        for (let i = 0; i < 9; i++) S.norm.emit(p.x + fx * 0.15, p.y + h * 0.86, p.z + fz * 0.15, fx * (0.8 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.3, 0.15 + Math.random() * 0.2, fz * (0.8 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.4, 0.06, 0.45, STEAM, STEAM, 0.45, 0, { shape: SHAPE.cloud, drag: 1.6, grav: 0.25 });
        S.sound('breath', p, 0.25);
      }
    }
    return true;
  }
  _tmpA() { return (this._ta ||= new THREE.Vector3()); }
  _tmpB() { return (this._tb ||= new THREE.Vector3()); }

  dispose() {
    const S = this.S;
    for (const m of [this.shell, this.bubble, this.sigil]) if (m) m.removeFromParent();
    if (this.shellMat) S._release(this.shellMat);
    if (this.bubbleMat) S._release(this.bubbleMat);
    if (this.sigilMat) S._release(this.sigilMat);
    if (this.emoji) S.disposeGroup(this.emoji);
    S.add.freeAnchor(this.aAdd); S.norm.freeAnchor(this.aNorm);
    if (this.L.heave && this.view.anim && this.scale0) this.view.anim.scale.copy(this.scale0);
    if (this.L.screen) S.app.screenFx?.clear?.('class-' + this.key);
  }
}

// ============================================================================ áreas, invocações e marcas
class ZoneFx {
  constructor(S, rec) {
    this.S = S; this.rec = rec; this.t = 0; this.fade = 0; this.ending = false; this.acc = {};
    this.color = col(rec.color || '#ff7a1a'); this.color2 = col(rec.color2 || rec.color || '#ffffff');
    this.c1 = hdr(this.color, 2.2); this.hot = hdr(WHITE.clone().lerp(this.color, 0.4), 4);
    this.pos = new THREE.Vector3().fromArray(rec.pos || [0, 0, 0]);
    this.r = Math.max(0.3, rec.r || 3);
    const look = rec.look;
    const blink = look === 'c4' || look === 'mine';
    this.mat = S.zoneMaterial(look, hdr(this.color, look === 'darkness' ? 1 : 1.5), hdr(this.color2, 2));
    this.disc = S.mesh(S.geo.disc, this.mat, look === 'darkness' || look === 'smoke' ? 10 : 9);
    this.disc.position.copy(this.pos).y += 0.03;
    this.disc.scale.setScalar(blink ? 0.35 : this.r);
    if (['seal', 'occult', 'holy', 'hypno'].includes(look)) {
      this.sigil = S.sigilMesh(look === 'hypno' ? 'music' : look === 'holy' ? 'holy' : look, hdr(this.color, 1.6), this.r);
      this.sigil.position.copy(this.pos).y += 0.05;
      this.sigilMat = this.sigil.userData.mat;
    }
    if (look === 'mine') {
      this.laserMat = S.beamMaterial(hdr(this.color, 2), hdr(this.color, 4), { scroll: 0, noise: 0 });
      this.laser = S.mesh(S.geo.beam, this.laserMat);
      this.la = this.pos.clone().setY(this.pos.y + 0.12);
      this.lb = this.pos.clone().add(new THREE.Vector3(this.r, 0.12, 0));
    }
  }
  end() { this.ending = true; }
  tick(dt) {
    const S = this.S, L = this.rec.look;
    this.t += dt;
    this.fade = this.ending ? Math.max(0, this.fade - dt * 1.2) : Math.min(1, this.fade + dt * 2.5);
    if (this.ending && this.fade <= 0) return false;
    const f = this.fade, p = this.pos, r = this.r;
    this.mat.uniforms.uTime.value = this.t; this.mat.uniforms.uFade.value = f;
    // V9 (1.4c): disco/sigilo da área acima da neve acumulada (acompanha enquanto acumula ou derrete)
    if ((this._liftT = (this._liftT ?? 9) + dt) > 0.5) {
      this._liftT = 0;
      const lf = snowLift(p.x, p.z, p.y, r);
      this.disc.position.y = p.y + 0.03 + lf;
      if (this.sigil) this.sigil.position.y = p.y + 0.05 + lf;
    }
    if (this.sigil) { this.sigil.rotation.y += dt * 0.5; this.sigilMat.color.copy(this.color).multiplyScalar(1.6 * f); }
    if (this.laser) { this.la.set(p.x, p.y + 0.12, p.z); const a = this.t * 0.8; this.lb.set(p.x + Math.cos(a) * r, p.y + 0.12, p.z + Math.sin(a) * r); S.setBeam(this.laser, this.la, this.lb, 0.006); this.laserMat.uniforms.uFade.value = 0.8 * f; }
    const q = S.quality * (this.rec.particles ?? 1);
    const rate = (k, perSec) => { const v = (this.acc[k] || 0) + perSec * q * dt * Math.max(1, r * r / 9); const n = Math.floor(v); this.acc[k] = v - n; return n; };
    const rnd = () => { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r; return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d]; };
    switch (L) {
      case 'fire': case 'flare': {
        const n = rate('f', L === 'flare' ? 8 : 40);
        for (let i = 0; i < n; i++) { const [x, z] = L === 'flare' ? [p.x, p.z] : rnd(); S.add.emit(x, p.y + 0.05, z, (Math.random() - 0.5) * 0.3, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.4, 0.35, 0.08, this.hot, this.c1, 1, 0, { shape: SHAPE.flame, rot: 0 }); }
        if (rate('s', 5)) { const [x, z] = rnd(); S.norm.emit(x, p.y + 0.6, z, 0, 0.6, 0, 2.4, 0.4, 1.6, new THREE.Color(0.2, 0.19, 0.19), null, 0.35, 0, { shape: SHAPE.cloud }); }
        if (L === 'flare') { S.add.emit(p.x, p.y + 0.15, p.z, 0, 0, 0, 0.05, 0.9, 0.9, hdr(this.color, 3 + Math.random()), null, 1, 1, { shape: SHAPE.glow }); }
        break;
      }
      case 'ice': if (rate('i', 10)) { const [x, z] = rnd(); S.norm.emit(x, p.y + 0.1, z, 0, 0.1, 0, 2, 0.3, 1, WHITE, null, 0.3, 0, { shape: SHAPE.cloud }); } break;
      case 'vines': {
        const n = rate('v', 10);
        for (let i = 0; i < n; i++) { const [x, z] = rnd(); S.add.emit(x, p.y + 0.05, z, 0, 0.4 + Math.random() * 0.4, 0, 1.2, 0.18, 0.12, this.c1, null, 1, 0, { shape: glyph('LEAF'), spin: 4, sway: 0.6 }); }
        break;
      }
      case 'darkness': if (rate('d', 8)) { const [x, z] = rnd(); S.norm.emit(x, p.y + 0.3 + Math.random() * 1.5, z, 0, 0.1, 0, 3, 1, 2.2, DARK, null, 0.7, 0, { shape: SHAPE.cloud, sway: 0.3 }); } break;
      case 'hypno': { const n = rate('h', 14); for (let i = 0; i < n; i++) { const [x, z] = rnd(); const c = new THREE.Color().setHSL(Math.random(), 0.9, 0.6).multiplyScalar(2.5); S.add.emit(x, p.y + 0.3 + Math.random() * 1.6, z, 0, 0.2, 0, 1.3, 0.12, 0.05, c, c, 1, 0, { shape: SHAPE.star, flicker: true, sway: 1 }); } break; }
      case 'seal': case 'occult': case 'holy': { const n = rate('o', 10); for (let i = 0; i < n; i++) { const [x, z] = rnd(); S.add.emit(x, p.y + 0.05, z, 0, 0.8 + Math.random() * 0.8, 0, 1.1, 0.1, 0.03, this.hot, this.c1, 1, 0, { shape: L === 'occult' ? glyph('ᚱ') : SHAPE.star, flicker: true }); } break; }
      case 'heal': { const n = rate('he', 8); for (let i = 0; i < n; i++) { const [x, z] = rnd(); S.add.emit(x, p.y + 0.1, z, 0, 0.6, 0, 1.2, 0.16, 0.1, this.c1, null, 1, 0, { shape: Math.random() < 0.5 ? glyph('✚') : SHAPE.pixel }); } break; }
      case 'smoke': { const n = rate('sm', 6); for (let i = 0; i < n; i++) { const [x, z] = rnd(); S.norm.emit(x, p.y + 0.3 + Math.random() * 1.2, z, (Math.random() - 0.5) * 0.2, 0.08, (Math.random() - 0.5) * 0.2, 3.5, 1.4, 2.6, this.color, null, 0.7 * f, 0, { shape: SHAPE.cloud, sway: 0.2 }); } break; }
      case 'c4': case 'mine': {
        const on = (this.t * 1.5) % 1 < 0.5;
        S.add.emit(p.x, p.y + 0.12, p.z, 0, 0, 0, 0.04, on ? 0.35 : 0.12, on ? 0.35 : 0.12, hdr(this.color, on ? 5 : 1.2), null, 1, 1, { shape: SHAPE.glow });
        S.norm.emit(p.x, p.y + 0.06, p.z, 0, 0, 0, 0.04, 0.28, 0.28, new THREE.Color(0.12, 0.13, 0.11), null, 1, 1, { shape: SHAPE.pixel });
        break;
      }
      default: break;
    }
    return true;
  }
  dispose() { const S = this.S; S.remove(this.disc); if (this.sigil) S.remove(this.sigil); if (this.laser) S.remove(this.laser); }
}

class SummonFx {
  constructor(S, rec, ownerId) {
    this.S = S; this.rec = rec; this.ownerId = ownerId; this.t = 0; this.fade = 0; this.ending = false; this.acc = {};
    this.color = col(rec.color || '#9be7ff'); this.c1 = hdr(this.color, 2);
    this.pos = new THREE.Vector3().fromArray(rec.pos || [0, 0, 0]);
    const h = (rec.size || 1) * (rec.fly ? 0.7 : 1.15);
    this.h = h;
    this.em = S.emojiMesh(rec.emoji || '👻', h, hdr(this.color, 1.3));
    this.delay = Math.max(0, ((rec.since || 0) + 900 - serverNow(S.app)) / 1000);
  }
  end() { this.ending = true; }
  tick(dt) {
    const S = this.S, L = this.rec.look;
    this.t += dt;
    if (this.t < this.delay) { this.em.visible = false; return true; }
    this.em.visible = true;
    this.fade = this.ending ? Math.max(0, this.fade - dt * 1.5) : Math.min(1, this.fade + dt * 1.5);
    if (this.ending && this.fade <= 0) return false;
    const p = this.pos, f = this.fade;
    const y = p.y + (this.rec.fly ? 1.9 + Math.sin(this.t * 2.2) * 0.15 : this.h * 0.5 + Math.abs(Math.sin(this.t * 2)) * 0.04);
    this.em.position.set(p.x, y, p.z);
    S.billboard(this.em);
    const mats = this.em.userData.mats;
    mats[0].opacity = (L === 'shadow' ? 0.35 : 0.75) * f * (0.85 + 0.15 * Math.sin(this.t * 5));
    mats[1].opacity = (L === 'shadow' ? 0.25 : L === 'tech' ? 0.95 : 0.55) * f;
    if (L === 'shadow') mats[1].color.setRGB(0.15, 0.1, 0.25); else mats[1].color.setRGB(1, 1, 1);
    const q = S.quality * (this.rec.particles ?? 1);
    const v = (this.acc.w || 0) + (L === 'tech' ? 6 : 14) * q * dt;
    const n = Math.floor(v); this.acc.w = v - n;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, r = 0.25 + Math.random() * 0.25;
      if (L === 'shadow') S.norm.emit(p.x + Math.cos(a) * r, y - this.h * 0.3, p.z + Math.sin(a) * r, 0, 0.4, 0, 1, 0.2, 0.6, DARK, null, 0.5, 0, { shape: SHAPE.cloud });
      else if (L === 'tech') S.add.emit(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, 0, -0.3, 0, 0.6, 0.05, 0.03, this.c1, null, 1, 0, { shape: SHAPE.pixel, flicker: true });
      else if (L === 'eldritch') S.add.emit(p.x + Math.cos(a) * r * 2, p.y + 0.05, p.z + Math.sin(a) * r * 2, -Math.cos(a) * 0.2, 1 + Math.random(), -Math.sin(a) * 0.2, 0.9, 0.18, 0.03, this.c1, DARK, 1, 0, { shape: SHAPE.soft, sway: 2 });
      else S.add.emit(p.x + Math.cos(a) * r, y - this.h * 0.4 + Math.random() * this.h * 0.8, p.z + Math.sin(a) * r, 0, 0.35, 0, 0.9, 0.08, 0.02, this.c1, null, 0.9, 0, { shape: SHAPE.glow });
    }
    return true;
  }
  dispose() { this.S.disposeGroup(this.em); }
}

class MarkFx {
  constructor(S, rec, casterId) {
    this.S = S; this.rec = rec; this.casterId = casterId; this.t = 0; this.fade = 0; this.ending = false;
    this.color = col(rec.color || '#9b59b6');
    const kind = rec.look === 'hunter' || rec.look === 'weakness' ? 'target' : rec.look === 'charm' ? 'music' : 'hex';
    if (rec.look === 'laser') {
      this.mat = S.beamMaterial(hdr(this.color, 3), hdr(this.color, 6), { scroll: 0, noise: 0 });
      this.beam = S.mesh(S.geo.beam, this.mat);
      this.a = new THREE.Vector3(); this.b = new THREE.Vector3();
    } else {
      this.sigil = S.sigilMesh(kind, hdr(this.color, 2), 0.32);
      this.mat = this.sigil.userData.mat;
    }
    this.tmp = new THREE.Vector3();
  }
  end() { this.ending = true; }
  tick(dt) {
    const S = this.S;
    this.t += dt;
    this.fade = this.ending ? Math.max(0, this.fade - dt * 2) : Math.min(1, this.fade + dt * 2);
    if (this.ending && this.fade <= 0) return false;
    const tv = S.view(this.rec.targetId);
    const vis = !!tv && tv.root.visible;
    if (this.beam) {
      const cv = S.view(this.casterId);
      this.beam.visible = vis && !!cv && cv.root.visible;
      if (!this.beam.visible) return true;
      S.chest(this.casterId, null, null, this.a); S.chest(this.rec.targetId, null, null, this.b); this.b.y += 0.25;
      S.setBeam(this.beam, this.a, this.b, 0.006);
      this.mat.uniforms.uFade.value = 0.7 * this.fade;
      S.add.emit(this.b.x, this.b.y, this.b.z, 0, 0, 0, 0.04, 0.1, 0.1, hdr(this.color, 6), null, 1, 1, { shape: SHAPE.glow });
      return true;
    }
    this.sigil.visible = vis;
    if (!vis) return true;
    const h = tv.e?.size?.[1] || 1.7;
    this.sigil.position.copy(tv.displayPos).y += h + 0.38 + Math.sin(this.t * 2) * 0.04;
    this.sigil.rotation.y += dt * 1.2;
    this.mat.color.copy(this.color).multiplyScalar(2 * this.fade * (0.75 + 0.25 * Math.sin(this.t * 4)));
    if (Math.random() < dt * 4) {
      const p = this.sigil.position;
      S.add.emit(p.x + (Math.random() - 0.5) * 0.5, p.y, p.z + (Math.random() - 0.5) * 0.5, 0, -0.4, 0, 0.8, 0.08, 0.02, hdr(this.color, 2.5), null, 1, 0, { shape: this.rec.look === 'charm' ? glyph('♥') : SHAPE.star });
    }
    return true;
  }
  dispose() { const S = this.S; if (this.beam) S.remove(this.beam); if (this.sigil) S.remove(this.sigil); }
}

// ============================================================================ instalação
export function installPersistent(app, S) {
  const auras = new Map();   // view → Map(key → TokenAura)
  const world = new Map();   // chave → objeto (zona/invocação/marca)
  let dirty = true;

  const syncToken = view => {
    const e = view.e;
    const active = e?.class?.active || {};
    let m = auras.get(view);
    for (const [key, rec] of Object.entries(active)) {
      if (!rec || !alive(app, rec) || !LOOKS[rec.look]) continue;
      if (!m) auras.set(view, (m = new Map()));
      const cur = m.get(key);
      if (cur && !cur.ending && cur.rec.look === rec.look) { cur.setRec(rec); continue; }
      if (cur) { cur.dispose(); m.delete(key); }
      try { m.set(key, new TokenAura(S, view, key, rec)); } catch (err) { console.warn('[classes] aura', err); }
    }
    if (m) for (const [key, a] of m) { const rec = active[key]; if (!rec || !alive(app, rec) || rec.look !== a.rec.look) a.end(); }
  };

  registerTokenAddon({
    create(view) { syncToken(view); dirty = true; },
    update(view, e, changes) {
      if (!changes || Object.keys(changes).some(k => k === 'class' || k.startsWith('class.'))) { syncToken(view); dirty = true; }
    },
    tick(view, dt, t) {
      const m = auras.get(view);
      if (!m || !m.size) return;
      for (const [key, a] of m) {
        if (!a.ending && !alive(app, a.rec)) a.end();
        let ok = false;
        try { ok = a.tick(dt, t); } catch (err) { console.warn('[classes] aura', err); }
        if (!ok) { a.dispose(); m.delete(key); }
      }
    },
    dispose(view) { const m = auras.get(view); if (m) { for (const a of m.values()) a.dispose(); auras.delete(view); } dirty = true; },
  });

  const rebuild = () => {
    dirty = false;
    const want = new Map();
    for (const v of app.scenes?.tokens?.() || []) {
      const c = v.e?.class;
      if (!c) continue;
      for (const z of c.zones || []) if (alive(app, z)) want.set(`${v.e.id}|z|${z.id}`, ['z', z, v.e.id]);
      for (const s of c.summons || []) if (alive(app, s)) want.set(`${v.e.id}|s|${s.id}`, ['s', s, v.e.id]);
      for (const k of c.marks || []) if (alive(app, k)) want.set(`${v.e.id}|m|${k.id}`, ['m', k, v.e.id]);
    }
    for (const [key, obj] of world) if (!want.has(key) && !obj.ending) obj.end();
    for (const [key, [kind, rec, owner]] of want) {
      const cur = world.get(key);
      if (cur && !cur.ending) {
        if (kind !== 'm' && rec.pos && cur.pos && (rec.pos[0] !== cur.pos.x || rec.pos[2] !== cur.pos.z)) cur.pos.fromArray(rec.pos);
        cur.rec = rec;
        continue;
      }
      if (cur) { cur.dispose(); world.delete(key); }
      try { world.set(key, kind === 'z' ? new ZoneFx(S, rec) : kind === 's' ? new SummonFx(S, rec, owner) : new MarkFx(S, rec, owner)); } catch (err) { console.warn('[classes] persistente', err); }
    }
  };

  app.store.on?.('load', () => { dirty = true; });
  app.store.on?.('view.scene', () => { dirty = true; });
  let sweep = 0;
  app.frameHooks.push(dt => {
    if (dirty) rebuild();
    if ((sweep += dt) > 1) { sweep = 0; for (const o of world.values()) if (!o.ending && !alive(app, o.rec)) o.end(); }
    for (const [key, o] of world) {
      let ok = false;
      try { ok = o.tick(Math.min(dt, 0.1)); } catch (err) { console.warn('[classes] persistente', err); }
      if (!ok) { o.dispose(); world.delete(key); }
    }
  });

  return {
    refresh() { dirty = true; for (const v of app.scenes?.tokens?.() || []) syncToken(v); },
    stats: () => ({ auras: [...auras.values()].reduce((n, m) => n + m.size, 0), world: world.size }),
    /** Posições das invocações vivas de um token (para "Torreta: disparar"). */
    summonsOf(tokenId) { return [...world.entries()].filter(([k, o]) => k.startsWith(tokenId + '|s|') && !o.ending).map(([, o]) => o.pos.clone()); },
  };
}
