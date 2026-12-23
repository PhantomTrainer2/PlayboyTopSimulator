// Pacote B — Movimento e ações do corpo. V3: pular/agachar/correr, sentar/deitar/dormir/esconder, trocar de roupa,
// socos/tapas/agarrões, objetos na mão (pegar, guardar, largar, arremessar), comer/beber, carregar corpos e objetos,
// morte dramática e auras de NPC. V4: altura do pulo pela ficha (7/25), pulo que sempre volta ao normal (24),
// passos variados por piso + molhado/poça/encharcado + passos calmos (31), pulo/agachar com veículos (41),
// saída para toda ação (46), pular janela (48), modos de andar (67), escalada com fôlego (80),
// efeito da embriaguez (81), morto só o mestre move (65). Expõe app.actions (docs/CONTRACTS_V3.md / V4).
// V5: morto não interage nem usa armas (37/80: app.deadGate + store.interact; o servidor confere), caído de
// bêbado não anda (81), comer/beber baixa a embriaguez (23).
import { contextMenu } from '../ui/dom.js';
import { B, RESTING, actingToken, flatDist, ownsStrict, inVehicle, updateToken } from '../actions/util.js';
import { EXPRESSIONS } from '../characters/catalog.js'; // V7 Z: submenu de expressão do rosto
import { installPoseAddon, TINT_OUTFITS, showBubble } from '../actions/poses.js';
import { installMovement, jump, crouch, setPose, standUp } from '../actions/movement.js';
import { installFurniture, furnitureMenu, furnitureDefault, furnitureSpec, sit, useBed, hideIn, outfitDialog } from '../actions/furniture.js';
import { installItems, holdable, carriable, consumableOf, pickUp, dropHeld, stowHeld, consumeHeld, consumeItem, drinkWater, waterNear, aimAndThrow, inventoryDialog } from '../actions/items.js';
import { installCarry, carry, release, tryBreakFree, strike, isUnarmed, CARRY_LABELS } from '../actions/carry.js';
import { installDeath, kill, revive } from '../actions/death.js';
import { installAuras, AURAS, auraDialog, setAura } from '../actions/auras.js';
import { installFootsteps, footsteps, classify, demo as stepDemo, playFoot } from '../actions/footsteps.js';
import { installGait, setGait, gaitOf, gaitMenu, GAITS } from '../actions/gait.js';
import { installClimb, climbValue, climbFrom, climbDialog, staminaDialog, fallDialog, findClimbable, ceilingAt, climbTarget, climbDecision, nearerAction, staminaOf, letGo, startClimb } from '../actions/climb.js';
import { installRoll } from '../actions/roll.js';
import { installWindows, windowMenu, jumpWindow, windowNear } from '../actions/windows.js';
import { installDrunk, trip } from '../actions/drunk.js';
import { installExits, exitMenu, exitsFor, unstuck, exitCurrent } from '../actions/exits.js';
import { installHud } from '../actions/hud.js';
import { jumpHeight, skillOf, clearSkillCache } from '../actions/skills.js';
import { visionDialog, visionLabel } from '../actions/vision.js';

let lastPointer = [innerWidth / 2, innerHeight / 2];
const sub = (title, items) => ({ icon: '▸', label: title, action: () => setTimeout(() => contextMenu(lastPointer[0], lastPointer[1], items), 0) });

