// "Toda ação tem uma saída" (pedido 46): sentar → levantar, deitar → levantar, entrar → sair, pegar → soltar,
// carregar → soltar, escalar → soltar, agachar → levantar, correr/furtivo → andar normal, animação/emote → parar.
// O menu do token mostra sempre a saída da ação atual com a tecla; U = sair da ação atual; "Destravar" volta tudo
// ao normal (nunca fica preso). Também reage quando o objeto da ação é apagado (o servidor limpa os campos).
import { B, RESTING, inVehicle, rawUpdate, updateToken } from './util.js';
import { standUp, setPose, controlled, clearAirAnim, startFall } from './movement.js';
import { setGait, gaitOf } from './gait.js';
import { letGo } from './climb.js';
import { release, tryBreakFree } from './carry.js';
import { dropHeld } from './items.js';

const LOOP_ANIMS = new Set(['fish_cast', 'fish_reel', 'rage', 'cast_big', 'talk', 'cheer', 'wave', 'skate', 'hang', 'climb', 'climb_idle', 'drunk_fall', 'hold']);
const KNOWN_POSES = new Set(['', 'stand', 'crouch', 'sit', 'sit_floor', 'lie', 'sleep', 'hidden', 'dead', 'swim', 'drive', 'ride', 'carry']);

/** Saídas possíveis agora, em ordem de prioridade: [{ icon, label, key, run }]. */
export function exitsFor(app, e) {
  if (!e || e.kind !== 'token') return [];
  const out = [], K = id => app.keys.label(id), id = e.id;
  if (app.scenes.isDead(e)) return out;
  if (B.climbs.has(id) || e.climbing) out.push({ icon: '🧗', label: 'Soltar da parede', key: K('move.crouch'), run: () => (B.climbs.has(id) ? letGo(app, id) : rawUpdate(app, id, { climbing: null })) });
  if (B.scripts.has(id)) out.push({ icon: '⏹️', label: 'Cancelar movimento', run: () => { const s = B.scripts.get(id); B.scripts.delete(id); s?.cancel?.(); } });
  if (inVehicle(e)) out.push({ icon: '🚪', label: e.mountId || /mount:/.test(app.store.entity(e.vehicleId)?.primitive || '') ? 'Descer da montaria' : 'Sair do veículo', key: K('veh.enter'), run: () => exitVehicle(app, e) });
  const carrier = B.carriers.get(id);
  if (carrier) out.push({ icon: '💪', label: `Tentar se soltar (${carrier.e.name || 'alguém'})`, run: () => tryBreakFree(app, id) });
  if (e.carry?.id) { const t = app.store.entity(e.carry.id); out.push({ icon: '⬇️', label: `Soltar ${t?.name || 'carga'}`, run: () => release(app, id) }); }
  const pose = e.pose || '';
  if (!inVehicle(e) && RESTING.has(pose)) out.push({ icon: pose === 'hidden' ? '🚪' : '⬆️', label: pose === 'hidden' ? 'Sair do esconderijo' : 'Levantar', key: `${K('move.jump')} / andar`, run: () => standUp(app, id) });
  else if (e.concealed) out.push({ icon: '👁️', label: 'Sair do esconderijo', run: () => updateToken(app, id, { concealed: null }) });
  if (pose === 'crouch') out.push({ icon: '🧍', label: 'Levantar-se', key: K('move.crouch'), run: () => setPose(app, id, '') });
  if (!inVehicle(e) && pose && !KNOWN_POSES.has(pose)) out.push({ icon: '🧍', label: 'Voltar à pose normal', run: () => updateToken(app, id, { pose: null, furniture: null }) });
  if (e.emote) out.push({ icon: '⏹️', label: 'Parar o emote', run: () => updateToken(app, id, { emote: null }) });
  if (e.social) { const x = B.hooks.socialExit?.(app, e); if (x) out.push(x); } // V5 (pacote K): dançar, encostar, conversar
  if (e.anim?.name && LOOP_ANIMS.has(e.anim.name)) out.push({ icon: '⏹️', label: 'Parar a animação', run: () => { updateToken(app, id, { anim: null }); const v = app.scenes.view(id); if (v) { v.oneShot = false; v.animState = 'idle'; } } });
  const g = gaitOf(e);
  if (g !== 'walk') out.push({ icon: '🚶', label: g === 'sneak' ? 'Parar os passos calmos (andar normal)' : 'Parar de correr (andar normal)', key: K('move.gait'), run: () => setGait(app, [id], 'walk') });
  if (e.held) out.push({ icon: '✋', label: `Largar ${e.held.name || 'objeto'}`, run: () => dropHeld(app, id) });
  return out;
}

