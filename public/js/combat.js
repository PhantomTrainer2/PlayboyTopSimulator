// Módulo "Combate com armas e animações": animações procedurais de token (golpes, reação, morte,
// esquiva, comemorar…), armas equipadas nos tokens (espadas, armas de fogo, arcos, cajados), ataques
// contra tokens/objetos/paredes com dano por tipo, sangue e marcas, impact frame, modo ação em 3ª
// pessoa ou mira livre e o painel 🗡️ Arsenal. Instalação: install(app) (ver modules.js).
import * as THREE from 'three';
import { h, contextMenu, openWindow, closeWindow, buildForm } from './ui/dom.js';
import { VFX_TYPES } from './engine/vfx.js';
import { TokenAnimator, ANIMATIONS, playTokenAnimation, animDuration, CONTACT } from './engine/tokenAnimator.js';
import { WeaponAttachments, playWeaponSound, getDamageType, damageTypes, weaponList, resolveWeapon, inkOf } from './engine/weapons.js';
import { ActionMode, meleeStrike, fireShot, toggleDrawn, tokenWeapon, castRay, killTarget, detonateCharges } from './engine/actionMode.js';
import { renderArsenalPanel, openEquipDialog, weaponIcon, equipWeapon } from './ui/panels/arsenalPanel.js';

const KNOWN_VFX = new Set(VFX_TYPES.map(v => v.id));
const FLESH = new Set(['cortante', 'perfurante', 'contundente', 'sangue']);
const TARGETABLE = new Set(['token', 'prop', 'door', 'wall', 'window']);
/** Base do modelo → tipo de recarga (sons). */
const RELOAD_BASE = { pistola: 1, revolver: 1, fuzil: 1, escopeta: 1, submetralhadora: 1, sniper: 1, arco: 1, besta: 1, bazuca: 1, lancafoguetes: 1, granada: 1, molotov: 1, dinamite: 1, c4: 1, fumaca: 1 };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function spawn(app, id, opts) {
  if (!id || !KNOWN_VFX.has(id)) return 0;
  try { return app.vfx.spawn(id, opts); } catch (err) { console.warn('[armas] vfx', id, err); return 0; }
}

function chestOf(view) {
  return view.displayPos.clone().add(new THREE.Vector3(0, (view.e.size?.[1] ?? 1.6) * 0.55, 0));
}

