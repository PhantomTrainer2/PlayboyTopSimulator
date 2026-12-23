// Animações procedurais de tokens (qualquer mídia: imagem, spritesheet, vídeo ou modelo 3D):
// ataques com investida, recuo de tiro, conjuração, impacto com clarão vermelho, empurrão,
// esquiva, morte (cai e fica deitado), reviver, pulo, giro, reverência, tremer de medo…
// Mexe só em view.anim (camada livre do TokenView). Sincronizado via app.playFx({ type:'anim' }).
import * as THREE from 'three';

export const ANIMATIONS = [
  { id: 'attack-slash', label: 'Golpe lateral', icon: '🗡️' },
  { id: 'attack-thrust', label: 'Estocada', icon: '🤺' },
  { id: 'attack-overhead', label: 'Golpe de cima', icon: '🪓' },
  { id: 'attack-ranged', label: 'Disparo (recuo)', icon: '🔫' },
  { id: 'cast', label: 'Conjurar', icon: '✨' },
  { id: 'hit', label: 'Receber golpe', icon: '💢' },
  { id: 'hit-heavy', label: 'Golpe pesado (empurrão)', icon: '💥' },
  { id: 'dodge', label: 'Esquivar', icon: '💨' },
  { id: 'death', label: 'Morrer / cair', icon: '💀' },
  { id: 'revive', label: 'Levantar / reviver', icon: '❤️' },
  { id: 'jump', label: 'Pular', icon: '⤴️' },
  { id: 'spin', label: 'Girar', icon: '🌀' },
  { id: 'bow', label: 'Reverência', icon: '🙇' },
  { id: 'fear', label: 'Tremer de medo', icon: '😱' },
  { id: 'victory', label: 'Comemorar', icon: '🎉' },
];

const DURATION = {
  'attack-slash': 0.55, 'attack-thrust': 0.45, 'attack-overhead': 0.75, 'attack-ranged': 0.3, cast: 0.9,
  hit: 0.35, 'hit-heavy': 0.6, dodge: 0.45, death: 1.0, revive: 0.9, jump: 0.6, spin: 0.7, bow: 1.2, fear: 1.6, victory: 1.1,
};
// tempo (0..1) em que o golpe "acerta" — usado para sincronizar dano/efeitos
export const CONTACT = { 'attack-slash': 0.45, 'attack-thrust': 0.42, 'attack-overhead': 0.55, 'attack-ranged': 0.05, cast: 0.6 };
export function animDuration(name) { return DURATION[name] || 0.6; }

/** Condições que deixam o token deitado. */
export const DOWN_CONDITIONS = ['morto', 'morta', 'morte', 'dead', 'inconsciente', 'unconscious', 'morrendo', 'dying', 'caido', 'caído', 'prone'];

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
const ease = { out: k => 1 - Math.pow(1 - k, 3), inOut: k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2), back: k => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2) };

export class TokenAnimator {
  constructor(app) {
    this.app = app;
    this.state = new Map(); // tokenId → { tracks: [], down: null, flash: null }
    this._checkT = 0;
  }

  _st(id) {
    let s = this.state.get(id);
    if (!s) { s = { tracks: [], down: null, flash: null }; this.state.set(id, s); }
    return s;
  }

  isDown(id) { return !!this.state.get(id)?.down; }