// ---------------------------------------------------------------- itens do menu
function selfItems(app, e) {
  const st = app.store, id = e.id;
  const dead = app.scenes.isDead(e);
  const items = [{ header: `🧍 ${e.name || 'Token'} — ações` }];
  if (dead) {
    if (st.isGM) items.push({ icon: '❤️', label: 'Reviver', action: () => revive(app, id) });
    else if (ownsStrict(app, e)) items.push({ icon: '☠️', label: 'Morto — só o mestre pode mover ou reviver', disabled: true, action: () => { } });
    return items;
  }
  // V8 (2.1d): condição Caído (vivo): o jogador não age — só o mestre ou alguém ao lado ("Ajudar a levantar") põe de pé
  if (!st.isGM && app.scenes.isDown(e)) {
    if (ownsStrict(app, e)) items.push({ icon: '🛌', label: `${DOWN_MSG} (outro personagem a até 2 m, ou o mestre)`, disabled: true, action: () => { } });
    return items;
  }
  // caído de bêbado (V5, 81): não levanta nem anda — comer/beber continua possível (ajuda a passar)
  const down = (e.drunk || 0) >= 0.95 && !st.isGM;
  if (down) items.push({ icon: '🥴', label: 'Caído de bêbado — só o mestre move (comer e beber água ajudam)', disabled: true, action: () => { } });
  // a saída da ação atual vem sempre primeiro (pedido 46)
  const ex = down ? [] : exitMenu(app, e);
  if (ex.length) items.push(...ex.slice(1));
  const carrier = B.carriers.get(id);
  const pose = e.pose || '';
  if (e.held) {
    const c = e.held.consumable || consumableOf(e.held.entity || e.held);
    const nm = e.held.name || 'objeto';
    if (c?.kind === 'food') {
      items.push({ icon: '🍗', label: `Comer ${nm}`, action: () => consumeHeld(app, id, true) });
      if ((e.held.bites || c.bites) > 2) items.push({ icon: '😋', label: 'Dar uma mordida', action: () => consumeHeld(app, id, false) });
    } else if (c?.kind === 'drink') {
      items.push({ icon: '🥤', label: `Beber ${nm}`, action: () => consumeHeld(app, id, true) });
      items.push({ icon: '💧', label: 'Dar um gole', action: () => consumeHeld(app, id, false) });
    }
    items.push({ icon: '🎯', label: `Arremessar ${nm}`, action: () => aimAndThrow(app, id) });
    if (e.actorId) items.push({ icon: '🎒', label: 'Guardar na ficha', action: () => stowHeld(app, id) });
  }
  if (!e.held && waterNear(app, e)) items.push({ icon: '💧', label: 'Beber água', action: () => drinkWater(app, id) });
  if (!inVehicle(e) && !carrier && !down) items.push(sub(`Modo de andar: ${GAITS.find(g => g.id === gaitOf(e)).icon} ${GAITS.find(g => g.id === gaitOf(e)).label}…`, gaitMenu(app, e)));
  const more = [{ header: '🧍 Poses e ações' }];
  if (!RESTING.has(pose) && !carrier && !inVehicle(e) && !e.climbing && !down) {
    more.push({ icon: pose === 'crouch' ? '🧍' : '🧎', label: `${pose === 'crouch' ? 'Levantar-se' : 'Agachar'} (${app.keys.label('move.crouch')})`, action: () => crouch(app, id) });
    more.push({ icon: '🪑', label: 'Sentar no chão', action: () => setPose(app, id, 'sit_floor') });
    more.push({ icon: '🛌', label: 'Deitar no chão', action: () => setPose(app, id, 'lie') });
    more.push({ icon: '⤴️', label: `Pular (${app.keys.label('move.jump')}) — ${jumpHeight(app, id).height.toFixed(2).replace('.', ',')} m`, action: () => jump(app, id) });
  }
  if (e.actorId) more.push({ icon: '🎒', label: 'Itens da ficha (segurar, comer, beber)…', action: () => inventoryDialog(app, id) });
  if (!down) more.push({ icon: '🧍', label: `Destravar (voltar ao normal)`, action: () => unstuck(app, id) });
  more.push('-');
  more.push({ icon: '☠️', label: 'Morrer', danger: true, action: () => kill(app, id) });
  // V7 Z: expressão do rosto (troca o boneco na hora; 'Padrão' volta à expressão da ficha). Morto e dormindo são automáticos.
  const expr = [{ header: '🙂 Expressão do rosto' }, { icon: '↺', label: 'Padrão (da ficha)', action: () => updateToken(app, id, { expression: null }) }, '-'];
  for (const [v, l, ico] of EXPRESSIONS) if (v !== 'dead' && v !== 'sleep') expr.push({ icon: ico, label: l, action: () => updateToken(app, id, { expression: v }) });
  items.push(sub('Expressão do rosto…', expr));
  items.push(sub('Poses e ações…', more));
  return items;
}

/** V8 (2.1d): "Ajudar a levantar" — o servidor valida (dono do ajudante, ajudante de pé, alvo vivo e Caído, ≤ 2 m) e tira só a condição. */
function helpUp(app, helperId, targetId) {
  app.socket.request('actions.helpUp', { sceneId: app.store.viewSceneId, helperId, targetId })
    .then(() => app.toast('🤝 Você ajudou a levantar.', 'info'))
    .catch(err => app.toast(err.message, 'error'));
}

