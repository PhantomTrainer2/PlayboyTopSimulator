// Carregar e agarrar: tokens (vivos ou mortos, jogadores, NPCs, animais) nos braços, nas costas
// (cavalinho) ou no ombro — um por vez; agarrão (o alvo vai junto e pode tentar se soltar); objetos grandes
// do cenário nos braços. Também socos e tapas desarmados com impacto e dano.
// Cada cliente posiciona o carregado a partir da posição exibida de quem carrega (sem tráfego extra).
import * as THREE from 'three';
import { tokenWeapon, killTarget } from '../engine/actionMode.js';
import { B, r3, flatDist, sleep, synth, req, tokenH, emojiTexture } from './util.js';
import { showBubble } from './poses.js';
import { localBox } from './furniture.js';

export const CARRY_LABELS = { arms: 'nos braços', back: 'nas costas', shoulder: 'no ombro', grab: 'agarrado', object: 'nos braços', drag: 'arrastado' };
/** V8 (2.2b): distância (m) do corpo arrastado atrás de quem puxa. */
export const DRAG_BACK = 0.9;
const _toCam = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Vector3();

async function walkTo(app, tok, target, reach = 1.3) {
  const d = flatDist(tok.position, target);
  if (d <= reach) return;
  const k = (d - reach * 0.7) / d;
  const x = tok.position[0] + (target[0] - tok.position[0]) * k, z = tok.position[2] + (target[2] - tok.position[2]) * k;
  let to = [x, app.scenes.surfaceHeightAt(x, z, tok.position[1] + 0.6, tok.id), z];
  try { to = app.physics.constrain(tok, tok.position, to).pos || to; } catch { /* sem física */ }
  B.suppressStand.add(tok.id);
  await app.store.moveToken(tok.id, to.map(r3), Math.atan2(target[2] - tok.position[2], target[0] - tok.position[0]));
  await sleep(Math.min(1200, 250 + d * 110));
  setTimeout(() => B.suppressStand.delete(tok.id), 500);
}

// ---------------------------------------------------------------- carregar / soltar
export async function carry(app, carrierId, targetId, style = 'arms') {
  const c = app.store.entity(carrierId), t = app.store.entity(targetId);
  if (!c || !t || carrierId === targetId) return;
  if (c.carry?.id) return app.toast('Você já está carregando alguém/algo — solte primeiro.', 'info');
  if (c.held && style !== 'grab') return app.toast('✋ Mãos ocupadas — largue ou guarde o que está segurando.', 'info');
  if (B.carriers.has(targetId)) return app.toast('Já estão carregando isso.', 'info');
  if (B.carriers.has(carrierId)) return app.toast('Você está sendo carregado(a).', 'info');
  if (style === 'drag' && !app.scenes.isDead(t)) style = 'arms'; // V8 (2.2b): arrastar só cadáver (o servidor também confere)
  await walkTo(app, c, t.position, style === 'grab' ? 1.1 : 1.3);
  try { await req(app, 'actions.carry', { carrierId, targetId, style: t.kind === 'prop' ? 'object' : style }); }
  catch { return; }
  app.playFx({ type: 'act.grabfx', id: carrierId, target: targetId, style });
}

/** Solta quem/o que está carregando, na frente (ou no ponto dado). */
export async function release(app, carrierId, at = null) {
  const c = app.store.entity(carrierId);
  const id = c?.carry?.id;
  if (!id) return;
  const v = app.scenes.view(carrierId);
  const p = v ? v.displayPos.toArray() : c.position;
  const f = c.facing || 0;
  const target = app.store.entity(id);
  const dist = target?.kind === 'prop' ? 0.9 : c.carry?.style === 'drag' ? -DRAG_BACK : 0.75; // V8 (2.2b): arrastado fica atrás
  let x = at ? at[0] : p[0] + Math.cos(f) * dist, z = at ? at[2] : p[2] + Math.sin(f) * dist;
  // não atravessa parede ao soltar
  try { const r = app.physics.constrain(c, p, [x, p[1], z]); x = r.pos[0]; z = r.pos[2]; } catch { }
  const y = app.scenes.surfaceHeightAt(x, z, p[1] + 1, id);
  await req(app, 'actions.release', { carrierId, position: [r3(x), r3(y), r3(z)], facing: r3(f + Math.PI) }).catch(() => { });
  synth(app, target?.kind === 'prop' ? 'land' : 'thud', [x, y, z], 0.5);
}

