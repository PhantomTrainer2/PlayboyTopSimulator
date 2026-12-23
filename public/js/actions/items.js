// Objetos na mão: pegar objetos pequenos da cena, carregar, guardar na ficha, largar, arremessar
// (arco com gravidade, acerta tokens, garrafas quebram) e comer/beber (comida grande some aos poucos;
// copo/garrafa vão à boca; beber água do rio). Gancho de cura: app.actions.onConsume.
import * as THREE from 'three';
import { h, openWindow, closeWindow } from '../ui/dom.js';
import { getPrimitive } from '../engine/primitives.js';
import { inventoryPath } from '../ui/chest.js';
import { B, r3, flatDist, sleep, synth, req, updateToken, tokenH } from './util.js';
import { startConsume, hideHeld, showBubble, buildHandObject } from './poses.js';
import { localBox } from './furniture.js';

const RX_DRINK = /bottle|garrafa|\bcup\b|copo|caneca|\bmug\b|goblet|ta[cç]a|c[aá]lice|\bwine\b|vinho|beer|cerveja|[aá]gua\b|juice|suco|soda|refri|coffee|caf[eé]\b|\bch[aá]\b|\btea\b|milk|leite|potion|po[cç][aã]o|flask|frasco|cantil|canteen|drink|bebida|\blata\b|\bcan\b/i;
const RX_BIGFOOD = /chicken|frango|turkey|\bperu\b|roast|assado|pernil|\bham\b|presunto|cake|bolo|pizza|melancia|watermelon|leit[aã]o|banquete|feast|\bpie\b|torta|bread|p[aã]o\b|cheese|queijo|\bmeat\b|carne|\bfish\b|peixe/i;
const RX_FOOD = /food|comida|apple|ma[cç][aã]|banana|fruit|fruta|grape|\buva|cookie|biscoit|candy|doce|chocolate|sausage|salsicha|\begg\b|\bovo|rice|arroz|burger|hamb[uú]r|sandu|soup|sopa|stew|ensopado|\bdish\b|prato|meal|refei|mushroom|cogumelo|carrot|cenoura|potato|batata|snack|lanche|noodle|ramen|sushi|taco|dumpling|bolinho|pastel|coxinha/i;
const RX_SMALL = /bottle|garrafa|\bcup\b|copo|caneca|\bmug\b|goblet|ta[cç]a|candle|\bvela\b|sack|\bsaco\b|skull|cr[aâ]nio|book|livro|\bkey\b|chave|coin|moeda|lantern|lanterna|knife|faca|plate|prato|bowl|tigela|phone|celular|\bjar\b|\bpote\b|\bgem\b|joia|\bbone|\bosso|potion|po[cç][aã]o|flask|frasco|laptop|notebook|computer|computador|cone|mushroom|cogumelo|crystal|cristal|flower|\bflor/i;
const RX_FRAGILE = /garrafa|bottle|\bcup\b|copo|glass|vidro|ta[cç]a|potion|po[cç][aã]o|frasco|flask|\bjar\b|\bpote\b|prato|plate|caneca|\bmug\b|l[aâ]mpada|\bbulb|vaso|pottery|[aâ]nfora|crystal|cristal/i;
const RX_NOCARRY = /floor|roof|stair|wall|telhado|\bpiso\b|escada|parede|column|pillar|fence|cerca|tree|[aá]rvore|boulder|rock-cluster|building|house|casa|bridge|ponte|terrain|portcullis|prison|tent|market-stall|well\b|tavern-bar|ritual-circle|rug|tapete|decal|blood|occult/i;

