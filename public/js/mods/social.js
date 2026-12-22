// V5 (pacote K) — Animações sociais e de postura (instalação no App): menus do botão direito (dançar, encostar na
// parede/árvore, estilo de andar, jeito de sentar no chão, postura nos assentos, conversar), convite de conversa para
// tokens de outro jogador, saída no "Sair da ação" (U) e movimento procedural para tokens comuns.
// API: app.social = { DANCES, WALK_STYLES, FLOOR_SITS, SEAT_STYLES, LEAN_STYLES, TALK_MOODS, animFor(view, e),
//   dance(ids, estilo), lean(id, estilo, { targetId, near }), stop(ids), talk(ids, tipo), join(g, tokenId),
//   setWalkStyle(ids, id), setSitStyle(ids, id), setSeatStyle(ids, id), reaction(tokenId), findWall(pos), findTree(pos) }.
// Detalhes e regras: actions/social.js (cliente) e server/mods/social.js (validação).
import { contextMenu, modal, h } from '../ui/dom.js';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { B, flatDist, actingToken, inVehicle } from '../actions/util.js';
import { resolveAnim as resolveTokenAnim } from '../actions/poses.js';
import * as S from '../actions/social.js';
import { logLimited } from '../core/util.js';

let lastPointer = [innerWidth / 2, innerHeight / 2];
const sub = (icon, label, items) => ({ icon, label, action: () => setTimeout(() => contextMenu(lastPointer[0], lastPointer[1], items), 0) });
const W = id => S.WALK_STYLES.find(w => w.id === (id || '')) || S.WALK_STYLES[0];
const FS = id => S.FLOOR_SITS.find(f => f.id === id) || S.FLOOR_SITS[0];
const SEAT = id => S.SEAT_STYLES.find(s => s.id === (id || '')) || S.SEAT_STYLES[0];

function stopLabel(e) {
  const s = e.social;
  if (s.k === 'dance') return 'Parar de dançar';
  if (s.k === 'talk') return 'Sair da conversa';
  return s.s?.startsWith('tree') ? 'Sair da árvore' : 'Desencostar da parede';
}

/** Tokens que este clique atinge: a seleção (se incluir o token) ou só ele. */
function targetIds(app, e) {
  const it = app.interaction;
  const sel = it.selectedEntities().filter(x => x.kind === 'token' && it.canControl(x)).map(x => x.id);
  return sel.includes(e.id) ? sel : [e.id];
}

function ownItems(app, e) {
  const st = app.store, id = e.id, ids = targetIds(app, e);
  const items = [{ header: '💃 Social e posturas' }];
  if (e.social) items.push({ icon: '⏹️', label: stopLabel(e), action: () => S.stop(app, [id]) });
  const many = ids.length > 1 ? ` · ${ids.length} tokens` : '';
  items.push(sub('💃', `Dançar…${many}`, [{ header: '💃 Dançar (ande para parar)' }, ...S.DANCES.map(d => ({ icon: e.social?.k === 'dance' && e.social.s === d.id ? '✔️' : d.icon, label: d.label, action: () => S.dance(app, ids, d.id) }))]));
  // encostar: só o que está perto
  const pos = app.scenes.view(id)?.displayPos?.toArray() || e.position;
  if (S.findWall(app, pos)) items.push(sub('🧱', 'Encostar na parede…', [{ header: '🧱 Encostar na parede (de costas)' }, ...S.LEAN_STYLES.filter(l => l.on === 'wall').map(l => ({ icon: l.icon, label: l.label, action: () => S.lean(app, id, l.id) }))]));
  if (S.findTree(app, pos)) items.push(sub('🌳', 'Árvore: encostar ou descansar…', [{ header: '🌳 No tronco da árvore' }, ...S.LEAN_STYLES.filter(l => l.on === 'tree').map(l => ({ icon: l.icon, label: l.label, action: () => S.lean(app, id, l.id) }))]));
  // preferências salvas no token
  const w = W(e.walkStyle);
  items.push(sub(w.icon, `Estilo de andar: ${w.label}…${many}`, [{ header: '🚶 Estilo de andar (vale para andar e correr)' }, ...S.WALK_STYLES.map(x => ({ icon: x.id === (e.walkStyle || '') ? '✔️' : x.icon, label: x.label, action: () => setWalk(app, ids, x.id) }))]));
  const cls = e.class?.id ? app.classes?.classById?.(e.class.id) : null;
  const byClass = FS(S.CLASS_FLOOR_SIT[e.class?.id] || 'classic');
  const f = e.sitStyle ? FS(e.sitStyle) : null;
  items.push(sub('🧘', `Jeito de sentar no chão: ${f ? f.label : `pela classe (${byClass.label})`}…`, [
    { header: '🧘 Sentar no chão (como no Ragnarok: cada classe senta de um jeito)' },
    { icon: !e.sitStyle ? '✔️' : '🎭', label: `Pela classe${cls ? ` — ${cls.name}` : ''}: ${byClass.label}`, action: () => setSit(app, ids, '') },
    ...S.FLOOR_SITS.map(x => ({ icon: x.id === e.sitStyle ? '✔️' : x.icon, label: x.label, action: () => setSit(app, ids, x.id) })),
    '-', { icon: '🪑', label: 'Sentar no chão agora', action: () => { for (const t of ids) app.actions?.setPose?.(t, 'sit_floor'); } },
  ]));
  const se = SEAT(e.seatStyle);
  items.push(sub('🛋️', `Postura nos assentos: ${se.label}…`, [{ header: '🛋️ Postura ao sentar em cadeiras, sofás, bancos…' }, ...S.SEAT_STYLES.map(x => ({ icon: x.id === (e.seatStyle || '') ? '✔️' : x.icon, label: x.label, action: () => S.setPref(app, ids, 'seatStyle', x.id) }))]));
  // conversar com quem está perto
  const near = Object.values(st.scene?.entities || {}).filter(t => t.kind === 'token' && t.id !== id && !t.hidden && !app.scenes.isDead(t) && !inVehicle(t) && flatDist(t.position, pos) <= 4).sort((a, b) => flatDist(a.position, pos) - flatDist(b.position, pos)).slice(0, 7);
  if (near.length) items.push(sub('💬', `Conversar com quem está perto (${near.length})…`, moodItems(app, [id, ...near.map(t => t.id)], near.map(t => t.name || 'token').join(', '))));
  return items;
}