// ---------------------------------------------------------------- marcas (sangue no token, buracos de bala)
function splatTexture(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (kind === 'blood') {
    g.fillStyle = '#fff';
    const blob = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    blob(64, 64, 26);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 40;
      blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + Math.random() * (d < 34 ? 12 : 5));
    }
    for (let i = 0; i < 4; i++) { const x = 44 + Math.random() * 40; g.fillRect(x, 64, 3 + Math.random() * 4, 30 + Math.random() * 30); }
  } else {
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 60);
    grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.25, 'rgba(20,18,16,.95)'); grd.addColorStop(0.5, 'rgba(60,55,50,.5)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Marks {
  constructor(app) {
    this.app = app;
    this.blood = new Map(); // tokenId → [{ sprite, base, born }]
    this.holes = [];
    this.tex = {};
    this._v = new THREE.Vector3();
    this._c = new THREE.Vector3();
  }
  _t(kind) { return (this.tex[kind] ||= splatTexture(kind)); }

  addBlood(tokenId, color = '#7a0008') {
    const view = this.app.scenes.view(tokenId);
    if (!view?.anim) return;
    const list = this.blood.get(tokenId) || [];
    if (list.length >= 8) { const o = list.shift(); o.sprite.removeFromParent(); o.mat?.dispose(); }
    const [w, hh] = view.e.size || [1, 1.6];
    const mat = new THREE.SpriteMaterial({ map: this._t('blood'), color: new THREE.Color(color), transparent: true, depthWrite: false, rotation: Math.random() * Math.PI * 2 });
    const sp = new THREE.Sprite(mat);
    const s = (0.16 + Math.random() * 0.2) * Math.max(0.7, w);
    sp.scale.set(s, s, 1);
    sp.renderOrder = 6;
    sp.userData.noPick = true;
    const base = new THREE.Vector3((Math.random() - 0.5) * w * 0.45, hh * (0.3 + Math.random() * 0.5), 0);
    view.anim.add(sp);
    list.push({ sprite: sp, mat, base, born: performance.now() / 1000 });
    this.blood.set(tokenId, list);
  }

  clearBlood(tokenId) {
    for (const m of this.blood.get(tokenId) || []) { m.sprite.removeFromParent(); m.mat.dispose(); }
    this.blood.delete(tokenId);
  }

  addHole(point, from) {
    const p = new THREE.Vector3(...point);
    if (from) p.add(new THREE.Vector3(...from).sub(p).normalize().multiplyScalar(0.03));
    const hmat = new THREE.SpriteMaterial({ map: this._t('hole'), transparent: true, depthWrite: false, opacity: 0.9 });
    const sp = new THREE.Sprite(hmat);
    const s = 0.07 + Math.random() * 0.05;
    sp.scale.set(s, s, 1);
    sp.position.copy(p);
    sp.userData.noPick = true;
    this.app.engine.scene.add(sp);
    this.holes.push({ sprite: sp, mat: hmat, born: performance.now() / 1000 });
    if (this.holes.length > 160) { const o = this.holes.shift(); o.sprite.removeFromParent(); o.mat.dispose(); }
  }

  update() {
    const now = performance.now() / 1000;
    const cam = this.app.engine.camera;
    for (const [id, list] of this.blood) {
      const view = this.app.scenes.view(id);
      if (!view) { this.clearBlood(id); continue; }
      for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i];
        const age = now - m.born;
        if (age > 150) { m.sprite.removeFromParent(); m.mat.dispose(); list.splice(i, 1); continue; }
        m.mat.opacity = age > 130 ? (150 - age) / 20 : 0.92;
        // posicionada um pouco à frente do token (em direção à câmera) para não brigar com o billboard
        const wp = view.anim.localToWorld(this._v.copy(m.base));
        const toCam = this._c.copy(cam.position).sub(wp).normalize().multiplyScalar(0.12);
        m.sprite.position.copy(view.anim.worldToLocal(wp.add(toCam)));
        m.sprite.visible = view.root.visible;
      }
    }
    for (let i = this.holes.length - 1; i >= 0; i--) {
      const o = this.holes[i];
      const age = now - o.born;
      if (age > 240) { o.sprite.removeFromParent(); o.mat.dispose(); this.holes.splice(i, 1); }
      else if (age > 210) o.mat.opacity = 0.9 * (240 - age) / 30;
    }
  }
}

