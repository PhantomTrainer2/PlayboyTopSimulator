// Desmembramento (pedido 49): token.limbs = { armL, armR, legL, legR, head } (membros perdidos), só em tokens
// com token.gore.dismember = true (o MESTRE liga/desliga em cada token). Quando acontece:
//  - golpe cortante (mais chance no golpe pesado/crítico) ou explosão forte, com o alvo morto ou com PV baixo;
//  - o servidor manda o fx 'gore.limb' ANTES de gravar o estado: cada cliente recorta o membro da imagem
//    atual do token (ainda inteira), e o pedaço voa com física, gira, quica e fica no chão sangrando;
//  - o toco jorra sangue em pulsos (artéria) e ganha um "toco" desenhado no ferimento (wounds.js);
//  - o pacote A deixa de desenhar o membro no boneco ('doll'); em imagens comuns o membro é recortado por
//    uma máscara no shader (wounds.js).
import * as THREE from 'three';
import { LIMBS, LIMB_REGION, rng } from './rules.js';
import { moldMaterial } from './warm.js';
import { playDismember, playSplat } from './sounds.js';
import { silhouetteBox, limbRegion } from './wounds.js';

const G = 9.8;
const DEAD = new Set(['morto', 'morta', 'morte', 'dead']);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _cr = new THREE.Vector3();

let _plane = null;
const plane = () => (_plane ||= new THREE.PlaneGeometry(1, 1));
let _tpl = null;
/** Material-modelo dos membros (cada membro clona com a própria textura — mesmo programa de shader). */
function tplMat() {
  if (_tpl) return _tpl;
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _tpl = new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.75, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.35 });
  return _tpl;
}
let _meatGeo = null, _meatMat = null;
const meat = () => [(_meatGeo ||= new THREE.CapsuleGeometry(0.06, 0.32, 4, 8)), (_meatMat ||= new THREE.MeshStandardMaterial({ color: 0x8a1a16, roughness: 0.45, metalness: 0 }))];

/** Recorta o membro da imagem atual do token (canvas) e pinta a ponta cortada de vermelho. */
function cropLimb(app, view, limb) {
  const mat = view.mesh?.material;
  const tex = mat?.map, img = tex?.image;
  const iw = img?.width || img?.videoWidth, ih = img?.height || img?.videoHeight;
  if (!iw || !ih) return null;
  // região relativa à silhueta (pixels opacos) do quadro atual — serve para imagens com margem e para o boneco
  const box = silhouetteBox(view, true);
  view._silBox = box;
  const reg = app.characters?.limbRegion?.(view, limb) || limbRegion(limb, box);
  if (!reg) return null;
  const ox = tex.offset?.x || 0, oy = tex.offset?.y || 0, rx = tex.repeat?.x ?? 1, ry = tex.repeat?.y ?? 1;
  const flip = tex.flipY !== false;
  const u0 = ox + reg.u0 * rx, u1 = ox + reg.u1 * rx;
  const v0 = oy + reg.v0 * ry, v1 = oy + reg.v1 * ry;
  const sx = u0 * iw, sw = (u1 - u0) * iw;
  const sy = (flip ? 1 - v1 : v0) * ih, sh = (v1 - v0) * ih;
  if (sw < 2 || sh < 2) return null;
  const W = 128, H = Math.max(32, Math.min(256, Math.round(128 * sh / sw)));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  try { g.drawImage(img, sx, sy, sw, sh, 0, 0, W, H); } catch { return null; }
  // há pixels? (membro pode já não estar desenhado)
  let opaque = 0;
  try { const d = g.getImageData(0, 0, W, H).data; for (let i = 3; i < d.length; i += 16) if (d[i] > 100) opaque++; } catch { opaque = 1; }
  if (opaque < 6) return null;
  // corte: vermelho vivo do lado da junta
  g.globalCompositeOperation = 'source-atop';
  const jx = ((reg.ju - reg.u0) / (reg.u1 - reg.u0)) * W, jy = (1 - (reg.jv - reg.v0) / (reg.v1 - reg.v0)) * H;
  const gr = g.createRadialGradient(jx, jy, 0, jx, jy, Math.max(W, H) * 0.32);
  gr.addColorStop(0, 'rgba(150,8,10,0.95)'); gr.addColorStop(0.45, 'rgba(110,0,4,0.7)'); gr.addColorStop(1, 'rgba(90,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(235,225,205,0.9)'; g.beginPath(); g.arc(Math.min(W - 6, Math.max(6, jx)), Math.min(H - 6, Math.max(6, jy)), 4, 0, 6.283); g.fill(); // osso
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, w: reg.u1 - reg.u0, h: reg.v1 - reg.v0, reg };
}