/** { kind:'food'|'drink', bites, heal? } ou null — pela definição da primitiva (consumable) ou pelo nome. */
export function consumableOf(src) {
  if (!src) return null;
  const def = src.primitive ? getPrimitive(src.primitive) : null;
  const c = def?.consumable || src.consumable || src.interact?.consumable;
  if (c && typeof c === 'object') return { kind: c.kind === 'drink' ? 'drink' : 'food', bites: Math.max(1, c.bites || (c.kind === 'drink' ? 3 : 2)), heal: c.heal || null };
  const txt = `${src.primitive || ''} ${src.name || ''}`;
  if (RX_DRINK.test(txt)) return { kind: 'drink', bites: 3, heal: src.heal || null };
  if (RX_BIGFOOD.test(txt)) return { kind: 'food', bites: 5, heal: src.heal || null };
  if (RX_FOOD.test(txt)) return { kind: 'food', bites: 2, heal: src.heal || null };
  return null;
}

function propSize(app, prop) {
  const view = app.scenes.view(prop.id);
  if (!view?.content) return null;
  const s = localBox(view).getSize(new THREE.Vector3());
  const sc = view.root.scale;
  return { x: s.x * Math.abs(sc.x), y: s.y * Math.abs(sc.y), z: s.z * Math.abs(sc.z) };
}

/** V6 (11): peso estimado (kg) pelo volume da caixa do objeto — vai para a mochila junto com o item. */
export function propWeight(app, prop) {
  const s = propSize(app, prop);
  if (!s) return 0.5;
  return Math.round(Math.min(25, Math.max(0.1, s.x * s.y * s.z * 120)) * 10) / 10; // objetos são ocos: ~120 kg/m³ da caixa
}

/** Pequeno o bastante para ir na mão? (definição holdable/consumable, tamanho ≤ 0,55 m ou nome de objeto pequeno) */
export function holdable(app, prop) {
  if (!prop || prop.kind !== 'prop' || prop.locked || prop.noPickup || prop.hidden && !app.store.isGM) return false;
  const it = prop.interact?.type;
  if (it && !['none', 'destructible', 'custom'].includes(it)) return false;
  if (prop.primitive === 'stairs' || prop.stairs || prop.groupId) return false;
  const def = getPrimitive(prop.primitive);
  if (def?.holdable === false) return false;
  if (def?.holdable || def?.consumable) return true;
  const s = propSize(app, prop);
  if (!s) return false;
  const max = Math.max(s.x, s.y, s.z);
  if (max <= 0.55) return true;
  const txt = `${prop.primitive || ''} ${prop.name || ''}`;
  return max <= 0.95 && (RX_SMALL.test(txt) || !!consumableOf(prop));
}

/** Grande, mas dá para carregar nos braços (caixa, barril, cadeira…)? */
export function carriable(app, prop) {
  if (!prop || prop.kind !== 'prop' || prop.locked || prop.groupId || prop.primitive === 'stairs' || prop.stairs || holdable(app, prop)) return false;
  if (RX_NOCARRY.test(`${prop.primitive || ''} ${prop.name || ''}`)) return false;
  const s = propSize(app, prop);
  return !!s && Math.max(s.x, s.z) <= 2.4 && s.y <= 2.2;
}

/** Vai até perto do objeto se estiver longe. */
async function walkNear(app, tok, target, reach = 1.5) {
  const d = flatDist(tok.position, target);
  if (d <= reach) return;
  const k = (d - reach * 0.6) / d;
  const x = tok.position[0] + (target[0] - tok.position[0]) * k, z = tok.position[2] + (target[2] - tok.position[2]) * k;
  const y = app.scenes.surfaceHeightAt(x, z, tok.position[1] + 0.6, tok.id);
  let to = [x, y, z];
  try { to = app.physics.constrain(tok, tok.position, to).pos || to; } catch { /* sem física */ }
  B.suppressStand.add(tok.id);
  await app.store.moveToken(tok.id, to.map(r3), Math.atan2(target[2] - tok.position[2], target[0] - tok.position[0]));
  await sleep(Math.min(1200, 250 + d * 110));
  setTimeout(() => B.suppressStand.delete(tok.id), 500);
}

