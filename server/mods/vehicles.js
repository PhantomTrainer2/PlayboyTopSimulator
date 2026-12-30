// Pacote C — servidor dos veículos e montarias: sincronização de quem dirige ('veh.sync'), entrar/sair/trocar
// de assento (com animação de embarque: token.board + token.anim), chaves e ignição, portas, luzes, buzina
// (segurar / escolher / áudio importado), sirene, vidros, caçamba basculante, porta-malas (contêiner do
// pacote I), dano, combustível (bomba, posto, galão no inventário do token ou na ficha).

import { defaultParts, wearParts } from '../../public/js/shared/vehicleParts.js'; // V7 (X2): peças do motor

const finite = a => Array.isArray(a) && a.length === 3 && a.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2;
const CAN = { name: 'Galão de gasolina', icon: '⛽', vttItem: 'jerrycan', capacity: 20 };
// veículos sem chave/motor (montarias, bicicleta, skate, carruagem, carroça, navio a vela)
const KEYLESS = /^(mount:|veh:(bicycle|skate|carriage|cart|ship|ramp|gas-station|fuel-pump|jerrycan))/;
const ENGINELESS = /^(mount:|veh:(bicycle|skate|carriage|cart|ship))/;
// V9 (F7): entrar de longe. Spinner: 3D ≤ 4 m e |dy| ≤ 1,5 m. Veículos pequenos (o cliente nunca pede de mais de 6 m: maior
// lado ≤ 5,6 m): ≤ 6 m em x/z e |dy| ≤ 3 m. Os grandes (caminhões, aeronaves, barcos, elefantes) ficam como estavam
const SPINNER = /^veh:spinner/;
const SMALL = /^(veh:(sedan|hatch|sports|suv|pickup|police|taxi|van|motorcycle|bicycle|skate)|mount:(horse|warhorse|horse-modern|pinto|donkey|camel|wolf|bear))$/;
function tooFar(e, p) {
  const dx = p[0] - e.position[0], dy = p[1] - e.position[1], dz = p[2] - e.position[2];
  if (SPINNER.test(e.primitive || '')) return Math.hypot(dx, dy, dz) > 4 || Math.abs(dy) > 1.5;
  return SMALL.test(e.primitive || '') && (Math.hypot(dx, dz) > 6 || Math.abs(dy) > 3);
}
const HORN_IDS = new Set(['car', 'car-hi', 'car-lo', 'compact', 'moto', 'truck', 'air', 'train', 'ship', 'ship-small', 'bell', 'ahooga', 'cucaracha', 'clown']);
/** Contêiner (porta-malas/caçamba/alforje) por tipo — usado quando o veículo ainda não tem `inventory`. */
const TRUNK = {
  'veh:truck': [40, 'Baú'], 'veh:dump-truck': [30, 'Caçamba', true], 'veh:flatbed': [30, 'Carroceria'], 'veh:firetruck': [20, 'Compartimentos', true], 'veh:pickup': [16, 'Caçamba'], 'veh:van': [24, 'Bagageiro'],
  'veh:suv': [16, 'Porta-malas'], 'veh:hatch': [8, 'Porta-malas'], 'veh:motorcycle': [2, 'Baú da moto', true], 'veh:bicycle': [2, 'Cestinha', true], 'veh:skate': [0],
  'veh:helicopter': [6, 'Bagageiro', true], 'veh:plane': [6, 'Bagageiro', true], 'veh:speedboat': [8, 'Paiol', true], 'veh:ship': [40, 'Porão', true],
  'veh:spinner': [6, 'Porta-malas'], 'veh:spinner-taxi': [6, 'Porta-malas'], 'veh:spinner-police': [6, 'Porta-malas'], // V9 (F7)
  'veh:carriage': [10, 'Bagageiro', true], 'veh:cart': [16, 'Carroça', true], 'mount:elephant': [12, 'Alforje', true], 'mount:psychic-elephant': [12, 'Alforje', true],
};