  /** Inicia animação local. opts: { targetId, targetPoint:[x,y,z], duration, color } */
  play(tokenId, name, opts = {}) {
    const view = this.app.scenes.view(tokenId);
    if (!view || !view.anim) return 0;
    const s = this._st(tokenId);
    const dur = opts.duration || animDuration(name);
    // direção do alvo (ou de onde veio o golpe)
    let dir = null;
    const tv = opts.targetId && this.app.scenes.view(opts.targetId);
    const tp = tv ? tv.displayPos : (opts.targetPoint ? _v.set(...opts.targetPoint) : null);
    if (tp) { dir = new THREE.Vector3(tp.x - view.displayPos.x, 0, tp.z - view.displayPos.z); if (dir.lengthSq() < 1e-4) dir = null; else dir.normalize(); }
    if (!dir) { const f = view.e.facing || 0; dir = new THREE.Vector3(Math.cos(f), 0, Math.sin(f)); }
    if (name === 'death') {
      s.down = { amt: s.down?.amt || 0, target: 1, reason: 'manual', sawState: false, t: 0 };
      s.flash = { t: 0, dur: 0.5, color: new THREE.Color(1.6, 0.15, 0.1) };
      return dur;
    }
    if (name === 'revive') {
      if (s.down) s.down.target = 0;
      s.flash = { t: 0, dur: 0.8, color: new THREE.Color(0.3, 1.4, 0.5) };
      return dur;
    }
    s.tracks = s.tracks.filter(t => t.name !== name);
    s.tracks.push({ name, t: 0, dur, dir, seed: Math.random() * 10 });
    if (name === 'hit' || name === 'hit-heavy') s.flash = { t: 0, dur: name === 'hit' ? 0.3 : 0.45, color: new THREE.Color(opts.color || '#ff2a2a').multiplyScalar(1.6) };
    if (name === 'cast') s.flash = { t: 0, dur: 0.9, color: new THREE.Color(opts.color || '#a98bff').multiplyScalar(1.4), pulse: true };
    return dur;
  }

  update(dt) {
    const app = this.app;
    const cam = app.engine.camera;
    // estado persistente (morto/caído) a partir das condições — vale para quem entrou depois
    this._checkT -= dt;
    const check = this._checkT <= 0;
    if (check) this._checkT = 0.25;
    for (const view of app.scenes.tokens()) {
      const id = view.e.id;
      let s = this.state.get(id);
      if (check) {
        const dead = this._isDownByState(view.e);
        if (dead && (!s || !s.down)) { s = this._st(id); s.down = { amt: s.down?.amt || 0, target: 1, reason: 'state', sawState: true, t: 0 }; }
        else if (s?.down) {
          if (dead) s.down.sawState = true;
          else if (s.down.sawState && s.down.target === 1) { s.down.target = 0; s.flash = { t: 0, dur: 0.6, color: new THREE.Color(0.3, 1.3, 0.5) }; }
        }
      }
      if (!s) continue;
      this._apply(view, s, cam, dt);
      if (!s.tracks.length && !s.down && !s.flash) { this._reset(view); this.state.delete(id); }
    }
    for (const id of [...this.state.keys()]) if (!app.scenes.view(id)) this.state.delete(id);
  }

  _isDownByState(e) {
    try {
      // V7 (T, 3): corpo pendurado (corda/gancho) não deita no chão — a física e a pose dele cuidam disso
      if (e.rig && (e.rig.m === 'hang' || e.rig.m === 'feet')) return false;
      if (this.app.scenes.isDead(e)) return true;
      const fx = this.app.scenes.getEffects(e) || [];
      return fx.some(f => DOWN_CONDITIONS.includes(String(f.conditionId).toLowerCase()));
    } catch { return false; }
  }

  _reset(view) {
    view.anim.position.set(0, 0, 0);
    view.anim.quaternion.identity();
    view.anim.scale.set(1, 1, 1);
    this._setEmissive(view, null);
  }