// ---------------------------------------------------------------- pegar / largar / guardar
export async function pickUp(app, tokenId, propId) {
  const tok = app.store.entity(tokenId), prop = app.store.entity(propId);
  if (!tok || !prop) return false;
  if (tok.held) { app.toast('✋ Mãos ocupadas — largue ou guarde o que está segurando.', 'info'); return false; }
  if (tok.carry?.id) { app.toast('Você está carregando algo — solte primeiro.', 'info'); return false; }
  await walkNear(app, tok, prop.position, 1.4);
  const def = getPrimitive(prop.primitive);
  const cons = consumableOf(prop);
  const meta = {
    name: prop.name || def?.label || 'Objeto', icon: def?.icon || (cons ? (cons.kind === 'drink' ? '🍾' : cons.bites > 2 ? '🍗' : '🍞') : '📦'), consumable: cons,
    light: def?.light ? { color: def.light.color || '#ffb46b', intensity: (def.light.intensity || 1) * 1.3, distance: def.light.distance || 5, animation: def.light.animation || 'flicker' } : null,
    weight: propWeight(app, prop), // V6 (11): peso na mochila ao guardar
  };
  try { await req(app, 'actions.pickUp', { tokenId, propId, meta }); }
  catch { return false; }
  app.playFx({ type: 'sound', name: 'pickup', position: prop.position, volume: 0.7 });
  return true;
}

/** Ponto no chão à frente do token. */
function frontPoint(app, tok, dist = 0.6) {
  const v = app.scenes.view(tok.id);
  const p = v ? v.displayPos.toArray() : tok.position;
  const f = tok.facing || 0;
  const x = p[0] + Math.cos(f) * dist, z = p[2] + Math.sin(f) * dist;
  return [r3(x), r3(app.scenes.surfaceHeightAt(x, z, p[1] + 1.2, tok.id)), r3(z)];
}

export async function dropHeld(app, tokenId, at = null) {
  const tok = app.store.entity(tokenId);
  if (!tok?.held) return;
  const position = at ? at.map(r3) : frontPoint(app, tok);
  await req(app, 'actions.drop', { tokenId, position, rotY: r3(Math.random() * Math.PI * 2) }).catch(() => { });
  app.playFx({ type: 'sound', name: 'wood-hit', position, volume: 0.35 });
}

export async function stowHeld(app, tokenId) {
  const tok = app.store.entity(tokenId);
  const actor = app.store.actor(tok?.actorId);
  if (!tok?.held) return;
  if (!actor || actor.stub) return app.toast('Este token não tem ficha para guardar o item.', 'error');
  await req(app, 'actions.stow', { tokenId, actorId: actor.id, path: inventoryPath(app, actor) }).catch(() => { });
  synth(app, 'rustle', tok.position, 0.5);
  app.toast(`🎒 Guardado na ficha: ${tok.held?.name || 'item'}.`, 'ok');
}

// ---------------------------------------------------------------- comer / beber
async function healHook(app, tokenId, info) {
  for (const fn of app.actions?.onConsume || []) { try { await fn({ tokenId, ...info }); } catch (err) { console.warn('[ações] onConsume', err); } }
  if (!info.heal) return;
  try {
    const n = typeof info.heal === 'number' ? info.heal : (await app.rollFormula(String(info.heal), { tokenId, flavor: `${info.name || 'Consumo'} — cura` })).total;
    if (n > 0) await app.applyDamage(tokenId, -Math.round(n));
  } catch (err) { console.warn('[ações] cura', err); }
}