function otherTokenItems(app, e, actor) {
  const st = app.store;
  const items = [];
  const dead = app.scenes.isDead(e);
  const actorDown = !!actor && !st.isGM && app.scenes.isDown(actor); // V8 (2.1d): quem está Caído não age sobre os outros
  if (actor && actor.id !== e.id && !app.scenes.isDead(actor) && !actorDown && !B.carriers.has(actor.id) && !inVehicle(actor)) {
    const near = flatDist(actor.position, e.position) < 25;
    items.push({ header: `🤜 ${actor.name || 'Você'} → ${e.name || 'alvo'}` });
    // V8 (2.1d): Caído (vivo) → alguém a até 2 m ajuda a levantar (o servidor confere dono, distância e condição)
    if (!dead && app.scenes.isDown(e) && flatDist(actor.position, e.position) <= 2.4) {
      items.push({ icon: '🤝', label: `Ajudar ${e.name || 'o alvo'} a levantar`, action: () => helpUp(app, actor.id, e.id) });
    }
    if (actor.carry?.id === e.id) items.push({ icon: '⬇️', label: `Soltar ${e.name || ''}`, action: () => release(app, actor.id) });
    else if (near && !inVehicle(e)) {
      if (!dead && isUnarmed(app, actor)) {
        items.push({ icon: '👊', label: 'Socar', action: () => strike(app, actor.id, e.id, 'punch') });
        items.push({ icon: '✋', label: 'Dar um tapa', action: () => strike(app, actor.id, e.id, 'slap') });
        items.push({ icon: '🫸', label: 'Empurrar', action: () => strike(app, actor.id, e.id, 'shove') }); // V9 (3.1)
      }
      if (!actor.carry?.id && !B.carriers.has(e.id) && !e.carry?.id && !e.climbing) {
        if (!dead) items.push({ icon: '🤼', label: 'Agarrar (segurar)', action: () => carry(app, actor.id, e.id, 'grab') });
        const more = [{ header: `🏋️ Carregar ${e.name || ''}` },
          { icon: '🙌', label: 'Nos braços', action: () => carry(app, actor.id, e.id, 'arms') },
          { icon: '🏋️', label: 'No ombro', action: () => carry(app, actor.id, e.id, 'shoulder') }];
        if (!dead) more.push({ icon: '🐴', label: 'Nas costas (cavalinho)', action: () => carry(app, actor.id, e.id, 'back') });
        items.push(sub(dead ? 'Carregar o corpo…' : 'Carregar…', more));
      }
    }
  }
  if (st.isGM) {
    if (!items.length) items.push({ header: '✨ Mestre' });
    const au = e.aura?.preset ? AURAS.find(a => a.id === e.aura.preset) : null;
    items.push({ icon: '✨', label: `Aura…${au ? ` (${au.icon} ${au.label})` : e.aura ? ' (por jogador)' : ''}`, action: () => auraDialog(app, e.id) });
  }
  return items;
}

/** Escalar (jogador) e escalabilidade (mestre) para paredes e objetos grandes. */
function climbItems(app, e, point) {
  const st = app.store, items = [];
  const actor = actingToken(app, { near: point ? point.toArray() : (e.position || [(e.a[0] + e.b[0]) / 2, 0, (e.a[1] + e.b[1]) / 2]) });
  const cv = climbValue(app, e);
  if (actor && cv > 0 && !app.scenes.isDead(actor) && !(!st.isGM && app.scenes.isDown(actor)) && !inVehicle(actor) && !B.carriers.has(actor.id)) {
    const near = point ? [point.x, actor.position[1], point.z] : actor.position;
    const face = findClimbable(app, near, { id: e.id, reach: 30, minFacing: -2 });
    if (face && flatDist(actor.position, [face.ax + face.ux * face.t, 0, face.az + face.uz * face.t]) < 16) {
      items.push({ header: `🧗 ${e.name || (e.kind === 'wall' ? 'Parede' : 'Objeto')} — ${actor.name || 'token'}` });
      items.push({ icon: '🧗', label: B.climbs.has(actor.id) ? 'Soltar da parede' : `Escalar (${Math.round(face.top - actor.position[1])} m · ${cv >= 0.8 ? 'fácil' : cv >= 0.45 ? 'normal' : 'difícil'})`, action: () => climbFrom(app, actor.id, e.id, point) });
    }
  }
  if (st.isGM && (e.kind === 'wall' || e.kind === 'prop')) {
    const sel = app.interaction.selectedEntities().filter(x => x.kind === 'wall' || x.kind === 'prop').map(x => x.id);
    const ids = sel.includes(e.id) ? sel : [e.id];
    if (!items.length) items.push({ header: '🧗 Escalada' });
    items.push({ icon: '🧗', label: `Escalabilidade… (${e.climb === false ? 'não escalável' : typeof e.climb === 'number' ? Math.round(e.climb * 100) + '%' : 'padrão ' + Math.round(cv * 100) + '%'})${ids.length > 1 ? ` · ${ids.length} selecionados` : ''}`, action: () => climbDialog(app, ids) });
  }
  return items;
}

