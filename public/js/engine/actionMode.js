// Modo ação: combate em tempo real com armas (3ª pessoa estilo TPS ou mira livre na visão tática),
// detecção de acertos (tokens, objetos, paredes, janelas, chão), dano por tipo, morte/quebra, munição
// (inventário do pacote I por calibre → ficha → reserva do token), durabilidade, precisão do token
// (token.accuracy 0..10, mestre), explosivos de arremesso com prévia do arco, lançadores de foguete,
// desmembramento, impact frame e barra de ação/mira na tela.
import * as THREE from 'three';
import { h, clear } from '../ui/dom.js';
import { weaponIconEl } from '../ui/weaponIcons.js';
import { resolveWeapon, getDamageType, playWeaponSound, findAmmo, consumeAmmo, reserveCount, KIND_LABELS, ammoInfo, inventoryRounds, inkOf } from './weapons.js';
import { playTokenAnimation, animDuration, CONTACT, DOWN_CONDITIONS } from './tokenAnimator.js';
import { accuracySpread, blastOf } from '../destruction/rules.js';
import { throwOrdnance, throwVelocity } from '../destruction/ordnance.js';
import { FOLLOW_PITCH } from './cameras.js';
import { freeRule, toastFreeOff, rollToHit, rangeGate, losGate } from './combatRules.js'; // V8 (2.1a/2.1c)

const UNARMED = { id: 'unarmed', name: 'Desarmado', kind: 'melee', base: 'adaga', damage: '1d3', damageType: 'contundente', range: 1.4, arc: 90, attacks: ['slash'], fx: { sound: 'whoosh' } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- utilidades
export function tokenWeapon(app, token) {
  const eq = token?.equipped;
  if (!eq?.weaponId) return null;
  return resolveWeapon(app, eq.weaponId);
}

const eq0 = token => token?.equipped || {};

/** Precisão efetiva do token (0..10): slider do mestre + bônus de pontaria da ficha (pacote K), se houver. */
export function tokenAccuracy(app, token) {
  if (!token) return 5;
  const base = Number.isFinite(+token?.accuracy) ? +token.accuracy : 5;
  let bonus = 0;
  try { const sk = app.rules?.skill?.(token.id, 'attack'); if (sk && Number.isFinite(sk.mod)) bonus = Math.max(-2, Math.min(2, sk.mod * 0.2)); } catch { /* sem regras */ }
  return Math.max(0, Math.min(10, base + bonus));
}

function chest(view) {
  return view.displayPos.clone().add(new THREE.Vector3(0, (view.e.size?.[1] ?? 1.6) * 0.55, 0));
}

function surfaceVfx(material) {
  const m = String(material || '').toLowerCase();
  if (/wood|planks|parquet|madeira/.test(m)) return 'wood-splinters';
  if (/metal|rusty/.test(m)) return 'metal-sparks';
  if (/glass|vidro/.test(m)) return 'glass-shatter';
  return 'stone-debris';
}
function surfaceSound(material) {
  const m = String(material || '').toLowerCase();
  if (/wood|planks|parquet|madeira/.test(m)) return 'wood';
  if (/metal|rusty/.test(m)) return 'clang';
  return 'stone';
}

/** Raio de tiro: acerta tokens (cilindro), paredes/portas (segmentos), objetos e chão. */
export function castRay(app, origin, dir, range, excludeId = null) {
  const best = { kind: null, distance: range, point: origin.clone().addScaledVector(dir, range) };
  // tokens
  for (const v of app.scenes.tokens()) {
    if (v.e.id === excludeId || !v.root.visible) continue;
    if (app.arms?.animator?.isDown(v.e.id)) continue;
    const r = Math.max(v.e.collider?.radius ?? 0.35, (v.e.size?.[0] ?? 1) * 0.28);
    const y0 = v.displayPos.y, y1 = y0 + (v.e.collider?.height ?? v.e.size?.[1] ?? 1.7);
    const ox = origin.x - v.displayPos.x, oz = origin.z - v.displayPos.z;
    const a = dir.x * dir.x + dir.z * dir.z;
    if (a < 1e-8) continue;
    const b = 2 * (ox * dir.x + oz * dir.z), c = ox * ox + oz * oz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) continue;
    const sq = Math.sqrt(disc);
    for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
      if (t < 0.05 || t >= best.distance) continue;
      const y = origin.y + dir.y * t;
      if (y < y0 - 0.05 || y > y1 + 0.05) continue;
      Object.assign(best, { kind: 'token', id: v.e.id, distance: t, point: origin.clone().addScaledVector(dir, t) });
      break;
    }
  }
  // paredes, portas fechadas, janelas (vidro: atravessa)
  for (const s of app.scenes.segments || []) {
    if (!s.move && !s.vision) continue;
    const sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1];
    const den = dir.x * sz - dir.z * sx;
    if (Math.abs(den) < 1e-9) continue;
    const qx = s.a[0] - origin.x, qz = s.a[1] - origin.z;
    const t = (qx * sz - qz * sx) / den;
    const u = (qx * dir.z - qz * dir.x) / den;
    if (t < 0.05 || t >= best.distance || u < 0 || u > 1) continue;
    const y = origin.y + dir.y * t;
    if (s.bottom !== undefined && (y < s.bottom - 0.02 || y > (s.top ?? 99) + 0.02)) continue;
    if (s.window) {
      // janela: o projétil atravessa o vidro (e o quebra); vão destruído não conta
      if (!s.destroyed) (best._win ||= []).push({ id: s.id, distance: t, point: origin.clone().addScaledVector(dir, t), broken: !!s.broken });
      continue;
    }
    const e = app.store.entity(s.id);
    Object.assign(best, { kind: e?.kind === 'door' ? 'door' : (e?.kind === 'wall' ? 'wall' : 'structure'), id: s.id, distance: t, point: origin.clone().addScaledVector(dir, t), material: e?.material || (e?.kind === 'door' ? 'wood' : 'stone') });
  }
  // objetos e chão (raycast de malha)
  const rc = new THREE.Raycaster(origin, dir, 0.05, best.distance);
  const objs = [];
  for (const v of app.scenes.viewsOf('prop')) if (v.content && v.root.visible) objs.push(v.content);
  for (const s of app.scenes.surfaces()) objs.push(s);
  const hits = rc.intersectObjects(objs, true);
  for (const hh of hits) {
    if (!app.scenes.isVisibleObject(hh.object) && !hh.object.userData.ground) continue;
    let o = hh.object, id = null;
    while (o && !id) { id = o.userData.entityId; o = o.parent; }
    const e = id ? app.store.entity(id) : null;
    if (hh.distance < best.distance) {
      Object.assign(best, { kind: e?.kind === 'prop' ? 'prop' : 'ground', id: e?.kind === 'prop' ? id : null, distance: hh.distance, point: hh.point.clone(), material: e?.material?.preset === 'metal' ? 'metal' : (e?.surface || e?.material?.preset || 'stone') });
    }
    break;
  }
  best.windows = (best._win || []).filter(w => w.distance < best.distance).sort((a, b) => a.distance - b.distance);
  delete best._win;
  return best;
}

/** Janelas no alcance de um golpe (corpo a corpo que não acertou ninguém). */
export function windowInReach(app, view, dir, range) {
  const o = chest(view);
  const r = castRay(app, o, dir.clone().setY(0).normalize(), range + 0.3, view.e.id);
  return r.windows?.find(w => !w.broken) || r.windows?.[0] || null;
}

/** Dano nas janelas atravessadas (vidro primeiro; janela já quebrada perde a moldura aos poucos). */
export function damageWindows(app, windows, amount, type = 'perfurante') {
  for (const w of windows || []) {
    app.store.interact(w.id, 'damage', { amount: Math.max(1, Math.round(w.broken ? amount * 0.35 : amount)), type }).catch(() => { });
  }
}