/** Uma mordida/gole do que está na mão. all=true consome tudo, pedaço por pedaço. */
export async function consumeHeld(app, tokenId, all = true) {
  const key = 'eat:' + tokenId;
  if (B.busy.has(key)) return;
  const tok0 = app.store.entity(tokenId);
  const c = tok0?.held && (tok0.held.consumable || consumableOf(tok0.held.entity || tok0.held));
  if (!c) return app.toast('Isso não dá para comer nem beber.', 'info');
  const dead = app.deadGate?.(tok0);
  if (dead) return app.toast(dead, 'error');
  B.busy.add(key);
  try {
    for (let guard = 0; guard < 12; guard++) {
      const tok = app.store.entity(tokenId);
      if (!tok?.held) break;
      const bites = Math.max(1, tok.held.bites || c.bites);
      const left = tok.held.left ?? 1;
      const next = Math.max(0, Math.round((left - 1 / bites) * 1000) / 1000);
      const final = next <= 0.02;
      // V5 (25): estômago cheio — não come/bebe tudo o que vê (o servidor confere de novo)
      const full = app.needs?.biteBlock?.(tokenId, final ? left : left - next);
      if (full) { app.toast(full, 'info', 3500); showBubble(app.scenes.view(tokenId), '🫃', 1.6); break; }
      app.playFx({ type: 'act.consume', id: tokenId, kind: c.kind, final });
      app.store.updateEntity(tokenId, { anim: { name: c.kind === 'food' ? 'eat' : 'drink', t: Date.now() } }).catch(() => { });
      const dur = c.kind === 'food' ? 1.25 : 1.7;
      await sleep(dur * 560);
      if (final) {
        const info = { kind: c.kind, name: tok.held.name, heal: c.heal || tok.held.heal };
        await sleep(dur * 400);
        const ok = await req(app, 'actions.drop', { tokenId, discard: true, consumed: true }).then(() => true, () => false); // consumed: baixa a embriaguez (V5, 23)
        if (ok) await healHook(app, tokenId, info);
        break;
      }
      const refused = await updateToken(app, tokenId, { 'held.left': next }).then(() => null, err => err);
      if (refused) { app.toast(refused.message, 'info', 3500); break; } // V5 (25): servidor recusou (estômago cheio)
      await sleep(dur * 520);
      if (!all) break;
    }
  } finally { B.busy.delete(key); }
}

/** Come/bebe um item da ficha (aparece na mão, vai à boca e some). */
export async function consumeItem(app, tokenId, item) {
  const tok = app.store.entity(tokenId), actor = app.store.actor(tok?.actorId);
  if (!tok || !actor) return;
  const c = consumableOf(item.prop || item) || consumableOf(item) || { kind: 'food', bites: 1 };
  try { await req(app, 'actions.useItem', { actorId: actor.id, path: inventoryPath(app, actor), itemId: item.id, tokenId }); }
  catch { return; }
  app.playFx({ type: 'act.consume', id: tokenId, kind: c.kind, final: true, temp: { icon: item.icon || (c.kind === 'drink' ? '🥤' : '🍞'), entity: item.prop || null } });
  app.store.updateEntity(tokenId, { anim: { name: c.kind === 'food' ? 'eat' : 'drink', t: Date.now() } }).catch(() => { });
  app.postChat?.({ type: 'emote', text: `${c.kind === 'drink' ? '🥤 bebeu' : '🍽️ comeu'} ${item.name || 'algo'}.`, speaker: { name: tok.name } })?.catch?.(() => { });
  await sleep(1400);
  await healHook(app, tokenId, { kind: c.kind, name: item.name, heal: item.heal || c.heal });
}