// ---------------------------------------------------------------- efeitos sincronizados
// W4 (44): boneco/PNG com esqueleto (handLocal) e arma 3D (não sprite) na mão, com ponta conhecida
function rigHeldWeapon(app, tokenId, view) {
  if (!view?.custom?.controller?.handLocal) return false;
  const h = app.arms?.attachments?.get?.(tokenId)?.holder;
  return !!(h && !h.userData.sprite && h.userData.tip);
}
function onWeaponFx(app, arms, fx) {
  const view = fx.tokenId ? app.scenes.view(fx.tokenId) : null;
  const at = view?.displayPos?.toArray();
  switch (fx.act) {
    case 'swing': {
      arms.attachments.swing(fx.tokenId, fx.style || 'slash', (fx.dur || 0.5) * 0.85);
      playWeaponSound(app, fx.sound || 'sword', at, 0.85);
      // V5 (41): arma japonesa → pincelada de tinta sumi-e seguindo a lâmina (no lugar do arco branco)
      const ink = fx.ink !== undefined ? fx.ink : inkOf(view ? tokenWeapon(app, view.e) : null);
      if (ink && app.inkTrails?.swing?.(fx.tokenId, { dur: fx.dur, contact: fx.contact, style: fx.style, color: ink, targetPoint: fx.targetPoint })) break;
      // W4 (44): boneco segurando arma 3D pelo esqueleto → rastro de aço seguindo a ponta (o arco branco fica só de reserva
      // para imagem comum e modelo 3D, onde não há ponta presa ao esqueleto)
      if (view && rigHeldWeapon(app, fx.tokenId, view) && app.inkTrails?.swing?.(fx.tokenId, { dur: fx.dur, contact: fx.contact, style: fx.style, color: fx.trail || '#e8f0ff', targetPoint: fx.targetPoint, steel: true })) break;
      setTimeout(() => {
        const v = app.scenes.view(fx.tokenId);
        if (!v) return;
        const c = chestOf(v);
        const tp = fx.targetPoint ? new THREE.Vector3(...fx.targetPoint) : c.clone().add(new THREE.Vector3(Math.cos(v.e.facing || 0), 0, Math.sin(v.e.facing || 0)));
        tp.y = c.y;
        spawn(app, 'slash-arc', { position: c.toArray(), target: tp.toArray(), color: fx.trail || '#ffffff', scale: Math.max(0.7, Math.min(1.6, (v.e.size?.[0] ?? 1))) * (fx.style === 'overhead' ? 1.15 : 1) });
      }, Math.max(0, (fx.contact || 0.2) * 1000 - 70));
      break;
    }
    case 'shot': {
      arms.attachments.recoil(fx.tokenId, fx.kind === 'firearm' ? 1 : 0.45);
      const from = fx.from;
      if (!from) break;
      const first = fx.ends?.[0];
      if (fx.kind !== 'bow') spawn(app, 'muzzle', { position: from, target: first, color: fx.muzzle, scale: fx.kind === 'magic' ? 1.3 : 1 });
      const speed = fx.kind === 'firearm' ? 160 : fx.kind === 'bow' ? 45 : 28;
      for (const end of fx.ends || []) spawn(app, 'tracer', { position: from, target: end, color: fx.tracer, speed });
      playWeaponSound(app, fx.sound || 'pistol', from, 1);
      if (fx.kind === 'magic' && fx.impact && first) {
        const d = Math.hypot(first[0] - from[0], first[1] - from[1], first[2] - from[2]);
        setTimeout(() => spawn(app, fx.impact, { position: [first[0], first[1] - 1, first[2]], color: fx.tracer, scale: 0.6 }), (d / speed) * 1000);
      }
      break;
    }
    case 'impact': {
      const pos = fx.position;
      if (pos && fx.damageType) {
        const dt = getDamageType(fx.damageType);
        const base = fx.base || [pos[0], pos[1] - 1, pos[2]];
        // V5 (41): golpe de arma japonesa → corte de tinta no alvo (no lugar do corte branco), sangue continua
        if (fx.ink && app.inkTrails?.enabled && FLESH.has(dt.id)) {
          const f = fx.from || base, dx = pos[0] - f[0], dz = pos[2] - f[2], dl = Math.hypot(dx, dz) || 1;
          // o meio do arco cruza o peito do alvo
          app.inkTrails.arc({ center: [pos[0] - dx / dl * 0.5, pos[1], pos[2] - dz / dl * 0.5], dir: [dx, dz], style: 'slash', radius: 0.62, dur: 0.11, color: fx.ink, ground: base[1], tilt: 0.9 });
          spawn(app, 'blood-burst', { position: base });
        } else if (app.vfx.spawnDamage) { try { app.vfx.spawnDamage(dt.id, { position: base, from: fx.from || undefined }); } catch (err) { console.warn(err); } }
        else for (const v of dt.vfx || []) spawn(app, v, { position: pos, color: dt.color });
        playWeaponSound(app, fx.sound || (FLESH.has(dt.id) ? 'flesh' : dt.sound || 'hit'), pos, 0.9);
        if (fx.targetId && FLESH.has(dt.id)) {
          arms.marks.addBlood(fx.targetId);
          spawn(app, 'blood-decal', { position: base, radius: 0.35 + Math.random() * 0.4 });
        }
      } else if (pos && fx.surface) {
        spawn(app, fx.surface, { position: pos });
        if (fx.mark) { spawn(app, 'bullet-impact', { position: pos }); arms.marks.addHole(pos, fx.from); }
        playWeaponSound(app, fx.sound || 'stone', pos, 0.8);
      }
      if (fx.impactFrame > 0) app.impactFrame(fx.impactFrame, 90, fx.color || [1, 1, 1]);
      break;
    }
    case 'reload': {
      arms.attachments.reloadAnim(fx.tokenId, fx.dur || 1.5);
      // recarga realista sincronizada (pente sai/entra, ferrolho, tambor, cartuchos...) — destruction/gunsynth.js
      const def = (fx.base && RELOAD_BASE[fx.base]) ? { base: fx.base, kind: fx.wkind } : (view ? tokenWeapon(app, view.e) : null);
      const pos = at ? [at[0], at[1] + 1.2, at[2]] : null;
      if (app.gunSounds && def) app.gunSounds.reload(def, pos, { dur: fx.dur || 1.5, empty: fx.empty !== false, rounds: fx.rounds || 6 });
      else playWeaponSound(app, 'reload', at, 0.8);
      break;
    }
    case 'draw':
      playWeaponSound(app, fx.sound || 'sword', at, 0.55);
      break;
  }
}