const _bf = new Map();
/** Tenta se soltar (agarrado/carregado e vivo): disputa de d20 no servidor. */
export async function tryBreakFree(app, targetId, fromMove = false) {
  const now = performance.now();
  if ((_bf.get(targetId) || 0) > now) return;
  _bf.set(targetId, now + (fromMove ? 2500 : 800));
  const e = app.store.entity(targetId);
  if (!e || app.scenes.isDead(e)) { if (!fromMove) app.toast('☠️ Mortos não se soltam.', 'info'); return; }
  // pacote K: teste de "Soltar-se" no chat (reaproveitado se o K já rolou agora); aprovado → o servidor solta direto
  let rulesRollId = null;
  try {
    if (app.rules?.wants?.('breakfree')) {
      const c = B.carriers.get(targetId)?.e;
      const dc = c ? app.rules.passiveDc?.(c.id, 'grapple') ?? undefined : undefined;
      const r = await app.rules.check(targetId, 'athletics', { action: 'breakfree', dc, label: 'Soltar-se' });
      if (r?.cancelled) return;
      if (r && !r.skipped && !r.ok) { app.toast('😣 Não conseguiu se soltar.', 'info'); return; }
      if (r?.ok && r.rollId) rulesRollId = r.rollId;
    }
  } catch { /* sem regras: disputa no servidor */ }
  try {
    const r = await req(app, 'actions.breakFree', { targetId, rulesRollId });
    app.toast(r?.ok ? '💪 Você se soltou!' : `😣 Não conseguiu se soltar (${r?.mine ?? '?'} × ${r?.theirs ?? '?'}).`, r?.ok ? 'ok' : 'info');
  } catch { /* erro já avisado */ }
}

// ---------------------------------------------------------------- golpes desarmados
export function isUnarmed(app, e) {
  const def = tokenWeapon(app, e);
  return !def || e.equipped?.drawn === false;
}