export function register(api) {
  const { handlers, interactHooks, broadcast, canSeeEntity, ownsEntity, isGM, applyEntityChanges, sendEntityUpdate, scheduleSave, clone, newId } = api;
  const isVehicle = e => e?.kind === 'prop' && (e.interact?.type === 'vehicle' || (/^(veh|mount):/.test(e.primitive || '') && !/^veh:(gas-station|fuel-pump|jerrycan|ramp)$/.test(e.primitive || '')));
  const ridersOf = (scene, vid) => Object.values(scene.entities).filter(t => t.kind === 'token' && t.vehicleId === vid);
  const driverOf = (scene, vid) => ridersOf(scene, vid).find(t => (t.seat ?? 0) === 0) || null;
  const controls = (client, room, scene, e) => isGM(client) || ridersOf(scene, e.id).some(t => ownsEntity(client, room, t));
  const isDriverClient = (client, room, scene, e) => isGM(client) || (() => { const d = driverOf(scene, e.id); return !!d && ownsEntity(client, room, d); })();
  const near = (scene, pos, type, r) => Object.values(scene.entities).filter(x => x.kind === 'prop' && x.interact?.type === type && dist2(x.position, pos) <= r * r);
  const fuelCap = e => e.vehicle?.fuelCap ?? 0;
  const keyed = e => !KEYLESS.test(e.primitive || '');
  // V5 (36): veículo destruído continua "entrável" (mas não anda nem liga até o mestre reparar); montaria morta
  // (destruída/PV zerado) não pode ser montada
  const wrecked = e => !!(e.vehicle?.wreck || e.wreck?.s === 'exploded' || e.wreck?.s === 'burnt');
  const isMount = e => /^mount:/.test(e.primitive || '');
  const mountDead = e => isMount(e) && (wrecked(e) || !!e.vehicle?.dead || !!e.dead || (typeof e.interact?.hp === 'number' && e.interact.hp <= 0 && (e.interact.maxHp ?? 1) > 0));
  const hasEngine = e => !ENGINELESS.test(e.primitive || '');
  const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
  const deleteEntity = (room, sceneId, e) => {
    const scene = room.state.scenes[sceneId];
    delete scene.entities[e.id];
    scheduleSave(room);
    broadcast(room, null, c => (canSeeEntity(c, e) ? { t: 'entity.deleted', sceneId, ids: [e.id] } : null));
  };
  const inventory = (actor, path = 'inventario') => {
    const parts = String(path).split('.');
    if (parts.some(p => !/^\w+$/.test(p))) throw new Error('Caminho de inventário inválido');
    actor.data ||= {};
    let cur = actor.data;
    for (let i = 0; i < parts.length - 1; i++) cur = (cur[parts[i]] ||= {});
    const last = parts[parts.length - 1];
    if (!Array.isArray(cur[last])) cur[last] = [];
    return { arr: cur[last], dataPath: 'data.' + parts.join('.') };
  };
  const myActor = (client, room, actorId) => {
    const a = room.state.actors[actorId];
    if (!a) throw new Error('Escolha uma ficha (personagem) para guardar o galão');
    if (!isGM(client) && !(a.ownerIds || []).includes(client.user.id)) throw new Error('Essa ficha não é sua');
    return a;
  };
  const actorChange = (room, actor, fn) => {
    const before = clone(actor);
    const { arr, dataPath } = inventory(actor);
    fn(arr);
    scheduleSave(room);
    api.sendActorChange(room, before, actor, { [dataPath]: arr });
  };
  const refuelVehicle = (ctx, v, liters) => {
    const cap = fuelCap(v) || 60;
    const cur = v.vehicle?.fuel ?? 0;
    const add = clamp(liters ?? cap, 0, cap - cur);
    applyEntityChanges(ctx.client, ctx.room, ctx.sceneId, v, { 'vehicle.fuel': Math.round((cur + add) * 100) / 100 });
    return add;
  };

  // ---------------------------------------------------------------- inventário dos tokens (pacote I, com reserva)
  const invItems = (room, sceneId, ent) => {
    try { const r = api.inventory?.get?.(room, sceneId, ent.id); if (r) return r.items || []; } catch { }
    return Array.isArray(ent.inventory?.items) ? ent.inventory.items : [];
  };
  const invAdd = (client, room, sceneId, ent, item) => {
    if (api.inventory?.add) { const r = api.inventory.add(room, sceneId, ent.id, item); if (r && r.left > 0 && !r.placed) throw new Error('Inventário cheio'); return r; }
    const inv = ent.inventory && typeof ent.inventory === 'object' ? clone(ent.inventory) : { slots: 12, items: [] };
    inv.items = [...(inv.items || []), { id: newId('it'), qty: 1, ...item }];
    applyEntityChanges(client, room, sceneId, ent, { inventory: inv });
    return { placed: 1 };
  };
  const invRemove = (client, room, sceneId, ent, pred) => {
    if (api.inventory?.remove) return api.inventory.remove(room, sceneId, ent.id, pred, 1);
    const items = Array.isArray(ent.inventory?.items) ? ent.inventory.items : [];
    const it = items.find(pred);
    if (!it) return null;
    applyEntityChanges(client, room, sceneId, ent, { 'inventory.items': items.filter(x => x !== it) });
    return it;
  };
  const invCommit = (client, room, sceneId, ent, items) => {
    if (api.inventory?.commit) return api.inventory.commit(room, sceneId, ent.id, items);
    applyEntityChanges(client, room, sceneId, ent, { 'inventory.items': items });
  };
  const keyFor = vid => it => it?.kind === 'key' && (it.data?.vehicleId === vid || it.data?.master);
  /** Algum token deste cliente (ou o indicado) tem a chave? */
  const hasKey = (client, room, sceneId, scene, vid, tokenId = null) => {
    const cands = tokenId && scene.entities[tokenId] ? [scene.entities[tokenId]] : Object.values(scene.entities).filter(t => t.kind === 'token' && ownsEntity(client, room, t));
    return cands.some(t => t.kind === 'token' && (isGM(client) || ownsEntity(client, room, t)) && invItems(room, sceneId, t).some(keyFor(vid)));
  };
  const driverHasKey = (room, sceneId, scene, e, t) => !!t && invItems(room, sceneId, t).some(keyFor(e.id));
  /** O motor pode ligar? (mestre sempre; chave na ignição; ou o motorista com a chave) */
  const canStart = (gm, room, sceneId, scene, e, t) => gm || !keyed(e) || e.vehicle?.keyIn !== false || driverHasKey(room, sceneId, scene, e, t);
  const keyItem = e => ({ kind: 'key', name: `Chave — ${String(e.name || 'veículo').slice(0, 40)}`, icon: '🔑', qty: 1, weight: 0.05, data: { vehicleId: e.id, label: e.name || '' } });
  /** Cria o contêiner do porta-malas/caçamba com o tamanho do tipo de veículo. */
  const trunkInit = (e, value) => {
    if (e.inventory) return null;
    const T = TRUNK[e.primitive] || [Math.max(0, Math.min(60, Math.floor(Number(value?.slots) || 12))), String(value?.invName || '').slice(0, 30) || (String(e.primitive || '').startsWith('mount:') ? 'Alforje' : 'Porta-malas'), !!value?.noLid];
    if (!T[0]) return null;
    return { slots: T[0], items: [], name: T[1] ? T[1][0].toUpperCase() + T[1].slice(1) : 'Porta-malas', ...(T[2] ? { noLid: true } : {}), reach: 2.6 };
  };
  const boardOf = (k, value, e, seat) => ({ k, t: Date.now(), d: clamp(Number(value?.dur) || 1.1, 0.2, 3), vid: e.id, seat, ...(finite(value?.from) ? { from: value.from } : {}) });
  const animOf = name => (typeof name === 'string' && /^[a-z_]{2,24}$/.test(name) ? { name, t: Date.now() } : undefined);

  // ---------------------------------------------------------------- V8 (2.3b): atropelamento com ragdoll
  const lastSync = new Map();   // roomId|veículo → { s: velocidade (m/s), t: instante }
  const runCool = new Map();    // roomId|token → instante do último atropelamento
  const getUps = new Map();     // roomId|token → timeout de "levanta depois do arremesso"
  api.runovers ||= new Map();   // roomId|token → { t, maxD, uid, sid, vid } (server/mods/gore.js confere a posição final do ragdoll)
  const isDeadTk = (room, t) => t.pose === 'dead' || t.dead === true || !!api.isDeadToken?.(room, t);
  /** Levanta a vítima viva depois do arremesso (deitada → de pé), se ainda estiver deitada por causa do atropelamento. */
  function scheduleGetUp(room, sid, tid, ms) {
    const key = room.state.id + '|' + tid;
    clearTimeout(getUps.get(key));
    const tm = setTimeout(() => {
      getUps.delete(key);
      const t = room.state.scenes[sid]?.entities[tid];
      if (!t || t.kind !== 'token' || t.pose !== 'lie' || isDeadTk(room, t) || t.ko || t.glory) return;
      applyEntityChanges(SYS, room, sid, t, { pose: null, anim: { name: 'get_up', t: Date.now() } });
      api.runovers.delete(key);
    }, ms);
    tm.unref?.();
    getUps.set(key, tm);
  }
  api.scheduleGetUp = scheduleGetUp;
  /**
   * veh.runover { sceneId, vehId, tokenId, impact } — quem DIRIGE (ou o mestre) avisa que o veículo bateu num token vivo.
   * O servidor confere: motorista, velocidade do último veh.sync (≤ 1,5 s), distância, espera entre atropelamentos; aplica o dano
   * (api.destruction.hurt: vai ao anfitrião ou, sem mestre online, desconta o PV direto) e manda o arremesso (fx 'gore.fall' vivo)
   * com velocidade ∝ impacto × settings.vehicles.throwMul (0 = só passa por cima, sem arremesso).
   */
  handlers['veh.runover'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const scene = room.state.scenes[sid];
    const e = scene?.entities[msg.vehId];
    const t = scene?.entities[msg.tokenId];
    if (!isVehicle(e) || !t || t.kind !== 'token') return { ok: false };
    const gm = isGM(client);
    const drv = driverOf(scene, e.id);
    if (!gm && !(drv && ownsEntity(client, room, drv))) throw new Error('Só quem dirige atropela');
    const cfg = room.state.settings?.vehicles || {};
    if (cfg.runOver === false) return { ok: false, off: true };
    if (t.vehicleId || t.mountId || isDeadTk(room, t) || t.id === drv?.id) return { ok: false };
    const sy = lastSync.get(room.state.id + '|' + e.id);
    const now = Date.now();
    if (!gm && (!sy || now - sy.t > 1500)) return { ok: false, stale: true };
    const speed = Math.max(Math.abs(sy?.s || 0), gm ? Number(msg.impact) || 0 : 0);
    const impact = clamp(Number(msg.impact) || 0, 0, speed + 2);
    if (impact < 3) return { ok: false, slow: true };
    const key = room.state.id + '|' + t.id;
    if (now - (runCool.get(key) || 0) < 3500) return { ok: false, cool: true }; // um atropelo por vez (a vítima ainda está voando/deslizando)
    const tp = api.livePos?.(room, sid, t) || t.position; // V9 (3.2c): onde a vítima está agora
    const dx0 = tp[0] - e.position[0], dz0 = tp[2] - e.position[2];
    const hd = Math.hypot(dx0, dz0);
    if (hd > 7 || Math.abs(tp[1] - e.position[1]) > 3) return { ok: false, far: true };
    runCool.set(key, now);
    // dano proporcional ao impacto (o mesmo de antes: 1,5 PV por m/s)
    const amount = Math.round(impact * 1.5);
    try { api.destruction?.hurt?.(room, sid, [{ id: t.id, amount, type: 'impacto' }], e.position); } catch (err) { console.warn('[veículos] atropelo', err.message); }
    // direção: para onde o veículo andava (frente × sinal da velocidade) com um pouco de "para fora" do centro
    const yaw = e.rotation?.[1] || 0, sg = (sy?.s ?? 1) < 0 ? -1 : 1;
    const dx = Math.sin(yaw) * sg * 0.85 + (hd > 0.05 ? dx0 / hd : 0) * 0.15, dz = Math.cos(yaw) * sg * 0.85 + (hd > 0.05 ? dz0 / hd : 0) * 0.15;
    const r = throwVictim(room, sid, t, { dx, dz, impact, uid: client.user.id, from: e.position, vid: e.id });
    return { ok: true, amount, thrown: !!r, ...(r || {}) };
  };
  /**
   * Arremessa a vítima VIVA (ragdoll): velocidade ∝ impacto × settings.vehicles.throwMul (0 = não arremessa). Deita o token, avisa todos
   * (fx 'gore.fall' vivo; quem tem `uid` simula e grava a posição final em gore.ragdoll) e agenda o "levanta". Também usado pelo
   * tráfego do cyberpunk (api.runoverThrow).
   */
  function throwVictim(room, sid, t, { dx, dz, impact, uid, from = null, vid = null }) {
    const mul = clamp(Number.isFinite(Number(room.state.settings?.vehicles?.throwMul)) ? Number(room.state.settings.vehicles.throwMul) : 1, 0, 5);
    if (mul <= 0 || !uid) return null;
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const v = Math.min(40, impact * 0.45 * mul);
    const vy = Math.min(14, (1.2 + impact * 0.12) * Math.min(mul, 2.5));
    const tAir = (2 * vy) / 9.8;
    const maxD = Math.min(70, (v * tAir + (v * v) / 8) * 1.6 + 3); // alcance máximo do corpo (voo + deslize) — o ragdoll do cliente é validado contra isto
    const now = Date.now();
    api.runovers.set(room.state.id + '|' + t.id, { t: now, maxD, uid, sid, vid });
    const ch = { pose: 'lie', furniture: null, anim: { name: 'lie', t: now } };
    // V9 (3.2c): quem corria é deitado onde está (e o gore.ragdoll confere a posição final a partir daqui)
    const at = api.livePos?.(room, sid, t);
    if (at && Math.hypot(at[0] - t.position[0], at[1] - t.position[1], at[2] - t.position[2]) > 0.05) ch.position = [at[0], at[1], at[2]];
    applyEntityChanges(SYS, room, sid, t, ch);
    broadcast(room, { t: 'fx', sceneId: sid, fx: { type: 'gore.fall', id: t.id, d: [Math.round(dx * 1000) / 1000, Math.round(dz * 1000) / 1000], s: Math.round(v * 100) / 100, w: Math.round((Math.random() * 3 - 1.5) * 100) / 100, vy: Math.round(vy * 100) / 100, live: true, owner: uid, from: from ? [from[0], from[1], from[2]] : null, vid }, by: 'sistema' });
    scheduleGetUp(room, sid, t.id, 4800); // volta a levantar (o ragdoll termina em ≤ 3,6 s; gore.ragdoll reagenda)
    return { v, vy, maxD };
  }
  api.runoverThrow = throwVictim;

  // ---------------------------------------------------------------- sincronização do motorista
  handlers['veh.sync'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const scene = room.state.scenes[sid];
    const e = scene?.entities[msg.id];
    if (!isVehicle(e) || !finite(msg.p) || !finite(msg.r)) return;
    const drv = driverOf(scene, e.id);
    if (!isGM(client) && !(drv && ownsEntity(client, room, drv))) return;
    if (!isGM(client) && e.vehicle?.driverCid && e.vehicle.driverCid !== client.cid) return;
    // V9 (F7): spinner — sem piloto ele desce sozinho (sync ignorado); jogador não teleporta, não passa do teto nem da borda
    const spin = SPINNER.test(e.primitive || '') && !!api.airDrop;
    if (spin && (api.airDrop.ignore(client, room, sid, scene, e) || !api.airDrop.validate(client, room, sid, scene, e, msg))) return;
    // V7 (X2): distância rodada desde a última parada (o desgaste das peças é cobrado na parada, msg.final)
    const prev = e.position;
    e.position = msg.p;
    e.rotation = msg.r;
    e.vehicle ||= {};
    lastSync.set(room.state.id + '|' + e.id, { s: +msg.s || 0, t: Date.now() }); // V8 (2.3b): velocidade do último veh.sync (valida veh.runover)
    if (Array.isArray(prev) && prev.length === 3) e.vehicle.run = (e.vehicle.run || 0) + Math.min(20, Math.hypot(msg.p[0] - prev[0], msg.p[2] - prev[2]));
    if (typeof msg.f === 'number' && Number.isFinite(msg.f)) e.vehicle.fuel = clamp(msg.f, 0, isGM(client) ? 1e4 : (e.vehicle.fuel ?? 1e4));
    const moved = [];
    for (const [tid, pos] of Object.entries(msg.riders || {})) {
      const t = scene.entities[tid];
      if (t?.kind === 'token' && t.vehicleId === e.id && finite(pos)) { t.position = pos; moved.push(t); }
    }
    scheduleSave(room);
    if (spin) api.airDrop.note(client, room, sid, e, msg); // V9 (F7)
    if (msg.final) {
      const ch = { position: e.position, rotation: e.rotation };
      if (typeof e.vehicle.fuel === 'number') ch['vehicle.fuel'] = e.vehicle.fuel;
      // V7 (X2): desgaste lento por uso (km rodado → óleo, pneus, freios...)
      if (e.vehicle.run >= 0.5) {
        const cur = partsFor(e);
        if (cur) { e.vehicle.odo = Math.round(((e.vehicle.odo || 0) + e.vehicle.run) * 10) / 10; if (wearParts(cur, e.vehicle.run).length) { e.vehicle.parts = cur; ch['vehicle.parts'] = cur; } }
        ch['vehicle.odo'] = e.vehicle.odo || 0;
        e.vehicle.run = 0;
      }
      sendEntityUpdate(room, sid, e, e, ch, { by: client.user.id });
      for (const t of moved) sendEntityUpdate(room, sid, t, t, { position: t.position }, { by: client.user.id });
      return;
    }
    const x = msg.x && typeof msg.x === 'object' ? msg.x : null;
    const out = { t: 'veh.sync', sceneId: sid, id: e.id, p: msg.p, r: msg.r, s: +msg.s || 0, st: +msg.st || 0, rpm: +msg.rpm || 0, b: msg.b ? 1 : 0, f: e.vehicle.fuel, x, ts: +msg.ts || 0 };
    broadcast(room, null, c => ((isGM(c) || sid === room.state.activeSceneId) && canSeeEntity(c, e) ? out : null), client);
  };

  // ---------------------------------------------------------------- interações do veículo
  interactHooks.vehicle = (e, action, value, gm, ctx) => {
    const { client, room, sceneId } = ctx;
    const scene = room.state.scenes[sceneId];
    const V = e.vehicle || {};
    const tok = id => { const t = scene.entities[id]; if (!t || t.kind !== 'token') throw new Error('Token não encontrado'); if (!gm && !ownsEntity(client, room, t)) throw new Error('Esse token não é seu'); return t; };
    switch (action) {
      case 'toggle': return { changes: null, result: 'use' };
      case 'enter': case 'seat': {
        const t = tok(value?.tokenId);
        const seat = Math.max(0, Math.min(31, Math.floor(Number(value?.seat) || 0)));
        if (mountDead(e)) return { changes: null, result: 'dead' };
        // V8 (B2): veículo em chamas (prestes a explodir) ou destruído não aceita quem ainda está fora (quem já está dentro pode trocar de lugar)
        if ((V.doom || V.wreck) && t.vehicleId !== e.id) throw new Error('Veículo em chamas/destruído');
        // V9 (F7): quem está de fora precisa estar perto (no spinner, também na mesma altura)
        if (!gm && t.vehicleId !== e.id && tooFar(e, api.livePos?.(room, sceneId, t) || t.position)) return { changes: null, result: 'far' };
        if (V.locked && !gm && t.vehicleId !== e.id && !driverHasKey(room, sceneId, scene, e, t)) return { changes: null, result: 'locked' };
        const other = ridersOf(scene, e.id).find(x => (x.seat ?? 0) === seat && x.id !== t.id);
        if (other) return { changes: null, result: 'occupied' };
        const wasDriver = t.vehicleId === e.id && (t.seat ?? 0) === 0;
        const switching = t.vehicleId === e.id;
        const tch = { vehicleId: e.id, seat, pose: String(value?.pose || 'sit').slice(0, 12), board: boardOf(switching ? 'move' : 'in', value, e, seat) };
        if (!switching) { const a = animOf(value?.anim); if (a) tch.anim = a; }
        applyEntityChanges(client, room, sceneId, t, tch);
        const d = clamp(Number(value?.dur) || 1.1, 0.2, 3);
        const ch = { 'vehicle.doorPulse': { i: Math.floor(Number(value?.door ?? seat)) || 0, t: Date.now(), d: switching ? 0.6 : d } };
        let result = 'entered';
        if (seat === 0) {
          ch['vehicle.driverCid'] = client.cid;
          if (wrecked(e)) { if (V.engine !== false) ch['vehicle.engine'] = false; result = 'wreck'; } // destruído: entra, mas não liga
          else if (hasEngine(e)) {
            if (canStart(gm, room, sceneId, scene, e, t)) { if (V.engine !== true) ch['vehicle.engine'] = true; }
            else { ch['vehicle.engine'] = false; result = 'nokey'; }
          }
        } else if (wasDriver) ch['vehicle.driverCid'] = null;
        const cap = Number(value?.cap);
        if (V.fuelCap === undefined && cap > 0) { ch['vehicle.fuelCap'] = Math.min(cap, 2000); if (V.fuel === undefined) ch['vehicle.fuel'] = Math.round(cap * 0.7); }
        const inv = trunkInit(e, value);
        if (inv) ch.inventory = inv;
        return { changes: ch, result };
      }
      case 'exit': {
        const t = tok(value?.tokenId);
        if (t.vehicleId !== e.id) return { changes: null, result: 'notinside' };
        const seat = t.seat ?? 0;
        // V8 (2.3c): veículo prestes a explodir → desvincula NA HORA (sem animação de desembarque bloqueando; a posição de saída vale neste mesmo tick)
        const doom = !!V.doom && !V.wreck;
        // V9 (F7): spinner no ar — não se sai (mestre e veículo em chamas/destruído passam, e saem na altura em que ele está)
        const air = SPINNER.test(e.primitive || '') && (api.airDrop?.altOf(room, sceneId, e) || 0) > 1.2;
        if (air && !gm && !V.doom && !V.wreck) return { changes: null, result: 'midair' };
        const ch = { vehicleId: null, seat: null, pose: null, board: doom ? null : boardOf('out', value, e, seat) };
        const a = doom ? null : animOf(value?.anim); if (a) ch.anim = a;
        if (air) ch.position = [e.position[0], e.position[1], e.position[2]];
        else if (finite(value?.position)) ch.position = value.position;
        applyEntityChanges(client, room, sceneId, t, ch);
        const vc = doom ? {} : { 'vehicle.doorPulse': { i: Math.floor(Number(value?.door ?? 0)) || 0, t: Date.now(), d: clamp(Number(value?.dur) || 1, 0.2, 3) } };
        if (seat === 0) { vc['vehicle.driverCid'] = null; if (hasEngine(e) && V.engine) vc['vehicle.engine'] = false; vc['vehicle.signal'] = null; }
        return { changes: vc, result: 'exited' };
      }
      case 'hijack': {
        // V9 (3.2f): roubar um carro do trânsito (motorista NPC). Quem rouba entra depois pelo 'enter' normal
        const t = tok(value?.tokenId);
        if (room.state.settings?.traffic?.carjack === false) throw new Error('O mestre não permite roubar carros do trânsito.');
        if (V.doom || V.wreck) throw new Error('Veículo em chamas/destruído');
        const d = driverOf(scene, e.id);
        const playerOwned = x => (x.ownerIds || []).some(uid => room.state.users?.[uid]?.role !== 'gm');
        if (!V.traffic || !d?.npc || playerOwned(d) || t.id === d.id || t.vehicleId) return { changes: null, result: 'notraffic' };
        const tp = api.livePos?.(room, sceneId, t) || t.position;
        const dx = tp[0] - e.position[0], dz = tp[2] - e.position[2];
        if (!gm && (Math.hypot(dx, dz) > 3 || (SPINNER.test(e.primitive || '') && tooFar(e, tp)))) return { changes: null, result: 'far' }; // V9 (F7): de baixo não se rouba um AV
        const sy = lastSync.get(room.state.id + '|' + e.id);
        const speed = api.trafficSim?.speedOf?.(room, sceneId, e.id) ?? (sy && Date.now() - sy.t < 1500 ? sy.s : 0);
        if (Math.abs(speed) >= 1.5) return { changes: null, result: 'moving' };
        api.trafficSim?.release?.(room, sceneId, e.id, 'roubo');
        // o motorista desce do lado oposto ao de quem roubou
        const c = Math.cos(e.rotation?.[1] || 0), s = Math.sin(e.rotation?.[1] || 0);
        const lx = -(Math.sign(dx * c - dz * s) || 1) * 1.9;
        applyEntityChanges(SYS, room, sceneId, d, { vehicleId: null, seat: null, board: null, pose: null, position: [e.position[0] + lx * c, e.position[1], e.position[2] - lx * s] });
        api.npcReact?.(room, sceneId, d.id, { k: 'roubado', by: t.id, from: tp });
        return { changes: { 'vehicle.driverCid': null }, result: 'hijacked' };
      }
      case 'claim': {
        const d = driverOf(scene, e.id);
        if (!d || !(gm || ownsEntity(client, room, d))) return { changes: null, result: 'nodriver' };
        // V9 (F7): AV descendo sem piloto — só o dono vivo do piloto reassume (o mestre não, se o piloto é de um jogador)
        if (api.airDrop?.isFalling(room, sceneId, e.id) && !api.airDrop.mayClaim(client, room, scene, e)) return { changes: null, result: 'nodriver' };
        return { changes: { 'vehicle.driverCid': client.cid }, result: 'claimed' };
      }
      case 'inspect': {
        // V7 (X2): abrir o motor (capô sobe). Dono do token que está perto (ou mestre); veículo destruído não abre.
        if (value?.tokenId) tok(value.tokenId);
        else if (!gm && !controls(client, room, scene, e)) throw new Error('Só o dono do veículo (ou quem está nele) inspeciona o motor');
        if (wrecked(e)) throw new Error('O veículo está destruído: o motor não abre');
        if (!hasEngine(e)) return { changes: null, result: 'noengine' };
        return { changes: V.hood ? null : { 'vehicle.hood': true }, result: 'inspect' };
      }
      case 'door': case 'hood': case 'trunk': {
        const inside = controls(client, room, scene, e);
        if (V.locked && !gm && !inside && !hasKey(client, room, sceneId, scene, e.id)) return { changes: null, result: 'locked' };
        if (action === 'door') { const i = Math.floor(Number(value?.i ?? value) || 0); return { changes: { ['vehicle.open.' + i]: !(V.open?.[i]) }, result: 'door' }; }
        const ch = { ['vehicle.' + action]: !V[action] };
        if (action === 'trunk') { const inv = trunkInit(e, value); if (inv) ch.inventory = inv; }
        return { changes: ch, result: action };
      }
      case 'trava': {
        // trancar/destrancar: de dentro, mestre, ou com a chave no bolso (chave de presença)
        if (!controls(client, room, scene, e) && !hasKey(client, room, sceneId, scene, e.id, value?.tokenId)) throw new Error('Você precisa estar no veículo ou ter a chave dele');
        return { changes: { 'vehicle.locked': !V.locked }, result: 'trava' };
      }
      case 'engine': {
        if (!controls(client, room, scene, e)) throw new Error('Só quem está no veículo pode fazer isso');
        if (!hasEngine(e)) return { changes: null, result: 'noengine' };
        const on = !(V.engine ?? !!driverOf(scene, e.id));
        if (on && wrecked(e)) return { changes: null, result: 'wreck' };
        if (on && !canStart(gm, room, sceneId, scene, e, driverOf(scene, e.id))) return { changes: null, result: 'nokey' };
        if (on && V.fuel === 0) return { changes: null, result: 'nofuel' };
        return { changes: { 'vehicle.engine': on }, result: on ? 'started' : 'stopped' };
      }
      case 'lights': case 'signal': case 'sails': case 'siren': {
        if (!controls(client, room, scene, e)) throw new Error('Só quem está no veículo pode fazer isso');
        if (action === 'signal') { const s = ['L', 'R', 'H'].includes(value) ? value : null; return { changes: { 'vehicle.signal': V.signal === s ? null : s }, result: 'signal' }; }
        if (action === 'sails') return { changes: { 'vehicle.sails': clamp(Number(value) || 0, 0, 1) }, result: 'sails' };
        if (action === 'siren') { const mode = ['wail', 'yelp', 'hilo'].includes(value) ? value : (value === null ? null : (V.siren ? null : 'wail')); return { changes: { 'vehicle.siren': !!mode, 'vehicle.sirenMode': mode }, result: 'siren' }; }
        return { changes: { 'vehicle.lights': !V.lights }, result: 'lights' };
      }
      case 'horn':
        if (!controls(client, room, scene, e)) throw new Error('Só quem está no veículo pode buzinar');
        return { changes: null, result: 'horn' };
      case 'hornset': {
        if (!gm && !controls(client, room, scene, e) && !(e.ownerIds || []).includes(client.user.id)) throw new Error('Só quem está no veículo (ou o mestre) escolhe a buzina');
        const url = typeof value?.url === 'string' ? value.url.slice(0, 400) : null;
        if (url && !/^(\/|https?:\/\/)/.test(url)) throw new Error('Áudio inválido');
        if (url) return { changes: { 'vehicle.hornUrl': url, 'vehicle.horn': null }, result: 'hornset' };
        const id = HORN_IDS.has(value?.horn) ? value.horn : null;
        return { changes: { 'vehicle.horn': id, 'vehicle.hornUrl': null }, result: 'hornset' };
      }
      case 'tip': {
        if (!isDriverClient(client, room, scene, e)) throw new Error('Só o motorista (ou o mestre) basculha a caçamba');
        const on = !V.tip;
        if (on) setTimeout(() => dumpCargo(room, sceneId, e.id), 2600);
        return { changes: { 'vehicle.tip': on }, result: 'tip' };
      }
      case 'key.take': {
        if (!keyed(e)) return { changes: null, result: 'nokeyneeded' };
        const t = tok(value?.tokenId);
        if (t.vehicleId !== e.id && !gm) throw new Error('Entre no veículo para tirar a chave');
        if (V.keyIn === false) return { changes: null, result: 'nokey' };
        invAdd(client, room, sceneId, t, keyItem(e));
        return { changes: { 'vehicle.keyIn': false, ...(V.engine ? { 'vehicle.engine': false } : {}) }, result: 'took' };
      }
      case 'key.insert': {
        const t = tok(value?.tokenId);
        if (t.vehicleId !== e.id && !gm) throw new Error('Entre no veículo para pôr a chave');
        const it = invRemove(client, room, sceneId, t, keyFor(e.id));
        if (!it) return { changes: null, result: 'nokey' };
        return { changes: { 'vehicle.keyIn': true }, result: 'inserted' };
      }
      case 'key.give': {
        if (!gm) throw new Error('Apenas o mestre pode fazer isso');
        const t = scene.entities[value?.tokenId];
        if (!t || t.kind !== 'token') throw new Error('Token não encontrado');
        invAdd(client, room, sceneId, t, keyItem(e));
        return { changes: value?.copy ? null : { 'vehicle.keyIn': false, 'vehicle.keyOwner': t.id }, result: 'given' };
      }
      case 'key.ignition': {
        if (!gm) throw new Error('Apenas o mestre pode fazer isso');
        return { changes: { 'vehicle.keyIn': !!value?.on }, result: 'ignition' };
      }
      case 'glass': {
        const i = Math.floor(Number(value?.i));
        if (!(i >= 0 && i < 40)) return { changes: null, result: 'glass' };
        const lv = clamp(Math.floor(Number(value?.level) || 1), 1, 2);
        if ((V.glass?.[i] || 0) >= lv) return { changes: null, result: 'glass' };
        return { changes: { ['vehicle.glass.' + i]: lv }, result: 'glass' };
      }
      case 'damage': {
        const amount = Math.max(0, Number(typeof value === 'object' ? value?.amount : value) || 0);
        if (!amount || V.wreck || V.doom || e.wreck?.s === 'exploded') return { changes: null, result: 'damage' };
        const it = e.interact || {};
        const max = it.maxHp || 100;
        const hp = Math.max(0, (it.hp ?? max) - amount);
        const ch = { 'interact.hp': Math.round(hp * 10) / 10 };
        if (typeof value === 'object' && finite(value.at) && amount >= 3) ch['vehicle.dents'] = [...(V.dents || []), [...value.at.map(n => Math.round(n * 100) / 100), Math.min(12, amount)]].slice(-10);
        if (hp <= 0 && !isMount(e) && api.destruction?.fuseOf) {
          // V8 (2.3c): PV 0 não destrói na hora: o veículo entra em "prestes a explodir" (queimando, com o pavio do explosivo
          // do mestre — padrão 7 s). Ninguém é ejetado: quem sair se desvincula na hora (case 'exit'); quem ainda estiver
          // dentro na detonação é ejetado deitado (server/mods/destruction.js → detonate).
          ch['vehicle.doom'] = { t0: Date.now(), fuse: api.destruction.fuseOf(e) }; ch['vehicle.lights'] = false; ch['vehicle.siren'] = false; ch['vehicle.engine'] = false;
          return { changes: ch, result: 'doom' };
        }
        if (hp <= 0) {
          ch['vehicle.wreck'] = true; ch['vehicle.wreckAt'] = Date.now(); ch['vehicle.lights'] = false; ch['vehicle.driverCid'] = null; ch['vehicle.siren'] = false; ch['vehicle.engine'] = false;
          ridersOf(scene, e.id).forEach((t, i) => {
            const a = (e.rotation?.[1] || 0) + (i % 2 ? -1 : 1) * Math.PI / 2;
            applyEntityChanges(client, room, sceneId, t, { vehicleId: null, seat: null, board: null, pose: e.primitive?.startsWith('mount:') ? null : 'lie', position: [e.position[0] + Math.sin(a) * (2 + i * 0.4), e.position[1], e.position[2] + Math.cos(a) * (2 + i * 0.4)] });
          });
        }
        return { changes: ch, result: hp <= 0 ? 'wrecked' : 'damage' };
      }
      case 'repair':
        if (!gm) throw new Error('Apenas o mestre pode fazer isso');
        return { changes: { 'interact.hp': e.interact?.maxHp || 100, 'vehicle.dents': [], 'vehicle.glass': {}, 'vehicle.tip': false, 'vehicle.wreck': false, 'vehicle.wreckAt': null, 'vehicle.doom': null, wreck: null, burn: null, collider: e.wreck?.c || 'box' }, result: 'repaired' };
      case 'fuel': {
        if (!gm) throw new Error('Apenas o mestre pode fazer isso');
        const cap = fuelCap(e) || Number(value?.cap) || 60;
        const ch = { 'vehicle.fuel': clamp(Number(value?.liters ?? cap), 0, cap) };
        if (!V.fuelCap) ch['vehicle.fuelCap'] = cap;
        return { changes: ch, result: 'fuel' };
      }
      case 'refuel': {
        const pumps = near(scene, e.position, 'fuel-pump', 9);
        if (!pumps.length && !gm) return { changes: null, result: 'nopump' };
        const cap = fuelCap(e) || 60;
        return { changes: { 'vehicle.fuel': cap }, result: 'refuel' };
      }
      default:
        if (!gm) throw new Error('Nada acontece.');
        return { changes: null, result: action };
    }
  };

  /** Caçamba basculada: a carga cai num saco/monte atrás do caminhão. */
  function dumpCargo(room, sceneId, vid) {
    const scene = room.state.scenes[sceneId];
    const e = scene?.entities[vid];
    if (!e || !e.vehicle?.tip) return;
    const items = invItems(room, sceneId, e).filter(Boolean);
    if (!items.length) return;
    const yaw = e.rotation?.[1] || 0, back = 5.2;
    const pos = [e.position[0] - Math.sin(yaw) * back, e.position[1], e.position[2] - Math.cos(yaw) * back];
    try {
      invCommit(SYS, room, sceneId, e, []);
      const p = api.createEntity('prop', { name: '📦 Carga despejada', primitive: 'pack:sack', position: pos, rotation: [0, Math.random() * 6.28, 0], scale: [0.9, 0.7, 0.9], collider: 'none', inventory: { slots: Math.max(8, items.length), items, dropped: true } });
      p.id = newId('e');
      scene.entities[p.id] = p;
      scheduleSave(room);
      broadcast(room, null, c => ((isGM(c) || sceneId === room.state.activeSceneId) && canSeeEntity(c, p) ? { t: 'entity.created', sceneId, entity: p, by: null } : null));
    } catch (err) { console.warn('[veículos] despejar carga', err); }
  }

  // V9 (3.2c): token criado (Ctrl+D, colar, Ctrl+Z) já preso a um veículo que não existe, em chamas, destruído ou com o banco
  // ocupado nasce solto. O carro pode vir no MESMO lote (antes ou depois do motorista)
  const origCreate = handlers['entity.create'];
  if (origCreate) handlers['entity.create'] = (client, room, msg) => {
    const list = msg?.entities || (msg?.entity ? [msg.entity] : []);
    const scene = room.state.scenes[msg?.sceneId];
    if (!scene || !list.some(x => x?.kind === 'token' && x.vehicleId)) return origCreate(client, room, msg);
    const batch = new Map(list.filter(x => x?.id).map(x => [x.id, x]));
    const taken = new Set(Object.values(scene.entities).filter(t => t.kind === 'token' && t.vehicleId).map(t => `${t.vehicleId}|${t.seat ?? 0}`));
    const entities = list.map(raw => {
      if (raw?.kind !== 'token' || !raw.vehicleId) return raw;
      const v = scene.entities[raw.vehicleId] || batch.get(raw.vehicleId);
      const key = `${raw.vehicleId}|${raw.seat ?? 0}`;
      if (v?.kind === 'prop' && !v.vehicle?.doom && !wrecked(v) && !taken.has(key)) { taken.add(key); return raw; }
      return { ...raw, vehicleId: null, seat: null, board: null, pose: raw.pose === 'dead' ? 'dead' : null };
    });
    return origCreate(client, room, { ...msg, entities, entity: undefined });
  };

  // veículo criado sem o bloco `interact` do catálogo (script, cópia antiga, importação): mesmo tratamento
  const NOT_VEHICLE = new Set(['veh:gas-station', 'veh:fuel-pump', 'veh:jerrycan', 'veh:ramp']);
  const prevProp = interactHooks['kind:prop'];
  interactHooks['kind:prop'] = (e, action, value, gm, ctx) => {
    if ((!e.interact?.type || e.interact.type === 'none') && /^(veh|mount):/.test(e.primitive || '') && !NOT_VEHICLE.has(e.primitive)) {
      const r = interactHooks.vehicle(e, action, value, gm, ctx);
      if (r) return r;
    }
    return prevProp ? prevProp(e, action, value, gm, ctx) : null;
  };

  // ---------------------------------------------------------------- galão: no inventário do token (pacote I) ou na ficha (V3)
  const canItem = (fuel, cap = 20) => ({ kind: 'jerrycan', name: 'Galão de gasolina', icon: '⛽', qty: 1, weight: 1.5 + fuel * 0.75, data: { fuel: Math.round(fuel * 10) / 10, capacity: cap } });
  const myTok = (client, room, scene, id) => { const t = scene.entities[id]; if (!t || t.kind !== 'token') return null; if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Esse token não é seu'); return t; };
  const setCan = (client, room, sceneId, t, itemId, fuel) => {
    const items = invItems(room, sceneId, t).map(x => (x.id === itemId ? { ...x, data: { ...(x.data || {}), fuel: Math.round(fuel * 10) / 10 }, weight: 1.5 + fuel * 0.75 } : x));
    invCommit(client, room, sceneId, t, items);
  };

  interactHooks['fuel-pump'] = (e, action, value, gm, ctx) => {
    const { client, room, sceneId } = ctx;
    const scene = room.state.scenes[sceneId];
    if (action === 'toggle') {
      let best = null, bd = (e.interact?.range || 9) ** 2;
      for (const v of Object.values(scene.entities)) if (isVehicle(v) && v.vehicle?.fuelCap && dist2(v.position, e.position) < bd) { bd = dist2(v.position, e.position); best = v; }
      if (!best) return { changes: null, result: 'novehicle' };
      refuelVehicle(ctx, best, null);
      return { changes: null, result: 'refuel' };
    }
    if (action === 'refuel') {
      const v = scene.entities[value?.vehicleId];
      if (!isVehicle(v)) throw new Error('Nenhum veículo para abastecer');
      if (!gm && dist2(v.position, e.position) > (e.interact?.range || 9) ** 2) return { changes: null, result: 'far' };
      const add = refuelVehicle(ctx, v, null);
      return { changes: null, result: 'refuel', value: add };
    }
    if (action === 'fill' || action === 'buy') {
      const t = value?.tokenId ? myTok(client, room, scene, value.tokenId) : null;
      if (t) {
        const cans = invItems(room, sceneId, t).filter(x => x?.kind === 'jerrycan');
        const can = cans.find(x => (x.data?.fuel ?? 0) < (x.data?.capacity ?? 20));
        if (action === 'buy' || !cans.length) {
          if (action !== 'buy') throw new Error('Você não tem um galão (compre um na bomba)');
          invAdd(client, room, sceneId, t, canItem(20));
          return { changes: null, result: 'bought' };
        }
        if (can) setCan(client, room, sceneId, t, can.id, can.data?.capacity ?? 20);
        return { changes: null, result: 'filled' };
      }
      const actor = myActor(client, room, value?.actorId);
      let res = 'filled';
      actorChange(room, actor, arr => {
        let can = arr.find(x => x && x.vttItem === 'jerrycan' && (x.fuel ?? 0) < (x.capacity ?? 20));
        if (action === 'buy' || !can) {
          if (action !== 'buy' && !arr.some(x => x?.vttItem === 'jerrycan')) throw new Error('Você não tem um galão (compre um na bomba)');
          if (!can) { can = { id: newId('i'), ...CAN, qtd: 1, fuel: 0, desc: 'Galão de 20 L. Use perto de um veículo para abastecer.' }; arr.push(can); res = 'bought'; }
        }
        can.fuel = can.capacity ?? 20;
        can.name = `${CAN.name} (${can.fuel} L)`;
      });
      return { changes: null, result: res };
    }
    if (!gm) throw new Error('Use a bomba perto de um veículo.');
    return { changes: null, result: action };
  };

  // ---------------------------------------------------------------- galão (objeto na cena)
  interactHooks.jerrycan = (e, action, value, gm, ctx) => {
    const { client, room, sceneId } = ctx;
    const scene = room.state.scenes[sceneId];
    const it = e.interact || {};
    if (action === 'toggle' || action === 'take') {
      const t = value?.tokenId ? myTok(client, room, scene, value.tokenId) : Object.values(scene.entities).find(x => x.kind === 'token' && ownsEntity(client, room, x) && dist2(x.position, e.position) < 9);
      if (t) invAdd(client, room, sceneId, t, canItem(it.fuel ?? 0, it.capacity ?? 20));
      else {
        const aid = value?.actorId || Object.values(room.state.actors).find(a => (a.ownerIds || []).includes(client.user.id))?.id;
        const actor = myActor(client, room, aid);
        actorChange(room, actor, arr => arr.push({ id: newId('i'), ...CAN, qtd: 1, fuel: it.fuel ?? 0, capacity: it.capacity ?? 20, name: `${CAN.name} (${Math.round(it.fuel ?? 0)} L)` }));
      }
      deleteEntity(room, sceneId, e);
      return { changes: null, result: 'taken' };
    }
    if (action === 'pour') {
      const v = scene.entities[value?.vehicleId];
      if (!isVehicle(v)) throw new Error('Nenhum veículo perto');
      if (!gm && dist2(v.position, e.position) > 36) return { changes: null, result: 'far' };
      const add = refuelVehicle(ctx, v, it.fuel ?? 0);
      return { changes: { 'interact.fuel': Math.max(0, (it.fuel ?? 0) - add) }, result: 'poured' };
    }
    if (action === 'fill') {
      if (!near(scene, e.position, 'fuel-pump', 9).length && !gm) return { changes: null, result: 'nopump' };
      return { changes: { 'interact.fuel': it.capacity ?? 20 }, result: 'filled' };
    }
    if (!gm) throw new Error('Pegue o galão ou despeje num veículo.');
    return { changes: null, result: action };
  };

  // ---------------------------------------------------------------- galão no inventário: despejar / largar
  handlers['veh.can'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const scene = room.state.scenes[sid];
    if (!scene) throw new Error('Cena não encontrada');
    const ctx = { client, room, sceneId: sid };
    if (msg.tokenId && scene.entities[msg.tokenId]) {
      const t = myTok(client, room, scene, msg.tokenId);
      const can = invItems(room, sid, t).find(x => x?.kind === 'jerrycan' && (!msg.itemId || x.id === msg.itemId));
      if (!can) throw new Error('Você não tem um galão');
      if (msg.action === 'pour') {
        const v = scene.entities[msg.vehicleId];
        if (!isVehicle(v)) throw new Error('Nenhum veículo perto');
        if (!isGM(client) && dist2(v.position, t.position) > 64) throw new Error('Chegue mais perto do veículo');
        if (!((can.data?.fuel ?? 0) > 0)) throw new Error('O galão está vazio');
        const add = refuelVehicle(ctx, v, can.data.fuel);
        setCan(client, room, sid, t, can.id, (can.data.fuel ?? 0) - add);
        return { added: add };
      }
      throw new Error('Ação inválida');
    }
    const actor = myActor(client, room, msg.actorId);
    let out = null;
    if (msg.action === 'pour') {
      const v = scene.entities[msg.vehicleId];
      if (!isVehicle(v)) throw new Error('Nenhum veículo perto');
      actorChange(room, actor, arr => {
        const can = arr.find(x => x?.vttItem === 'jerrycan' && (x.fuel ?? 0) > 0 && (!msg.itemId || x.id === msg.itemId));
        if (!can) throw new Error('O galão está vazio');
        const add = refuelVehicle(ctx, v, can.fuel);
        can.fuel = Math.round(((can.fuel ?? 0) - add) * 10) / 10;
        can.name = `${CAN.name} (${can.fuel} L)`;
        out = { added: add };
      });
      return out;
    }
    if (msg.action === 'drop') {
      if (!finite(msg.position)) throw new Error('Posição inválida');
      let fuel = 0, cap = 20;
      actorChange(room, actor, arr => {
        const i = arr.findIndex(x => x?.vttItem === 'jerrycan' && (!msg.itemId || x.id === msg.itemId));
        if (i < 0) throw new Error('Você não tem um galão');
        fuel = arr[i].fuel ?? 0; cap = arr[i].capacity ?? 20;
        if ((arr[i].qtd ?? 1) > 1) arr[i].qtd -= 1; else arr.splice(i, 1);
      });
      const e = api.createEntity('prop', { name: 'Galão de gasolina', primitive: 'veh:jerrycan', position: msg.position, rotation: [0, Math.random() * 6, 0], collider: 'none', interact: { type: 'jerrycan', state: 'closed', fuel, capacity: cap } });
      e.id = newId('e');
      scene.entities[e.id] = e;
      scheduleSave(room);
      broadcast(room, null, c => ((isGM(c) || sid === room.state.activeSceneId) && canSeeEntity(c, e) ? { t: 'entity.created', sceneId: sid, entity: e, by: client.user.id } : null));
      return { id: e.id };
    }
    throw new Error('Ação inválida');
  };

  // ---------------------------------------------------------------- V7 (X2): peças do motor (estado, ajustes do mestre)
  /** Lista de peças do veículo: a salva ou o padrão do tipo (copiado: quem muda grava em e.vehicle.parts). */
  const partsFor = e => {
    if (Array.isArray(e.vehicle?.parts)) return e.vehicle.parts;
    const d = defaultParts(e.primitive, e.params || {});
    return d ? JSON.parse(JSON.stringify(d)) : null;
  };
  // mestre troca/ajusta uma peça: { sceneId, id, partId, state?, level?, brand? }
  handlers['veh.part.set'] = (client, room, msg) => {
    const scene = room.state.scenes[msg.sceneId];
    const e = scene?.entities[msg.id];
    if (!isGM(client)) throw new Error('Só o mestre mexe nas peças do veículo');
    if (!isVehicle(e)) throw new Error('Veículo não encontrado');
    const cur = partsFor(e);
    if (!cur) throw new Error('Este veículo não tem motor');
    const p = cur.find(x => x.id === msg.partId);
    if (!p) throw new Error('Peça não encontrada');
    const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : null);
    const st = num(msg.state, 0, 100); if (st !== null) p.state = st;
    const lv = num(msg.level, 0, 100); if (lv !== null && typeof p.level === 'number') p.level = lv;
    if (typeof msg.brand === 'string') p.brand = msg.brand.slice(0, 40);
    p.since = Date.now();
    e.vehicle ||= {};
    e.vehicle.parts = cur;
    scheduleSave(room);
    sendEntityUpdate(room, msg.sceneId, e, e, { 'vehicle.parts': cur }, { by: client.user.id });
  };
  // ações nas peças { sceneId, vehicleId, partId, action }: 'inspect' é de quem pode abrir o motor (dono perto ou mestre);
  // as de manutenção só o mestre aplica aqui. O minigame de mecânica (pacote X3) entra por cima desta mesma mensagem.
  const PART_ACTIONS = new Set(['inspect', 'replace', 'tighten', 'clean', 'refill', 'repair']);
  handlers['veh.part.action'] = (client, room, msg) => {
    const sid = msg.sceneId || room.state.activeSceneId;
    const scene = room.state.scenes[sid];
    const e = scene?.entities[msg.vehicleId];
    if (!PART_ACTIONS.has(msg.action)) throw new Error('Ação inválida');
    if (!isVehicle(e)) throw new Error('Veículo não encontrado');
    const cur = partsFor(e);
    if (!cur) throw new Error('Este veículo não tem motor');
    const p = cur.find(x => x.id === msg.partId);
    if (!p) throw new Error('Peça não encontrada');
    if (msg.action === 'inspect') {
      const near = Object.values(scene.entities).some(t => t.kind === 'token' && ownsEntity(client, room, t) && dist2(t.position, e.position) <= 625);
      if (!isGM(client) && !near) throw new Error('Chegue perto do veículo e use um token seu');
      return { partId: p.id, kind: p.kind, state: p.state, level: p.level ?? null, brand: p.brand ?? null };
    }
    if (!isGM(client)) throw new Error('A manutenção é feita pelo minigame (🎮) ou pela perícia (🎲) na visão do motor; só o mestre aplica direto');
    const clampS = v => clamp(v, 0, 100);
    if (msg.action === 'replace') { p.state = 100; p.since = Date.now(); if (typeof msg.brand === 'string') p.brand = msg.brand.slice(0, 40); }
    else if (msg.action === 'tighten') p.state = clampS(p.state + 5);
    else if (msg.action === 'clean') p.state = clampS(p.state + 10);
    else if (msg.action === 'repair') p.state = Math.max(p.state, 70);
    else if (msg.action === 'refill') { if (typeof p.level !== 'number') throw new Error('Esta peça não tem nível'); p.level = 100; }
    e.vehicle ||= {};
    e.vehicle.parts = cur;
    scheduleSave(room);
    sendEntityUpdate(room, sid, e, e, { 'vehicle.parts': cur }, { by: client.user.id });
    return { partId: p.id, state: p.state, level: p.level ?? null };
  };

  // mestre ajusta o efeito das peças: { sceneId, id, cfg: { strength, heat, start, consume } } (0 a 2; 1 = padrão)
  handlers['veh.part.cfg'] = (client, room, msg) => {
    const scene = room.state.scenes[msg.sceneId];
    const e = scene?.entities[msg.id];
    if (!isGM(client)) throw new Error('Só o mestre ajusta as peças do veículo');
    if (!isVehicle(e)) throw new Error('Veículo não encontrado');
    const next = { ...(e.vehicle?.partsCfg || {}) };
    for (const k of ['strength', 'heat', 'start', 'consume']) if (typeof msg.cfg?.[k] === 'number' && Number.isFinite(msg.cfg[k])) next[k] = clamp(msg.cfg[k], 0, 2);
    e.vehicle ||= {};
    e.vehicle.partsCfg = next;
    scheduleSave(room);
    sendEntityUpdate(room, msg.sceneId, e, e, { 'vehicle.partsCfg': next }, { by: client.user.id });
  };

  // ---------------------------------------------------------------- "Usar" no inventário (pacote I)
  const hooks = (api.itemHooks ||= {});
  const prevKey = hooks.key, prevCan = hooks.jerrycan;
  // chave de veículo: tranca/destranca de longe (até 25 m)
  hooks.key = ctx => {
    const vid = ctx.item?.data?.vehicleId;
    const scene = ctx.room.state.scenes[ctx.sceneId];
    const v = vid && scene?.entities[vid];
    if (!v || !isVehicle(v)) return prevKey ? prevKey(ctx) : { ok: false, message: 'O veículo desta chave não está nesta cena' };
    const t = ctx.token;
    if (t && !ctx.gm && dist2(t.position, v.position) > 625) return { ok: false, message: 'Longe demais do veículo (até 25 m)' };
    applyEntityChanges(ctx.client, ctx.room, ctx.sceneId, v, { 'vehicle.locked': !v.vehicle?.locked });
    return { ok: true, message: v.vehicle?.locked ? '🔒 Trancado' : '🔓 Destrancado' };
  };
  // galão: despeja no veículo mais próximo (até 6 m)
  hooks.jerrycan = ctx => {
    const scene = ctx.room.state.scenes[ctx.sceneId];
    const t = ctx.token;
    if (!t) return prevCan ? prevCan(ctx) : { ok: false, message: 'Escolha o token que vai usar o galão' };
    let best = null, bd = 64;
    for (const v of Object.values(scene.entities)) if (isVehicle(v) && v.vehicle?.fuelCap && dist2(v.position, t.position) < bd) { bd = dist2(v.position, t.position); best = v; }
    if (!best) return { ok: false, message: 'Nenhum veículo perto (até 8 m)' };
    const fuel = ctx.item.data?.fuel ?? 0;
    if (fuel <= 0) return { ok: false, message: 'O galão está vazio' };
    const add = refuelVehicle({ client: ctx.client, room: ctx.room, sceneId: ctx.sceneId }, best, fuel);
    ctx.updateItem({ fuel: Math.round((fuel - add) * 10) / 10 });
    return { ok: true, message: `⛽ ${Math.round(add * 10) / 10} L no tanque` };
  };
}
