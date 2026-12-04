// V8 (C3) — objetos na água com profundidade real (servidor, autoritativo).
// 1×/s, para cada cena com água funda: props pequenos cuja base está dentro da água BOIAM (madeira, plástico, ar: base sobe até
// o nível calmo) ou AFUNDAM (metal, pedra, itens largados: base desce até o leito REAL — terreno escavado, ou o leito virtual onde
// não há terreno). A posição final é gravada aqui (igual para todos os clientes e ao recarregar); o balanço com as ondas e a
// descida animada são só visuais (public/js/water/floaters.js). Veículos terrestres sem ocupantes também afundam e o motor morre
// abaixo de ~1 m (o do motorista é tratado pelo cliente dele em vehicles/manager.js).
// Modelo puro (classificação, altura do terreno pelos blocos): public/js/water/buoyModel.js. Mensagem do mestre:
//   water.buoy { sceneId, id, mode: 'float'|'sink'|null } — força/limpa o comportamento de um objeto (campos float/sink).
import { allLiveRooms } from '../rooms.js';
import { settleTarget, buoyClass, LAND_VEH_RE } from '../../public/js/water/buoyModel.js';

const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };

export async function register(api) {
  const { handlers, isGM, applyEntityChanges, scheduleSave } = api;

  function tickScene(room, sceneId, sc) {
    const ents = Object.values(sc.entities || {});
    const waters = [], terrains = [];
    for (const e of ents) {
      if (e.kind === 'water' && !e.hidden && Array.isArray(e.position) && (Number(e.depth) || 0) > 0.3) waters.push(e);
      else if (e.kind === 'terrain') terrains.push(e);
    }
    if (!waters.length) return 0;
    const riding = new Set();
    for (const t of ents) if (t.kind === 'token' && t.vehicleId) riding.add(t.vehicleId);
    let n = 0;
    for (const e of ents) {
      if (e.kind !== 'prop' || !Array.isArray(e.position)) continue;
      if (riding.has(e.id)) continue; // veículo com gente dentro: o cliente do motorista cuida
      const r = settleTarget(e, waters, terrains);
      if (!r) continue;
      const ch = { position: [e.position[0], r.y, e.position[2]] };
      // veículo terrestre afundado a mais de ~1 m: motor morre
      if (LAND_VEH_RE.test(e.primitive || '') && r.level - r.y >= 1 && e.vehicle?.engine !== false) ch['vehicle.engine'] = false;
      try { applyEntityChanges(SYS, room, sceneId, e, ch); n++; } catch (err) { console.warn('[água/objetos]', err?.message || err); }
    }
    return n;
  }

  function tickRoom(room) {
    for (const [sceneId, sc] of Object.entries(room.state.scenes || {})) {
      try { tickScene(room, sceneId, sc); } catch (err) { console.warn('[água/objetos]', err?.message || err); }
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      tickRoom(room);
    }
  }, 1000);
  timer.unref?.();

  handlers['water.buoy'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre define se um objeto boia ou afunda');
    const sceneId = msg.sceneId || room.state.activeSceneId;
    const e = room.state.scenes[sceneId]?.entities?.[msg.id];
    if (!e || e.kind !== 'prop') throw new Error('Objeto não encontrado');
    const m = msg.mode;
    const ch = m === 'float' ? { float: true, sink: null } : m === 'sink' ? { float: null, sink: true } : m === 'none' ? { float: false, sink: null } : { float: null, sink: null };
    applyEntityChanges(client, room, sceneId, e, ch);
    scheduleSave(room);
    return { ok: true, cls: buoyClass(e) };
  };

  api.buoy = { tick: tickRoom, tickScene };
}