export async function strike(app, attackerId, targetId, kind = 'punch') {
  const av = app.scenes.view(attackerId), tv = app.scenes.view(targetId);
  if (!av || !tv || attackerId === targetId) return;
  if (!app.interaction.canControl(av.e)) return app.toast('Você não controla este token.', 'error');
  const dead = app.deadGate?.(av.e, { weapon: true }); // V5 (37): morto não golpeia
  if (dead) return app.toast(dead, 'error');
  const gate = app.combatGate?.(attackerId) || { ok: true };
  if (!gate.ok) return app.toast(gate.reason, 'error');
  const key = 'strike:' + attackerId;
  if (B.busy.has(key)) return;
  B.busy.add(key);
  try {
    app.strikeStamina?.(attackerId); // V8 (2.1e): soco/tapa escalando também gasta fôlego
    const r = Math.max(0.3, tv.e.collider?.radius ?? 0.35);
    let d = Math.hypot(tv.root.position.x - av.displayPos.x, tv.root.position.z - av.displayPos.z) - r; // V9 (3.1): root = onde o alvo está desenhado (garçom)
    if (d > 1.05) {
      const dir = new THREE.Vector3(tv.root.position.x - av.displayPos.x, 0, tv.root.position.z - av.displayPos.z).normalize();
      const stop = tv.root.position.clone().addScaledVector(dir, -(0.65 + r));
      const from = av.displayPos.toArray();
      let to = [stop.x, app.scenes.surfaceHeightAt(stop.x, stop.z, from[1] + 0.6, attackerId), stop.z];
      try { to = app.physics.constrain(av.e, from, to).pos || to; } catch { }
      try { await app.store.moveToken(attackerId, to.map(r3), Math.atan2(dir.z, dir.x)); } catch (err) { return app.toast(err.message, 'error'); }
      await sleep(Math.min(1100, 250 + d * 110));
      d = Math.hypot(tv.root.position.x - to[0], tv.root.position.z - to[2]) - r;
      if (d > 1.4) return app.toast('Caminho bloqueado — não alcançou o alvo.', 'error');
    }
    const f = Math.atan2(tv.root.position.z - av.displayPos.z, tv.root.position.x - av.displayPos.x);
    av.e.facing = f;
    app.store.updateEntity(attackerId, { facing: r3(f), anim: { name: kind === 'shove' ? 'punch' : kind, t: Date.now() } }).catch(() => { });
    app.playFx({ type: 'act.strike', a: attackerId, t: targetId, kind });
    await sleep(230);
    const an = av.e.name || 'Alguém', tn = tv.e.name || 'alguém';
    if (kind === 'punch') {
      let dmg = 1;
      try { dmg = Math.max(1, (await app.rollFormula('1d3', { tokenId: attackerId, actorId: av.e.actorId || null, flavor: '👊 Soco — dano', silent: true })).total); } catch { }
      let res = null, done = true;
      try { res = await app.applyDamage(targetId, dmg); } catch (err) { done = false; console.warn('[ações] dano do soco', err.message); }
      app.postChat?.({ type: 'system', text: `👊 **${an}** deu um soco em **${tn}**${done ? ` (${dmg} de dano)` : ' (sem ficha — o mestre aplica o dano)'}.` })?.catch?.(() => { });
      // sangue do pacote E (pouco: é um soco)
      if (done) { try { app.blood?.hit?.(targetId, { from: av.displayPos.toArray(), point: tv.root.position.clone().add(new THREE.Vector3(0, tokenH(tv.e) * 0.75, 0)), type: 'contundente', amount: 0.45 }); } catch { } }
      if (typeof res?.value === 'number' && res.value <= 0) await killTarget(app, targetId, an);
    } else if (kind === 'slap') {
      app.postChat?.({ type: 'system', text: `✋ **${an}** deu um tapa em **${tn}**!` })?.catch?.(() => { });
    } else { app.postChat?.({ type: 'system', text: `🫸 **${an}** empurrou **${tn}**!` })?.catch?.(() => { }); }
    // V9 (3.1): o servidor decide se e como o NPC reage (depois do dano: morto não reage)
    let push = null;
    if (kind === 'shove') { const p = tv.root.position, d = Math.hypot(p.x - av.displayPos.x, p.z - av.displayPos.z) || 1, from = [p.x, tv.displayPos.y, p.z], to = [p.x + (p.x - av.displayPos.x) / d * 1.1, from[1], p.z + (p.z - av.displayPos.z) / d * 1.1]; try { push = app.physics.constrain(tv.e, from, to).pos; push[1] = app.scenes.surfaceHeightAt(push[0], push[2], from[1] + 0.4, targetId); } catch { push = null; } }
    app.npcReact?.provoke(targetId, attackerId, kind, push);
  } finally { setTimeout(() => B.busy.delete(key), 450); }
}

/** Sprite que voa de A até B (punho, mão) e some com um "pop". */
function flyIcon(app, ch, a, b, dur, size = 0.38) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(ch), transparent: true, depthWrite: false, depthTest: false }));
  sp.renderOrder = 30; sp.userData.noPick = true;
  sp.scale.setScalar(size);
  app.engine.scene.add(sp);
  let t = 0;
  const off = app.engine.onUpdate(dt => {
    t += dt;
    const k = Math.min(1, t / dur);
    sp.position.lerpVectors(a, b, k * k);
    sp.scale.setScalar(size * (0.7 + 0.5 * k));
    sp.material.opacity = k < 1 ? 1 : 0;
    if (t >= dur + 0.05) { off(); sp.removeFromParent(); sp.material.dispose(); }
  });
}
function popIcon(app, ch, at, size = 0.6, dur = 0.45) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(ch), transparent: true, depthWrite: false, depthTest: false }));
  sp.renderOrder = 31; sp.userData.noPick = true;
  sp.position.copy(at);
  app.engine.scene.add(sp);
  let t = 0;
  const off = app.engine.onUpdate(dt => {
    t += dt;
    const k = Math.min(1, t / dur);
    sp.scale.setScalar(size * (0.4 + 0.9 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2)));
    sp.material.opacity = 1 - Math.max(0, (k - 0.5) / 0.5);
    if (k >= 1) { off(); sp.removeFromParent(); sp.material.dispose(); }
  });
}