/** Água perto do token (rio/lago/mar): pacote D (app.water) ou entidades de água. */
export function waterNear(app, tok, reach = 1.9) {
  const p = app.scenes.view(tok.id)?.displayPos?.toArray() || tok.position;
  const W = app.water;
  if (W?.surfaceAt) {
    for (const r of [0.6, 1.2, reach]) for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, x = p[0] + Math.cos(a) * r, z = p[2] + Math.sin(a) * r;
      let s = null; try { s = W.surfaceAt(x, z); } catch { s = null; }
      if (s && (s.depth ?? 1) > 0.03 && Math.abs(s.y - p[1]) < 1.6) return [x, s.y, z];
    }
  }
  let best = null, bd = reach;
  for (const v of app.scenes.viewsOf('water')) {
    const e = v.e;
    const [w, d] = e.size || [10, 10];
    const a = -(e.rotation?.[1] || 0), ca = Math.cos(a), sa = Math.sin(a);
    const dx = p[0] - e.position[0], dz = p[2] - e.position[2];
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
    const cx = Math.max(-w / 2, Math.min(w / 2, lx)), cz = Math.max(-d / 2, Math.min(d / 2, lz));
    const dist = Math.hypot(lx - cx, lz - cz);
    if (dist > bd || Math.abs((e.position[1] || 0) - p[1]) > 1.6) continue;
    // ponto 0,3 m para dentro da água
    const ix = Math.max(-w / 2, Math.min(w / 2, cx - Math.sign(lx - cx || 1) * 0.3)), iz = Math.max(-d / 2, Math.min(d / 2, cz - Math.sign(lz - cz || 1) * 0.3));
    const wx = e.position[0] + ix * Math.cos(-a) - iz * Math.sin(-a), wz = e.position[2] + ix * Math.sin(-a) + iz * Math.cos(-a);
    bd = dist; best = [wx, e.position[1] || 0, wz];
  }
  return best;
}

export async function drinkWater(app, tokenId) {
  const tok = app.store.entity(tokenId);
  if (!tok) return;
  const w = waterNear(app, tok);
  if (!w) return app.toast('💧 Não há água por perto.', 'info');
  const dead = app.deadGate?.(tok);
  if (dead) return app.toast(dead, 'error');
  const full = app.needs?.block?.(tokenId, { hunger: 0, thirst: 15, stomach: 6 }); // V5 (25): estômago cheio
  if (full) return app.toast(full, 'info', 3500);
  const f = Math.atan2(w[2] - tok.position[2], w[0] - tok.position[0]);
  await app.store.updateEntity(tokenId, { facing: r3(f), anim: { name: 'drink', t: Date.now() } }).catch(() => { });
  app.playFx({ type: 'act.consume', id: tokenId, kind: 'water', point: w.map(r3) });
  await sleep(1900);
  app.socket.request('actions.drinkWater', { sceneId: app.store.viewSceneId, tokenId }).catch(() => { }); // água baixa a embriaguez (V5, 23)
  await healHook(app, tokenId, { kind: 'water', name: 'Água' });
  try { app.water?.makeWet?.(tokenId, 0.1); } catch { }
}

// ---------------------------------------------------------------- arremessar
const G = new THREE.Vector3(0, -9.81, 0);