// ---------------------------------------------------------------- ataque dirigido (menu/diálogo)
function hitKindOf(e) {
  if (e.kind === 'token') return 'token';
  if (e.kind === 'prop') return 'prop';
  if (e.kind === 'wall') return 'wall';
  if (e.kind === 'window') return 'window';
  return 'door';
}
function materialOf(e) {
  if (e.kind === 'door') return e.material || 'wood';
  if (e.kind === 'window') return 'glass';
  return e.material?.preset === 'metal' ? 'metal' : (e.surface || e.material?.preset || e.material || 'stone');
}

/** Ponto a mirar no alvo (peito do token; ponto mais próximo do objeto/parede ao clique). */
function aimPointOf(app, view, near = null) {
  if (view.e.kind === 'token') return chestOf(view);
  const box = new THREE.Box3().setFromObject(view.content || view.root);
  if (box.isEmpty()) return view.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0));
  const ref = near ? near.clone() : box.getCenter(new THREE.Vector3());
  ref.y = Math.min(box.max.y, box.min.y + Math.min(1.2, (box.max.y - box.min.y) * 0.6));
  return box.clampPoint(ref, new THREE.Vector3());
}

function targetRadius(view) {
  if (view.e.kind !== 'token') return 0.2;
  return Math.max(view.e.collider?.radius ?? 0.35, (view.e.size?.[0] ?? 1) * 0.3);
}

/** Só animação e efeitos, sem dano (GM: encenação). */
async function animateOnly(app, av, tv, aim, def, opts) {
  const melee = !def || def.kind === 'melee';
  const dtype = getDamageType(opts.damageType || def?.damageType || 'contundente');
  const from = av.displayPos.toArray();
  const base = tv.displayPos ? tv.displayPos.toArray() : aim.toArray();
  if (melee) {
    const style = opts.style || def?.attacks?.[0] || 'slash';
    const anim = style === 'thrust' ? 'attack-thrust' : style === 'overhead' ? 'attack-overhead' : 'attack-slash';
    const dur = animDuration(anim);
    playTokenAnimation(app, av.e.id, anim, { targetId: tv.e.kind === 'token' ? tv.e.id : null, targetPoint: aim.toArray() });
    app.playFx({ type: 'weapon', act: 'swing', tokenId: av.e.id, style, dur, sound: def?.fx?.sound || 'whoosh', trail: def?.fx?.trail || '#ffffff', ink: inkOf(def), targetPoint: aim.toArray(), contact: CONTACT[anim] * dur });
    await sleep(CONTACT[anim] * dur * 1000);
  } else {
    const origin = app.arms.attachments.muzzleWorld(av.e.id) || chestOf(av);
    app.playFx({ type: 'weapon', act: 'shot', tokenId: av.e.id, kind: def.kind, from: origin.toArray(), ends: [aim.toArray()], muzzle: def.fx?.muzzle, tracer: def.fx?.tracer, sound: def.fx?.sound, damageType: dtype.id, impact: def.fx?.impact || null });
    playTokenAnimation(app, av.e.id, def.kind === 'magic' ? 'cast' : 'attack-ranged', { targetPoint: aim.toArray() });
    await sleep(140);
  }
  if (tv.e.kind === 'token') {
    playTokenAnimation(app, tv.e.id, opts.impact ? 'hit-heavy' : 'hit', { targetId: av.e.id, color: dtype.color });
    app.playFx({ type: 'weapon', act: 'impact', position: aim.toArray(), base, targetId: tv.e.id, from, damageType: dtype.id, impactFrame: opts.impact ? 0.8 : 0, ink: melee ? inkOf(def) || undefined : undefined });
    if (opts.forceKill) await killTarget(app, tv.e.id, av.e.name);
  } else {
    app.playFx({ type: 'weapon', act: 'impact', position: aim.toArray(), from, surface: 'stone-debris', impactFrame: opts.impact ? 0.6 : 0, mark: !melee });
  }
}

/**
 * Ataque completo do token `attackerId` contra `targetId` (token, objeto, porta ou parede):
 * vira para o alvo, avança se estiver fora do alcance corpo a corpo, anima o golpe/tiro, rola e
 * aplica o dano com tipo, reação/morte do alvo ou dano/quebra do objeto.
 * opts: { def, style, formula, damageType, visibleRoll, forceKill, forceBreak, impact, noDamage, approach, near }
 */
