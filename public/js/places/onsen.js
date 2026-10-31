// V5 (pacote P, item 88) — fonte termal: o token vai até a borda, pula as pedras para dentro da água quente, senta
// no banco submerso virado para o meio, encostado e de braços abertos nas pedras (sit_arms), rosto sereno e ♨️.
// "Sair da fonte" (ou andar/U) volta para fora, do lado onde entrou. O servidor (server/mods/places.js) alivia o
// cansaço (necessidades do pacote N) de quem está de molho. Lugares: anel em volta do centro (seatsOf).
import { B, r3, flatDist, sleep, synth, updateToken, actingToken } from '../actions/util.js';
import { startHop } from '../actions/poses.js';
import { ONSEN_WATER_Y, SEAT_H, seatsOf } from './onsenData.js';
export { seatsOf, SEAT_H };

export const isOnsen = e => e?.kind === 'prop' && e.primitive === 'pack:onsen-pool';
const toWorld = (e, [lx, lz]) => {
  const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry), s0 = e.scale?.[0] ?? 1;
  return [e.position[0] + (lx * c + lz * s) * s0, e.position[1] || 0, e.position[2] + (-lx * s + lz * c) * s0];
};
const occupiedBy = (app, poolId, slot, except) => Object.values(app.store.scene?.entities || {}).find(t => t.kind === 'token' && t.id !== except && t.furniture?.id === poolId && t.furniture.slot === slot) || null;
export const soaking = (app, tok) => !!tok?.furniture?.id && isOnsen(app.store.entity(tok.furniture.id));

/** Entra na fonte: escolhe o lugar livre mais perto, anda até a borda, pula para dentro e senta relaxando. */
export async function soak(app, tokenId, poolId, near = null) {
  const st = app.store;
  const tok = st.entity(tokenId), pool = st.entity(poolId);
  if (!tok || !isOnsen(pool)) return false;
  if (app.scenes.isDead?.(tok)) { app.toast('☠️ Não dá.', 'info'); return false; }
  const seats = seatsOf(pool);
  let best = -1, bd = Infinity;
  seats.forEach((s, i) => { if (occupiedBy(app, poolId, i, tokenId)) return; const d = flatDist(toWorld(pool, s.out), near || tok.position); if (d < bd) { bd = d; best = i; } });
  if (best < 0) { app.toast('♨️ A fonte está cheia — espere alguém sair.', 'info'); return false; }
  const seat = toWorld(pool, seats[best].seat), out = toWorld(pool, seats[best].out);
  const base = pool.position[1] || 0;
  out[1] = r3(app.scenes.surfaceHeightAt?.(out[0], out[2], base + 0.6) ?? base);
  // vai até a borda (se estiver longe)
  if (flatDist(tok.position, out) > 1.2) {
    B.suppressStand?.add(tokenId);
    try { await st.moveToken(tokenId, out.map(r3), Math.atan2(seat[2] - out[2], seat[0] - out[0])); await sleep(Math.min(1600, 300 + flatDist(tok.position, out) * 140)); }
    finally { setTimeout(() => B.suppressStand?.delete(tokenId), 900); }
  }
  // pulinho por cima das pedras, para dentro da água
  const v = app.scenes.view(tokenId);
  if (v) try { startHop(v, 0.55); } catch { }
  synth(app, 'splash', [seat[0], base + ONSEN_WATER_Y, seat[2]], 0.7);
  const face = Math.atan2(pool.position[2] - seat[2], pool.position[0] - seat[0]);
  await updateToken(app, tokenId, {
    position: [r3(seat[0]), r3(base), r3(seat[2])], facing: r3(face), pose: 'sit', expression: 'serene',
    furniture: { id: poolId, slot: best, mode: 'sit', h: SEAT_H, recline: 0.18, stand: out.map(r3) }, anim: { name: 'sit', t: Date.now() },
  }).catch(err => app.toast(err.message, 'error'));
  app.playFx?.({ type: 'act.bubble', id: tokenId, icon: '♨️', dur: 4 });
  return true;
}
/** Sai da fonte (levanta e volta para a borda). */
export async function leave(app, tokenId) {
  const tok = app.store.entity(tokenId);
  if (!soaking(app, tok)) return;
  const { standUp } = await import('../actions/movement.js');
  const v = app.scenes.view(tokenId);
  if (v) try { startHop(v, 0.5); } catch { }
  synth(app, 'splash', tok.position, 0.5);
  await standUp(app, tokenId);
  if (app.store.entity(tokenId)?.expression === 'serene') updateToken(app, tokenId, { expression: null }).catch(() => { });
}

export function installOnsen(app) {
  const st = app.store;
  const actor = (near) => actingToken(app, { near });
  app.contextMenuProviders.push(({ entity: e }) => {
    if (e?.kind === 'token' && soaking(app, e) && app.interaction.canControl(e)) return [{ icon: '🧖', label: 'Sair da fonte termal', action: () => leave(app, e.id) }];
    if (!isOnsen(e)) return null;
    const tok = actor(e.position);
    const out = [];
    if (tok) out.push(soaking(app, tok) && tok.furniture.id === e.id ? { icon: '🧖', label: `Sair da fonte (${tok.name || 'token'})`, action: () => leave(app, tok.id) } : { icon: '♨️', label: `Entrar na fonte termal${tok.name ? ` (${tok.name})` : ''}`, action: () => soak(app, tok.id, e.id) });
    const sel = app.interaction.selectedEntities().filter(x => x.kind === 'token' && app.interaction.canControl(x) && !soaking(app, x));
    if (sel.length > 1) out.push({ icon: '♨️', label: `Entrar na fonte (${sel.length} selecionados)`, action: async () => { for (const x of sel) await soak(app, x.id, e.id); } });
    const n = Object.values(st.scene?.entities || {}).filter(t => t.kind === 'token' && t.furniture?.id === e.id).length;
    out.push({ icon: '👥', label: `${n} de ${seatsOf(e).length} lugares ocupados`, disabled: true, action: () => { } });
    return out;
  });
  app.defaultActions.push(e => {
    if (!isOnsen(e)) return null;
    const tok = actor(e.position);
    if (!tok) return null;
    return () => (soaking(app, tok) && tok.furniture.id === e.id ? leave(app, tok.id) : soak(app, tok.id, e.id));
  });
  app.interactLabelProviders?.push(e => (isOnsen(e) ? 'Entrar na fonte termal' : null));
  // quem levanta da fonte (andar, U, "sair da ação") perde o rosto sereno
  st.on('entity.updated', (sid, e, ch) => {
    if (!ch || e?.kind !== 'token' || !('furniture' in ch) || ch.furniture) return;
    if (e.expression === 'serene' && app.interaction.canControl(e) && !(st.isGM && (e.ownerIds || []).length)) updateToken(app, e.id, { expression: null }).catch(() => { });
  });
}