/** Alvos no arco à frente (corpo a corpo). */
export function meleeTarget(app, view, dir, range, arc) {
  const half = THREE.MathUtils.degToRad(arc / 2);
  let best = null;
  const p = view.displayPos;
  for (const v of app.scenes.tokens()) {
    if (v === view || !v.root.visible || app.arms?.animator?.isDown(v.e.id)) continue;
    const d = new THREE.Vector3(v.displayPos.x - p.x, 0, v.displayPos.z - p.z);
    const dist = d.length() - Math.max(v.e.collider?.radius ?? 0.35, 0.3);
    if (dist > range || Math.abs(v.displayPos.y - p.y) > 1.6) continue;
    if (d.lengthSq() > 1e-6 && d.normalize().angleTo(dir) > half) continue;
    if (losGate(app, view.e.id, v.e.id)) continue; // V9 (2.1g): atrás de parede não é alvo (cai na parede à frente)
    if (!best || dist < best.distance) best = { kind: 'token', id: v.e.id, distance: dist, point: chest(v) };
  }
  if (best) return best;
  for (const v of app.scenes.viewsOf('prop')) {
    if (!v.root.visible) continue;
    const d = new THREE.Vector3(v.root.position.x - p.x, 0, v.root.position.z - p.z);
    const dist = d.length() - 0.4;
    if (dist > range) continue;
    if (d.lengthSq() > 1e-6 && d.normalize().angleTo(dir) > half) continue;
    if (losGate(app, view.e.id, v.e.id)) continue; // V9 (2.1g)
    if (!best || dist < best.distance) best = { kind: 'prop', id: v.e.id, distance: dist, point: v.root.position.clone().add(new THREE.Vector3(0, 0.6, 0)), material: v.e.surface || v.e.material?.preset };
  }
  if (best) return best;
  // parede à frente
  const origin = chest(view);
  const ray = castRay(app, origin, dir.clone().setY(0).normalize(), range + 0.3, view.e.id);
  if (ray.kind === 'wall' || ray.kind === 'door' || ray.kind === 'structure') return ray;
  return null;
}

// ---------------------------------------------------------------- registro de golpes no chat (agrupado)
const _log = new Map();
function logHit(app, attacker, target, dmg, typeLabel, weaponName, icon) {
  const key = attacker + '→' + target;
  let r = _log.get(key);
  if (!r) { r = { hits: 0, dmg: 0, attacker, target, typeLabel, weaponName, icon }; _log.set(key, r); setTimeout(() => flush(key), 1400); }
  r.hits++; r.dmg += dmg;
  function flush(k) {
    const x = _log.get(k); _log.delete(k);
    if (!x) return;
    const hits = x.hits > 1 ? `${x.hits} acertos, ` : '';
    app.postChat({ type: 'system', text: `${x.icon} **${x.attacker}** → **${x.target}**: ${hits}${x.dmg} de dano (${x.typeLabel}) com ${x.weaponName}` }).catch(() => { });
  }
}

// ---------------------------------------------------------------- efeitos de dano
async function rollDamage(app, formula, token, visible, flavor) {
  try {
    const r = await app.rollFormula(formula || '1d6', { actorId: token?.actorId || null, tokenId: token?.id, flavor, silent: !visible });
    return { total: Math.max(0, Math.round(r.total)), crit: !!r.isCrit };
  } catch (err) {
    app.toast('Fórmula de dano inválida: ' + err.message, 'error');
    return { total: 1, crit: false };
  }
}

/** V8 (2.1d): morto, ou Caído (vivo) para quem não é o mestre — não ataca, não recarrega, não entra no modo ação. */
const noAct = (app, e) => !!e && (app.scenes.isDead?.(e) || (!app.store.isGM && app.scenes.isDown?.(e)));

/** V5 (37): token morto não ataca nem usa armas, sob nenhuma circunstância (o servidor também recusa). */
function deadWeapon(app, token) {
  const msg = token && (app.deadGate?.(token, { weapon: true }) || (app.scenes.isDead?.(token) ? '☠️ Morto não ataca nem usa armas.' : null));
  if (msg) app.toast(msg, 'error');
  return !!msg;
}

function deathConditionFor(app, token) {
  const actor = app.store.actor(token.actorId);
  const sys = app.store.system(actor?.systemId) || app.store.system(app.store.state?.settings?.defaultSystem);
  const ids = (sys?.conditions || []).map(c => c.id);
  return ['morto', 'dead', 'morte', 'inconsciente', 'morrendo', 'caido', 'prone'].find(id => ids.includes(id)) || null;
}

/** Abate o alvo: condição de morte + animação + impacto para todos. */
export async function killTarget(app, targetId, attackerName = '') {
  const t = app.store.entity(targetId);
  if (!t) return;
  const cond = deathConditionFor(app, t);
  if (cond) await app.applyCondition(targetId, cond, null).catch(() => { });
  playTokenAnimation(app, targetId, 'death');
  const p = (app.scenes.view(targetId)?.displayPos || new THREE.Vector3(...t.position)).toArray();
  app.playFx({ type: 'weapon', act: 'impact', position: [p[0], p[1] + 1, p[2]], base: p, targetId, damageType: 'sangue', impactFrame: 0.9, color: [1, 0.25, 0.2] });
  app.postChat({ type: 'system', text: `☠️ **${t.name}** foi abatido${attackerName ? ' por ' + attackerName : ''}.` }).catch(() => { });
}

/**
 * Aplica um acerto: dano (com tipo), reação, morte/quebra. Usado pelo modo ação e pelo "Atacar este alvo".
 * hit = { kind, id, point, material }
 */
export async function applyHit(app, attacker, def, hit, { amount, crit = false, forceKill = false, forceBreak = false, heavy = false, share = 1, style = null, src = null } = {}) {
  const dtype = getDamageType(def.damageType);
  const pt = hit.point ? hit.point.toArray() : null;
  const from = app.scenes.view(attacker.id)?.displayPos?.toArray();
  if (hit.kind === 'token') {
    const target = app.store.entity(hit.id);
    if (!target) return;
    let dmg = Math.max(1, Math.round(amount * share));
    let res = null;
    if (forceKill) {
      const bars = app.scenes.getBars(target) || [];
      dmg = Math.max(dmg, bars[0]?.value ?? 999);
    }
    // V5 (117, pacote R): golpe que zeraria o PV → GLORY KILL / Poupar / Desmaiar (o alvo não cai até escolher)
    // V7-S2: a checagem é ENVIADA antes do dano (o servidor confere o PV antes de aplicá-lo, na mesma ordem de chegada)
    // mas não bloqueia: a reação e o sangue saem já; só o painel da finalização espera a resposta do servidor.
    const gloryP = !forceKill && app.glory?.check
      ? app.glory.check(attacker, target, dmg, { def, from, point: pt }).catch(err => { console.warn('[glory]', err); return null; })
      : Promise.resolve(null);
    const dmgP = app.applyDamage(target.id, dmg, null, src); // V9 (F3P-6b): o servidor confere a linha de visão
    dmgP.catch(() => { }); // o erro é tratado logo abaixo (com a reação já mostrada)
    playTokenAnimation(app, target.id, heavy || crit ? 'hit-heavy' : 'hit', { targetId: attacker.id, color: dtype.color });
    const base = (app.scenes.view(target.id)?.displayPos || new THREE.Vector3(...target.position)).toArray();
    // V5 (84): o golpe leva o estilo (o sangue corre no sentido do corte — gore/spray.js)
    app.playFx({ type: 'weapon', act: 'impact', position: pt, base, targetId: target.id, from, damageType: dtype.id, impactFrame: crit || heavy ? 0.75 : 0, color: [1, 1, 1], ink: inkOf(def) || undefined, style: style || (def.kind === 'melee' ? 'slash' : undefined), atk: attacker.id });
    logHit(app, attacker.name, target.name, dmg, dtype.label, def.name, def.kind === 'melee' ? '⚔️' : def.kind === 'magic' ? '✨' : def.kind === 'bow' ? '🏹' : '💥');
    try { res = await dmgP; }
    catch (err) {
      app.toast(err.message, 'error');
      // V9 (3.1): NPC sem ficha e jogador atacando: não há PV para tirar, mas o golpe aconteceu. Recusa do servidor (parede, permissão) não provoca.
      if (/não tem ficha/.test(err?.message)) app.npcReact?.provoke(target.id, attacker.id, 'hit');
      return;
    }
    const glory = await gloryP;
    const hp = typeof res?.value === 'number' ? res.value : null;
    if (glory) { app.glory.prompt(glory); return; }
    // desmembramento (pacote E): só em quem o mestre liberou, golpe cortante/explosão forte e alvo morto ou quase
    try { app.gore?.maybeDismember?.(target.id, { type: dtype.id, amount: dmg, crit, heavy: heavy || forceKill, hpAfter: forceKill ? 0 : hp, from, point: pt }); } catch (err) { console.warn('[gore]', err); }
    if (forceKill || (hp !== null && hp <= 0)) await killTarget(app, target.id, attacker.name);
    else app.npcReact?.provoke(target.id, attacker.id, 'hit'); // V9 (3.1)
  } else if (hit.kind === 'window') {
    app.playFx({ type: 'weapon', act: 'impact', position: pt, from, surface: 'glass-shatter', sound: 'glass', impactFrame: 0 });
    await app.store.interact(hit.id, 'damage', { amount: forceBreak ? 999 : Math.max(1, Math.round(amount * share)), type: dtype.id }).catch(() => { });
  } else if (hit.kind === 'prop') {
    const p = app.store.entity(hit.id);
    // destrutíveis, veículos e qualquer objeto com PV recebem o dano real da arma
    const destructible = p?.interact?.type === 'destructible' || p?.interact?.type === 'vehicle' || typeof p?.interact?.hp === 'number' || !!p?.vehicle;
    app.playFx({ type: 'weapon', act: 'impact', position: pt, from, surface: surfaceVfx(hit.material), damageType: null, sound: surfaceSound(hit.material), impactFrame: forceBreak ? 0.6 : 0, targetId: hit.id, amount: Math.max(1, Math.round(amount * share)), crit });
    if (destructible || forceBreak) {
      const n = forceBreak ? Math.max(9999, p?.interact?.hp ?? 9999) : Math.max(1, Math.round(amount * share));
      await app.store.interact(hit.id, 'damage', n).catch(err => app.toast(err.message, 'error'));
    }
  } else if (hit.kind === 'wall' || hit.kind === 'door' || hit.kind === 'structure') {
    app.playFx({ type: 'weapon', act: 'impact', position: pt, from, surface: surfaceVfx(hit.material), sound: surfaceSound(hit.material), impactFrame: forceBreak ? 0.6 : 0, mark: def.kind !== 'melee' });
    const n = forceBreak ? 9999 : Math.max(1, Math.round((def.kind === 'melee' ? amount : amount * 0.25) * share));
    await app.store.interact(hit.id, 'damage', n).catch(() => { /* estrutura sem suporte a dano */ });
  } else if (hit.kind === 'ground' && pt) {
    app.playFx({ type: 'weapon', act: 'impact', position: pt, from, surface: 'dust-impact' });
  }
}

