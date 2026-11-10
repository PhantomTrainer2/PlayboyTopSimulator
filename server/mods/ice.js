// V6 (item 6) — água congelada (servidor, autoritativo).
//  - scene.water.freeze ('auto' | 'on' | 'off'): só o MESTRE muda (water.freeze, conferido aqui).
//  - scene.water.ice = { from, to, at, dur }: transição suave escrita só aqui — a cada 2 s confere o alvo de cada cena
//    com água (modo do mestre + neve no máximo no clima) e, se mudou, grava o novo trecho a partir da quantidade atual.
//    Os clientes calculam a quantidade pelo relógio do servidor (todos veem o mesmo gelo ao mesmo tempo).
// Mensagem: water.freeze { sceneId?, mode } → { ok, mode, ice }
import { allLiveRooms } from '../rooms.js';
import { iceTarget, iceAmount, freezeMode, ICE_DEF } from '../../public/js/water/iceModel.js';

const r3 = n => Math.round(n * 1000) / 1000;

export async function register(api) {
  const { handlers, isGM, broadcast, scheduleSave } = api;

  /** Confere o alvo da cena e grava um novo trecho de transição se precisar. Devolve true se mudou. */
  function update(room, sceneId, { forced = false, force = false } = {}) {
    const sc = room.state.scenes?.[sceneId];
    if (!sc) return false;
    const now = Date.now();
    const to = iceTarget(sc);
    const cur = sc.water?.ice;
    if (!force && cur && Number(cur.to) === to) return false;
    // sem gelo nenhum e alvo 0: nada a gravar (cenas sem neve ficam como estavam)
    if (!cur && to === 0 && !force) return false;
    const from = r3(iceAmount(sc, now));
    const dur = forced ? ICE_DEF.forceS : to ? ICE_DEF.freezeS : ICE_DEF.thawS;
    const ice = { from, to, at: now, dur };
    if (!sc.water || typeof sc.water !== 'object') sc.water = {};
    sc.water.ice = ice;
    scheduleSave(room);
    broadcast(room, null, c => (isGM(c) || sceneId === room.state.activeSceneId ? { t: 'scene.updated', id: sceneId, changes: { 'water.ice': ice } } : null));
    return true;
  }

  handlers['water.freeze'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre congela ou descongela a água');
    const sceneId = msg.sceneId || room.state.activeSceneId;
    const sc = room.state.scenes[sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const mode = ['auto', 'on', 'off'].includes(msg.mode) ? msg.mode : null;
    if (!mode) throw new Error('Modo inválido');
    if (!sc.water || typeof sc.water !== 'object') sc.water = {};
    sc.water.freeze = mode;
    scheduleSave(room);
    broadcast(room, null, c => (isGM(c) || sceneId === room.state.activeSceneId ? { t: 'scene.updated', id: sceneId, changes: { 'water.freeze': mode } } : null));
    // forçado: transição curta a partir do gelo de agora (mesmo que o automático já estivesse indo para o mesmo lado)
    update(room, sceneId, { forced: mode !== 'auto', force: mode !== 'auto' });
    return { ok: true, mode: freezeMode(sc), ice: sc.water.ice || null };
  };

  // relógio: o clima muda pelo scene.update do mestre (neve no máximo ↔ menos) — confere a cada 2 s
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
        try {
          const hasWater = Object.values(sc.entities || {}).some(e => e?.kind === 'water');
          if (hasWater || sc.water?.ice) update(room, sid);
        } catch (err) { console.warn('[gelo]', err); }
      }
    }
  }, 2000);
  timer.unref?.();

  api.ice = { update };
}