function moodItems(app, ids, who) {
  return [{ header: `💬 Conversa com ${who.length > 40 ? who.slice(0, 40) + '…' : who} — tipo:` }, ...S.TALK_MOODS.map(m => ({ icon: m.icon, label: m.label, action: () => S.talk(app, ids, m.id) }))];
}
async function setWalk(app, ids, id) {
  const n = await S.setPref(app, ids, 'walkStyle', id);
  if (n) { const w = W(id); app.toast(`${w.icon} Estilo de andar: ${w.label}`, 'info', 1600); }
}
async function setSit(app, ids, id) {
  const n = await S.setPref(app, ids, 'sitStyle', id);
  if (n) app.toast(`🧘 Sentar no chão: ${id ? FS(id).label : 'pela classe'}`, 'info', 1600);
}

function menu(app, { entity: e, point }) {
  const st = app.store;
  if (!st.state || st.isSpectator || !e) return [];
  const items = [];
  if (e.kind === 'token') {
    const mine = app.interaction.canControl(e) && !app.scenes.isDead(e) && !inVehicle(e) && !B.carriers.has(e.id) && (e.drunk || 0) < 0.95;
    if (mine) items.push(...ownItems(app, e));
    // conversar com este token (quem age: o meu token / o selecionado)
    const it = app.interaction;
    const sel = it.selectedEntities().filter(x => x.kind === 'token');
    if (sel.length >= 2 && sel.some(x => x.id === e.id)) {
      const lead = sel.find(x => it.canControl(x) && !app.scenes.isDead(x));
      if (lead) items.push(sub('💬', `Conversar (${sel.length} selecionados)…`, moodItems(app, [lead.id, ...sel.filter(x => x.id !== lead.id).map(x => x.id)], sel.map(x => x.name || 'token').join(', '))));
    } else {
      const actor = actingToken(app, { exclude: e.id, near: e.position });
      if (actor && !app.scenes.isDead(actor) && !app.scenes.isDead(e) && !inVehicle(actor) && flatDist(actor.position, e.position) <= 6) {
        if (!items.length) items.push({ header: `💬 ${actor.name || 'Você'} → ${e.name || 'token'}` });
        items.push(sub('💬', `Conversar com ${e.name || 'este token'}…`, moodItems(app, [actor.id, e.id], e.name || 'token')));
      }
    }
    return items;
  }
  // parede/árvore clicada: encostar o token que age
  const isWall = e.kind === 'wall', isTree = S.isTree(e);
  if (!isWall && !isTree && e.kind !== 'prop') return [];
  const at = point ? point.toArray() : (e.position || null);
  const actor = actingToken(app, { near: at });
  if (!actor || app.scenes.isDead(actor) || inVehicle(actor) || !app.interaction.canControl(actor)) return [];
  if (isTree) {
    if (flatDist(actor.position, e.position) > 6) return [];
    return [{ header: `🌳 ${actor.name || 'Token'} — árvore` }, ...S.LEAN_STYLES.filter(l => l.on === 'tree').map(l => ({ icon: l.icon, label: l.label, action: () => S.lean(app, actor.id, l.id, { targetId: e.id, near: at }) }))];
  }
  if (isWall || e.kind === 'prop') {
    const live = app.scenes.view(actor.id)?.displayPos?.toArray() || actor.position; // V9 (2.1f): o lado vem da posição VIVA do token, não do clique
    const spot = S.findWall(app, at || live, { id: e.id, reach: 3.5, from: live });
    if (!spot || flatDist(live, [spot.x, 0, spot.z]) > 3.5) return [];
    return [{ header: `🧱 ${actor.name || 'Token'} — encostar` }, ...S.LEAN_STYLES.filter(l => l.on === 'wall').map(l => ({ icon: l.icon, label: l.label, action: () => S.lean(app, actor.id, l.id, { targetId: e.id, near: at }) }))];
  }
  return [];
}