export async function throwHeld(app, tokenId, target) {
  const v = app.scenes.view(tokenId);
  const tok = v?.e;
  if (!tok?.held || !target) return;
  const dead = app.deadGate?.(tok, { weapon: true }); // V5 (37): morto não arremessa
  if (dead) return app.toast(dead, 'error');
  if (B.busy.has('throw:' + tokenId)) return;
  B.busy.add('throw:' + tokenId);
  try {
    const hgt = tokenH(tok);
    const from = v.displayPos.clone().add(new THREE.Vector3(0, hgt * 0.62, 0));
    let to = new THREE.Vector3(...target);
    const flat = Math.hypot(to.x - from.x, to.z - from.z);
    if (flat > 16) to = from.clone().add(new THREE.Vector3(to.x - from.x, 0, to.z - from.z).multiplyScalar(16 / flat)).setY(to.y);
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    const f = Math.atan2(to.z - from.z, to.x - from.x);
    from.add(new THREE.Vector3(Math.cos(f) * 0.3, 0, Math.sin(f) * 0.3));
    const T = Math.max(0.35, Math.min(1.25, 0.3 + dist / 11));
    const vel = to.clone().sub(from).addScaledVector(G, -0.5 * T * T).divideScalar(T);
    // trajetória: acerta token ou superfície no caminho
    const N = 28;
    const rc = new THREE.Raycaster();
    const objs = [...app.scenes.surfaces(), ...app.scenes.viewsOf('wall').map(x => x.root), ...app.scenes.viewsOf('door').map(x => x.root)];
    const toks = app.scenes.tokens().filter(x => x.e.id !== tokenId && x.root.visible && !B.carriers.has(x.e.id));
    let prev = from.clone(), end = to.clone(), tEnd = T, hitId = null, onSurface = false;
    outer: for (let i = 1; i <= N + 6; i++) {
      const t = T * i / N;
      const p = from.clone().addScaledVector(vel, t).addScaledVector(G, 0.5 * t * t);
      for (const tv of toks) {
        const r = Math.max(0.3, tv.e.collider?.radius ?? 0.35);
        const th = tokenH(tv.e);
        if (Math.hypot(p.x - tv.displayPos.x, p.z - tv.displayPos.z) < r && p.y >= tv.displayPos.y - 0.1 && p.y <= tv.displayPos.y + th) { end = p; tEnd = t; hitId = tv.e.id; break outer; }
      }
      const seg = p.clone().sub(prev);
      const len = seg.length();
      if (len > 1e-4) {
        rc.set(prev, seg.normalize()); rc.far = len;
        const hit = rc.intersectObjects(objs, true).find(x => app.scenes.isVisibleObject(x.object) || x.object === app.scenes.ground);
        if (hit) { end = hit.point.clone(); tEnd = T * (i - 1) / N + (T / N) * (hit.distance / len); onSurface = true; break; }
      }
      prev = p;
      if (i >= N && p.y < to.y - 0.05) { end = to.clone(); tEnd = T; break; }
    }
    const item = tok.held;
    const fragile = RX_FRAGILE.test(`${item.entity?.primitive || ''} ${item.name || ''}`) || item.consumable?.kind === 'drink';
    tok.facing = f;
    app.store.updateEntity(tokenId, { facing: r3(f), anim: { name: 'throw', t: Date.now() } }).catch(() => { });
    app.playFx({ type: 'act.throw', id: tokenId, from: from.toArray().map(r3), vel: vel.toArray().map(r3), T: r3(tEnd), end: end.toArray().map(r3), item: { entity: item.entity || null, icon: item.icon || '📦' }, hitId, shatter: fragile });
    await sleep(tEnd * 1000 + 30);
    // janelas no caminho levam o golpe (pacote E: trinca/estilhaça o vidro)
    try { app.destruction?.hitWindowsAlong?.(from.toArray(), end.toArray(), fragile ? 4 : 6); } catch { }
    if (hitId) {
      const target = app.store.entity(hitId);
      let dmg = 1;
      try { dmg = Math.max(1, (await app.rollFormula('1d4', { tokenId, flavor: `🎯 ${item.name || 'Arremesso'} — dano`, silent: true })).total); } catch { }
      let done = true, provoked = false;
      try { await app.applyDamage(hitId, dmg); } catch (err) { done = false; provoked = /não tem ficha/.test(err?.message); console.warn('[ações] dano do arremesso', err.message); }
      if (done || provoked) app.npcReact?.provoke(hitId, tokenId, 'hit'); // V9 (3.1): recusa do servidor (parede, permissão) não provoca
      app.arms?.animate?.(hitId, 'hit', { targetId: tokenId });
      if (done) { try { app.blood?.hit?.(hitId, { from: from.toArray(), point: end.clone(), type: fragile ? 'cortante' : 'contundente', amount: fragile ? 0.7 : 0.5 }); } catch { } }
      app.postChat?.({ type: 'system', text: `🎯 **${tok.name}** acertou **${target?.name || 'alguém'}** com ${item.name || 'um objeto'}${done ? ` (${dmg} de dano)` : ' (sem ficha — o mestre aplica o dano)'}.` })?.catch?.(() => { });
    }
    const gy = onSurface ? end.y : app.scenes.surfaceHeightAt(end.x, end.z, end.y + 0.4);
    await req(app, 'actions.drop', { tokenId, position: [r3(end.x), r3(gy), r3(end.z)], rotY: r3(Math.random() * 6.28), discard: fragile, maxDist: 20 }).catch(() => { });
  } finally { B.busy.delete('throw:' + tokenId); }
}