export async function attackTarget(app, attackerId, targetId, opts = {}) {
  const av = app.scenes.view(attackerId), tv = app.scenes.view(targetId);
  if (!av || !tv || attackerId === targetId) return null;
  const st = app.store;
  if (!st.isGM && !st.ownsEntity(av.e)) { app.toast('Você não controla este token.', 'error'); return null; }
  const dead = app.deadGate?.(av.e, { weapon: true }); // V5 (37): morto não ataca
  if (dead) { app.toast(dead, 'error'); return null; }
  if (!st.isGM && (opts.forceKill || opts.forceBreak)) opts = { ...opts, forceKill: false, forceBreak: false };
  const def = opts.def || tokenWeapon(app, av.e);
  const melee = !def || def.kind === 'melee';
  let aim = aimPointOf(app, tv, opts.near);
  // encarar o alvo
  const face = () => {
    const f = Math.atan2(aim.z - av.displayPos.z, aim.x - av.displayPos.x);
    av.e.facing = f;
    st.updateEntity(attackerId, { facing: +f.toFixed(3) }).catch(() => { });
    return f;
  };
  let f = face();
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  let dist = Math.max(0, flat(av.displayPos, aim) - (tv.e.kind === 'token' ? targetRadius(tv) : 0));
  if (opts.noDamage) { await animateOnly(app, av, tv, aim, def, opts); return { animated: true }; }
  // V8 (2.1b): ação do turno já gasta → recusa ANTES de andar até o alvo (o gasto de verdade vem logo antes dos dados)
  const pre = await app.combatSpend?.(attackerId, 'action', { dry: true });
  if (pre && !pre.ok) { app.toast(pre.reason, 'error'); return null; }
  const hit = { kind: hitKindOf(tv.e), id: tv.e.id, point: aim.clone(), material: materialOf(tv.e), distance: dist };
  const common = { formula: opts.formula || undefined, damageType: opts.damageType || undefined, visibleRoll: opts.visibleRoll !== false, forceKill: !!opts.forceKill, forceBreak: !!opts.forceBreak, def: opts.def || undefined };
  const FAR = 'Longe demais para realizar esta ação';
  let res;
  if (melee) {
    const reach = def?.range || 1.4;
    if (dist > reach + 0.25) {
      // V8 (2.1a): fora de combate continua aproximando; sem poder aproximar (combate com restrição, "avançar" desligado) → bloqueia
      const cmb = st.state?.combat;
      if (opts.approach === false || (!st.isGM && cmb?.active && cmb.settings?.restrict)) { app.toast(FAR, 'error'); return null; }
      // investida: avança até ficar ao alcance
      const dir = aim.clone().sub(av.displayPos).setY(0).normalize();
      const stopAt = aim.clone().addScaledVector(dir, -(Math.max(0.55, reach * 0.7) + (tv.e.kind === 'token' ? targetRadius(tv) : 0)));
      const from = av.displayPos.toArray();
      const y = app.scenes.surfaceHeightAt?.(stopAt.x, stopAt.z, from[1] + 0.6, attackerId) ?? from[1];
      let to = [stopAt.x, y, stopAt.z];
      try { to = app.physics.constrain(av.e, from, to).pos || to; } catch { /* sem física */ }
      try { await st.moveToken(attackerId, to.map(n => +n.toFixed(3)), f); }
      catch (err) { app.toast(FAR, 'error'); console.warn('[ataque] não foi possível aproximar:', err.message); return null; }
      await sleep(Math.min(1100, 250 + dist * 110));
      dist = Math.max(0, flat(new THREE.Vector3(...to), aim) - (tv.e.kind === 'token' ? targetRadius(tv) : 0));
      if (dist > reach + 0.5) { app.toast(FAR, 'error'); return null; } // V8 (2.1a): caminho bloqueado
      aim = aimPointOf(app, tv, opts.near);
      hit.point = aim.clone();
      f = face();
    }
    // V8 (2.1a): distância 3D real (a diferença de altura também conta) e só então o gasto da ação e os dados
    const farMsg = app.rangeGate?.(attackerId, tv.e.id, reach, { slack: 0.6 });
    if (farMsg) { app.toast(farMsg, 'error'); return null; }
    const wall = app.losGate?.(attackerId, tv.e.id); if (wall) { app.toast(wall, 'error'); return null; } // V9 (2.1g): antes de gastar a ação
    const spent = await app.combatSpend?.(attackerId, 'action');
    if (spent && !spent.ok) { app.toast(spent.reason, 'error'); return null; }
    const dir = aim.clone().sub(av.displayPos).setY(0).normalize();
    res = await meleeStrike(app, attackerId, { ...common, dir, targetHit: hit, style: opts.style || undefined });
  } else {
    // V8 (2.1a): alvo além do alcance da arma → "Longe demais…" (nenhum dado)
    const farMsg = app.rangeGate?.(attackerId, tv.e.id, def.range || 40, { slack: 0.5 });
    if (farMsg || dist > (def.range || 40) + 0.5) { app.toast(FAR, 'error'); return null; }
    const spent = await app.combatSpend?.(attackerId, 'action');
    if (spent && !spent.ok) { app.toast(spent.reason, 'error'); return null; }
    // linha de tiro: parede/porta/objeto no caminho recebe o disparo
    const origin = app.arms.attachments.muzzleWorld(attackerId) || chestOf(av);
    const d = aim.clone().sub(origin);
    const len = d.length();
    let targetHit = hit;
    if (len > 0.1) {
      const ray = castRay(app, origin, d.normalize(), len + 0.3, attackerId);
      if (ray.kind && ray.kind !== 'token' && ray.kind !== 'ground' && ray.id !== tv.e.id && ray.distance < len - 0.35) targetHit = ray;
    }
    res = await fireShot(app, attackerId, aim, { ...common, targetHit });
  }
  if (res && opts.impact) {
    app.playFx({ type: 'weapon', act: 'impact', position: aim.toArray(), impactFrame: 0.85, color: [1, 1, 1] });
  }
  return res;
}