// ---------------------------------------------------------------- posicionamento por quadro
const _touched = new Set();
function placeCarried(app, cv, tv, style) {
  const ce = cv.e, te = tv.e;
  const ch = tokenH(ce), th = tokenH(te);
  const base = cv.displayPos;
  const f = ce.facing || 0;
  const cam = app.engine.camera;
  cam.getWorldPosition(_c);
  _toCam.set(_c.x - base.x, 0, _c.z - base.z);
  if (_toCam.lengthSq() < 1e-4) _toCam.set(0, 0, 1);
  _toCam.normalize();
  if (te.kind !== 'token') {
    // objeto grande: à frente, na altura do quadril
    const box = localBox(tv);
    const half = Math.max(box.max.z - box.min.z, box.max.x - box.min.x) * Math.abs(tv.root.scale.x) / 2;
    tv.root.position.set(base.x + Math.cos(f) * (0.35 + half), base.y + Math.min(0.5, ch * 0.28), base.z + Math.sin(f) * (0.35 + half));
    if (tv.root.matrixAutoUpdate === false) tv.root.updateMatrix();
    return;
  }
  _p.copy(base);
  if (style === 'drag') {
    // V8 (2.2b): arrastar pelo chão — o corpo fica deitado ATRÁS de quem puxa (cabeça para quem puxa); a camada de pose
    // (poses.js, _pose) continua deitando o corpo pela direção do facing, então só ajustamos posição e facing local
    _p.add(_u.set(-Math.cos(f) * DRAG_BACK, 0, -Math.sin(f) * DRAG_BACK));
    const gy = app.scenes.surfaceHeightAt(_p.x, _p.z, base.y + 0.5, te.id);
    if (Math.abs(gy - base.y) < 0.6) _p.y = gy;
    te.facing = f + Math.PI;
    tv.displayPos.copy(_p); tv.targetPos.copy(_p); tv.root.position.copy(_p);
    tv.anim.position.set(0, 0, 0); tv.anim.quaternion.identity(); tv.anim.scale.set(1, 1, 1);
    tv.baseRing.visible = false; tv.disc.visible = false;
    tv.hovering = true;
    _touched.add(tv);
    return;
  }
  if (style === 'grab') _p.add(_u.set(Math.cos(f) * 0.55, 0, Math.sin(f) * 0.55));
  if (style === 'back') _p.addScaledVector(_toCam, -0.14);
  tv.displayPos.copy(_p); tv.targetPos.copy(_p); tv.root.position.copy(_p);
  // anula a camada de animação (morto deitado, golpes) enquanto está no colo
  tv.anim.position.set(0, 0, 0); tv.anim.quaternion.identity(); tv.anim.scale.set(1, 1, 1);
  tv.baseRing.visible = false; tv.disc.visible = false;
  if (style !== 'grab') tv.hovering = true; // sem som de passos enquanto está no colo
  _touched.add(tv);
  const g = tv.act?.group;
  if (!g) return;
  g.scale.set(1, 1, 1);
  if (style === 'grab') { g.position.set(0, 0, 0); g.quaternion.identity(); return; }
  if (style === 'back') { g.position.set(0, ch * 0.3, 0); g.quaternion.identity(); g.scale.setScalar(0.94); tv.plate.position.y = ch * 0.3 + th + 0.12; return; }
  // braços / ombro: o corpo fica "deitado" no plano da tela (rola em torno do eixo da câmera)
  const side = Math.cos(f) * _toCam.z - Math.sin(f) * _toCam.x >= 0 ? 1 : -1;
  const shoulder = style === 'shoulder';
  _q.setFromAxisAngle(_toCam, side * (Math.PI / 2 + (shoulder ? 0.15 : 0.08)));
  g.quaternion.copy(_q);
  _u.set(0, 1, 0).applyQuaternion(_q); // para onde vai a cabeça
  const anchorY = ch * (shoulder ? 0.78 : 0.5);
  // no ombro o corpo fica atrás da cabeça de quem carrega; nos braços, à frente do peito
  g.position.set(0, anchorY, 0).addScaledVector(_toCam, shoulder ? -0.06 : 0.12).addScaledVector(_u, -th * 0.5);
  tv.plate.position.y = ch + 0.44; // empilhado acima do nome de quem carrega
}