export function installLimbs(app, { drops, trails, debris } = {}) {
  const st = app.store;
  const parts = []; // membros voando/no chão
  moldMaterial(tplMat());
  { const [g, m] = meat(); moldMaterial(m); void g; }
  const now = () => performance.now() / 1000;
  const isDead = e => e.pose === 'dead' || (st.actor(e.actorId)?.effects || e.effects || []).some(f => DEAD.has(String(f.conditionId).toLowerCase())) || !!app.scenes.isDead?.(e);

  /** Decide (no cliente de quem bateu / anfitrião) se o golpe arranca algo; pede ao servidor. */
  function maybeDismember(id, { type, amount = 0, crit = false, heavy = false, hpAfter = null, from = null, point = null, power = 0 } = {}) {
    const t = st.entity(id);
    if (!t || t.kind !== 'token' || !t.gore?.dismember || t.bleeds === false) return false;
    const cut = type === 'cortante' || type === 'sangue';
    const boom = type === 'explosao';
    if (!cut && !boom) return false;
    const max = app.scenes.getBars?.(t)?.[0]?.max;
    const dead = (hpAfter !== null && hpAfter <= 0) || isDead(t);
    const low = !dead && hpAfter !== null && max > 0 && hpAfter / max <= 0.25;
    if (!dead && !low && !(boom && amount >= 28)) return false;
    let chance = cut ? (dead ? 0.5 : 0.22) * (heavy || crit ? 1.6 : 1) * Math.min(1.4, 0.55 + amount / 14) : (dead ? 0.92 : 0.4) * Math.min(1.5, amount / 16);
    if (Math.random() > chance) return false;
    const avail = LIMBS.filter(l => !t.limbs?.[l] && (l !== 'head' || dead));
    if (!avail.length) return false;
    const pickOf = list => { const a = list.filter(l => avail.includes(l)); return a.length ? a[Math.floor(Math.random() * a.length)] : avail[Math.floor(Math.random() * avail.length)]; };
    let limbs;
    if (cut) {
      const r = Math.random();
      limbs = [pickOf(r < 0.55 ? ['armL', 'armR'] : r < 0.8 && dead && (heavy || crit) ? ['head'] : ['legL', 'legR'])];
    } else {
      const n = Math.min(avail.length, 1 + (amount > 30 ? 1 : 0) + (amount > 50 && dead ? 1 : 0));
      limbs = avail.slice().sort(() => Math.random() - 0.5).slice(0, n);
    }
    app.socket.request('gore.limb', { sceneId: st.viewSceneId, tokenId: id, limbs, from, power: boom ? Math.min(2.6, 0.8 + amount / 25) : (heavy || crit ? 1.3 : 1) }).catch(() => { });
    return true;
  }

  /** Mestre: arrancar à força (menu). */
  function sever(id, limb, from = null) {
    return app.socket.request('gore.limb', { sceneId: st.viewSceneId, tokenId: id, limbs: [limb], from, force: true, power: 1.2 }).catch(err => app.toast(err.message, 'error'));
  }
  function restore(id) { return app.socket.request('gore.limbs', { sceneId: st.viewSceneId, tokenId: id }).catch(err => app.toast(err.message, 'error')); }

  // ------------------------------------------------------------ membro voando (todos os clientes)
  app.registerFx('gore.limb', fx => {
    if (app.settings?.destrHideBlood) return;
    const view = app.scenes.view(fx.id);
    if (!view) return;
    const [W, H] = view.e.size || [1, fx.h || 1.6];
    const cam = app.engine.camera;
    const right = _cr.set(1, 0, 0).applyQuaternion(cam.quaternion).setY(0);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    right.normalize();
    let first = true;
    for (const L of fx.limbs || []) {
      const crop = cropLimb(app, view, L.l);
      const reg = crop?.reg || limbRegion(L.l, view._silBox || silhouetteBox(view, true)) || LIMB_REGION[L.l];
      const joint = view.displayPos.clone().addScaledVector(right, (reg.ju - 0.5) * W).add(new THREE.Vector3(0, reg.jv * H, 0));
      let mesh;
      if (crop) {
        const m = tplMat().clone();
        m.map = crop.tex;
        mesh = new THREE.Mesh(plane(), m);
        mesh.scale.set(Math.max(0.12, crop.w * W), Math.max(0.12, crop.h * H), 1);
      } else {
        const [g, m] = meat();
        mesh = new THREE.Mesh(g, m);
        mesh.scale.setScalar(L.l === 'head' ? 0.9 : 1.2);
      }
      mesh.castShadow = false; // sombra de material com recorte = outra variante de shader; o membro é pequeno
      mesh.userData.noPick = true;
      mesh.userData.noAO = true;
      const c = joint.clone().add(new THREE.Vector3(((reg.u0 + reg.u1) / 2 - reg.ju) * W, ((reg.v0 + reg.v1) / 2 - reg.jv) * H, 0));
      mesh.position.copy(c);
      mesh.lookAt(cam.position);
      app.engine.scene.add(mesh);
      const R = rng(L.s || 1);
      const floor = app.scenes.surfaceHeightAt?.(c.x + L.v[0] * 0.6, c.z + L.v[2] * 0.6, c.y + 0.5, fx.id) ?? view.displayPos.y;
      parts.push({ mesh, own: !!crop, v: new THREE.Vector3(...L.v), w: new THREE.Vector3(R() * 14 - 7, R() * 14 - 7, R() * 14 - 7), floor, t0: now(), rest: false, bounces: 0, lastDrop: 0, half: Math.max(mesh.scale.x, mesh.scale.y) * 0.25, joint, jointDir: new THREE.Vector3(L.v[0], 0.3, L.v[2]).normalize().negate(), pulses: 0 });
      // jato arterial do toco (no sentido oposto ao membro)
      spurt(joint, new THREE.Vector3(-L.v[0], 1.2, -L.v[2]).normalize(), 1.6);
      if (first) { playDismember(app, joint.toArray(), L.l === 'head'); first = false; }
      // pedaços de carne
      debris?.burst(joint, { count: 7, speed: [1.5, 3.5], up: 0.7, size: [0.03, 0.07], color: ['#5a0606', '#7a1010', '#3a0404', '#a04040'], floor: view.displayPos.y, planks: 0, life: 25 });
    }
    // tremor de leve + quadro de impacto avermelhado
    app.impactFrame?.(0.35, 70, [1, 0.2, 0.15]);
  });

  /** Jato de sangue (gotas que caem) — usado no toco e nos golpes fortes. */
  function spurt(o, dir, n = 1) {
    // V7 (44): jato arterial com física (cone estreito, névoa, gotas grossas que caem no chão de verdade)
    if (app.blood?.emit) { app.blood.emit(o, dir, Math.max(0.25, n * 0.6), { back: 0, drip: n > 0.6, fan: 0.22 }); trails?.smokePuff(o.clone(), { v: [dir.x * 0.5, 0.15, dir.z * 0.5], life: 0.6, s0: 0.1, s1: 0.4, c: [0.32, 0.01, 0.015], a: 0.3 }); return; }
    if (!drops) return;
    const count = Math.round(14 * n);
    for (let i = 0; i < count; i++) {
      const sp = 2.2 + Math.random() * 2.6;
      const v = new THREE.Vector3(dir.x + (Math.random() - 0.5) * 0.5, dir.y + (Math.random() - 0.3) * 0.4, dir.z + (Math.random() - 0.5) * 0.5).normalize().multiplyScalar(sp);
      drops.add(o.clone(), v, 0.5 + Math.random() * 0.4, 0.015 + Math.random() * 0.03, o.y - 2);
    }
    trails?.smokePuff(o, { v: [dir.x * 0.6, 0.2, dir.z * 0.6], life: 0.9, s0: 0.15, s1: 0.7, c: [0.45, 0.02, 0.02], a: 0.35 });
  }

  // ------------------------------------------------------------ física dos membros
  app.frameHooks.push(dt => {
    if (!parts.length) return;
    dt = Math.min(dt, 0.05);
    const tn = now();
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      const age = tn - p.t0;
      // pulsos arteriais do toco nos primeiros segundos
      if (p.pulses < 9 && age > 0.25 + p.pulses * 0.38) {
        p.pulses++;
        const tv = p.joint;
        spurt(tv, p.jointDir.clone().setY(0.9).normalize(), 0.55 * (1 - p.pulses / 10));
        if (p.pulses % 3 === 1) playSplat(app, tv.toArray(), 0.35);
      }
      if (!p.rest) {
        p.v.y -= G * dt;
        p.mesh.position.addScaledVector(p.v, dt);
        _ax.copy(p.w); const ang = _ax.length() * dt;
        if (ang > 0) { _q.setFromAxisAngle(_ax.normalize(), ang); p.mesh.quaternion.premultiply(_q); }
        if (tn - p.lastDrop > 0.035 && drops) { p.lastDrop = tn; drops.add(p.mesh.position.clone(), new THREE.Vector3((Math.random() - 0.5) * 0.4, -0.3, (Math.random() - 0.5) * 0.4), 0.6, 0.02, p.floor); }
        if (p.mesh.position.y <= p.floor + p.half * 0.3) {
          p.mesh.position.y = p.floor + p.half * 0.3;
          p.bounces++;
          if (p.bounces === 1) playSplat(app, p.mesh.position.toArray(), 0.6);
          if (Math.abs(p.v.y) < 1.5 || p.bounces > 2) {
            p.rest = true;
            // deita no chão
            p.mesh.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
            p.mesh.position.y = p.floor + 0.025;
          } else { p.v.y *= -0.3; p.v.x *= 0.5; p.v.z *= 0.5; p.w.multiplyScalar(0.5); }
        }
      }
      // some devagar depois de 2 minutos
      if (age > 120) {
        p.mesh.position.y -= dt * 0.05;
        if (age > 124) {
          p.mesh.removeFromParent();
          if (p.own) { p.mesh.material.map?.dispose(); p.mesh.material.dispose(); }
          parts.splice(i, 1);
        }
      }
    }
  });

  return { maybeDismember, sever, restore, spurt, parts };
}