// modelos 3D: procura clipes de dança/conversa no arquivo (o núcleo só liga idle/walk/attack/death)
const CLIP_RX = { dance: /danc|dance|baila/i, talk: /talk|fala|convers/i };
async function loadClips(view) {
  view._socClips = view.model;
  const url = view.e.media?.url;
  if (!url || !view.mixer) return;
  let base = null;
  try { base = await view.ctx.assets.models?.get(url); } catch { return; }
  if (!base?.animations?.length || view._socClips !== view.model || !view.mixer) return;
  for (const [name, rx] of Object.entries(CLIP_RX)) {
    if (view.actions[name]) continue;
    const clip = base.animations.find(c => rx.test(c.name));
    if (clip) view.actions[name] = view.mixer.clipAction(clip);
  }
}

export function install(app) {
  registerTokenAddon({
    tick(view, dt, t, camera) {
      try { S.tickBillboard(app, view, dt, camera); } catch (err) { logLimited('warn', '[social]', err); }
      if (view.model && view.mixer && view._socClips !== view.model && view.e.social) loadClips(view);
    },
    // spritesheet/sequência/modelo com animação "dance_<estilo>"/"dance"/"talk": usa a própria
    anim(view, want, { moving, dead }) {
      if (dead || moving || view.custom || !view.e.social) return null;
      const e = view.e;
      if (!S.socialActive(app, view, e)) return null;
      const names = e.social.k === 'dance' ? ['dance_' + e.social.s, 'dance'] : e.social.k === 'talk' ? ['talk'] : null;
      if (!names) return null;
      for (const n of names) { const r = resolveTokenAnim(view, n); if (r) return r; }
      return null;
    },
  });

  // saída da ação (U / menu "Sair da ação") e "Destravar"
  B.hooks.socialExit = (app2, e) => (e?.social ? { icon: '⏹️', label: stopLabel(e), run: () => S.stop(app, [e.id]) } : null);

  app.social = {
    DANCES: S.DANCES, WALK_STYLES: S.WALK_STYLES, FLOOR_SITS: S.FLOOR_SITS, SEAT_STYLES: S.SEAT_STYLES, LEAN_STYLES: S.LEAN_STYLES, TALK_MOODS: S.TALK_MOODS, CLASS_FLOOR_SIT: S.CLASS_FLOOR_SIT,
    animFor: (view, e) => S.animFor(app, view, e || view.e),
    seatAnim: (view, e, base) => S.seatAnim(app, view, e || view.e, base), // V6 (13): conversa sentado
    active: id => { const v = app.scenes.view(id); return !!v && S.socialActive(app, v, v.e); },
    dance: (ids, style) => S.dance(app, ids, style),
    lean: (id, style, opts) => S.lean(app, id, style, opts),
    leanSpot: (id, style, opts) => S.leanSpot(app, app.store.entity(id), style, opts),
    stop: ids => S.stop(app, ids),
    talk: (ids, mood) => S.talk(app, ids, mood),
    join: (g, tokenId) => S.join(app, g, tokenId),
    setWalkStyle: (ids, id) => S.setPref(app, ids, 'walkStyle', id),
    setSitStyle: (ids, id) => S.setPref(app, ids, 'sitStyle', id),
    setSeatStyle: (ids, id) => S.setPref(app, ids, 'seatStyle', id),
    floorSitOf: id => S.floorSitOf(app.store.entity(id)),
    /** Reação da conversa agora: { anim, speaking, k } */
    reaction: id => { const e = app.store.entity(id); return e?.social?.k === 'talk' ? S.talkReaction(e.social, S.serverNow(app), {}) : null; },
    findWall: (pos, o) => S.findWall(app, pos, o), findTree: (pos, o) => S.findTree(app, pos, o),
  };

  window.addEventListener('pointerup', ev => { lastPointer = [ev.clientX, ev.clientY]; }, true);
  app.contextMenuProviders.push(ctx => menu(app, ctx));

  // convite: outro jogador puxou conversa com um token meu
  const pending = new Set();
  app.socket.on('social.invite', async msg => {
    if (!msg?.g || pending.has(msg.g + msg.tokenId)) return;
    pending.add(msg.g + msg.tokenId);
    const tok = app.store.entity(msg.tokenId);
    const m = S.TALK_MOODS.find(x => x.id === msg.mood) || S.TALK_MOODS[0];
    try {
      const ok = await modal({ title: '💬 Convite para conversar', content: h('div', `${msg.from} quer conversar com ${tok?.name || 'seu personagem'} (conversa ${m.icon} ${m.label.toLowerCase()}).`), buttons: [{ label: 'Entrar na conversa', value: true, primary: true }, { label: 'Agora não', value: false }] });
      if (ok) await S.join(app, msg.g, msg.tokenId);
    } finally { pending.delete(msg.g + msg.tokenId); }
  });
}