function propItems(app, e, point) {
  const actor = actingToken(app, { near: e.position });
  if (!actor || app.scenes.isDead(actor) || (!app.store.isGM && app.scenes.isDown(actor))) return app.store.isGM ? climbItems(app, e, point) : [];
  const items = [...furnitureMenu(app, e, actor, point)];
  if (actor.carry?.id === e.id) items.push({ header: '🏋️ Carregando' }, { icon: '⬇️', label: 'Soltar objeto', action: () => release(app, actor.id) });
  else if (holdable(app, e)) {
    const c = consumableOf(e);
    if (!items.length) items.push({ header: `✋ ${e.name || 'Objeto'} — ${actor.name || 'token'}` });
    items.push({ icon: '✋', label: 'Pegar', action: () => pickUp(app, actor.id, e.id) });
    if (c) items.push({ icon: c.kind === 'drink' ? '🥤' : '🍽️', label: c.kind === 'drink' ? 'Beber' : 'Comer', action: async () => { if (await pickUp(app, actor.id, e.id)) setTimeout(() => consumeHeld(app, actor.id, true), 450); } });
  } else if (carriable(app, e) && !actor.carry?.id && !B.carriers.has(e.id)) {
    if (!items.length) items.push({ header: `🏋️ ${e.name || 'Objeto'} — ${actor.name || 'token'}` });
    items.push({ icon: '🏋️', label: 'Carregar objeto', action: () => carry(app, actor.id, e.id, 'object') });
  }
  items.push(...climbItems(app, e, point));
  return items;
}

function menu(app, { entity: e, point }) {
  const st = app.store;
  if (!st.state || st.isSpectator) return [];
  if (!e) {
    if (!point) return [];
    const actor = actingToken(app, { near: point.toArray() });
    if (!actor || (!st.isGM && app.scenes.isDown(actor))) return []; // V8 (2.1d)
    const items = [];
    if (actor.held) items.push({ header: `✋ ${actor.held.name || 'Objeto'}` }, { icon: '🎯', label: 'Arremessar aqui', action: () => aimAndThrow(app, actor.id, point.toArray()) });
    if (actor.held && flatDist(actor.position, point.toArray()) < 2.5) items.push({ icon: '⬇️', label: 'Largar aqui', action: () => dropHeld(app, actor.id, point.toArray()) });
    if (actor.carry?.id && flatDist(actor.position, point.toArray()) < 2.5) items.push({ icon: '⬇️', label: 'Soltar aqui', action: () => release(app, actor.id, point.toArray()) });
    return items;
  }
  if (e.kind === 'token') {
    const items = [];
    if (app.interaction.canControl(e)) items.push(...selfItems(app, e));
    const actor = actingToken(app, { exclude: e.id, near: e.position });
    items.push(...otherTokenItems(app, e, actor));
    if (st.isGM) {
      const sel = app.interaction.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
      const ids = sel.includes(e.id) ? sel : [e.id];
      const mx = Number(e.staminaMax) || 1;
      items.push({ icon: '🫁', label: `Fôlego… (${Math.round(staminaOf(app, e) * 100)}%${Math.abs(mx - 1) > 0.01 ? ` · máx. ${mx}×` : ''})`, action: () => staminaDialog(app, ids) });
      items.push({ icon: '🤕', label: 'Dano de queda… (regra da mesa)', action: () => fallDialog(app) }); // V5 (51)
      items.push({ icon: '👁️', label: `Visão… (${visionLabel(e)})${ids.length > 1 ? ` · ${ids.length} tokens` : ''}`, action: () => visionDialog(app, ids) }); // V5 (26): sliders em tempo real
    }
    if (!app.interaction.canControl(e) && st.isGM === false && app.scenes.isDead(e) && !items.length) return [];
    return items;
  }
  if (e.kind === 'prop') return propItems(app, e, point);
  if (e.kind === 'wall') return climbItems(app, e, point);
  if (e.kind === 'window') {
    const actor = actingToken(app, { near: [(e.a[0] + e.b[0]) / 2, 0, (e.a[1] + e.b[1]) / 2] });
    return windowMenu(app, e, actor);
  }
  if (e.kind === 'water') {
    const actor = actingToken(app, { near: point ? point.toArray() : e.position });
    if (actor && waterNear(app, actor)) return [{ header: '💧 Água' }, { icon: '💧', label: 'Beber água', action: () => drinkWater(app, actor.id) }];
  }
  return [];
}