/** Diálogo "Atacar com opções…" (alvo, arma, golpe, fórmula, tipo de dano, matar/quebrar). */
export function attackDialog(app, attackerId, targetId = null, near = null) {
  const st = app.store;
  const av = app.scenes.view(attackerId);
  if (!av) return;
  const gm = st.isGM;
  const eqDef = tokenWeapon(app, av.e);
  // alvos: tokens visíveis e objetos próximos
  const dist = v => av.displayPos.distanceTo(v.displayPos || v.root.position);
  const tokens = app.scenes.tokens().filter(v => v.e.id !== attackerId && v.root.visible).sort((a, b) => dist(a) - dist(b));
  const props = (app.scenes.viewsOf?.('prop') || []).filter(v => v.root.visible && dist(v) < 30).sort((a, b) => dist(a) - dist(b)).slice(0, 15);
  const myT = app.interaction.myTargets?.() || [];
  const o = {
    target: targetId || myT.find(id => id !== attackerId) || tokens.find(v => v.e.disposition === 'hostile')?.e.id || tokens[0]?.e.id || props[0]?.e.id || '',
    weapon: '', style: '', formula: '', damageType: '', visibleRoll: true, forceKill: false, forceBreak: false, impact: false, noDamage: false, approach: true,
  };
  const targetOpts = [
    ...tokens.map(v => [v.e.id, `♟️ ${v.e.name || 'Token'} — ${dist(v).toFixed(1)} m`]),
    ...props.map(v => [v.e.id, `📦 ${v.e.name || 'Objeto'} — ${dist(v).toFixed(1)} m`]),
  ];
  if (targetId && !targetOpts.some(t => t[0] === targetId)) {
    const te = st.entity(targetId);
    targetOpts.unshift([targetId, `🎯 ${te?.name || te?.kind || 'alvo'}`]);
  }
  const weapons = gm ? weaponList(app) : [];
  const fields = [
    { path: 'target', label: 'Alvo', type: 'select', options: targetOpts.length ? targetOpts : [['', '(nenhum alvo)']] },
    { path: 'weapon', label: 'Arma', type: 'select', options: [['', `${eqDef ? weaponIcon(eqDef) + ' ' + eqDef.name : '👊 Desarmado'} (equipada)`], ...weapons.filter(w => w.id !== eqDef?.id).map(w => [w.id, `${weaponIcon(w)} ${w.name}`])], show: () => gm },
    { path: 'style', label: 'Golpe', type: 'select', options: [['', 'Automático'], ['slash', '🗡️ Lateral'], ['thrust', '🤺 Estocada'], ['overhead', '🪓 De cima (pesado)']], show: x => { const d = x.weapon ? resolveWeapon(app, x.weapon) : eqDef; return !d || d.kind === 'melee'; } },
    { path: 'formula', label: 'Fórmula de dano', placeholder: `padrão: ${eqDef?.damage || '1d3'}` },
    { path: 'damageType', label: 'Tipo de dano', type: 'select', options: [['', '(da arma)'], ...damageTypes().map(d => [d.id, d.label])] },
    { path: 'visibleRoll', label: 'Mostrar rolagem no chat', type: 'checkbox' },
    { path: 'approach', label: 'Avançar até o alvo se estiver longe (corpo a corpo)', type: 'checkbox' },
    { path: 'impact', label: 'Impact frame (tela de impacto)', type: 'checkbox' },
    { path: 'noDamage', label: 'Só animação (sem dano)', type: 'checkbox', show: () => gm },
    { path: 'forceKill', label: '☠️ Matar alvo (golpe fatal)', type: 'checkbox', show: x => gm && st.entity(x.target)?.kind === 'token' },
    { path: 'forceBreak', label: '💥 Quebrar objeto', type: 'checkbox', show: x => gm && !!x.target && st.entity(x.target)?.kind !== 'token' },
  ];
  const form = buildForm(o, fields, (p, v) => { o[p] = v; form.refresh(); });
  const wid = 'attack-' + attackerId;
  const go = async () => {
    if (!o.target) return app.toast('Escolha um alvo.', 'error');
    const def = o.weapon ? resolveWeapon(app, o.weapon) : null;
    await attackTarget(app, attackerId, o.target, { ...o, def, near: o.target === targetId ? near : null });
  };
  const content = h('div',
    form,
    h('div', { style: { display: 'flex', gap: '6px', justifyContent: 'flex-end', marginTop: '10px' } },
      h('button', { onclick: () => closeWindow(wid) }, 'Fechar'),
      h('button.primary', { onclick: go }, '⚔️ Atacar')));
  openWindow(wid, { title: `⚔️ Ataque — ${av.e.name}`, content, width: 380 });
}