// ---------------------------------------------------------------- ataques
/** Golpe corpo a corpo. opts: { dir, targetHit, style, forceKill, forceBreak, visibleRoll, formula } */
export async function meleeStrike(app, tokenId, opts = {}) {
  const view = app.scenes.view(tokenId);
  if (!view) return null;
  const token = view.e;
  if (deadWeapon(app, token)) return null;
  const rule = freeRule(app, tokenId, opts); // V8 (2.1c): ação livre desligada → nenhum golpe causa dano
  if (rule === 'block') { toastFreeOff(app); return null; }
  const def0 = opts.def || tokenWeapon(app, token) || UNARMED;
  const def = opts.damageType ? { ...def0, damageType: opts.damageType } : def0;
  const eq = token.equipped || {};
  if (def.durability && def.id === eq.weaponId && eq.durability !== null && eq.durability !== undefined && eq.durability <= 0) { app.toast(`🔨 ${def.name} está quebrada — peça ao mestre para consertar.`, 'error'); return null; }
  const gate = app.combatGate?.(tokenId) || { ok: true };
  if (!gate.ok) { app.toast(gate.reason, 'error'); return null; }
  const styles = def.attacks?.length ? def.attacks : ['slash'];
  const style = opts.style || styles[Math.floor(Math.random() * styles.length)];
  const f = token.facing || 0;
  const dir = (opts.dir || new THREE.Vector3(Math.cos(f), 0, Math.sin(f))).clone().setY(0).normalize();
  let hit = opts.targetHit || meleeTarget(app, view, dir, def.range || 1.8, def.arc || 100);
  if (!hit) { const w = windowInReach(app, view, dir, def.range || 1.8); if (w) hit = { kind: 'window', id: w.id, point: w.point, distance: w.distance }; }
  // V8 (2.1a): alvo token dado de fora (menu/diálogo) além do alcance → aviso e nenhum dado
  if (opts.targetHit?.kind === 'token') { const far = rangeGate(app, tokenId, opts.targetHit.id, def.range || 1.4, { slack: 0.6 }); if (far) { app.toast(far, 'error'); return null; } }
  if (opts.targetHit && (opts.targetHit.kind === 'token' || opts.targetHit.kind === 'prop')) { const wall = losGate(app, tokenId, opts.targetHit.id); if (wall) { app.toast(wall, 'error'); return null; } } // V9 (2.1g)
  const animName = style === 'thrust' ? 'attack-thrust' : style === 'overhead' ? 'attack-overhead' : 'attack-slash';
  const targetPoint = hit?.point ? hit.point.toArray() : view.displayPos.clone().addScaledVector(dir, 1.2).toArray();
  playTokenAnimation(app, tokenId, animName, hit?.kind === 'token' ? { targetId: hit.id } : { targetPoint });
  const dur = animDuration(animName);
  app.playFx({ type: 'weapon', act: 'swing', tokenId, style, dur, sound: def.fx?.sound || 'sword', trail: def.fx?.trail || '#ffffff', ink: inkOf(def), targetPoint, contact: CONTACT[animName] * dur });
  // V9 (F3P-6b): o golpe em token já passou por losGate (meleeTarget ou o portão acima): declara a origem para o servidor
  const src = hit?.kind === 'token' ? { sceneId: app.store.viewSceneId, attackerId: tokenId, targetId: hit.id, ranged: false } : null;
  await sleep(CONTACT[animName] * dur * 1000);
  if (!hit) return { hit: null };
  // V8 (2.1c): ação livre ligada → d20 + ataque contra a CA (estrutura = acerto automático); só se acertar rola o dano
  let d20 = null;
  if (rule === 'roll') {
    d20 = await rollToHit(app, token, hit, { melee: true, src });
    if (!d20.hit) {
      if (hit.kind === 'token') playTokenAnimation(app, hit.id, 'dodge', { targetId: tokenId });
      return { hit, damage: 0, missed: true };
    }
  }
  const roll = await rollDamage(app, opts.formula || def.damage, token, !!opts.visibleRoll, `${def.name} — dano`);
  await applyHit(app, token, def, hit, { amount: roll.total, crit: roll.crit || !!d20?.crit, forceKill: opts.forceKill, forceBreak: opts.forceBreak, heavy: style === 'overhead', style, src });
  // desgaste da arma branca
  if (def.durability && typeof eq.durability === 'number' && def.id !== 'unarmed' && def.id === eq.weaponId) {
    const nd = Math.max(0, eq.durability - (def.durability.perHit || 1));
    token.equipped.durability = nd;
    app.store.updateEntity(tokenId, { 'equipped.durability': nd }).catch(() => { });
    if (nd === 0) app.toast(`💥 ${def.name} quebrou!`, 'error');
  }
  return { hit, damage: roll.total };
}