export function installCarry(app) {
  app.frameHooks.push(() => {
    if (!app.store.state) return;
    B.carriers.clear();
    for (const v of app.scenes.tokens()) { const c = v.e.carry; if (c?.id) B.carriers.set(c.id, v); }
    const seen = new Set();
    for (const [id, cv] of B.carriers) {
      const tv = app.scenes.view(id);
      if (!tv) continue;
      placeCarried(app, cv, tv, cv.e.carry.style || 'arms');
      seen.add(tv);
    }
    for (const tv of [..._touched]) {
      if (seen.has(tv)) continue;
      _touched.delete(tv);
      if (tv.baseRing) { tv.baseRing.visible = true; tv.disc.visible = true; }
    }
  });

  // quem carrega grava a posição do carregado quando a sua posição é gravada
  app.scenes.on('entity.changed', (e, changes, msg) => {
    if (e.kind !== 'token' || !e.carry?.id || !changes || !('position' in changes) || msg?.by !== app.store.user.id) return;
    const t = app.store.entity(e.carry.id);
    if (!t || t.kind !== 'token') return;
    const f = e.facing || 0;
    let pos = e.carry.style === 'grab' ? [r3(e.position[0] + Math.cos(f) * 0.55), e.position[1], r3(e.position[2] + Math.sin(f) * 0.55)] : e.position.slice();
    if (e.carry.style === 'drag') pos = [r3(e.position[0] - Math.cos(f) * DRAG_BACK), e.position[1], r3(e.position[2] - Math.sin(f) * DRAG_BACK)]; // V8 (2.2b)
    B.suppressStand.add(t.id); setTimeout(() => B.suppressStand.delete(t.id), 1500);
    app.store.updateEntity(t.id, { position: pos }).catch(() => { });
  });

  app.registerFx('act.grabfx', fx => {
    const v = app.scenes.view(fx.id), tv = app.scenes.view(fx.target);
    const p = v?.displayPos?.toArray();
    synth(app, 'grab', p, 0.8);
    if (fx.style === 'grab' && tv) showBubble(tv, '😣', 2.2);
  });

  app.registerFx('act.strike', fx => {
    const av = app.scenes.view(fx.a), tv = app.scenes.view(fx.t);
    if (!av || !tv) return;
    const punch = fx.kind === 'punch', shove = fx.kind === 'shove'; // V9 (3.1): empurrão
    app.arms?.animator?.play(fx.a, punch || shove ? 'attack-thrust' : 'attack-slash', { targetId: fx.t, duration: 0.42 });
    const a = av.displayPos.clone().add(new THREE.Vector3(0, tokenH(av.e) * 0.62, 0));
    const b = tv.root.position.clone().add(new THREE.Vector3(0, tokenH(tv.e) * (punch ? 0.68 : shove ? 0.62 : 0.82), 0));
    flyIcon(app, punch ? '👊' : shove ? '🫸' : '✋', a, b, 0.2, punch ? 0.38 : 0.42);
    synth(app, 'throw', a.toArray(), 0.25);
    setTimeout(() => {
      if (!app.scenes.view(fx.t)) return;
      app.arms?.animator?.play(fx.t, punch ? 'hit' : 'hit', { targetId: fx.a, color: punch ? '#ff3a2a' : '#ff7a9a' });
      popIcon(app, punch ? '💥' : shove ? '💨' : '💢', b, punch ? 0.7 : 0.55);
      synth(app, punch ? 'punch' : shove ? 'grab' : 'slap', b.toArray(), 1);
      if (tv.act && !shove) tv.act.painT = 1.3;
      showBubble(tv, punch ? '😵' : shove ? '😧' : '😳', 1.8);
      const mine = id => { const e = app.store.entity(id); return e && app.store.ownsEntityStrict?.(e); };
      if (mine(fx.a) || mine(fx.t) || app.cameras.followTarget?.e?.id === fx.t) app.cameras.shake?.(punch ? 0.12 : 0.06, 0.22);
    }, 200);
  });
}