function defaultAction(app, e) {
  if (e?.kind !== 'prop') return null;
  const actor = actingToken(app, { near: e.position });
  if (!actor || app.scenes.isDead(actor) || (!app.store.isGM && app.scenes.isDown(actor)) || inVehicle(actor)) return null;
  const f = furnitureDefault(app, e, actor);
  if (f) return f;
  if (holdable(app, e) && !actor.held) return () => pickUp(app, actor.id, e.id);
  return null;
}

/** Rótulo do "E — …" em 3ª pessoa para as ações padrão deste pacote. */
function interactLabel(app, e) {
  if (e?.kind !== 'prop') return null;
  const actor = actingToken(app, { near: e.position });
  if (!actor || app.scenes.isDead(actor) || (!app.store.isGM && app.scenes.isDown(actor)) || inVehicle(actor)) return null;
  const nm = (e.name || '').toLowerCase();
  const spec = furnitureSpec(app, e);
  if (spec?.type === 'seat') return `Sentar${nm ? ' — ' + nm : ''}`;
  if (spec?.type === 'bed') return `Deitar${nm ? ' — ' + nm : ''}`;
  if (holdable(app, e) && !actor.held) return `Pegar${nm ? ' — ' + nm : ''}`;
  return null;
}

// ---------------------------------------------------------------- instalação
/** V8 (2.1d): aviso de quem está Caído (vivo, mas sem agir até alguém ajudar a levantar ou o mestre/curas tirarem a condição). */
const DOWN_MSG = '🛌 Caído — peça ajuda para levantar';
/** Morto não interage nem ataca (V5, 37/80). Devolve o aviso, ou null se pode. O mestre fica livre, menos nas armas. */
function deadGate(app, tokenOrId, { weapon = false } = {}) {
  const e = typeof tokenOrId === 'string' ? app.store.entity(tokenOrId) : tokenOrId;
  if (!e || e.kind !== 'token') return null;
  // V8 (2.1d): Caído bloqueia como Morto (mas o token está vivo, e o mestre fica livre — ele já levanta pelas condições)
  if (!app.scenes.isDead(e)) return !app.store.isGM && app.scenes.isDown(e) ? DOWN_MSG : null;
  if (app.store.isGM && !weapon) return null;
  return weapon ? '☠️ Morto não ataca nem usa armas.' : '☠️ Morto não interage com nada até ser revivido.';
}

/** Jogador cujo personagem (o que age agora, ou todos os seus) está morto → o token morto; senão null. */
function deadActor(app, near = null) {
  const st = app.store;
  if (st.isGM || st.isSpectator) return null;
  const a = actingToken(app, { near });
  if (a) return app.scenes.isDead(a) ? a : null;
  const mine = st.myTokens();
  return mine.length && mine.every(t => app.scenes.isDead(t)) ? mine[0] : null;
}