/** Escolhe o alvo do arremesso: alvo marcado → centro da tela (3ª pessoa) → clique no mapa. */
export function aimAndThrow(app, tokenId, point = null) {
  if (point) return throwHeld(app, tokenId, point);
  const tgt = (app.interaction.myTargets?.() || []).find(id => id !== tokenId);
  if (tgt) {
    const tv = app.scenes.view(tgt);
    if (tv) return throwHeld(app, tokenId, tv.displayPos.clone().add(new THREE.Vector3(0, tokenH(tv.e) * 0.55, 0)).toArray());
  }
  if (app.cameras.mode === 'follow') {
    const g = app.scenes.groundPoint(new THREE.Vector2(0, 0), tokenId);
    if (g) return throwHeld(app, tokenId, g.point.toArray());
  }
  app.toast('🎯 Clique onde arremessar (Esc ou botão direito cancela).', 'info', 4000);
  const canvas = app.engine.canvas;
  const done = () => { window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); canvas.style.cursor = ''; };
  const onDown = ev => {
    if (ev.target !== canvas) return;
    ev.stopPropagation(); ev.preventDefault();
    done();
    if (ev.button !== 0) return;
    const g = app.scenes.groundPoint(app.interaction.ndc(ev), tokenId);
    if (g) throwHeld(app, tokenId, g.point.toArray());
  };
  const onKey = ev => { if (ev.key === 'Escape') done(); };
  canvas.style.cursor = 'crosshair';
  window.addEventListener('pointerdown', onDown, true);
  window.addEventListener('keydown', onKey, true);
}

// ---------------------------------------------------------------- ficha: itens
function inventoryOf(actor, path) {
  let cur = actor?.data;
  for (const p of path.split('.')) cur = cur?.[p];
  return Array.isArray(cur) ? cur : [];
}

export function inventoryDialog(app, tokenId) {
  const tok = app.store.entity(tokenId), actor = app.store.actor(tok?.actorId);
  if (!tok) return;
  if (!actor || actor.stub) return app.toast('Este token não tem ficha.', 'error');
  const wid = 'act-inv-' + tokenId;
  const draw = () => {
    const a = app.store.actor(actor.id);
    const items = inventoryOf(a, inventoryPath(app, a)).filter(x => x && x.name);
    const rows = items.map(it => {
      const c = consumableOf(it.prop || it) || consumableOf(it);
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' } },
        h('span', { style: { flex: '1' } }, `${it.icon || (c ? (c.kind === 'drink' ? '🥤' : '🍞') : '📦')} ${it.name}${(it.qtd ?? 1) > 1 ? ' ×' + it.qtd : ''}`),
        c ? h('button.mini', { title: c.kind === 'drink' ? 'Beber' : 'Comer', onclick: async () => { await consumeItem(app, tokenId, it); setTimeout(draw, 400); } }, c.kind === 'drink' ? '🥤 Beber' : '🍽️ Comer') : null,
        h('button.mini', { title: 'Segurar na mão', onclick: async () => {
          if (app.store.entity(tokenId)?.held) return app.toast('✋ Mãos ocupadas.', 'info');
          await req(app, 'actions.unstow', { tokenId, actorId: a.id, path: inventoryPath(app, a), itemId: it.id }).catch(() => { });
          synth(app, 'rustle', tok.position, 0.4);
          setTimeout(draw, 400);
        } }, '✋ Segurar'));
    });
    const body = h('div', rows.length ? rows : h('div', { style: { opacity: 0.7 } }, 'Inventário vazio.'));
    openWindow(wid, { title: `🎒 Itens — ${a.name}`, width: 360, content: body });
  };
  draw();
  void closeWindow;
}