function exitVehicle(app, e) {
  try {
    if (app.vehicles?.exit) return app.vehicles.exit(e.id);
  } catch (err) { console.warn('[ações] sair do veículo', err); }
  return updateToken(app, e.id, { vehicleId: null, seat: null, mountId: null, pose: null });
}

/** Destravar: volta tudo ao normal (sem largar o que está na mão). */
export async function unstuck(app, id) {
  const e = app.store.entity(id);
  if (!e) return;
  const v = app.scenes.view(id);
  const s = B.scripts.get(id); B.scripts.delete(id); s?.cancel?.();
  B.trips.delete(id); B.tripView.delete(id);
  if (B.climbs.has(id)) letGo(app, id);
  if (inVehicle(e)) await exitVehicle(app, e);
  if (e.carry?.id) await release(app, id);
  const ch = {};
  if (!app.scenes.isDead(e)) {
    if (e.pose && e.pose !== 'dead') ch.pose = null;
    if (e.furniture) ch.furniture = null;
    if (e.concealed) ch.concealed = null;
    if (e.climbing && !B.climbs.has(id)) ch.climbing = null;
    if (e.emote) ch.emote = null;
    if (e.social) ch.social = null; // V5 (pacote K)
    if (e.anim) ch.anim = null;
    if (e.expression === 'sleep') ch.expression = null;
  }
  if (Object.keys(ch).length) await updateToken(app, id, ch).catch(err => app.toast(err.message, 'error'));
  if (v) { clearAirAnim(v); v.oneShot = false; v.animState = 'idle'; if (B.jumps.has(id)) B.jumps.delete(id); v.dragging = false; }
  app.toast('🧍 De volta ao normal.', 'ok', 1500);
}

/** Tokens meus sem chão embaixo (o apoio sumiu): queda com gravidade. Jogador dono cuida do seu; mestre, dos NPCs. */
function dropUnsupported(app) {
  const st = app.store, users = st.state?.users || {};
  for (const v of app.scenes.tokens()) {
    const e = v.e;
    if (!app.interaction.canControl(e) || inVehicle(e) || e.climbing || B.climbs.has(e.id) || B.jumps.has(e.id) || B.scripts.has(e.id) || B.carriers.has(e.id) || e.pose === 'swim') continue;
    if (st.isGM && !st.ownsEntityStrict?.(e) && (e.ownerIds || []).some(u => users[u]?.role === 'player' && users[u]?.online)) continue;
    const p = v.displayPos;
    const g = app.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.3, e.id);
    if (p.y - g > 0.3) startFall(app, v);
  }
}

/** U: sai da ação de maior prioridade dos tokens controlados. */
export function exitCurrent(app) {
  const ids = controlled(app);
  let any = false;
  for (const id of ids) {
    const ex = exitsFor(app, app.store.entity(id))[0];
    if (ex) { ex.run(); any = true; }
  }
  if (!any && ids.length) app.toast('Nenhuma ação para sair agora.', 'info', 1400);
  return any;
}

export function exitMenu(app, e) {
  const ex = exitsFor(app, e);
  if (!ex.length) return [];
  return [{ header: `⏹️ Sair da ação (${app.keys.label('act.exit')})` }, ...ex.map(x => ({ icon: x.icon, label: x.key ? `${x.label}  [${x.key}]` : x.label, action: x.run }))];
}

export function installExits(app) {
  app.keys.register('act.exit', { label: 'Sair da ação atual (levantar, soltar, descer, parar…)', keys: ['KeyU'], group: 'Personagem' });
  app.keys.on('act.exit', () => exitCurrent(app));
  // objeto da ação apagado: escalada local cai na hora (o servidor limpa furniture/carry/held/climbing/vehicleId)
  app.scenes.on('entity.removed', (id, kind) => {
    for (const [tid, C] of B.climbs) if (C.face?.id === id) letGo(app, tid, { silent: true });
    // estava em cima do objeto apagado (caixa, carro, mesa…): cai até o chão em vez de ficar flutuando
    if (!kind || kind === 'prop' || kind === 'model' || kind === 'terrain') setTimeout(() => dropUnsupported(app), 80);
  });
  // o servidor limpou a pose/assento: tira restos locais (animação de assento presa, "levantando")
  app.scenes.on('entity.changed', (e, changes) => {
    if (e?.kind !== 'token' || !changes) return;
    if (('furniture' in changes && !e.furniture) || ('vehicleId' in changes && !e.vehicleId) || ('climbing' in changes && !e.climbing)) {
      const v = app.scenes.view(e.id);
      if (v && v.oneShot && ['sit', 'lie', 'sleep', 'sit_floor', 'drive', 'ride', 'climb', 'climb_idle', 'hang'].includes(v.animState)) { v.oneShot = false; v.animState = 'idle'; }
      B.busy.delete('stand:' + e.id);
    }
  });
}