export function install(app) {
  B.app = app;
  installPoseAddon();
  app.deadGate = (t, opts) => deadGate(app, t, opts);
  app.downMsg = DOWN_MSG;
  app.deadActor = near => deadActor(app, near);
  // portas, janelas, baús, alavancas, veículos (entrar/sair/portas/chave)…: tudo passa por store.interact.
  // Jogador morto não interage (o servidor recusa também); responde { result: 'dead' } sem erro duplicado.
  const st0 = app.store, origInteract = st0.interact.bind(st0);
  st0.interact = (entityId, action = 'toggle', value, sceneId) => {
    if (!st0.isGM) {
      const tid = value && typeof value === 'object' ? value.tokenId : null;
      const e = st0.entity(entityId);
      // quem age: o token indicado, ou o meu que está dentro deste veículo, ou o que age por mim agora
      const t = tid ? st0.entity(tid) : st0.myTokens().find(x => x.vehicleId === entityId) || null;
      const dead = t ? (app.scenes.isDead(t) ? t : null) : deadActor(app, e?.position || (e?.a ? [(e.a[0] + e.b[0]) / 2, 0, (e.a[1] + e.b[1]) / 2] : null));
      if (dead) { app.toast('☠️ Morto não interage com nada até ser revivido.', 'error'); return Promise.resolve({ result: 'dead' }); }
      // V8 (2.1d): Caído também não interage (sair do veículo fica livre, para não prender o jogador dentro dele)
      if (t && action !== 'exit' && app.scenes.isDown(t)) { app.toast(DOWN_MSG, 'error'); return Promise.resolve({ result: 'down' }); }
    }
    return origInteract(entityId, action, value, sceneId);
  };
  installDeath(app);
  installMovement(app, { tryBreakFree: (id, fromMove) => tryBreakFree(app, id, fromMove) });
  installFurniture(app);
  installItems(app);
  installCarry(app);
  installAuras(app);
  installFootsteps(app);
  installGait(app);
  installClimb(app);
  installRoll(app); // V9 (2.2e): rolamento ladeira abaixo (flip que falhou / queda em ladeira ≥ 20°)
  installWindows(app);
  installDrunk(app);
  installExits(app);
  installHud(app);
  B.hooks.dollHas = name => !!app.characters?.ANIM_NAMES?.includes?.(name);

  const acting = () => actingToken(app);
  app.actions = {
    AURAS, TINT_OUTFITS, CARRY_LABELS, GAITS,
    onConsume: [],                                   // ganchos: fn({ tokenId, kind, name, heal })
    setPose: (id, pose) => setPose(app, id, pose),
    jump: id => jump(app, id),
    jumpHeight: id => jumpHeight(app, id).height,    // m (ficha: Atletismo/Acrobacia; sem ficha 1,15)
    crouch: id => crouch(app, id),
    standUp: id => standUp(app, id),
    sit: (id, propId = null, near = null) => sit(app, id, propId, near),
    lie: (id, propId = null, mode = 'lie') => (propId ? useBed(app, id, propId, mode) : setPose(app, id, mode === 'lie' ? 'lie' : 'sleep')),
    sleep: (id, propId = null) => (propId ? useBed(app, id, propId, 'sleep') : setPose(app, id, 'sleep')),
    nap: (id, propId) => useBed(app, id, propId, 'nap'),
    hide: (id, propId) => (furnitureSpec(app, app.store.entity(propId))?.type === 'bed' ? useBed(app, id, propId, 'hide-under') : hideIn(app, id, propId)),
    unhide: id => standUp(app, id),
    changeOutfit: (id, propId = null) => outfitDialog(app, id, propId),
    pickUp: (id, propId) => pickUp(app, id, propId),
    drop: (id = acting()?.id, at = null) => { const e = app.store.entity(id); return e?.carry?.id ? release(app, id, at) : dropHeld(app, id, at); },
    stow: id => stowHeld(app, id),
    throwHeld: (id, point = null) => aimAndThrow(app, id, point),
    eat: (id, all = true) => consumeHeld(app, id, all),
    drink: (id, all = true) => (app.store.entity(id)?.held ? consumeHeld(app, id, all) : drinkWater(app, id)),
    drinkWater: id => drinkWater(app, id),
    consumeItem: (id, item) => consumeItem(app, id, item),
    inventory: id => inventoryDialog(app, id),
    carry: (carrierId, targetId, style = 'arms') => carry(app, carrierId, targetId, style),
    release: carrierId => release(app, carrierId),
    punch: (a, t) => strike(app, a, t, 'punch'),
    slap: (a, t) => strike(app, a, t, 'slap'),
    shove: (a, t) => strike(app, a, t, 'shove'), // V9 (3.1)
    grab: (a, t) => carry(app, a, t, 'grab'),
    breakFree: id => tryBreakFree(app, id),
    kill: (id, opts = { ask: false }) => kill(app, id, opts),
    revive: id => revive(app, id),
    setAura: (id, aura) => setAura(app, id, aura),
    auraDialog: id => auraDialog(app, id),
    isCarried: id => B.carriers.has(id),
    carrierOf: id => B.carriers.get(id)?.e || null,
    holdable: e => holdable(app, e),
    furnitureSpec: e => furnitureSpec(app, e),
    // V4
    setGait: (id, gait) => setGait(app, [id], gait),     // 'walk' | 'sneak' | 'run'
    gaitOf: id => gaitOf(app.store.entity(id)),
    climb: (id, targetId, point = null) => climbFrom(app, id, targetId, point),
    climbStart: (id, face) => { const v = app.scenes.view(id); return v ? startClimb(app, v, face) : false; },
    letGo: id => letGo(app, id),
    climbValue: e => climbValue(app, typeof e === 'string' ? app.store.entity(e) : e),
    findClimbable: (pos, opts) => findClimbable(app, pos, opts),
    // V9 (2.2a): o que o F faria agora (testes): face que escalaria / face antes da regra de prioridade / há outra ação de F mais perto
    climbDecision: id => { const v = app.scenes.view(id), f = v && climbDecision(app, v); return f ? { kind: f.kind, id: f.id, dist: f.dist } : null; },
    climbTarget: id => { const v = app.scenes.view(id), f = v && climbTarget(app, v); return f ? { kind: f.kind, id: f.id, dist: f.dist } : null; },
    nearerAction: (id, face) => { const v = app.scenes.view(id); return !!v && nearerAction(app, v, face); },
    ceilingAt: (x, z, y, far = 4) => ceilingAt(app, {}, x, z, y, far), // V9 (2.2c): teste y9_f2b_ceiling usa a função real
    stamina: id => staminaOf(app, app.store.entity(id)),
    climbDialog: ids => climbDialog(app, [].concat(ids)),
    visionDialog: ids => visionDialog(app, [].concat(ids)),
    staminaDialog: ids => staminaDialog(app, [].concat(ids)),
    fallDialog: () => fallDialog(app),
    jumpWindow: (id, windowId) => jumpWindow(app, id, windowId),
    windowNear: (pos, opts) => windowNear(app, pos, opts),
    trip: id => trip(app, id),
    exits: id => exitsFor(app, app.store.entity(id)).map(x => ({ icon: x.icon, label: x.label, key: x.key || null })),
    exit: () => exitCurrent(app),
    unstuck: id => unstuck(app, id),
    skill: (id, key) => skillOf(app, id, key),
    footsteps: { state: footsteps, classify: (id, pos) => classify(app, app.scenes.view(id), pos), demo: (surface, o) => stepDemo(app, surface, o), play: (id, pos, o) => playFoot(app, app.scenes.view(id), pos, o) },
  };

  window.addEventListener('pointerup', ev => { lastPointer = [ev.clientX, ev.clientY]; }, true);
  app.contextMenuProviders.push(ctx => menu(app, ctx));
  app.defaultActions.push(e => defaultAction(app, e));
  (app.interactLabelProviders ||= []).push(e => interactLabel(app, e));
  app.store.on?.('actor.updated', () => clearSkillCache());
  app.scenes.on('entity.changed', (e, ch) => { if (e?.kind === 'token' && ch && ('actorId' in ch || 'jumpHeight' in ch)) clearSkillCache(); });

  // 💤 sobre quem dorme
  let zz = 0;
  app.frameHooks.push(dt => {
    if ((zz += dt) < 3.6 || !app.store.state) return;
    zz = 0;
    for (const v of app.scenes.tokens()) if (v.e.pose === 'sleep' && v.root.visible && !app.scenes.isDead(v.e)) showBubble(v, '💤', 2.6);
  });
}