/** Tiro (arma de fogo, arco, magia). aimPoint: Vector3 alvo. opts: { forceKill, forceBreak, visibleRoll, formula, targetHit } */
export async function fireShot(app, tokenId, aimPoint, opts = {}) {
  const view = app.scenes.view(tokenId);
  if (!view) return null;
  const token = view.e;
  if (deadWeapon(app, token)) return null;
  const def0 = opts.def || tokenWeapon(app, token);
  if (!def0 || def0.kind === 'melee') return meleeStrike(app, tokenId, opts);
  const rule = freeRule(app, tokenId, opts); // V8 (2.1c)
  if (rule === 'block') { toastFreeOff(app); return null; }
  if (def0.kind === 'throwable' || def0.kind === 'launcher') return fireOrdnance(app, tokenId, aimPoint, { ...opts, def: def0 });
  const def = opts.damageType ? { ...def0, damageType: opts.damageType } : def0;
  const borrowed = !!opts.def && opts.def.id !== eq0(token).weaponId;
  const eq = token.equipped || {};
  const gate = app.arms?.ignoreGate ? { ok: true } : (app.combatGate?.(tokenId) || { ok: true });
  if (!gate.ok) { app.toast(gate.reason, 'error'); return null; }
  if (def.magazine && !borrowed && app.arms?.action?.reloading?.has(tokenId)) return null;
  if (def.magazine && !borrowed && (eq.ammo ?? 0) <= 0) {
    playWeaponSound(app, 'empty', view.displayPos.toArray(), 0.7);
    app.arms?.action?.tryAutoReload(tokenId);
    return null;
  }
  // V8 (2.1a): alvo token dado de fora (menu/diálogo) além do alcance da arma → aviso e nenhum dado
  if (opts.targetHit?.kind === 'token' && def.kind !== 'magic') { const far = rangeGate(app, tokenId, opts.targetHit.id, def.range || 40, { slack: 0.6 }); if (far) { app.toast(far, 'error'); return null; } }
  const atk = app.arms?.attachments;
  const origin = atk?.muzzleWorld(tokenId) || chest(view);
  const base = aimPoint.clone().sub(origin);
  if (base.lengthSq() < 1e-6) base.set(Math.cos(token.facing || 0), 0, Math.sin(token.facing || 0));
  base.normalize();
  const pellets = Math.max(1, def.pellets || 1);
  // precisão do token (pedido 56): multiplica a dispersão e decide o acerto no ataque dirigido
  const acc = tokenAccuracy(app, token);
  const accMul = accuracySpread(acc) * (1 + (app.arms?.action?.tokenId === tokenId ? app.arms.action.spreadBloom * 0.8 : 0));
  const spread = THREE.MathUtils.degToRad((def.spread || 0) * accMul);
  let targetHit = opts.targetHit || null;
  if (targetHit && (targetHit.kind === 'token' || targetHit.kind === 'prop') && losGate(app, tokenId, targetHit.id, { ranged: true })) targetHit = null; // V9 (2.1g): o raio decide (acerta a parede)
  const rolled = new Set(); // V8 (2.1c): alvos que já tiveram o d20 (o mesmo alvo não rola de novo depois do raio)
  if (targetHit && def.kind !== 'magic') {
    const dist = targetHit.distance ?? origin.distanceTo(targetHit.point);
    const chance = Math.max(0.05, Math.min(0.97, 0.3 + acc * 0.065 - (dist / Math.max(5, def.range || 40)) * 0.35 + (opts.aimed ? 0.1 : 0)));
    let missed;
    if (rule === 'roll') {
      // ação livre: o d20 substitui o sorteio da chance — a penalidade de distância (e a precisão do token) viram modificador do d20
      // V9 (F3P-6b): tiro dirigido passou por losGate acima; o tiro por raio (mais abaixo) não declara origem
      const src = targetHit.kind === 'token' ? { sceneId: app.store.viewSceneId, attackerId: tokenId, targetId: targetHit.id, ranged: true } : null;
      const d20 = await rollToHit(app, token, targetHit, { melee: false, mod: -Math.floor((dist / Math.max(5, def.range || 40)) * 7) + (opts.aimed ? 2 : 0) + Math.round((acc - 5) * 0.65), src });
      missed = !d20.hit;
      if (d20.hit) rolled.add(targetHit.kind + ':' + targetHit.id);
    } else missed = Math.random() > chance;
    if (missed) {
      // errou: o tiro passa ao lado do alvo (pode acertar outra coisa)
      const side = new THREE.Vector3().crossVectors(base, new THREE.Vector3(0, 1, 0)).normalize();
      const miss = targetHit.point.clone().addScaledVector(side, (Math.random() < 0.5 ? -1 : 1) * (0.55 + Math.random() * 0.8)).add(new THREE.Vector3(0, (Math.random() - 0.3) * 0.6, 0));
      base.copy(miss.sub(origin).normalize());
      targetHit = null;
      if (opts.visibleRoll && rule !== 'roll') app.toast(`💨 ${token.name} errou o disparo (chance ${Math.round(chance * 100)}%).`, 'info');
    }
  }
  const results = [];
  for (let i = 0; i < pellets; i++) {
    const d = base.clone();
    if (spread > 0) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      const perp1 = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
      const perp2 = new THREE.Vector3().crossVectors(d, perp1).normalize();
      d.addScaledVector(perp1, Math.cos(a) * Math.tan(r)).addScaledVector(perp2, Math.sin(a) * Math.tan(r)).normalize();
    }
    const hit = targetHit && i === 0 ? targetHit : castRay(app, origin, d, def.range || 40, tokenId);
    results.push(hit);
  }
  // janelas atravessadas pelos projéteis
  const wins = new Map();
  for (const r of results) for (const w of r.windows || []) if (!wins.has(w.id)) wins.set(w.id, w);
  if (wins.size) damageWindows(app, [...wins.values()], def.kind === 'bow' ? 2 : 4, def.damageType || 'perfurante');
  // munição
  if (def.magazine && !borrowed) {
    token.equipped.ammo = Math.max(0, (eq.ammo ?? 0) - 1);
    app.arms?.action?.persistAmmo(tokenId, token.equipped.ammo);
  }
  // visuais para todos
  const ends = results.map(r => r.point.toArray().map(n => +n.toFixed(3)));
  app.playFx({ type: 'weapon', act: 'shot', tokenId, kind: def.kind, base: def.base, from: origin.toArray().map(n => +n.toFixed(3)), ends, muzzle: def.fx?.muzzle || '#ffcf6a', tracer: def.fx?.tracer || '#ffe2a0', sound: def.fx?.sound || 'pistol', damageType: def.damageType, impact: def.fx?.impact || null });
  playTokenAnimation(app, tokenId, def.kind === 'magic' ? 'cast' : 'attack-ranged', { targetPoint: aimPoint.toArray(), duration: def.kind === 'magic' ? 0.5 : 0.25, color: def.fx?.muzzle });
  // dano (uma rolagem por disparo; chumbo dividido entre os alvos)
  const travel = def.kind === 'firearm' ? 30 : 250;
  const groups = new Map();
  for (const r of results) {
    if (!r.kind) continue;
    const key = (r.kind === 'ground' ? 'g' + Math.random() : r.kind + ':' + r.id);
    if (!groups.has(key)) groups.set(key, { hit: r, n: 0 });
    groups.get(key).n++;
  }
  // V8 (2.1c): ação livre — um d20 por alvo atingido (não por projétil de chumbo); errou = sem dano naquele alvo
  if (rule === 'roll') {
    for (const [key, g] of groups) {
      if (g.hit.kind === 'ground' || rolled.has(key)) continue;
      const d20 = await rollToHit(app, token, g.hit, { melee: false, mod: -Math.floor(((g.hit.distance || 0) / Math.max(5, def.range || 40)) * 7) + (opts.aimed ? 2 : 0) });
      if (!d20.hit) g.miss = true; else g.crit = !!d20.crit;
    }
  }
  const anyDamage = [...groups.values()].some(g => g.hit.kind !== 'ground' && !g.miss);
  const roll = anyDamage ? await rollDamage(app, opts.formula || def.damage, token, !!opts.visibleRoll, `${def.name} — dano`) : { total: 0, crit: false };
  const maxDist = Math.max(...results.map(r => r.distance || 0), 1);
  await sleep(Math.min(600, (maxDist / (def.kind === 'firearm' ? 300 : 18)) * 1000) + travel * 0.1);
  for (const g of groups.values()) {
    if (g.miss) continue; // errou no d20 (ação livre)
    // V9 (F3P-6b): só o tiro DIRIGIDO declara origem (não passou pelo raio, que já bate na parede)
    const src = targetHit && g.hit === targetHit && targetHit.kind === 'token' ? { sceneId: app.store.viewSceneId, attackerId: tokenId, targetId: targetHit.id, ranged: true } : null;
    await applyHit(app, token, def, g.hit, { amount: roll.total, crit: roll.crit || !!g.crit, forceKill: opts.forceKill && g.hit.kind === 'token', forceBreak: opts.forceBreak, share: g.n / pellets, src });
  }
  if (def.kind === 'bow' && def.magazine && !borrowed) app.arms?.action?.tryAutoReload(tokenId);
  return { results, damage: roll.total };
}