// ---------------------------------------------------------------- efeitos sincronizados
export function installItems(app) {
  app.registerFx('act.consume', fx => {
    const v = app.scenes.view(fx.id);
    if (!v) return;
    const pos = v.displayPos.toArray();
    const dur = startConsume(v, { kind: fx.kind, final: fx.final, temp: fx.temp || null });
    if (fx.kind === 'food') {
      setTimeout(() => synth(app, 'crunch', pos, 0.7), dur * 420);
      if (fx.final) setTimeout(() => showBubble(v, '😋', 1.8), dur * 900);
    } else if (fx.kind === 'water') {
      synth(app, 'splash', fx.point || pos, 0.6);
      if (fx.point) droplets(app, fx.point, v);
      for (let i = 0; i < 3; i++) setTimeout(() => synth(app, 'gulp', pos, 0.6), 600 + i * 330);
    } else {
      for (let i = 0; i < 2; i++) setTimeout(() => synth(app, 'gulp', pos, 0.6), dur * 450 + i * 300);
      if (fx.final) setTimeout(() => showBubble(v, '😌', 1.6), dur * 900);
    }
  });

  app.registerFx('act.throw', fx => {
    const v = app.scenes.view(fx.id);
    if (v) {
      hideHeld(v, fx.T + 1.5);
      app.arms?.animator?.play(fx.id, 'attack-slash', { targetPoint: fx.end });
      synth(app, 'throw', fx.from, 0.6);
    }
    const obj = buildHandObject(fx.item, 0.32);
    app.engine.scene.add(obj);
    const from = new THREE.Vector3(...fx.from), vel = new THREE.Vector3(...fx.vel);
    const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    let t = 0;
    obj.position.copy(from);
    const off = app.engine.onUpdate(dt => {
      t += dt;
      const k = Math.min(t, fx.T);
      obj.position.copy(from).addScaledVector(vel, k).addScaledVector(G, 0.5 * k * k);
      if (!obj.userData.sprite) obj.rotateOnAxis(spin, dt * 9);
      if (t >= fx.T) {
        off();
        obj.removeFromParent();
        if (obj.userData.sprite) obj.userData.sprite.material.dispose();
        const p = fx.end;
        if (fx.shatter) { app.vfx.spawn('glass-shatter', { position: p, scale: 0.5 }); app.audio?.playOneShot('glass', { position: p, volume: 0.7 }); }
        else { app.vfx.spawn('dust-impact', { position: p, scale: 0.5 }); app.audio?.playOneShot('wood-hit', { position: p, volume: 0.6 }); }
        if (fx.hitId) { app.arms?.animator?.play(fx.hitId, 'hit', { targetId: fx.id }); synth(app, 'punch', p, 0.6); const tv = app.scenes.view(fx.hitId); if (tv?.act) tv.act.painT = 1.2; }
      }
    });
  });
}

/** Gotas de água subindo da água até a boca (efeito curto, malhas compartilhadas). */
let _dropGeo = null, _dropMat = null;
function droplets(app, point, v) {
  _dropGeo ||= new THREE.SphereGeometry(0.025, 6, 4);
  _dropMat ||= new THREE.MeshBasicMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.85 });
  const group = new THREE.Group();
  const list = [];
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(_dropGeo, _dropMat); m.userData.noPick = true; group.add(m); list.push({ m, d: Math.random() * 0.35, o: new THREE.Vector3((Math.random() - 0.5) * 0.15, 0, (Math.random() - 0.5) * 0.15) }); }
  app.engine.scene.add(group);
  const a = new THREE.Vector3(...point);
  let t = 0;
  const off = app.engine.onUpdate(dt => {
    t += dt;
    const b = v.displayPos.clone().add(new THREE.Vector3(0, tokenH(v.e) * 0.7, 0));
    for (const it of list) {
      const k = Math.max(0, Math.min(1, (t - it.d) / 0.7));
      it.m.position.lerpVectors(a, b, k).add(it.o).setY(a.y + (b.y - a.y) * k + Math.sin(k * Math.PI) * 0.25);
      it.m.visible = k > 0 && k < 1;
    }
    if (t > 1.3) { off(); group.removeFromParent(); }
  });
}