// ---------------------------------------------------------------- menu de contexto
let lastPointer = [innerWidth / 2, innerHeight / 2];

function animationMenu(app, tokenId) {
  const myT = (app.interaction.myTargets?.() || []).filter(id => id !== tokenId);
  const items = [{ header: '🎬 Animação' }];
  for (const a of ANIMATIONS) {
    items.push({
      icon: a.icon, label: a.label, action: () => {
        const opts = /^attack|cast/.test(a.id) && myT[0] ? { targetId: myT[0] } : {};
        playTokenAnimation(app, tokenId, a.id, opts);
      },
    });
  }
  contextMenu(lastPointer[0], lastPointer[1], items);
}

function attackersFor(app, targetId) {
  return app.interaction.selectedEntities().filter(e => e.kind === 'token' && e.id !== targetId && app.interaction.canControl(e) && !app.scenes.isDead?.(e) && (app.store.isGM || !app.scenes.isDown?.(e))); // morto não ataca (V5, 37); Caído também não (V8, 2.1d)
}

function menuItems(app, arms, { entity: e, point }) {
  const st = app.store;
  if (!e || !st.state || st.isSpectator) return [];
  const items = [];
  // token morto: sem ataques nem armas (V5, 37) — o mestre ainda pode trocar/tirar a arma do corpo
  if (e.kind === 'token' && app.interaction.canControl(e) && (app.scenes.isDead?.(e) || (!st.isGM && app.scenes.isDown?.(e)))) {
    if (st.isGM) items.push({ header: '⚔️ Armas' }, { icon: '🗡️', label: tokenWeapon(app, e) ? 'Trocar / desequipar arma…' : 'Equipar arma…', action: () => openEquipDialog(app, e.id) });
  } else if (e.kind === 'token' && app.interaction.canControl(e)) {
    const def = tokenWeapon(app, e);
    items.push({ header: def ? `${weaponIcon(def)} ${def.name}` : '⚔️ Armas e animações' });
    items.push({ icon: '⚔️', label: 'Atacar com arma equipada…', action: () => attackDialog(app, e.id) });
    items.push({ icon: '🎬', label: 'Animação ▸', action: () => setTimeout(() => animationMenu(app, e.id), 0) });
    items.push({ icon: '🗡️', label: def ? 'Trocar / desequipar arma…' : 'Equipar arma…', action: () => openEquipDialog(app, e.id) });
    if (def) {
      const drawn = e.equipped?.drawn !== false;
      items.push({ icon: drawn ? '🫳' : '✋', label: drawn ? 'Guardar arma' : 'Sacar arma', action: () => toggleDrawn(app, e.id) });
      if (def.magazine) items.push({ icon: '🔄', label: `Recarregar (${e.equipped?.ammo ?? 0}/${def.magazine.size})`, action: () => arms.action.reload(e.id) });
      if (def.base === 'c4' || def.blast?.remote) items.push({ icon: '💥', label: 'Detonar as cargas plantadas', danger: true, action: () => detonateCharges(app, e.id) });
      items.push({ icon: '🎮', label: `Modo ação (${app.keys?.label('act.mode') || '—'})`, action: () => arms.action.enter(e.id) });
    }
  }
  if (TARGETABLE.has(e.kind)) {
    const atk = attackersFor(app, e.id);
    if (atk.length) {
      const a = atk[0];
      const def = tokenWeapon(app, a);
      const near = point ? point.clone() : null;
      if (!items.length) items.push({ header: '🎯 Alvo' });
      items.push({ icon: '🎯', label: `Atacar este alvo (${a.name} · ${def ? def.name : 'desarmado'})`, action: () => attackTarget(app, a.id, e.id, { visibleRoll: true, near }) });
      items.push({ icon: '⚙️', label: 'Atacar com opções…', action: () => attackDialog(app, a.id, e.id, near) });
      if (st.isGM) {
        if (e.kind === 'token') items.push({ icon: '☠️', label: 'Golpe fatal (matar alvo)', danger: true, action: () => attackTarget(app, a.id, e.id, { visibleRoll: true, forceKill: true, impact: true, near }) });
        else items.push({ icon: '💥', label: 'Golpear e quebrar', danger: true, action: () => attackTarget(app, a.id, e.id, { forceBreak: true, impact: true, near }) });
      }
    }
  }
  return items;
}