// ---------------------------------------------------------------- explosivos (granada, molotov, dinamite, C4, fumaça, bazuca)
/** Arremessa / dispara o explosivo equipado. A explosão é pedida ao servidor quando o projétil chega. */
export async function fireOrdnance(app, tokenId, aimPoint, opts = {}) {
  const view = app.scenes.view(tokenId);
  if (!view) return null;
  const token = view.e;
  if (deadWeapon(app, token)) return null;
  const def = opts.def || tokenWeapon(app, token);
  if (!def) return null;
  if (freeRule(app, tokenId, opts) === 'block') { toastFreeOff(app); return null; } // V8 (2.1c): sem dano em ninguém nem no cenário
  const eq = token.equipped || {};
  const borrowed = !!opts.def && opts.def.id !== eq.weaponId;
  const gate = app.arms?.ignoreGate ? { ok: true } : (app.combatGate?.(tokenId) || { ok: true });
  if (!gate.ok) { app.toast(gate.reason, 'error'); return null; }
  if (def.magazine && !borrowed && app.arms?.action?.reloading?.has(tokenId)) return null;
  if (def.magazine && !borrowed && (eq.ammo ?? 0) <= 0) {
    playWeaponSound(app, 'empty', view.displayPos.toArray(), 0.7);
    app.arms?.action?.tryAutoReload(tokenId);
    return null;
  }
  const b = blastOf(def) || {};
  // consome o explosivo da mão
  if (def.magazine && !borrowed) {
    token.equipped.ammo = Math.max(0, (eq.ammo ?? 0) - 1);
    app.arms?.action?.persistAmmo(tokenId, token.equipped.ammo);
  }
  const by = app.store.user?.id;
  if (def.kind === 'launcher') {
    const atk = app.arms?.attachments;
    const origin = atk?.muzzleWorld(tokenId) || chest(view);
    const d = aimPoint.clone().sub(origin);
    if (d.lengthSq() < 1e-6) d.set(Math.cos(token.facing || 0), 0, Math.sin(token.facing || 0));
    d.normalize();
    const spread = THREE.MathUtils.degToRad((def.spread || 0) * accuracySpread(tokenAccuracy(app, token)));
    if (spread > 0) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread; const p1 = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(); const p2 = new THREE.Vector3().crossVectors(d, p1).normalize(); d.addScaledVector(p1, Math.cos(a) * Math.tan(r)).addScaledVector(p2, Math.sin(a) * Math.tan(r)).normalize(); }
    const ray = castRay(app, origin, d, def.range || 120, tokenId);
    app.playFx({ type: 'arms.rocket', tokenId, wid: def.id, base: def.base, from: origin.toArray().map(n => +n.toFixed(3)), to: ray.point.toArray().map(n => +n.toFixed(3)), speed: b.rocket || 40, hitToken: ray.kind === 'token' ? ray.id : null, by });
    playTokenAnimation(app, tokenId, 'attack-ranged', { targetPoint: aimPoint.toArray(), duration: 0.35 });
    app.arms?.attachments?.recoil(tokenId, 1.6);
    app.cameras?.shake?.(0.12, 0.3);
    if (ray.windows?.length) damageWindows(app, ray.windows, 99, 'explosao');
    return { results: [ray], rocket: true };
  }
  // arremesso: animação → solta o explosivo no "contato" do movimento
  playTokenAnimation(app, tokenId, 'throw-grenade', { targetPoint: aimPoint.toArray() });
  await sleep(380);
  const v = app.scenes.view(tokenId);
  const origin = v ? v.displayPos.clone().add(new THREE.Vector3(0, (token.size?.[1] ?? 1.6) * 0.82, 0)) : null;
  const res = await throwOrdnance(app, tokenId, aimPoint, { def, origin });
  if (!res) return null;
  app.playFx({ type: 'arms.throw', tokenId, wid: def.id, base: def.base, pts: res.pts, end: res.end, sticky: !!b.sticky, by });
  if (def.magazine && !borrowed) setTimeout(() => app.arms?.action?.tryAutoReload(tokenId), 300);
  return { results: [], thrown: true, end: res.end };
}

/** Detona as cargas de C4 deste token. */
export function detonateCharges(app, tokenId) {
  if (deadWeapon(app, app.store.entity(tokenId))) return Promise.resolve(null);
  return app.socket.request('arms.detonate', { sceneId: app.store.viewSceneId, tokenId }).then(r => { if (!r?.n) app.toast('Nenhuma carga plantada.', 'info'); return r; }).catch(err => app.toast(err.message, 'error'));
}

// ---------------------------------------------------------------- recarga e sacar/guardar
export async function reloadWeapon(app, tokenId) {
  const view = app.scenes.view(tokenId);
  const token = view?.e;
  if (token && noAct(app, token)) return false; // morto (ou Caído, V8 2.1d) não recarrega
  const def = tokenWeapon(app, token);
  if (!def?.magazine) return false;
  const eq = token.equipped;
  const size = def.magazine.size;
  const before = Math.max(0, eq.ammo ?? 0);
  if (before >= size) return false;
  const info = ammoInfo(def);
  let got = 0, setTo = null;
  // 1) inventário pessoal (pacote I): pente do calibre (troca: o velho volta com o que sobrou), munição solta
  //    (completa o que falta) ou a próxima granada — quem tira do inventário é o servidor
  if (app.inventory && (inventoryRounds(app, token, def) ?? 0) > 0) {
    try {
      const r = await app.socket.request('arms.reload', { sceneId: app.store.viewSceneId, tokenId, caliber: info?.caliber || null, mag: !!info?.mag, grenade: info?.grenade || null, name: info?.name || null, need: size - before, size, keep: before });
      got = Math.max(0, r?.rounds || 0);
      if (r?.swap) setTo = Math.min(size, got);
    } catch (err) { app.toast(err.message, 'error'); }
  }
  // 2) inventário da ficha (itens com o nome da munição)
  const actor = app.store.actor(token.actorId);
  if (!got && actor && !actor.stub && app.store.ownsActor(actor)) {
    const found = findAmmo(actor, def.magazine.ammoItem);
    if (found) { await consumeAmmo(app, actor, found); got = size - before; }
  }
  // 3) reserva do token (pentes dados pelo mestre no Arsenal)
  if (!got && (eq.reserve ?? 0) > 0) {
    eq.reserve -= 1;
    await app.store.updateEntity(tokenId, { 'equipped.reserve': eq.reserve }).catch(() => { });
    got = size - before;
  }
  if (!got) {
    playWeaponSound(app, 'empty', view.displayPos.toArray(), 0.8);
    app.toast(`Sem munição${info?.caliber ? ' ' + info.caliber : ''} ("${def.magazine.ammoItem}") no inventário.`, 'error');
    return false;
  }
  const dur = def.reloadTime || 1.5;
  app.playFx({ type: 'weapon', act: 'reload', tokenId, dur, base: def.base, wkind: def.kind, empty: before === 0, rounds: Math.min(8, got) });
  await sleep(dur * 1000);
  eq.ammo = setTo ?? Math.min(size, before + got);
  await app.store.updateEntity(tokenId, { 'equipped.ammo': eq.ammo }).catch(() => { });
  return true;
}

export async function toggleDrawn(app, tokenId) {
  const t = app.store.entity(tokenId);
  if (!t?.equipped) return;
  const drawn = !(t.equipped.drawn !== false);
  await app.store.updateEntity(tokenId, { 'equipped.drawn': drawn }).catch(err => app.toast(err.message, 'error'));
  const def = tokenWeapon(app, t);
  app.playFx({ type: 'weapon', act: 'draw', tokenId, sound: def?.kind === 'melee' ? 'sword' : 'reload' });
}

// ---------------------------------------------------------------- modo ação (entrada, câmera, HUD)
const CSS = `
.act-bar { position: fixed; left: 50%; bottom: 84px; transform: translateX(calc(-50% - var(--side-w, 0px) / 2)); z-index: 47; display: none; gap: 8px; align-items: center; padding: 6px 10px; background: rgba(14,15,20,.88); border: 1px solid #2d3240; border-radius: 14px; color: #e8e9ee; font: 13px Inter, system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,.4); }
.act-bar.show { display: flex; }
.act-bar .act-name { font-weight: 700; white-space: nowrap; }
.act-bar .act-ammo { font-variant-numeric: tabular-nums; color: #ffd27a; white-space: nowrap; }
.act-bar .act-dur { width: 70px; height: 6px; background: #2d3240; border-radius: 4px; overflow: hidden; }
.act-bar .act-dur > i { display: block; height: 100%; background: linear-gradient(90deg,#3ddc84,#f5a524); }
.act-bar button { padding: 4px 9px; font-size: 12px; border-radius: 8px; background: #262a35; border: 1px solid #2d3240; color: inherit; cursor: pointer; white-space: nowrap; }
.act-bar button.on { background: #e5484d; border-color: #e5484d; }
.act-hint { position: fixed; left: 50%; top: 58px; transform: translateX(-50%); z-index: 47; padding: 5px 12px; border-radius: 999px; background: rgba(229,72,77,.9); color: #fff; font: 12px Inter, system-ui, sans-serif; display: none; pointer-events: none; }
.act-hint.show { display: block; }
.xhair { position: fixed; z-index: 49; pointer-events: none; display: none; transform: translate(-50%, -50%); }
.xhair.show { display: block; }
.xhair i { position: absolute; background: #fff; box-shadow: 0 0 2px #000; }
.xhair.hitm i { background: #ff4040; }
.xhair .dot { width: 4px; height: 4px; border-radius: 50%; left: -2px; top: -2px; }
.xhair .ring { position: absolute; border: 2px solid rgba(255,255,255,.9); border-radius: 50%; box-shadow: 0 0 2px #000; }
`;