  _apply(view, s, cam, dt) {
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    let scale = 1;
    // eixo "direita da câmera" (o billboard encara a câmera)
    cam.getWorldPosition(_v);
    const toCam = new THREE.Vector3(_v.x - view.displayPos.x, 0, _v.z - view.displayPos.z);
    if (toCam.lengthSq() < 1e-4) toCam.set(0, 0, 1);
    toCam.normalize();
    const camRight = new THREE.Vector3(toCam.z, 0, -toCam.x);
    const isModel = !!view.model && !view.mesh;
    const h = view.e.size?.[1] ?? 1.6;
    // W4 (44): boneco pintado com esqueleto — o corpo já faz o golpe pelo quadro; o grupo avança metade, sem inclinar nem girar
    const rig = !!(view.custom?.controller?.handLocal || view.custom?.controller?.paintedBody); // V9 (3.3): criatura também faz o golpe pelo quadro

    for (const tr of s.tracks) {
      tr.t += dt;
      const k = Math.min(1, tr.t / tr.dur);
      const d = tr.dir;
      const lean = (axisDir, ang) => { const axis = new THREE.Vector3().crossVectors(UP, axisDir).normalize(); if (axis.lengthSq() > 0) q.multiply(_q.setFromAxisAngle(axis, ang)); };
      switch (tr.name) {
        case 'attack-slash': case 'attack-thrust': {
          const thrust = tr.name === 'attack-thrust';
          const c = CONTACT[tr.name];
          const pk = (thrust ? 0.85 : 0.6) * (rig ? 0.5 : 1); // W4 (44): pico do avanço ×0,5 no boneco com rig
          let off;
          if (k < 0.3) off = -0.18 * (rig ? 0.5 : 1) * ease.out(k / 0.3);
          else if (k < c) off = THREE.MathUtils.lerp(-0.18 * (rig ? 0.5 : 1), pk, ease.out((k - 0.3) / (c - 0.3)));
          else if (k < c + 0.1) off = pk; // hit-stop
          else off = pk * (1 - ease.inOut((k - c - 0.1) / (1 - c - 0.1)));
          pos.addScaledVector(d, off);
          if (!rig) {
            lean(d, off * 0.35);
            if (!thrust) q.multiply(_q.setFromAxisAngle(UP, Math.sin(k * Math.PI) * 0.35));
          }
          break;
        }
        case 'attack-overhead': {
          const c = CONTACT[tr.name];
          const ok = rig ? 0.55 : 1; // W4 (44): boneco com rig — avanço ×0,55, sem subir nem inclinar (o quadro faz o arco)
          let off, rise, l;
          if (k < 0.35) { const u = ease.out(k / 0.35); off = -0.12 * u; rise = 0.28 * u; l = -0.3 * u; }
          else if (k < c) { const u = ease.out((k - 0.35) / (c - 0.35)); off = THREE.MathUtils.lerp(-0.12, 0.55, u); rise = THREE.MathUtils.lerp(0.28, -0.05, u); l = THREE.MathUtils.lerp(-0.3, 0.45, u); }
          else if (k < c + 0.1) { off = 0.55; rise = -0.05; l = 0.45; }
          else { const u = ease.inOut((k - c - 0.1) / (1 - c - 0.1)); off = 0.55 * (1 - u); rise = -0.05 * (1 - u); l = 0.45 * (1 - u); }
          if (rig) { rise = 0; l = 0; off *= ok; }
          pos.addScaledVector(d, off); pos.y += rise; lean(d, l);
          break;
        }
        case 'attack-ranged': {
          const u = k < 0.15 ? k / 0.15 : 1 - ease.out((k - 0.15) / 0.85);
          pos.addScaledVector(d, -0.14 * u); lean(d, -0.12 * u);
          break;
        }
        case 'cast': {
          const u = Math.sin(k * Math.PI);
          pos.y += 0.18 * u; scale *= 1 + 0.06 * u;
          q.multiply(_q.setFromAxisAngle(UP, Math.sin(k * Math.PI * 2) * 0.15));
          break;
        }
        case 'hit': {
          const u = 1 - k;
          pos.addScaledVector(d, -0.14 * Math.sin(k * Math.PI));
          pos.x += (Math.sin((tr.t + tr.seed) * 70) * 0.06) * u;
          pos.z += (Math.cos((tr.t + tr.seed) * 63) * 0.06) * u;
          lean(d, -0.18 * (rig ? 0.3 : 1) * Math.sin(k * Math.PI)); // W4 (44): ×0,3 no boneco com rig
          break;
        }
        case 'hit-heavy': {
          const back = k < 0.25 ? ease.out(k / 0.25) : 1 - ease.inOut((k - 0.25) / 0.75);
          pos.addScaledVector(d, -0.65 * back); pos.y += 0.15 * Math.sin(Math.min(1, k / 0.4) * Math.PI);
          lean(d, -0.45 * (rig ? 0.3 : 1) * back); // W4 (44)
          pos.x += Math.sin((tr.t + tr.seed) * 80) * 0.05 * (1 - k);
          break;
        }
        case 'dodge': {
          const u = Math.sin(k * Math.PI);
          pos.addScaledVector(camRight, 0.55 * u * (tr.seed > 5 ? 1 : -1)); pos.y += 0.08 * u;
          q.multiply(_q.setFromAxisAngle(toCam, -0.25 * u * (tr.seed > 5 ? 1 : -1)));
          break;
        }
        case 'jump': pos.y += 0.6 * Math.sin(k * Math.PI); scale *= 1 + 0.05 * Math.sin(k * Math.PI); break;
        case 'spin': q.multiply(_q.setFromAxisAngle(UP, ease.inOut(k) * Math.PI * 2)); break;
        case 'bow': {
          const u = k < 0.35 ? ease.out(k / 0.35) : k < 0.65 ? 1 : 1 - ease.inOut((k - 0.65) / 0.35);
          q.multiply(_q.setFromAxisAngle(camRight, 0.55 * u)); // inclina na direção da câmera
          break;
        }
        case 'fear': {
          const u = Math.sin(Math.min(1, k * 1.3) * Math.PI);
          scale *= 1 - 0.08 * u; pos.y -= 0.05 * u;
          pos.x += Math.sin(tr.t * 90 + tr.seed) * 0.025 * u; pos.z += Math.cos(tr.t * 77 + tr.seed) * 0.025 * u;
          break;
        }
        case 'victory': {
          pos.y += 0.35 * Math.abs(Math.sin(k * Math.PI * 2));
          q.multiply(_q.setFromAxisAngle(UP, k * Math.PI * 2));
          break;
        }
        default: break;
      }
    }
    s.tracks = s.tracks.filter(t => t.t < t.dur);

    // deitado (morto/caído/inconsciente): tomba para trás em relação à câmera
    if (s.down) {
      const D = s.down;
      const speed = D.target > D.amt ? 1.8 : 1.4;
      D.amt += Math.sign(D.target - D.amt) * Math.min(Math.abs(D.target - D.amt), dt * speed);
      const k = D.target === 1 ? ease.back(D.amt) : ease.inOut(D.amt);
      const ang = -1.42 * Math.max(0, Math.min(1.08, k));
      const tilt = new THREE.Quaternion();
      if (isModel) {
        const f = view.e.facing || 0;
        const fwd = new THREE.Vector3(Math.cos(f), 0, Math.sin(f));
        tilt.setFromAxisAngle(new THREE.Vector3().crossVectors(UP, fwd).normalize(), -ang);
      } else tilt.setFromAxisAngle(camRight, ang);
      q.premultiply(tilt);
      pos.y += 0.04 * D.amt;
      if (D.target === 0 && D.amt <= 0.001) s.down = null;
    }

    view.anim.position.copy(pos);
    view.anim.quaternion.copy(q);
    view.anim.scale.setScalar(scale);

    // clarão (vermelho no impacto, verde ao reviver, cor da magia)
    if (s.flash) {
      s.flash.t += dt;
      const k = Math.min(1, s.flash.t / s.flash.dur);
      const v = s.flash.pulse ? Math.sin(k * Math.PI) : (1 - k) * (1 - k);
      this._setEmissive(view, s.flash.color, v * 2.2);
      if (k >= 1) { s.flash = null; this._setEmissive(view, null); }
    }
    void h;
  }

  _setEmissive(view, color, intensity = 0) {
    const mats = [];
    if (view.mesh?.material) mats.push(view.mesh.material);
    if (view.model) view.model.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.push(m)); });
    for (const m of mats) {
      if (!m || !m.emissive) continue;
      if (color) {
        if (!m.userData._animEm) m.userData._animEm = { c: m.emissive.clone(), i: m.emissiveIntensity };
        m.emissive.copy(color);
        m.emissiveIntensity = (m.userData._animEm.i || 0) + intensity;
      } else if (m.userData._animEm) {
        m.emissive.copy(m.userData._animEm.c);
        m.emissiveIntensity = m.userData._animEm.i;
        delete m.userData._animEm;
      }
    }
  }
}

/** Toca a animação em todos os clientes. */
export function playTokenAnimation(app, tokenId, name, opts = {}) {
  app.playFx({ type: 'anim', tokenId, name, targetId: opts.targetId || null, targetPoint: opts.targetPoint || null, duration: opts.duration || null, color: opts.color || null });
  return animDuration(name);
}