// ---------------------------------------------------------------- instalação
export function install(app) {
  const animator = new TokenAnimator(app);
  const attachments = new WeaponAttachments(app);
  const marks = new Marks(app);
  const arms = { animator, attachments, marks, action: null, ignoreGate: false };
  app.arms = arms;
  arms.action = new ActionMode(app);
  Object.assign(arms, {
    /** Resolve uma arma (modelo 'tpl:...' ou da biblioteca) → definição completa ou null. */
    resolve: id => resolveWeapon(app, id),
    /** Empunha a arma `weaponId` no token (usado pelo item "arma" do inventário — pacote I). */
    equip: async (tokenId, weaponId) => {
      const t = app.store.entity(tokenId);
      if (!t || t.kind !== 'token') throw new Error('Escolha um personagem');
      if (!app.store.isGM && !app.store.ownsEntity(t)) throw new Error('Você não controla este token');
      const def = resolveWeapon(app, weaponId);
      if (!def) throw new Error('Arma não encontrada no arsenal (peça ao mestre)');
      if (t.equipped?.weaponId === def.id) { if (t.equipped.drawn === false) await toggleDrawn(app, tokenId); return { ok: true, already: true }; }
      await equipWeapon(app, tokenId, def);
      return { ok: true };
    },
    detonate: tokenId => detonateCharges(app, tokenId),
    attackTarget: (a, t, o) => attackTarget(app, a, t, o),
    attackDialog: (a, t) => attackDialog(app, a, t),
    animate: (id, name, o) => playTokenAnimation(app, id, name, o),
    equipDialog: id => openEquipDialog(app, id),
    openArsenal: () => {
      const el = h('div', { style: { minHeight: '200px' } });
      openWindow('arsenal', { title: '🗡️ Arsenal', content: el, width: 400 });
      renderArsenalPanel(app, el);
    },
  });

  app.registerFx('anim', fx => {
    if (fx.name === 'revive') marks.clearBlood(fx.tokenId);
    animator.play(fx.tokenId, fx.name, { targetId: fx.targetId || null, targetPoint: fx.targetPoint || null, duration: fx.duration || null, color: fx.color || null });
  });
  app.registerFx('weapon', fx => onWeaponFx(app, arms, fx));

  app.frameHooks.push((dt, t) => {
    if (!app.store.state) return;
    animator.update(dt);
    attachments.update(dt, t);
    arms.action.update(dt);
    marks.update(dt);
  });

  window.addEventListener('pointerup', ev => { lastPointer = [ev.clientX, ev.clientY]; }, true);
  app.contextMenuProviders.push(ctx => menuItems(app, arms, ctx));
  app.extraPanels.push({ icon: '🗡️', label: 'Arsenal', render: el => renderArsenalPanel(app, el) });
  return arms;
}