export class ActionMode {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.style = 'tps'; // tps | aim (mira livre)
    this.tokenId = null;
    this.firing = false;
    this.aiming = false;
    this.lastShot = 0;
    this.lastAttackT = -9;
    this.spreadBloom = 0;
    this.reloading = new Set();
    this.mouseNdc = new THREE.Vector2();
    this._ammoTimers = new Map();
    this._buildDom();
    this._bind();
  }

  // ---------- DOM
  _buildDom() {
    if (!document.getElementById('vtt-combat-css')) document.head.append(h('style#vtt-combat-css', CSS));
    this.bar = h('div.act-bar');
    this.hint = h('div.act-hint');
    this.xhair = h('div.xhair');
    document.body.append(this.bar, this.hint, this.xhair);
    this._barKey = '';
  }

  /** Token cuja arma aparece na barra (controlado por este usuário). */
  barToken() {
    const st = this.app.store;
    if (this.active && this.tokenId) return st.entity(this.tokenId);
    const sel = this.app.interaction.selectedEntities().find(e => e.kind === 'token' && e.equipped?.weaponId && (st.isGM || st.ownsEntity(e)));
    if (sel) return sel;
    return st.myTokens?.().find(e => e.equipped?.weaponId) || null;
  }

  _renderBar() {
    const st = this.app.store;
    if (!st.state || st.isSpectator) { this.bar.classList.remove('show'); return; }
    const t = this.barToken();
    const def = t && tokenWeapon(this.app, t);
    const eq = t?.equipped || {};
    const reserve = def?.magazine ? reserveCount(this.app, t, def) : null;
    const key = JSON.stringify([t?.id, def?.id, def?.name, eq, reserve, this.active, this.style, [...this.reloading], ['act.mode', 'act.draw', 'act.reload', 'act.style', 'act.detonate'].map(k => this._keyLabel(k))]);
    if (key === this._barKey) return;
    this._barKey = key;
    clear(this.bar);
    if (!t || !def) { this.bar.classList.remove('show'); return; }
    this.bar.classList.add('show');
    this.bar.append(h('span.act-name', weaponIconEl(def, 26), ' ' + def.name));
    if (def.magazine) this.bar.append(h('span.act-ammo', { title: def.magazine.caliber ? `Calibre ${def.magazine.caliber}` : '' }, this.reloading.has(t.id) ? 'recarregando…' : `${eq.ammo ?? 0}/${def.magazine.size} · reserva ${reserve ?? 0}`));
    if (this.app.store.isGM || this.app.store.ownsEntity(t)) {
      const acc = Number.isFinite(+t.accuracy) ? +t.accuracy : null;
      if (acc !== null && (def.kind === 'firearm' || def.kind === 'bow' || def.kind === 'launcher')) this.bar.append(h('span.act-ammo', { title: 'Precisão (definida pelo mestre)' }, `🎯 ${acc}`));
    }
    if (def.durability) {
      const pct = Math.max(0, Math.min(100, ((eq.durability ?? def.durability.max) / def.durability.max) * 100));
      this.bar.append(h('span.act-dur', { title: `Durabilidade ${eq.durability ?? def.durability.max}/${def.durability.max}` }, h('i', { style: { width: pct + '%' } })));
    }
    const KL = id => this._keyLabel(id); // V8 (1.4): dicas de tecla vêm do registro (seguem as trocas feitas em Ajustes)
    this.bar.append(...[
      h('button' + (this.active ? '.on' : ''), { title: `Modo ação (${KL('act.mode')})`, onclick: () => this.toggle(t.id) }, this.active ? '⏹ Sair (Esc)' : `⚔️ Modo ação (${KL('act.mode')})`),
      h('button', { title: `Sacar/guardar (${KL('act.draw')})`, onclick: () => toggleDrawn(this.app, t.id) }, eq.drawn !== false ? `🫳 Guardar (${KL('act.draw')})` : `✋ Sacar (${KL('act.draw')})`),
      def.magazine ? h('button', { title: `Recarregar (${KL('act.reload')})`, onclick: () => this.reload(t.id) }, `🔄 Recarregar (${KL('act.reload')})`) : null,
      h('button', { title: `Alternar 3ª pessoa / mira livre (${KL('act.style')})`, onclick: () => this.switchStyle(t.id) }, this.style === 'tps' ? `🎯 Mira livre (${KL('act.style')})` : `🎥 3ª pessoa (${KL('act.style')})`),
      def.base === 'c4' || blastOf(def)?.remote ? h('button', { title: `Detonar as cargas plantadas (${KL('act.detonate')})`, onclick: () => detonateCharges(this.app, t.id) }, `💥 Detonar (${KL('act.detonate')})`) : null,
    ].filter(Boolean));
  }

  _renderCrosshair(def) {
    const kind = def?.crosshair || (def?.kind === 'melee' ? 'dot' : def?.kind === 'throwable' ? 'throw' : 'cross');
    const t = this.app.store.entity(this.tokenId);
    const accMul = accuracySpread(tokenAccuracy(this.app, t));
    const bloomKey = (this.spreadBloom * accMul).toFixed(1) + '|' + accMul.toFixed(1);
    if (this._xKind === kind + bloomKey) return;
    this._xKind = kind + bloomKey;
    clear(this.xhair);
    if (kind === 'throw') { this.xhair.append(h('i.dot'), h('div.ring', { style: { width: '10px', height: '10px', left: '-5px', top: '-5px', borderWidth: '1px' } })); return; }
    // abertura da mira = dispersão da arma × precisão do token (pedido 56)
    const gap = (3 + Math.min(18, (def?.spread || 1) * 2.2) + this.spreadBloom * 14) * accMul + (kind === 'shotgun' ? 18 : 0);
    if (kind === 'circle' || kind === 'shotgun') {
      const r = kind === 'shotgun' ? 26 + this.spreadBloom * 14 : 14;
      this.xhair.append(h('div.ring', { style: { width: r * 2 + 'px', height: r * 2 + 'px', left: -r + 'px', top: -r + 'px' } }), h('i.dot'));
    } else if (kind === 'bow') {
      this.xhair.append(h('i', { style: { width: '2px', height: '22px', left: '-1px', top: '-6px' } }), h('i', { style: { width: '14px', height: '2px', left: '-7px', top: '6px' } }), h('i.dot'));
    } else if (kind === 'dot') this.xhair.append(h('i.dot'), h('div.ring', { style: { width: '12px', height: '12px', left: '-6px', top: '-6px', borderWidth: '1px' } }));
    else {
      for (const [w, hh, x, y] of [[2, 9, -1, -gap - 9], [2, 9, -1, gap], [9, 2, -gap - 9, -1], [9, 2, gap, -1]]) this.xhair.append(h('i', { style: { width: w + 'px', height: hh + 'px', left: x + 'px', top: y + 'px' } }));
      this.xhair.append(h('i.dot'));
    }
  }

  hitMarker() {
    this.xhair.classList.add('hitm');
    clearTimeout(this._hmT);
    this._hmT = setTimeout(() => this.xhair.classList.remove('hitm'), 160);
  }

  // ---------- entrada
  _bind() {
    const canvas = () => this.app.engine.canvas;
    const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
    // V8 (1.4): Esc é tecla FIXA; as demais vêm do registro único de teclas (act.mode / act.draw / act.reload / act.style / act.detonate)
    window.addEventListener('keydown', ev => {
      if (typing() || !this.app.store?.state || this.app.store.isSpectator) return;
      if (this.active && ev.code === 'Escape') this.exit();
    }, true);
    const K = this.app.keys;
    const ok = () => !typing() && !!this.app.store?.state && !this.app.store.isSpectator;
    K?.on('act.mode', () => {
      if (!ok()) return false;
      const t = this.barToken();
      if (!t) return false;
      this.toggle(t.id);
      return true;
    });
    K?.on('act.draw', () => {
      if (!ok()) return false;
      if (!this.active) {
        const t = this.barToken();
        if (!t || this.app.cameras.mode === 'orbit' || this.app.cameras.mode === 'iso') return false;
        toggleDrawn(this.app, t.id);
        return true;
      }
      toggleDrawn(this.app, this.tokenId);
      return true;
    });
    K?.on('act.reload', () => { if (!ok() || !this.active) return false; this.reload(this.tokenId); return true; });
    K?.on('act.style', () => { if (!ok() || !this.active) return false; this.switchStyle(this.tokenId); return true; });
    K?.on('act.detonate', () => { if (!ok() || !this.active) return false; detonateCharges(this.app, this.tokenId); return true; });
    window.addEventListener('mousedown', ev => {
      if (!this.active || ev.target !== canvas()) return;
      if (ev.button === 0) { this.firing = true; this._attackOnce(); }
      if (ev.button === 2 && this.style === 'tps') this.aiming = true;
    }, true);
    window.addEventListener('mouseup', ev => {
      if (ev.button === 0) { this.firing = false; this._burst = null; }
      if (ev.button === 2) this.aiming = false;
    });
    window.addEventListener('mousemove', ev => {
      if (!this.active) return;
      if (this.style === 'tps' && document.pointerLockElement === canvas() && !this.app.cameras.mouseLook) { // V7 (1): a câmera de mira (Y) já gira
        const cam = this.app.cameras;
        const sens = this.aiming ? 0.0012 : 0.0024;
        cam.followYaw -= ev.movementX * sens;
        cam.followPitch = Math.max(FOLLOW_PITCH.min, Math.min(FOLLOW_PITCH.max, cam.followPitch + ev.movementY * sens * 0.8)); // V8 (1.6b): pitch quase vertical
      } else if (this.style === 'aim') {
        const r = canvas().getBoundingClientRect();
        this.mouseNdc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        this._mouseClient = [ev.clientX, ev.clientY];
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.active && this.style === 'tps' && document.pointerLockElement !== canvas()) this.exit();
    });
    canvas()?.addEventListener?.('contextmenu', ev => { if (this.active) ev.preventDefault(); });
  }

  /** V8 (1.6a): solta o gatilho/mira (janela sem foco, aba oculta, pointercancel, veículo) — o mouseup nunca chegaria. */
  resetInput() {
    this.firing = false;
    this._burst = null;
    this.aiming = false;
    this._mouseClient = null;
  }

  toggle(tokenId) { if (this.active) this.exit(); else this.enter(tokenId); }

  enter(tokenId, style = this.style) {
    const app = this.app;
    const view = app.scenes.view(tokenId);
    if (!view) return;
    if (!app.store.isGM && !app.store.ownsEntity(view.e)) return app.toast('Você não controla este token.', 'error');
    if (deadWeapon(app, view.e)) return;
    const def = tokenWeapon(app, view.e);
    if (!def) return app.toast('Equipe uma arma primeiro (aba 🗡️ Arsenal ou botão direito no token).', 'error');
    this.active = true;
    this.tokenId = tokenId;
    this.style = style;
    app.interaction.suspended = true;
    app.interaction.select?.([tokenId]);
    if (view.e.equipped?.drawn === false) toggleDrawn(app, tokenId);
    this._applyStyle(view);
    this._barKey = '';
  }

  _restorePlate() {
    const v = this._hidPlate;
    this._hidPlate = null;
    if (v?.drawPlate) { v._plateKey = ''; v.drawPlate(); }
  }

  /** V8 (1.4): nome da tecla atual de uma ação (registro único em engine/keys.js). */
  _keyLabel(id) { return this.app.keys?.label(id) || '—'; }

  _applyStyle(view) {
    const app = this.app;
    const cam = app.cameras;
    this._restorePlate();
    if (this.style === 'tps') {
      cam.keysBlocked = false;
      cam.setMode('follow', { view });
      cam.followDist = Math.min(cam.followDist, 3.4);
      app.engine.canvas.requestPointerLock?.()?.catch?.(() => { });
      this.hint.textContent = `MODO AÇÃO · mouse mira · botão esq. ataca · botão dir. mira · ${this._keyLabel('act.reload')} recarrega · ${this._keyLabel('act.draw')} guarda · ${this._keyLabel('act.style')} mira livre · Esc sai`;
    } else {
      if (document.pointerLockElement) document.exitPointerLock();
      cam.setMode('orbit');
      cam.keysBlocked = true; // WASD move o token, não a câmera
      cam.focusOn(view.displayPos);
      this.hint.textContent = `MIRA LIVRE · aponte com o mouse · botão esq. ataca/atira · WASD move · ${this._keyLabel('act.reload')} recarrega · ${this._keyLabel('act.style')} 3ª pessoa · Esc sai`;
    }
    this.hint.classList.add('show');
    this.xhair.classList.add('show');
  }

  switchStyle(tokenId) {
    this.style = this.style === 'tps' ? 'aim' : 'tps';
    const view = this.app.scenes.view(tokenId || this.tokenId);
    if (this.active && view) this._applyStyle(view);
    this._barKey = '';
  }

  exit() {
    if (!this.active) return;
    this.app.arms?.ordnance?.hidePreview();
    this.active = false;
    this.firing = false;
    this.aiming = false;
    const app = this.app;
    app.interaction.suspended = false;
    app.cameras.aim = 0;
    app.cameras.keysBlocked = false;
    if (document.pointerLockElement) document.exitPointerLock();
    if (app.cameras.mode === 'follow') app.cameras.setMode('orbit');
    this.hint.classList.remove('show');
    this.xhair.classList.remove('show');
    this._restorePlate();
    const v = app.scenes.view(this.tokenId);
    if (v) { v.dragging = false; app.store.updateEntity(this.tokenId, { facing: +(v.e.facing || 0).toFixed(3) }).catch(() => { }); }
    this.tokenId = null;
    this._barKey = '';
  }

  // ---------- munição
  persistAmmo(tokenId, n) {
    clearTimeout(this._ammoTimers.get(tokenId));
    this._ammoTimers.set(tokenId, setTimeout(() => this.app.store.updateEntity(tokenId, { 'equipped.ammo': n }).catch(() => { }), 350));
    this._barKey = '';
  }

  async reload(tokenId) {
    if (!tokenId || this.reloading.has(tokenId)) return;
    this.reloading.add(tokenId);
    this._barKey = '';
    try { await reloadWeapon(this.app, tokenId); } finally { this.reloading.delete(tokenId); this._barKey = ''; }
  }

  tryAutoReload(tokenId) {
    const t = this.app.store.entity(tokenId);
    const def = tokenWeapon(this.app, t);
    if (def?.magazine && (t.equipped?.ammo ?? 0) <= 0 && (reserveCount(this.app, t, def) ?? 0) > 0) this.reload(tokenId);
  }

  // ---------- mira
  /** Ponto mirado agora. */
  aimPoint(view) {
    const app = this.app;
    if (this.style === 'tps') {
      const cam = app.engine.camera;
      const o = cam.getWorldPosition(new THREE.Vector3());
      const d = cam.getWorldDirection(new THREE.Vector3());
      const r = castRay(app, o, d, 200, view.e.id);
      return r.point;
    }
    // arremesso mira o chão (onde o explosivo vai cair); tiro mira na altura do peito
    const throwing = tokenWeapon(app, view.e)?.kind === 'throwable';
    const pick = app.scenes.pick(this.mouseNdc, e => e.kind === 'token' && e.id !== view.e.id);
    if (pick?.view?.displayPos) return throwing ? pick.view.displayPos.clone() : chest(pick.view);
    const g = app.scenes.groundPoint(this.mouseNdc);
    const p = g ? g.point.clone() : view.displayPos.clone();
    if (!throwing) p.y = chest(view).y;
    return p;
  }

  _faceTowards(view, point) {
    const dx = point.x - view.displayPos.x, dz = point.z - view.displayPos.z;
    if (dx * dx + dz * dz < 0.01) return;
    const f = Math.atan2(dz, dx);
    if (Math.abs((view.e.facing || 0) - f) > 0.05) {
      view.e.facing = f;
      this.app.interaction.sendDrag?.(view.e.id, view.displayPos.toArray(), f);
    }
  }

  async _attackOnce() {
    const app = this.app;
    const view = app.scenes.view(this.tokenId);
    if (!view) return this.exit();
    if (noAct(app, view.e)) { deadWeapon(app, view.e); return this.exit(); } // morreu (ou caiu, V8 2.1d) no modo ação
    return this.attackWith(this.tokenId, null, { aimed: this.aiming });
  }

  /**
   * V7 (1): um ataque com a arma equipada mirando no ponto `aim` (Vector3; null = mira do modo ação). Usado pelo modo
   * ação e pela câmera de mira (Y): mesmo ritmo de tiro, munição, recarga e coice.
   */
  async attackWith(tokenId, aim = null, { aimed = false } = {}) {
    const app = this.app;
    const view = app.scenes.view(tokenId);
    if (!view) return null;
    if (noAct(app, view.e)) { deadWeapon(app, view.e); return null; }
    const def = tokenWeapon(app, view.e);
    if (!def) return null;
    if (view.e.equipped?.drawn === false) { await toggleDrawn(app, view.e.id); return null; }
    const now = performance.now() / 1000;
    const rate = def.kind === 'melee' ? 1.6 : (def.fireRate || 2);
    if (now - this.lastShot < 1 / rate) return null;
    if (this.reloading.has(view.e.id)) return null;
    this.lastShot = now;
    this.lastAttackT = now;
    // V8 (2.1b): em combate tático (restringir ligado) cada ataque gasta a ação do turno — arma automática: um gatilho pressionado = 1 ação
    const dry = def.magazine && !((view.e.equipped?.ammo ?? 0) > 0); // pente vazio só "clica": não custa a ação
    if (!dry && !(def.automatic && this.firing && this._burst === view.e.id)) {
      if (def.automatic && this.firing) this._burst = view.e.id; // marcado antes da espera: os próximos quadros do mesmo gatilho não pagam de novo
      const spent = await app.combatSpend(view.e.id, 'action');
      if (!spent.ok) { this._burst = null; this.firing = false; app.toast(spent.reason, 'error'); return null; }
    }
    app.strikeStamina?.(view.e.id); // V8 (2.1e): atacar escalando gasta fôlego (0,25 por golpe); em 0 solta da parede
    aim ||= this.aimPoint(view);
    this._faceTowards(view, aim);
    if (def.kind === 'melee') {
      const dir = aim.clone().sub(view.displayPos).setY(0).normalize();
      const r = await meleeStrike(app, view.e.id, { dir });
      if (r?.hit?.kind === 'token') { this.hitMarker(); app.aim?.hitMarker?.(); }
    } else if (def.kind === 'throwable' || def.kind === 'launcher') {
      await fireOrdnance(app, view.e.id, aim, { def });
    } else {
      // coice que abre a mira: menor para quem tem mais precisão
      this.spreadBloom = Math.min(1, this.spreadBloom + 0.25 * Math.min(1.4, accuracySpread(tokenAccuracy(app, view.e))));
      app.cameras.shake(def.kind === 'firearm' ? 0.04 + (def.pellets > 1 ? 0.06 : 0) : 0.02, 0.15);
      const r = await fireShot(app, view.e.id, aim, { aimed });
      if (r?.results?.some(x => x.kind === 'token')) { this.hitMarker(); app.aim?.hitMarker?.(); }
    }
    this._barKey = '';
    return true;
  }

  // ---------- quadro a quadro
  update(dt) {
    this._renderBar();
    const app = this.app;
    if (!this.active) return;
    const view = app.scenes.view(this.tokenId);
    if (!view) return this.exit();
    const def = tokenWeapon(app, view.e);
    if (!def) return this.exit();
    // mira (zoom sobre o ombro)
    const wantAim = this.style === 'tps' && this.aiming ? (def.zoom ? 1 : 0.85) : 0;
    app.cameras.aim += (wantAim - app.cameras.aim) * Math.min(1, dt * 10);
    // arma automática
    if (this.firing && def.automatic) this._attackOnce();
    this.spreadBloom = Math.max(0, this.spreadBloom - dt * 1.6 * (0.6 + tokenAccuracy(app, view.e) / 12.5));
    // prévia do arco do arremesso
    const ord = app.arms?.ordnance;
    if (def.kind === 'throwable' && ord) {
      if (!this._pvT || performance.now() - this._pvT > 40) {
        this._pvT = performance.now();
        const aimP = this.aimPoint(view);
        const from = view.displayPos.clone().add(new THREE.Vector3(0, (view.e.size?.[1] ?? 1.6) * 0.82, 0));
        const dir = new THREE.Vector3(aimP.x - from.x, 0, aimP.z - from.z);
        if (dir.lengthSq() > 1e-4) from.addScaledVector(dir.normalize(), 0.35);
        const D = Math.hypot(aimP.x - from.x, aimP.z - from.z), R = def.range || 30;
        const to = D > R ? from.clone().add(new THREE.Vector3((aimP.x - from.x) * R / D, 0, (aimP.z - from.z) * R / D)) : aimP.clone();
        if (D > R) to.y = app.scenes.surfaceHeightAt(to.x, to.z, from.y + 2);
        ord.showPreview(from, to, throwVelocity(from, to, R), blastOf(def)?.radius || blastOf(def)?.fire || 1);
      }
    } else ord?.hidePreview();
    // arma acompanha a mira
    const it = app.arms?.attachments?.get(view.e.id);
    if (it) it.aiming = this.aiming || (performance.now() / 1000 - this.lastAttackT < 0.8);
    if (this.style === 'tps') {
      // nome/barras do próprio token tapariam a mira em 3ª pessoa
      if (view.plate) { view.plate.visible = false; this._hidPlate = view; }
      // o personagem encara a direção da câmera ao mirar/atacar
      if (this.aiming || performance.now() / 1000 - this.lastAttackT < 0.6) {
        const yaw = app.cameras.followYaw;
        this._faceTowards(view, view.displayPos.clone().add(new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))));
      }
      Object.assign(this.xhair.style, { left: (app.engine.canvas.getBoundingClientRect().left + app.engine.width / 2) + 'px', top: (app.engine.canvas.getBoundingClientRect().top + app.engine.height / 2) + 'px' });
    } else {
      const aim = this.aimPoint(view);
      this._faceTowards(view, aim);
      if (this._mouseClient) Object.assign(this.xhair.style, { left: this._mouseClient[0] + 'px', top: this._mouseClient[1] + 'px' });
      this._moveTopDown(view, dt);
    }
    this._renderCrosshair(def);
  }

  /** WASD na mira livre: move o token (com colisão) e a câmera acompanha. */
  _moveTopDown(view, dt) {
    const app = this.app;
    const k = app.cameras.keys;
    let fx = 0, fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (!fx && !fz) {
      if (this._moving) {
        this._moving = false; view.dragging = false;
        const p = view.displayPos.toArray().map(n => Math.round(n * 1000) / 1000);
        app.store.moveToken(view.e.id, p, view.e.facing).catch(() => { });
      }
      return;
    }
    const cam = app.engine.camera, tgt = app.cameras.target;
    const fwd = new THREE.Vector3().subVectors(tgt, cam.position); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const mv = new THREE.Vector3().addScaledVector(fwd, -fz).addScaledVector(right, fx).normalize().multiplyScalar(3.4 * dt * (k.has('ShiftLeft') ? 1.7 : 1));
    const from = [view.displayPos.x, view.targetPos.y, view.displayPos.z];
    const to = [from[0] + mv.x, from[1], from[2] + mv.z];
    const y = app.scenes.surfaceHeightAt(to[0], to[2], from[1] + 0.6, view.e.id);
    const { pos } = app.physics.constrain(view.e, from, [to[0], y, to[2]]);
    const delta = new THREE.Vector3(pos[0] - view.displayPos.x, y - view.displayPos.y, pos[2] - view.displayPos.z);
    view.dragging = true;
    view.displayPos.set(pos[0], y, pos[2]);
    view.targetPos.copy(view.displayPos);
    view.lastMoveTime = app.engine.elapsed;
    cam.position.add(delta); tgt.add(delta);
    app.interaction.sendDrag?.(view.e.id, [pos[0], y, pos[2]], view.e.facing);
    this._moving = true;
    this._stepAcc = (this._stepAcc || 0) + mv.length();
    if (this._stepAcc > 0.75) { this._stepAcc = 0; if (app.scenes.playStep) app.scenes.playStep([pos[0], y, pos[2]], view); else app.audio?.playFootstep?.([pos[0], y, pos[2]]); }
  }
}

export { KIND_LABELS };
