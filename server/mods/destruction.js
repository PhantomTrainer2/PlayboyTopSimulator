// Pacote E — Destruição e sangue (servidor).
//  - Portas e janelas com PV (interactHooks 'kind:door' / 'kind:window'), objetos com PV por material
//    ('kind:prop'): quebram, pegam fogo, queimam e explodem (explosão em cadeia).
//  - Fogo autoritativo: um relógio de 1 s espalha o fogo entre inflamáveis, queima paredes de madeira,
//    fere tokens próximos e detona explosivos (pavio).
//  - Desabamento: quando a maior parte das paredes de um andar de uma construção (groupId) cai, tudo
//    acima desaba em sequência; vira uma entidade 'rubble' (entulho) que guarda a construção original
//    (room.state.destruction.ruins, só no servidor) para o mestre reconstruir.
//  - Sangue: camada persistente por cena (entidade 'decals', anel de DECAL_MAX decalques) + ferimentos
//    nos tokens (token.wounds). Dano em tokens vai para o anfitrião de automação ('destr.hurt'), que usa
//    app.applyDamage (ficha); sem mestre online, o servidor desconta direto o PV.
import { allLiveRooms, BUILTIN_SYSTEMS } from '../rooms.js';
import { registerEntityKind } from '../../public/js/shared/entities.js';
import * as R from '../../public/js/destruction/rules.js';
import { isPipe, isHydrant, isLoose } from '../../public/js/firewater/model.js'; // V9 (3.2d): só funções puras

const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' } }; // "cliente" das mudanças feitas pelo servidor
const DEFAULT_CFG = {
  blood: { on: true, dry: true, dryMin: 6, vanish: false, vanishMin: 40, amount: 1 },
  fire: { spread: true, speed: 1, hurt: true },
  collapse: { on: true, threshold: 0.5 },
  paint: { players: false },
  gore: { level: 1 },
};
const MAT_COLORS = {
  brick: '#8a4b3a', stone: '#8b8680', wood: '#6b4a2b', planks: '#7a5634', parquet: '#7a5634', plaster: '#cfc6b8',
  concrete: '#9a9a96', metal: '#7d838a', 'rusty-metal': '#7a5a46', tiles: '#bdb6aa', wallpaper: '#cdbfa8', marble: '#d8d4cc',
  rock: '#77736d', thatch: '#b39a5a', 'roof-tiles': '#8a3f2c', carpet: '#6d4a44',
};
const r2 = n => Math.round(n * 100) / 100;
const r3 = n => Math.round(n * 1000) / 1000;
// V9 (3.2b): veículo só pega fogo em estado crítico (mesma fração do modelo, vehicles/manager.js), nunca espalha e não detona em cadeia
const VEH_CRIT = 0.15;
const NOT_VEH = /^veh:(gas-station|fuel-pump|jerrycan|ramp)$/; // o perfil de explosivo '^veh:' também casa com o posto e a rampa
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

export function register(api) {
  // tipos de entidade novos (o cliente registra os mesmos)
  registerEntityKind('decals', () => ({ name: 'Sangue e marcas', list: [], n: 0, cfg: {} }), 'Sangue e marcas');
  registerEntityKind('rubble', () => ({ name: 'Entulho', footprint: null, y: 0, height: 1, seed: 1, palette: ['#8b8178'], groupId: null, count: 200 }), 'Entulho');
  registerEntityKind('paint', () => ({ name: 'Pintura (spray)', dots: [], n: 0 }), 'Pintura (spray)');

  const collapseTimers = new Map();
  const collapsing = new Set();

  // ------------------------------------------------------------ utilidades
  const sceneOf = (room, sid) => room.state.scenes[sid] || null;
  const apply = (room, sid, e, changes) => { if (changes && Object.keys(changes).length) api.applyEntityChanges(SYS, room, sid, e, changes); };
  const fx = (room, sid, f) => api.broadcast(room, { t: 'fx', sceneId: sid, fx: f, by: 'sistema' });
  const ruinsOf = room => ((room.state.destruction ||= {}).ruins ||= {});
  const dmgArgs = (value, ctx) => {
    if (value && typeof value === 'object') return { amount: Math.max(0, Number(value.amount) || 1), type: value.type || ctx?.damageType || 'impacto' };
    return { amount: Math.max(0, Number(value) || 1), type: ctx?.damageType || 'impacto' };
  };
  function merge(a, b) {
    const out = clone(a);
    for (const [k, v] of Object.entries(b || {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(out[k] || {}), ...v } : v;
    return out;
  }
  function layerOf(room, sid, create = true) {
    const sc = sceneOf(room, sid);
    if (!sc) return null;
    let L = Object.values(sc.entities).find(e => e.kind === 'decals');
    if (!L && create) {
      api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: [{ kind: 'decals', name: 'Sangue e marcas', position: [0, 0, 0], list: [], n: 0, cfg: {} }] });
      L = Object.values(sc.entities).find(e => e.kind === 'decals');
    }
    return L;
  }
  const cfgOf = (room, sid) => merge(DEFAULT_CFG, layerOf(room, sid, false)?.cfg);
  const rainy = sc => sc?.weather?.type === 'rain' && (sc.weather.intensity ?? 0.5) > 0.35;

  // ------------------------------------------------------------ decalques
  function cleanDecal(d, now) {
    if (!Array.isArray(d)) return null;
    const [x, y, z, s, rot, type, t0, seed, flags] = d.map(Number);
    if (![x, y, z, s].every(Number.isFinite)) return null;
    return [r2(x), r3(y), r2(z), clamp(r2(s), 0.03, 6), r2(rot || 0), clamp(type | 0, 0, 9), Math.round(clamp(Number.isFinite(t0) ? t0 : now, now - 15000, now + 9000)), Math.abs(seed | 0) % 1000, flags | 0];
  }
  /**
   * V5 (84): luta longa enche a camada — em vez de apagar as manchas mais antigas (anel), funde as de sangue no chão que
   * estão juntas (células de 0,9 m) numa mancha maior com a idade da mais antiga; se ainda faltar espaço, sai a mais velha.
   * Reescreve a lista uma vez (≈ a cada centenas de golpes); o cliente desenha tudo numa InstancedMesh só.
   */
  function compactDecals(room, sid, L, need) {
    const all = (L.list || []).filter(Array.isArray);
    const now = Date.now();
    const keep = [], cells = new Map();
    for (const d of all) {
      const [x, y, z, s, , type, t0, , flags] = d;
      const blood = R.isBloodDecal(type) && !(flags & 1) && now - t0 > 15000;
      if (!blood) { keep.push(d); continue; }
      const k = Math.floor(x / 0.9) + ',' + Math.floor(z / 0.9) + ',' + Math.floor(y / 1.2);
      let c = cells.get(k);
      if (!c) cells.set(k, c = []);
      c.push(d);
    }
    for (const c of cells.values()) {
      if (c.length === 1) { keep.push(c[0]); continue; }
      let A = 0, x = 0, z = 0, y = -1e9, t0 = Infinity, pool = 0;
      for (const d of c) { const a = d[3] * d[3]; A += a; x += d[0] * a; z += d[2] * a; y = Math.max(y, d[1]); t0 = Math.min(t0, d[6]); if (d[5] === R.DECAL.POOL) pool++; }
      const size = clamp(Math.sqrt(A) * 0.92, 0.3, 3.2);
      keep.push([r2(x / A), r3(y), r2(z / A), r2(size), r2(Math.random() * 6.28), pool || size > 1.1 ? R.DECAL.POOL : R.DECAL.SPLAT, t0, Math.floor(Math.random() * 1000), 0]);
    }
    // ainda cheio: as mais antigas saem
    const room0 = Math.floor(R.DECAL_MAX * 0.7) - need;
    if (keep.length > room0) { keep.sort((a, b) => a[6] - b[6]); keep.splice(0, keep.length - Math.max(0, room0)); }
    apply(room, sid, L, { list: keep, n: keep.length });
    return keep.length;
  }
  function addDecals(room, sid, items) {
    const now = Date.now();
    const list = items.map(d => cleanDecal(d, now)).filter(Boolean);
    if (!list.length) return;
    const L = layerOf(room, sid);
    if (!L) return;
    if ((L.n || 0) + list.length > R.DECAL_MAX) compactDecals(room, sid, L, list.length);
    const changes = {};
    let n = L.n || 0;
    for (const d of list) { changes['list.' + (n % R.DECAL_MAX)] = d; n++; }
    changes.n = n;
    apply(room, sid, L, changes);
  }
  const decal = (x, y, z, s, type, t0 = Date.now(), flags = 0, rot = Math.random() * 6.28) => [x, y, z, s, rot, type, t0, Math.floor(Math.random() * 1000), flags];

  function glassDecals(room, sid, w) {
    const out = [];
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const y = (w.bottom || 0) + 0.012;
    for (const side of [1, -1]) {
      for (let i = 0; i < 2; i++) {
        const t = 0.25 + Math.random() * 0.5, off = 0.25 + Math.random() * 0.6;
        out.push(decal(w.a[0] + dx * t + nx * off * side, y, w.a[1] + dz * t + nz * off * side, 0.5 + Math.random() * 0.35, R.DECAL.GLASS));
      }
    }
    addDecals(room, sid, out);
  }

  // ------------------------------------------------------------ dano em tokens
  function hurt(room, sid, list, from = null) {
    list = list.filter(x => x.amount > 0);
    if (!list.length) return;
    const host = [...room.clients].find(c => c.user && c.cid === room.hostCid);
    if (host) { api.send(host, { t: 'destr.hurt', sceneId: sid, list, from }); return; }
    // sem mestre conectado: desconta direto o PV (sem animação de morte)
    const sc = sceneOf(room, sid);
    for (const h of list) {
      const t = sc?.entities[h.id];
      if (!t) continue;
      const a = t.actorId && room.state.actors[t.actorId];
      if (a) {
        const sys = room.state.systems?.[a.systemId] || BUILTIN_SYSTEMS[a.systemId];
        const res = sys?.damageResource || 'pv';
        const cur = Number(a.data?.[res]?.value) || 0;
        const before = clone(a);
        const changes = { [`data.${res}.value`]: Math.max(-9999, cur - h.amount) };
        api.applyChanges(a, changes);
        api.sendActorChange(room, before, a, changes);
      } else if (t.stats?.hp) {
        apply(room, sid, t, { 'stats.hp': { value: t.stats.hp.value - h.amount, max: t.stats.hp.max } });
      }
    }
    api.scheduleSave(room);
  }

  // ------------------------------------------------------------ PV de objetos
  const propMax = (e, p) => { const it = e.interact || {}; return typeof it.maxHp === 'number' && it.maxHp !== 10 ? it.maxHp : p.hp; };
  const propHp = (e, p) => {
    const it = e.interact || {};
    const max = propMax(e, p);
    if (typeof it.hp !== 'number' || (it.hp === 10 && it.maxHp === 10)) return max;
    return Math.min(max, it.hp);
  };

  // ------------------------------------------------------------ ganchos de interação
  function chain(key, fn) {
    const prev = api.interactHooks[key];
    api.interactHooks[key] = (...a) => fn(...a) || (prev ? prev(...a) : null);
  }

  chain('kind:door', (e, action, value, gm, ctx) => {
    if (action === 'damage') {
      if (e.state === 'destroyed') return { changes: null, result: 'destroyed' };
      if (e.indestructible) return { changes: null, result: 'indestructible' };
      const { amount, type } = dmgArgs(value, ctx);
      const max = R.doorMaxHp(e);
      const hp = Math.max(0, (e.hp ?? max) - amount * R.typeMul(R.materialClass(e.material || 'wood'), type));
      const changes = { hp: r2(hp), maxHp: max };
      if (hp <= 0) changes.state = 'destroyed';
      return { changes, result: hp <= 0 ? 'destroyed' : 'damaged' };
    }
    if (!gm) return null;
    if (action === 'destroy') return { changes: { state: 'destroyed', hp: 0, burn: null }, result: 'destroy' };
    if (action === 'repair') return { changes: { state: 'closed', hp: null, burn: null }, result: 'repair' };
    return null;
  });

  // janela: vidro (glassHp) → quebrado; depois a moldura (frameHp) → destruída (vão aberto na parede)
  chain('kind:window', (e, action, value, gm, ctx) => {
    if (action === 'damage' || (action === 'destroy' && gm)) {
      if (e.state === 'destroyed') return { changes: null, result: 'destroyed' };
      if (e.indestructible && action !== 'destroy') return { changes: null, result: 'indestructible' };
      if (action === 'destroy') return { changes: { state: 'destroyed', glassHp: 0, frameHp: 0, open: false, curtains: false }, result: 'destroyed' };
      const { amount, type } = dmgArgs(value, ctx);
      const frameMul = R.typeMul(R.materialClass(e.material || 'wood'), type);
      let left = amount;
      const changes = {};
      if (e.state !== 'broken') {
        const g0 = e.glassHp ?? R.windowMaxHp(e);
        const mul = R.typeMul('glass', type);
        const g = Math.max(0, g0 - left * mul);
        if (g > 0) return { changes: { glassHp: r2(g) }, result: 'cracked' };
        changes.state = 'broken'; changes.glassHp = 0;
        left = Math.max(0, left - g0 / Math.max(0.1, mul)) * 0.6; // o que sobra do golpe vai para a moldura
      }
      if (left > 0) {
        const f = Math.max(0, (e.frameHp ?? R.windowFrameMaxHp(e)) - left * frameMul);
        if (f <= 0) return { changes: { state: 'destroyed', glassHp: 0, frameHp: 0, open: false, curtains: false }, result: 'destroyed' };
        changes.frameHp = r2(f);
      }
      return { changes, result: changes.state === 'broken' ? 'broken' : 'damaged' };
    }
    if (action === 'repair' && gm) return { changes: { state: null, glassHp: null, frameHp: null }, result: 'repair' };
    if (e.state === 'destroyed' && ['toggle', 'open', 'close', 'curtains'].includes(action)) return { changes: null, result: 'destroyed' };
    return null;
  });

  chain('kind:prop', (e, action, value, gm, ctx) => {
    if (action !== 'damage') return null;
    const it = e.interact || {};
    if (it.type === 'destructible') return null; // o núcleo cuida
    if (e.wreck) return { changes: null, result: 'wrecked' };
    if (it.destructible === false || e.indestructible) return { changes: null, result: 'indestructible' };
    const p = R.propProfile(e);
    const { amount, type } = dmgArgs(value, ctx);
    const hp = Math.max(0, propHp(e, p) - amount * R.typeMul(p.cls, type));
    return { changes: { 'interact.hp': r2(hp), 'interact.maxHp': propMax(e, p) }, result: hp <= 0 ? 'broken' : 'damaged' };
  });

  // ------------------------------------------------------------ depois de uma mudança (quebra, fogo, desabamento)
  const snap = e => ({ state: e.state, wreck: !!e.wreck, burn: !!e.burn });

  function afterChange(room, sid, e, before, action, type = 'impacto', value = null) {
    if (!before) return;
    if (e.kind === 'wall') {
      if (e.state === 'destroyed' && before.state !== 'destroyed') {
        if (e.burn) apply(room, sid, e, { burn: null });
        destroyOpenings(room, sid, e);
        scheduleCollapse(room, sid, e.groupId);
      }
    } else if (e.kind === 'window') {
      if ((e.state === 'broken' || e.state === 'destroyed') && before.state !== 'broken' && before.state !== 'destroyed') glassDecals(room, sid, e);
      if (e.state === 'destroyed' && before.state !== 'destroyed') {
        const c = R.centerOf(e);
        addDecals(room, sid, [decal(c[0], (e.bottom || 0) + 0.012, c[2], 0.8, R.DECAL.SPLINTERS)]);
        if (e.burn) apply(room, sid, e, { burn: null });
      }
    } else if (e.kind === 'door') {
      if (e.state === 'destroyed' && before.state !== 'destroyed') {
        const c = R.centerOf(e);
        addDecals(room, sid, [decal(c[0], (e.bottom || 0) + 0.012, c[2], 0.9, R.DECAL.SPLINTERS)]);
        if (e.burn) apply(room, sid, e, { burn: null });
      }
    } else if (e.kind === 'prop' && action === 'damage') afterPropDamage(room, sid, e, type, value);
  }

  // V8 (2.3a): postes, semáforos, placas e cercas que zeram o PV por impacto (veículo, golpe pesado, explosão) TOMBAM:
  // wreck 'toppled' (colisor 'none', fica deitado e persiste) com a direção da queda; o cliente anima a rotação até o chão.
  const TOPPLERS = /^((pack|arch):)?(streetlight|traffic-light|road-sign|lantern-post|fence-chainlink|fence-iron|fence)$/;
  const isToppler = e => TOPPLERS.test(e.primitive || '') && !(/fence$/.test(e.primitive || '') && e.params?.style === 'stone');
  function toppleDir(e, value) {
    let dx, dz;
    const d = value && typeof value === 'object' ? value.dir : null, fr = value && typeof value === 'object' ? value.from : null;
    if (Array.isArray(d) && d.length >= 2 && Number.isFinite(Number(d[0])) && Number.isFinite(Number(d[1]))) { dx = Number(d[0]); dz = Number(d[1]); }
    else if (Array.isArray(fr) && fr.length >= 3 && Number.isFinite(Number(fr[0])) && Number.isFinite(Number(fr[2]))) { dx = e.position[0] - Number(fr[0]); dz = e.position[2] - Number(fr[2]); }
    else { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); }
    let l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if (/(^|:)fence$/.test(e.primitive || '')) { // cerca tomba para um dos lados (± a normal)
      const ry = e.rotation?.[1] || 0, nx = Math.sin(ry), nz = Math.cos(ry), s = dx * nx + dz * nz >= 0 ? 1 : -1;
      dx = nx * s; dz = nz * s;
    }
    return [r3(dx), r3(dz)];
  }

  /** Parede caiu: as portas e janelas do vão dela caem junto (nada fica flutuando). */
  function destroyOpenings(room, sid, w) {
    const sc = sceneOf(room, sid);
    if (!sc) return;
    for (const o of Object.values(sc.entities)) {
      if ((o.kind !== 'window' && o.kind !== 'door') || o.state === 'destroyed' || !R.onWall(o, w)) continue;
      const before = snap(o);
      if (o.kind === 'window') apply(room, sid, o, { state: 'destroyed', glassHp: 0, frameHp: 0, open: false, curtains: false });
      else apply(room, sid, o, { state: 'destroyed', hp: 0, frameGone: true }); // o batente cai junto com a parede
      afterChange(room, sid, o, before, 'destroy');
    }
  }

  function afterPropDamage(room, sid, e, type, value = null) {
    // V5 (35): montaria (animal) não vira entulho nem pega fogo por dano — morre, tomba e sangra (vehicles/manager.js)
    if (/^mount:/.test(e.primitive || '')) return;
    const p = R.propProfile(e);
    const it = e.interact || {};
    const hp = typeof it.hp === 'number' ? it.hp : 1;
    const max = it.maxHp ?? p.hp;
    if (p.explosive) {
      // V8 (2.3c): veículo com PV 0 entra em "prestes a explodir" (vehicle.doom, gravado por server/mods/vehicles.js): pavio exato do explosivo
      if (hp <= 0) return e.vehicle?.doom ? armDoom(room, sid, e) : detonate(room, sid, e);
      // V9 (3.2b): veículo só com PV crítico (sem o ramo 'fogo': chamaria ignite → dano → ignite sem fim)
      if (isVehicle(e, p)) { if (!e.burn && vehCritical(e)) ignite(room, sid, e); return; }
      if (!e.burn && (type === 'fogo' || hp <= max * 0.6)) ignite(room, sid, e);
      return;
    }
    if (type === 'fogo' && p.flam > 0 && !e.burn && !e.wreck) ignite(room, sid, e);
    if (hp <= 0 && it.type !== 'destructible' && !e.wreck) {
      if (type !== 'fogo' && isToppler(e)) wreck(room, sid, e, 'toppled', { dir: toppleDir(e, value) });
      else wreck(room, sid, e, 'broken');
    }
  }

  function wreck(room, sid, e, s, extra = {}) {
    const changes = { wreck: { s, c: e.collider ?? 'box', t: Date.now(), ...extra }, burn: null };
    if (s !== 'burnt') changes.collider = 'none';
    apply(room, sid, e, changes);
    // lâmpada/tocha quebrada: a luz companheira APAGA (não é apagada da cena — mudar o nº de luzes recompila todos os shaders)
    if (s !== 'burnt') for (const c of Object.values(sceneOf(room, sid)?.entities || {})) if (c.companionOf === e.id && (c.kind === 'light' || c.kind === 'emitter') && !c.off) apply(room, sid, c, { off: true, wreckOff: true });
    if (s === 'ash') addDecals(room, sid, [decal(e.position[0], e.position[1] + 0.012, e.position[2], R.propRadius(e) * 1.6, R.DECAL.ASH)]);
    else if (s === 'broken' && ['wood', 'cloth'].includes(R.propProfile(e).cls)) addDecals(room, sid, [decal(e.position[0], e.position[1] + 0.012, e.position[2], R.propRadius(e) * 1.5, R.DECAL.SPLINTERS)]);
  }

  // dano genérico (explosões, fogo, ferramenta do mestre) pelo mesmo caminho das armas
  function damageEntity(room, sid, e, amount, type = 'impacto', from = null) {
    if (!e || amount <= 0) return;
    const before = snap(e);
    let n = amount;
    if (e.kind === 'wall') n = amount * R.typeMul(R.materialClass(e.material), type);
    const r = api.actionChanges(e, 'damage', Math.max(1, Math.round(n)), true, { client: SYS, room, sceneId: sid, damageType: type });
    if (r?.changes) apply(room, sid, e, r.changes);
    afterChange(room, sid, e, before, 'damage', type, from ? { from } : null);
  }

  // ------------------------------------------------------------ V9 (3.2b): veículos
  const isVehicle = (e, p = e?.kind === 'prop' ? R.propProfile(e) : null) => !!p?.explosive?.vehicle && !NOT_VEH.test(e.primitive || '');
  const vehMax = e => e.interact?.maxHp || 100;
  const vehCritical = e => !!e.vehicle?.doom || (e.interact?.hp ?? vehMax(e)) <= vehMax(e) * VEH_CRIT;
  /** Carro de verdade (o pacote dos veículos dá o pavio no PV 0); o resto é carro só de cenário. */
  const hasFuse = e => e.interact?.type === 'vehicle' || /^veh:/.test(e.primitive || '');
  /** V9 (3.2d): cano quebrado (e o hidrante quebrado no lugar) é do pacote da água: não queima, não vira destroço nem some. */
  const keepsLook = e => isPipe(e) || (isHydrant(e) && !isLoose(e) && e.wreck?.s === 'broken');
  const heatAt = new WeakMap(); // entidade do veículo → último aquecimento
  /** Fogo encostado num carro inteiro só o AQUECE (no máximo 1 vez por segundo); no estado crítico ele pega fogo (afterPropDamage). */
  function heatVehicle(room, sid, e) {
    const now = Date.now();
    if (now - (heatAt.get(e) || 0) >= 900) { heatAt.set(e, now); damageEntity(room, sid, e, 6, 'fogo'); }
    return false;
  }

  // ------------------------------------------------------------ fogo
  function burnIndex(room) {
    if (room._destrBurn) return room._destrBurn;
    const idx = (room._destrBurn = new Map());
    for (const [sid, sc] of Object.entries(room.state.scenes)) for (const e of Object.values(sc.entities)) if (e.burn) idx.set(sid + '|' + e.id, { sid, id: e.id });
    return idx;
  }
  function ignite(room, sid, e, { force = false } = {}) {
    if (!e || e.burn || ['ash', 'exploded'].includes(e.wreck?.s)) return false;
    if (e.kind === 'door' && e.state === 'destroyed') return false;
    if (e.kind === 'wall' && e.state === 'destroyed') return false;
    const p = e.kind === 'wall' ? { flam: R.wallFlam(e), burn: 90 } : e.kind === 'door' ? { flam: R.doorFlam(e), burn: 60 } : R.propProfile(e);
    if (!p.flam && !p.explosive && !force) return false;
    if (e.kind === 'prop' && keepsLook(e)) return false; // V9 (3.2d): nem "Incendiar (forçar)"
    if (!force && e.kind === 'prop' && isVehicle(e, p) && !vehCritical(e)) return heatVehicle(room, sid, e); // V9 (3.2b)
    const sc = sceneOf(room, sid);
    const burn = { t0: Date.now(), dur: Math.round((p.burn || 40) * 1000 * (0.8 + Math.random() * 0.4) * (rainy(sc) ? 0.6 : 1)) };
    // V8 (2.3c): veículo só pega o pavio no PV 0 (armDoom); antes disso queima sem explodir de surpresa
    if (p.explosive && !(p.explosive.vehicle && !e.vehicle?.doom)) burn.fuse = Math.round((p.explosive.fuse ?? 3) * 1000 * (p.explosive.gm ? 1 : 0.7 + Math.random() * 0.6));
    apply(room, sid, e, { burn });
    burnIndex(room).set(sid + '|' + e.id, { sid, id: e.id });
    return true;
  }
  function extinguish(room, sid, e) { if (e?.burn) apply(room, sid, e, { burn: null }); }

  function burnOut(room, sid, e) {
    if (e.kind !== 'prop') { apply(room, sid, e, { burn: null }); return; }
    if (e.primitive === 'destr:fire-patch') {
      addDecals(room, sid, [decal(e.position[0], e.position[1] + 0.012, e.position[2], 1.2 + Math.random() * 0.6, R.DECAL.SCORCH)]);
      api.handlers['entity.delete'](SYS, room, { sceneId: sid, ids: [e.id] });
      return;
    }
    const p = R.propProfile(e);
    // V8 (2.3c): veículo que só queimou (sem PV 0 / sem pavio armado) vira carcaça queimada — nunca explode de surpresa
    if (p.explosive && p.explosive.vehicle && !e.vehicle?.doom) return wreck(room, sid, e, 'burnt');
    if (p.explosive) return detonate(room, sid, e);
    wreck(room, sid, e, p.flam >= 1 ? 'ash' : 'burnt');
  }

  function srcInfo(e) {
    if (e.a && e.b) return { wall: true, a: e.a, b: e.b, y: e.bottom || 0, r: 0.3 };
    return { wall: false, x: e.position[0], z: e.position[2], y: e.position[1], r: R.propRadius(e) };
  }
  function distTo(src, t) {
    if (t.a && t.b) return src.wall ? Math.min(R.segDist(src.a[0], src.a[1], t.a, t.b), R.segDist(src.b[0], src.b[1], t.a, t.b), R.segDist(t.a[0], t.a[1], src.a, src.b)) : R.segDist(src.x, src.z, t.a, t.b);
    const p = t.position;
    return src.wall ? R.segDist(p[0], p[2], src.a, src.b) : Math.hypot(p[0] - src.x, p[2] - src.z);
  }

  function tickFire(room, sid, e, cfg, now) {
    const sc = sceneOf(room, sid);
    const src = srcInfo(e);
    const age = now - e.burn.t0;
    const wet = rainy(sc) ? 0.3 : 1;
    // paredes/portas de madeira queimam até cair (dano acumulado e aplicado em lotes: cada mudança de PV
    // refaz a malha da parede em todos os clientes)
    if (e.kind === 'wall' || e.kind === 'door') {
      const acc = (room._fireAcc ||= new Map());
      const k = sid + '|' + e.id;
      const v = (acc.get(k) || 0) + 1.4 * (cfgOf(room, sid).fire.speed ?? 1);
      const max = e.kind === 'wall' ? (e.maxHp ?? 40) : R.doorMaxHp(e);
      const hp = e.hp ?? max;
      const mul = R.typeMul(R.materialClass(e.material || 'wood'), 'fogo');
      if (v >= 6 || hp - v * mul <= 0.5) { acc.delete(k); damageEntity(room, sid, e, v, 'fogo'); }
      else acc.set(k, v);
    }
    if (!e.burn) return;
    // espalha (V9 3.2b: veículo queimando nunca espalha)
    if (cfg.fire.spread && age > 2500 && !(e.kind === 'prop' && isVehicle(e))) {
      const reach = 1.6 + src.r * 0.8;
      for (const t of Object.values(sc.entities)) {
        if (t === e || t.burn || !['prop', 'wall', 'door'].includes(t.kind)) continue;
        const ty = t.a ? (t.bottom || 0) : t.position[1];
        const dy = ty - src.y;
        if (dy < -0.8 || dy > 3.2) continue;
        const d = distTo(src, t) - (t.a ? 0 : R.propRadius(t) * 0.4);
        if (d > reach) continue;
        const flam = t.kind === 'wall' ? R.wallFlam(t) : t.kind === 'door' ? R.doorFlam(t) : R.propProfile(t).flam;
        // V5 (47): o que já queimou (carbonizado) não pega fogo de novo sozinho (o mestre ainda pode incendiar)
        if (!flam || (t.kind === 'prop' && ['ash', 'exploded', 'burnt'].includes(t.wreck?.s))) continue;
        if (Math.random() < 0.28 * (cfg.fire.speed ?? 1) * flam * (1 - 0.7 * Math.max(0, d) / reach) * wet) ignite(room, sid, t);
      }
    }
    // fere quem está perto (a cada 2 s)
    if (cfg.fire.hurt && Math.floor(age / 1000) % 2 === 0) {
      const list = [];
      for (const t of Object.values(sc.entities)) {
        if (t.kind !== 'token' || t.hidden) continue;
        const tp = api.livePos?.(room, sid, t) || t.position; // V9 (3.2c): onde ele está agora
        const dy = tp[1] - src.y;
        if (dy < -1 || dy > 2.2) continue;
        if (distTo(src, { position: tp }) < src.r * 0.7 + 0.55) list.push({ id: t.id, amount: 1 + Math.floor(Math.random() * 3), type: 'fogo' });
      }
      hurt(room, sid, list);
    }
  }

  function tickRoom(room) {
    const idx = burnIndex(room);
    if (!idx.size) return;
    const now = Date.now();
    const cfgs = new Map();
    for (const [key, { sid, id }] of [...idx]) {
      const e = sceneOf(room, sid)?.entities[id];
      if (!e?.burn) { idx.delete(key); continue; }
      if (!cfgs.has(sid)) cfgs.set(sid, cfgOf(room, sid));
      const age = now - e.burn.t0;
      if (e.burn.fuse && age >= e.burn.fuse) { idx.delete(key); detonate(room, sid, e); continue; }
      if (e.kind === 'prop' && age >= e.burn.dur) { idx.delete(key); burnOut(room, sid, e); continue; }
      try { tickFire(room, sid, e, cfgs.get(sid), now); } catch (err) { console.warn('[destruição] fogo', err); }
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (![...room.clients].some(c => c.user)) continue;
      try { tickRoom(room); } catch (err) { console.warn('[destruição] relógio', err); }
    }
  }, 1000);
  timer.unref?.();

  // ------------------------------------------------------------ explosões
  function detonate(room, sid, e) {
    if (!e || e.wreck?.s === 'exploded' || e.wreck?.boom) return;
    if (keepsLook(e)) return; // V9 (3.2d): o cano quebrado não vira destroço nem some ("Detonar")
    const p = R.propProfile(e);
    const ex = p.explosive || { radius: 4, power: 15 };
    // veículo explodido vira carcaça queimada (continua visível), marcado para não explodir de novo
    const isVehicle = String(e.primitive || '').startsWith('veh:') || !!e.vehicle;
    const charge = e.primitive === 'destr:c4-charge';
    if (isVehicle && !charge) {
      // V8 (2.3c): quem ainda está dentro é ejetado deitado, na posição do veículo (a do token pode estar velha), ANTES do dano:
      // o raio vale para as posições deste instante. O veículo vira carcaça (vehicle.wreck) e o pavio some.
      const sc0 = sceneOf(room, sid);
      let i = 0;
      for (const t of Object.values(sc0?.entities || {})) {
        if (t.kind !== 'token' || t.vehicleId !== e.id) continue;
        const a = (e.rotation?.[1] || 0) + (i % 2 ? -1 : 1) * Math.PI / 2;
        apply(room, sid, t, { vehicleId: null, seat: null, board: null, pose: /^mount:/.test(e.primitive || '') ? null : 'lie', position: [r3(e.position[0] + Math.sin(a) * (0.9 + i * 0.3)), e.position[1], r3(e.position[2] + Math.cos(a) * (0.9 + i * 0.3))] });
        i++;
      }
      if (e.vehicle) apply(room, sid, e, { 'vehicle.wreck': true, 'vehicle.wreckAt': Date.now(), 'vehicle.doom': null, 'vehicle.driverCid': null, 'vehicle.engine': false, 'vehicle.lights': false, 'vehicle.siren': false });
    }
    if (!charge) wreck(room, sid, e, isVehicle ? 'burnt' : 'exploded', isVehicle ? { boom: true } : {});
    else apply(room, sid, e, { wreck: { s: 'exploded', t: Date.now() } });
    explode(room, sid, [e.position[0], e.position[1] + (charge ? 0.15 : 0.5), e.position[2]], ex.radius, ex.power, { sourceId: e.id, groundY: e.position[1] });
    if (charge) setTimeout(() => { if (sceneOf(room, sid)?.entities[e.id]) api.handlers['entity.delete'](SYS, room, { sceneId: sid, ids: [e.id] }); }, 200);
  }

  /** V8 (2.3c): pavio (ms) do explosivo do veículo: o do mestre (e.explosive.fuse) ou o padrão do perfil (7 s). Mínimo 0,2 s. */
  function fuseOf(e) {
    const ex = e.explosive && typeof e.explosive === 'object' ? e.explosive : null;
    const sec = Number(ex?.fuse ?? R.propProfile(e).explosive?.fuse ?? 7);
    return Math.max(200, Math.round(clamp(Number.isFinite(sec) ? sec : 7, 0, 120) * 1000));
  }
  /** V8 (2.3c): acende o pavio do veículo (queimando) e avisa todos (fx 'veh.doom' + chat). */
  function armDoom(room, sid, e) {
    const d = e.vehicle?.doom;
    if (!d || e.wreck?.boom || e.wreck?.s === 'exploded') return;
    const fuse = Math.max(200, Number(d.fuse) || fuseOf(e));
    apply(room, sid, e, { burn: { t0: d.t0 || Date.now(), dur: Math.max(60000, fuse + 30000), fuse } });
    burnIndex(room).set(sid + '|' + e.id, { sid, id: e.id });
    fx(room, sid, { type: 'veh.doom', id: e.id, fuse, p: e.position.map(r3) });
    try { api.postSystem?.(room, `🔥 **${e.name || 'O veículo'}** está pegando fogo e vai explodir em ${Math.round(fuse / 100) / 10} s — saiam de perto!`); } catch { /* sem chat */ }
  }

  function wallsBetween(sc, p, q, y) {
    let n = 0;
    for (const w of Object.values(sc.entities)) {
      if (w.kind !== 'wall' || w.state === 'destroyed' || w.state === 'open') continue;
      const b = w.bottom || 0;
      if (y < b - 0.2 || y > b + (w.height ?? 3) + 0.2) continue;
      if (R.segCross([p[0], p[2]], [q[0], q[2]], w.a, w.b)) n++;
    }
    return n;
  }

  function explode(room, sid, pos, radius = 5, power = 20, { sourceId = null, groundY = null, quiet = false } = {}) {
    const sc = sceneOf(room, sid);
    if (!sc) return;
    radius = clamp(Number(radius) || 5, 1, 30);
    power = clamp(Number(power) || 20, 1, 300);
    const gy = groundY ?? Math.max(0, pos[1] - 0.5);
    if (!quiet) {
      fx(room, sid, { type: 'destr.boom', p: pos.map(r3), r: radius, power, gy: r3(gy) });
      addDecals(room, sid, [decal(pos[0], gy + 0.013, pos[2], radius * 0.55, R.DECAL.SCORCH), decal(pos[0], gy + 0.014, pos[2], radius * 0.3, R.DECAL.ASH)]);
    }
    const hurtList = [];
    const chainList = [];
    for (const e of Object.values(sc.entities)) {
      if (e.id === sourceId) continue;
      if (e.kind === 'token') {
        if (e.hidden && e.concealed) continue;
        const tp = api.livePos?.(room, sid, e) || e.position; // V9 (3.2c): o raio vale para onde ele está AGORA
        const c = [tp[0], tp[1] + 0.9, tp[2]];
        const d = Math.hypot(c[0] - pos[0], c[1] - pos[1], c[2] - pos[2]);
        if (d > radius) continue;
        let k = 1 - Math.pow(d / radius, 1.4);
        k *= Math.pow(0.4, wallsBetween(sc, pos, c, pos[1]));
        const amount = Math.round(power * k);
        if (amount > 0) hurtList.push({ id: e.id, amount, type: 'explosao' });
      } else if (e.kind === 'prop') {
        if (e.roof || e.primitive === 'floor') continue;
        const d = Math.hypot(e.position[0] - pos[0], e.position[1] + 0.4 - pos[1], e.position[2] - pos[2]) - R.propRadius(e) * 0.5;
        if (d > radius) continue;
        const k = 1 - Math.max(0, d) / radius;
        const p = R.propProfile(e);
        if (isVehicle(e, p)) {
          // V9 (3.2b): veículo não detona em cadeia: leva dano comum (PV 0 → "prestes a explodir", com o pavio)
          if (e.wreck || e.vehicle?.doom) continue;
          const amount = power * 2.2 * k;
          // carro só de cenário não tem pavio: se a pancada zera o PV, detona com o atraso da cadeia (nunca dentro deste laço)
          if (!hasFuse(e) && amount * R.typeMul(p.cls, 'explosao') >= propHp(e, p)) chainList.push(e.id);
          else damageEntity(room, sid, e, amount, 'explosao', pos);
          continue;
        }
        if (p.explosive && e.wreck?.s !== 'exploded' && !e.wreck?.boom) { chainList.push(e.id); continue; }
        if (e.wreck) continue;
        damageEntity(room, sid, e, power * 2.2 * k, 'explosao', pos);
        if (!e.wreck && !e.burn && p.flam > 0.3 && Math.random() < p.flam * k) ignite(room, sid, e);
      } else if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') {
        const b = e.bottom || 0, top = b + (e.height ?? 3) + (e.kind === 'window' ? (e.sill ?? 0.9) : 0);
        if (pos[1] < b - 1.5 || pos[1] > top + 1.5) continue;
        const d = R.segDist(pos[0], pos[2], e.a, e.b);
        if (e.kind === 'window') {
          if (d <= radius * 0.7) damageEntity(room, sid, e, 400, 'explosao');      // vidro e moldura
          else if (d <= radius * 1.6) damageEntity(room, sid, e, 20, 'explosao');  // só o vidro
          continue;
        }
        if (d > radius) continue;
        const k = 1 - d / radius;
        damageEntity(room, sid, e, power * (e.kind === 'door' ? 2.6 : 1.8) * k, 'explosao');
        if (e.kind === 'wall' && e.state !== 'destroyed' && Math.random() < R.wallFlam(e) * k) ignite(room, sid, e);
      }
    }
    hurt(room, sid, hurtList, pos);
    // explosão em cadeia (com um pequeno atraso para ficar dramático)
    chainList.forEach((id, i) => setTimeout(() => detonate(room, sid, sceneOf(room, sid)?.entities[id]), 160 + i * 140 + Math.random() * 300));
  }

  // ------------------------------------------------------------ desabamento
  function scheduleCollapse(room, sid, gid) {
    if (!gid) return;
    const key = room.state.id + '|' + sid + '|' + gid;
    clearTimeout(collapseTimers.get(key));
    collapseTimers.set(key, setTimeout(() => {
      collapseTimers.delete(key);
      try { evalCollapse(room, sid, gid, key); } catch (err) { console.warn('[destruição] desabamento', err); }
    }, 400));
  }

  function footprintOf(ents) {
    const f = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (const e of ents) {
      if (e.kind === 'wall') for (const p of [e.a, e.b]) { f.minX = Math.min(f.minX, p[0]); f.maxX = Math.max(f.maxX, p[0]); f.minZ = Math.min(f.minZ, p[1]); f.maxZ = Math.max(f.maxZ, p[1]); }
    }
    return isFinite(f.minX) ? f : null;
  }

  function evalCollapse(room, sid, gid, key) {
    const sc = sceneOf(room, sid);
    if (!sc || collapsing.has(key)) return;
    const cfg = cfgOf(room, sid);
    if (!cfg.collapse.on) return;
    const ents = Object.values(sc.entities).filter(e => e.groupId === gid);
    const stats = new Map();
    for (const w of ents) {
      if (w.kind !== 'wall' || w.state === 'open' || w.render === false) continue;
      const L = R.levelOf(w);
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      const s = stats.get(L) || { t: 0, b: 0 };
      s.t += len;
      if (w.state === 'destroyed') s.b += len;
      stats.set(L, s);
    }
    for (const L of [...stats.keys()].sort((a, b) => a - b)) {
      const s = stats.get(L);
      if (s.t <= 0 || s.b / s.t < (cfg.collapse.threshold ?? 0.5)) continue;
      if (!ents.some(e => e.roof || (e.kind !== 'rubble' && R.levelOf(e) > L))) continue;
      collapse(room, sid, gid, L, ents, key);
      return;
    }
  }

  function collapse(room, sid, gid, L, ents, key) {
    collapsing.add(key);
    const fp = footprintOf(ents) || { minX: -3, minZ: -3, maxX: 3, maxZ: 3 };
    const cx = (fp.minX + fp.maxX) / 2, cz = (fp.minZ + fp.maxZ) / 2;
    const wallsL = ents.filter(w => w.kind === 'wall' && R.levelOf(w) === L);
    const y0 = wallsL.length ? Math.min(...wallsL.map(w => w.bottom || 0)) : L * R.FLOOR_H;
    let dx = 0, dz = 0;
    for (const w of wallsL) if (w.state === 'destroyed') { const c = R.centerOf(w); dx += c[0] - cx; dz += c[2] - cz; }
    const dl = Math.hypot(dx, dz);
    if (dl < 1e-3) { const a = Math.random() * 6.28; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= dl; dz /= dl; }
    const maxLevel = Math.max(L, ...ents.map(e => (e.roof ? R.levelOf(e) : R.levelOf(e))));
    // luzes NÃO são apagadas da cena (mudar o nº de luzes pontuais recompila todos os shaders = travada de
    // segundos): ficam desligadas, caídas no entulho, e voltam na reconstrução
    const KINDS = new Set(['wall', 'door', 'window', 'prop', 'emitter', 'sound', 'rubble', 'note']);
    const keep = e => e.kind === 'prop' && e.primitive === 'floor' && R.levelOf(e) === L;
    const items = ents.filter(e => KINDS.has(e.kind) && !keep(e) && (e.roof || R.levelOf(e) >= L) && !(e.kind === 'note' && !e.hidden));
    const gone = new Set(items.map(e => e.id));
    const scAll = sceneOf(room, sid);
    const lights = Object.values(scAll.entities).filter(l => l.kind === 'light' && ((l.groupId === gid && (R.levelOf(l) >= L || l.roof)) || (l.companionOf && gone.has(l.companionOf))));
    const lightSnap = lights.map(l => clone(l));
    for (const l of lights) apply(room, sid, l, { off: true, companionOf: null, collapsedOf: gid });
    const PRE = 1400;
    const list = items.map(e => {
      const lv = R.levelOf(e);
      const up = e.roof || lv > L;
      const d = up ? Math.round((lv - L - 1) * 160 + Math.random() * 380 + (e.roof ? 260 : 0)) : Math.round(380 + Math.random() * 420);
      return { id: e.id, d: Math.max(0, d) };
    });
    const maxD = Math.max(0, ...list.map(x => x.d));
    const fallMs = Math.sqrt(2 * Math.max(3, (maxLevel - L + 1) * R.FLOOR_H) / 9.8) * 1000;
    fx(room, sid, { type: 'destr.collapse', gid, L, y0: r3(y0), fp, dir: [r3(dx), r3(dz)], pre: PRE, items: list });
    api.postSystem(room, `🏚️ A construção está desabando!`);
    // tokens em cima caem, os de dentro são esmagados, os de perto levam estilhaços
    setTimeout(() => {
      const sc = sceneOf(room, sid);
      if (!sc) return;
      const pile = y0 + 0.25;
      const hurtList = [];
      for (const t of Object.values(sc.entities)) {
        if (t.kind !== 'token') continue;
        const p = t.position;
        const inside = p[0] >= fp.minX - 0.2 && p[0] <= fp.maxX + 0.2 && p[2] >= fp.minZ - 0.2 && p[2] <= fp.maxZ + 0.2;
        const dOut = Math.hypot(Math.max(fp.minX - p[0], 0, p[0] - fp.maxX), Math.max(fp.minZ - p[2], 0, p[2] - fp.maxZ));
        const lv = R.levelOf(t, p[1]);
        if (lv < L) continue;
        if (inside) {
          if (lv > L) {
            const before = clone(t);
            t.position = [p[0], r3(pile), p[2]];
            api.sendEntityUpdate(room, sid, before, t, { position: t.position }, { moved: true, from: before.position, by: 'sistema' });
            hurtList.push({ id: t.id, amount: 6 + 5 * (lv - L) + Math.floor(Math.random() * 6), type: 'contundente' });
          } else hurtList.push({ id: t.id, amount: 10 + Math.floor(Math.random() * 8), type: 'contundente' });
        } else if (dOut < 2.5) hurtList.push({ id: t.id, amount: 2 + Math.floor(Math.random() * 4), type: 'contundente' });
      }
      api.scheduleSave(room);
      hurt(room, sid, hurtList, [cx, y0 + 1, cz]);
    }, PRE + 650);
    // fim: apaga a construção, cria o entulho (que guarda a original) e estraga o que estava em volta
    setTimeout(() => {
      try {
        const sc = sceneOf(room, sid);
        if (!sc) return;
        const live = list.map(x => sc.entities[x.id]).filter(Boolean);
        const ruins = ruinsOf(room);
        const snapshot = [];
        const mats = new Map();
        for (const e of live) {
          if (e.kind === 'rubble') { const old = ruins[e.id]; if (old) { snapshot.push(...old.entities); delete ruins[e.id]; } continue; }
          snapshot.push(clone(e));
          const m = e.kind === 'wall' ? e.material : (e.kind === 'prop' && (e.primitive === 'floor' || e.roof) ? e.params?.material : null);
          if (m) mats.set(m, (mats.get(m) || 0) + 1);
        }
        const palette = [...mats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m]) => MAT_COLORS[m] || '#8b8178');
        const area = (fp.maxX - fp.minX) * (fp.maxZ - fp.minZ);
        const nUp = Math.max(1, maxLevel - L + 1);
        const raw = {
          kind: 'rubble', name: 'Entulho', position: [r3(cx), r3(y0), r3(cz)], footprint: fp, y: r3(y0), height: r2(0.55 + 0.4 * nUp),
          seed: Math.floor(Math.random() * 1e6), palette: palette.length ? palette : ['#8b8178'], groupId: gid, level: L, count: Math.round(clamp(area * (5 + 3 * nUp), 80, 650)), dir: [r3(dx), r3(dz)],
        };
        const res = api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: [raw] });
        const rid = res?.ids?.[0];
        if (rid) ruins[rid] = { sceneId: sid, groupId: gid, at: Date.now(), entities: snapshot, lights: lightSnap };
        // as luzes desligadas descem para o entulho
        for (const l0 of lightSnap) { const l = sc.entities[l0.id]; if (l) apply(room, sid, l, { position: [l.position[0], r3(y0 + 0.3), l.position[2]] }); }
        if (live.length) api.handlers['entity.delete'](SYS, room, { sceneId: sid, ids: live.map(e => e.id) });
        for (const e of Object.values(sc.entities)) {
          if (e.kind !== 'prop' || e.wreck || e.groupId === gid) continue;
          const p = e.position;
          const d = Math.hypot(Math.max(fp.minX - p[0], 0, p[0] - fp.maxX), Math.max(fp.minZ - p[2], 0, p[2] - fp.maxZ));
          if (d < 3) damageEntity(room, sid, e, 14 * (1 - d / 3), 'contundente');
        }
        api.scheduleSave(room);
      } finally { collapsing.delete(key); }
    }, PRE + maxD + fallMs + 450);
  }

  // ------------------------------------------------------------ reparo / reconstrução
  function restored(e0) {
    const e = clone(e0);
    delete e.burn;
    if (e.kind === 'wall') { e.state = 'intact'; delete e.hp; }
    else if (e.kind === 'door') { if (e.state === 'destroyed') e.state = 'closed'; delete e.hp; delete e.frameGone; }
    else if (e.kind === 'window') { delete e.state; delete e.glassHp; }
    else if (e.kind === 'prop') {
      if (e.wreck) { e.collider = e.wreck.c ?? e.collider; delete e.wreck; }
      if (e.interact) { if (e.interact.maxHp > 0) e.interact.hp = e.interact.maxHp; else delete e.interact.hp; /* V9: sem isto o padrão repunha 10 (carro refeito com 10 de 100) */ if (e.interact.type === 'destructible') e.interact.state = 'intact'; }
    }
    return e;
  }
  function repairEntity(room, sid, e) {
    const ch = {};
    if (e.burn) ch.burn = null;
    if (e.kind === 'wall' && (e.state === 'destroyed' || e.state === 'damaged' || e.hp != null)) { ch.state = 'intact'; ch.hp = null; }
    if (e.kind === 'door' && (e.state === 'destroyed' || e.hp != null)) { if (e.state === 'destroyed') ch.state = 'closed'; ch.hp = null; if (e.frameGone) ch.frameGone = null; }
    if (e.kind === 'window' && (e.state === 'broken' || e.glassHp != null)) { ch.state = null; ch.glassHp = null; }
    if (e.kind === 'prop') {
      if (e.wreck) {
        ch.wreck = null; ch.collider = e.wreck.c ?? 'box';
        for (const c of Object.values(sceneOf(room, sid)?.entities || {})) if (c.companionOf === e.id && c.wreckOff) apply(room, sid, c, { off: null, wreckOff: null });
      }
      if (e.interact?.hp != null) ch['interact.hp'] = e.interact.maxHp ?? 10;
      if (e.interact?.type === 'destructible' && e.interact.state === 'destroyed') ch['interact.state'] = 'intact';
    }
    if (e.kind === 'token' && e.wounds?.length) ch.wounds = null;
    apply(room, sid, e, ch);
  }
  function rebuild(room, sid, rid) {
    const ruins = ruinsOf(room);
    const r = ruins[rid];
    const sc = sceneOf(room, sid);
    if (!r || !sc) throw new Error('Este entulho não guarda a construção original.');
    const ents = r.entities.filter(e => !sc.entities[e.id]).map(restored);
    if (ents.length) api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: ents });
    // luzes que ficaram no entulho voltam ao lugar (acesas como estavam)
    for (const l0 of r.lights || []) {
      const l = sc.entities[l0.id];
      if (l) apply(room, sid, l, { position: l0.position, off: l0.off ?? null, companionOf: l0.companionOf ?? null, collapsedOf: null, wreckOff: null });
      else api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: [clone(l0)] });
    }
    if (sc.entities[rid]) api.handlers['entity.delete'](SYS, room, { sceneId: sid, ids: [rid] });
    delete ruins[rid];
    for (const e of Object.values(sc.entities)) if (e.groupId === r.groupId) repairEntity(room, sid, e);
    api.scheduleSave(room);
    return ents.length;
  }

  // ------------------------------------------------------------ embrulhos dos handlers do núcleo (pós-processamento)
  const origInteract = api.handlers.interact;
  api.handlers.interact = (client, room, msg) => {
    const e = sceneOf(room, msg.sceneId)?.entities[msg.entityId];
    const before = e ? snap(e) : null;
    const res = origInteract(client, room, msg);
    if (e && sceneOf(room, msg.sceneId)?.entities[e.id]) {
      try { afterChange(room, msg.sceneId, e, before, msg.action || 'toggle', msg.value?.type || 'impacto', msg.value); } catch (err) { console.warn('[destruição]', err); }
    }
    return res;
  };
  const origUpdate = api.handlers['entity.update'];
  api.handlers['entity.update'] = (client, room, msg) => {
    const res = origUpdate(client, room, msg);
    try {
      const sc = sceneOf(room, msg.sceneId);
      for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
        const e = sc?.entities[u?.id];
        if (e?.kind === 'wall' && u.changes && 'state' in u.changes && e.state === 'destroyed') { destroyOpenings(room, msg.sceneId, e); scheduleCollapse(room, msg.sceneId, e.groupId); }
        if (e?.burn) burnIndex(room).set(msg.sceneId + '|' + e.id, { sid: msg.sceneId, id: e.id });
      }
    } catch { /* ignora */ }
    return res;
  };

  // V5 (47): o fogo na vegetação (server/mods/wildfire.js) usa o mesmo fogo dos objetos
  api.destruction = { ignite, extinguish, hurt, cfgOf, rainy, burnIndex, repairEntity, addDecals, decal, explode, detonate, fuseOf, armDoom, isVehicle };

  // ------------------------------------------------------------ handlers novos
  const H = api.handlers;
  const gmOnly = c => api.requireGM(c);
  const ent = (room, msg, id = msg.id) => { const e = sceneOf(room, msg.sceneId)?.entities[id]; if (!e) throw new Error('Objeto não encontrado'); return e; };
  const budget = (client, n) => {
    const now = Date.now();
    const b = (client._gore ||= { t: now, n: 0 });
    if (now - b.t > 4000) { b.t = now; b.n = 0; }
    b.n += n;
    if (b.n > 260) throw new Error('Calma: sangue demais de uma vez.');
  };

  H['destr.damage'] = (client, room, msg) => {
    gmOnly(client);
    for (const id of [].concat(msg.ids || msg.id)) damageEntity(room, msg.sceneId, ent(room, msg, id), Number(msg.amount) || 10, msg.type || 'impacto');
    return { ok: true };
  };
  H['destr.explode'] = (client, room, msg) => {
    gmOnly(client);
    if (msg.id) { detonate(room, msg.sceneId, ent(room, msg)); return { ok: true }; }
    const p = (msg.position || []).map(Number);
    if (p.length !== 3 || !p.every(Number.isFinite)) throw new Error('Posição inválida');
    explode(room, msg.sceneId, p, msg.radius, msg.power, { groundY: Number.isFinite(msg.groundY) ? msg.groundY : null });
    return { ok: true };
  };
  H['destr.ignite'] = (client, room, msg) => {
    gmOnly(client);
    let n = 0;
    for (const id of [].concat(msg.ids || msg.id)) if (ignite(room, msg.sceneId, ent(room, msg, id), { force: !!msg.force })) n++;
    return { n };
  };
  H['destr.extinguish'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId);
    const list = msg.all ? Object.values(sc?.entities || {}).filter(e => e.burn) : [].concat(msg.ids || msg.id).map(id => sc?.entities[id]);
    for (const e of list) extinguish(room, msg.sceneId, e);
    return { n: list.length };
  };
  H['destr.repair'] = (client, room, msg) => {
    gmOnly(client);
    const sc = sceneOf(room, msg.sceneId);
    if (!sc) throw new Error('Cena não encontrada');
    let list;
    if (msg.all) list = Object.values(sc.entities);
    else if (msg.groupId) list = Object.values(sc.entities).filter(e => e.groupId === msg.groupId);
    else list = [].concat(msg.ids || msg.id).map(id => sc.entities[id]).filter(Boolean);
    for (const e of list) repairEntity(room, msg.sceneId, e);
    let rebuilt = 0;
    if (msg.all) for (const [rid, r] of Object.entries(ruinsOf(room))) if (r.sceneId === msg.sceneId) rebuilt += rebuild(room, msg.sceneId, rid);
    return { n: list.length, rebuilt };
  };
  H['destr.rebuild'] = (client, room, msg) => { gmOnly(client); return { n: rebuild(room, msg.sceneId, msg.id) }; };
  // mestre: inflamável / explosivo / segundos até explodir (botão direito → "Fogo e explosão…")
  H['destr.flags'] = (client, room, msg) => {
    gmOnly(client);
    const n = (v, lo, hi) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? undefined : clamp(+v, lo, hi));
    let count = 0;
    for (const id of [].concat(msg.ids || msg.id)) {
      const e = sceneOf(room, msg.sceneId)?.entities[id];
      if (!e || !['prop', 'wall', 'door'].includes(e.kind)) continue;
      const ch = {};
      if ('flammable' in msg) ch.flammable = msg.flammable === null ? null : typeof msg.flammable === 'number' ? clamp(msg.flammable, 0, 1) : !!msg.flammable;
      if ('burnTime' in msg) ch.burnTime = n(msg.burnTime, 3, 600) ?? null;
      if ('explosive' in msg) {
        const x = msg.explosive;
        if (x === null) ch.explosive = null;
        else if (x === false) ch.explosive = false;
        else ch.explosive = { radius: n(x.radius, 0.5, 20) ?? 5, power: n(x.power, 1, 200) ?? 22, fuse: n(x.fuse, 0, 120) ?? 3 };
      }
      if (e.kind === 'prop' && e.burn && ch.explosive && typeof ch.explosive === 'object' && e.burn.fuse) ch['burn.fuse'] = Math.round(ch.explosive.fuse * 1000) + (Date.now() - e.burn.t0);
      apply(room, msg.sceneId, e, ch);
      count++;
    }
    return { n: count };
  };
  H['destr.cfg'] = (client, room, msg) => {
    gmOnly(client);
    const L = layerOf(room, msg.sceneId);
    const changes = {};
    for (const [k, v] of Object.entries(msg.changes || {})) if (/^(blood|fire|collapse|paint|gore)\.\w+$/.test(k)) changes['cfg.' + k] = v;
    apply(room, msg.sceneId, L, changes);
    return { ok: true };
  };

  // ------------------------------------------------------------ armas explosivas (pedido 55)
  const GRENADE_ALIAS = { frag: ['frag', 'fragmentacao'], fire: ['fire', 'molotov', 'incendiaria'], smoke: ['smoke', 'fumaca'], dynamite: ['dynamite', 'dinamite'], c4: ['c4', 'plastico'] };
  const nm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ncal = c => String(c || '').toLowerCase().replace(/\s+/g, '').replace(/^cal\.?/, '');
  /** Definição (só o que importa para a explosão) da arma: modelo pronto 'tpl:<base>' ou da biblioteca da mesa. */
  function weaponDef(room, id) {
    if (!id) return null;
    if (String(id).startsWith('tpl:')) return { id, base: String(id).slice(4) };
    const w = room.state.library?.weapons?.[id];
    return w ? { id, base: w.base, blast: w.blast, range: w.range } : null;
  }
  const mayControl = (client, room, t) => api.isGM(client) || api.ownsEntity(client, room, t);
  const lastBlast = new Map();

  function molotov(room, sid, pos, b, byId) {
    const sc = sceneOf(room, sid);
    const gy = pos[1];
    fx(room, sid, { type: 'destr.molotov', p: pos.map(r3), r: b.fire });
    addDecals(room, sid, [decal(pos[0], gy + 0.013, pos[2], b.fire * 0.9, R.DECAL.SCORCH)]);
    // vidros e quem estiver no meio
    explode(room, sid, [pos[0], gy + 0.3, pos[2]], Math.max(1, b.radius), Math.max(1, b.power), { groundY: gy, quiet: true });
    // poças de fogo (objetos que queimam e espalham o fogo para o que for inflamável em volta)
    const n = 2 + Math.round(b.fire * 1.2);
    const ents = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.8, d = i === 0 ? 0 : b.fire * (0.35 + Math.random() * 0.45);
      ents.push({ kind: 'prop', name: 'Fogo', primitive: 'destr:fire-patch', position: [r3(pos[0] + Math.cos(a) * d), r3(gy), r3(pos[2] + Math.sin(a) * d)], rotation: [0, Math.random() * 6.28, 0], params: { w: 1.5, d: 1.5 }, collider: 'none', flammable: 1, burnTime: Math.round(12 + Math.random() * 10), interact: { type: 'none', destructible: false }, castShadow: false });
    }
    const res = api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: ents });
    for (const id of res?.ids || []) { const e = sc.entities[id]; if (e) ignite(room, sid, e, { force: true }); }
    // o que é inflamável perto pega fogo
    for (const e of Object.values(sc.entities)) {
      if (e.kind !== 'prop' || e.burn || e.primitive === 'destr:fire-patch') continue;
      const d = Math.hypot(e.position[0] - pos[0], e.position[2] - pos[2]) - R.propRadius(e) * 0.5;
      if (d > b.fire + 0.4 || Math.abs(e.position[1] - gy) > 2) continue;
      if (Math.random() < 0.85) ignite(room, sid, e);
    }
    // quem foi atingido pelo líquido em chamas
    const list = [];
    for (const t of Object.values(sc.entities)) {
      if (t.kind !== 'token' || t.hidden) continue;
      const d = Math.hypot(t.position[0] - pos[0], t.position[2] - pos[2]);
      if (d < b.fire && Math.abs(t.position[1] - gy) < 1.8) list.push({ id: t.id, amount: 2 + Math.floor(Math.random() * 5), type: 'fogo' });
    }
    hurt(room, sid, list, pos);
  }

  // explosão pedida por quem arremessou/disparou (o cliente simula o voo; o servidor valida e aplica)
  H['arms.blast'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = ent(room, msg, msg.tokenId);
    if (t.kind !== 'token' || !mayControl(client, room, t)) throw new Error('Você não controla este token');
    const now = Date.now();
    if (now - (lastBlast.get(t.id) || 0) < 250) throw new Error('Calma!');
    lastBlast.set(t.id, now);
    const def = weaponDef(room, msg.weaponId);
    if (!def) throw new Error('Arma desconhecida');
    if (!api.isGM(client) && t.equipped?.weaponId !== msg.weaponId) throw new Error('Esta arma não está equipada');
    const b = R.blastOf(def);
    if (!b) throw new Error('Esta arma não explode');
    const p = (msg.position || []).map(Number);
    if (p.length !== 3 || !p.every(Number.isFinite)) throw new Error('Posição inválida');
    const reach = (Number(def.range) || (b.rocket ? 160 : 40)) + 25;
    if (Math.hypot(p[0] - t.position[0], p[2] - t.position[2]) > reach) throw new Error('Longe demais');
    const gy = Number.isFinite(msg.groundY) ? msg.groundY : Math.max(0, p[1] - 0.3);
    if (b.smoke) return { ok: true, smoke: true };
    if (b.sticky && b.remote) {
      // C4: vira um objeto plantado (explosivo) que o dono detona depois
      const raw = { kind: 'prop', name: 'Carga de C4', primitive: 'destr:c4-charge', position: [r3(p[0]), r3(Math.max(gy, p[1] - 0.05)), r3(p[2])], rotation: [0, Math.random() * 6.28, 0], collider: 'none', chargeOf: t.id, explosive: { radius: b.radius, power: b.power, fuse: 0 }, interact: { type: 'none', hp: 8, maxHp: 8 }, castShadow: false };
      const res = api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: [raw] });
      return { ok: true, placed: res?.ids?.[0] || null };
    }
    if (b.fire > 0) { molotov(room, sid, [p[0], gy, p[2]], b, t.id); return { ok: true, fire: true }; }
    explode(room, sid, [p[0], Math.max(p[1], gy + 0.3), p[2]], b.radius, b.power, { groundY: gy, by: t.id });
    return { ok: true };
  };

  // detonar as cargas de C4 do token
  H['arms.detonate'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = ent(room, msg, msg.tokenId);
    if (!mayControl(client, room, t)) throw new Error('Você não controla este token');
    const list = Object.values(sceneOf(room, sid)?.entities || {}).filter(e => e.kind === 'prop' && e.chargeOf === t.id && e.wreck?.s !== 'exploded');
    list.forEach((e, i) => setTimeout(() => { const x = sceneOf(room, sid)?.entities[e.id]; if (x) detonate(room, sid, x); }, i * 140));
    return { n: list.length };
  };

  // recarga pelo inventário pessoal (pacote I): pente do calibre (troca), munição solta (completa) ou granada
  H['arms.reload'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = ent(room, msg, msg.tokenId);
    if (!mayControl(client, room, t)) throw new Error('Você não controla este token');
    const inv = api.inventory;
    if (!inv) return { rounds: 0 };
    const items = (inv.get(room, sid, t.id)?.items || []).map(x => ({ ...x, data: { ...(x.data || {}) } }));
    const cal = ncal(msg.caliber);
    const size = clamp(Math.round(Number(msg.size) || 1), 1, 500);
    const need = clamp(Math.round(Number(msg.need) || 1), 1, size);
    const byName = it => msg.name && nm(it.name).includes(nm(msg.name));
    if (msg.grenade) {
      const names = GRENADE_ALIAS[msg.grenade] || [nm(msg.grenade)];
      const it = items.find(x => x.kind === 'grenade' && (names.includes(nm(x.data?.type)) || byName(x)));
      if (!it) return { rounds: 0 };
      inv.remove(room, sid, t.id, it.id, 1);
      return { rounds: 1, source: 'grenade' };
    }
    if (msg.mag) {
      const mags = items.filter(x => x.kind === 'magazine' && (cal ? ncal(x.data?.caliber) === cal : byName(x)) && (Number(x.data?.rounds) || 0) > 0).sort((a, b) => (b.data.rounds || 0) - (a.data.rounds || 0));
      if (mags.length) {
        const m = mags[0];
        const rounds = clamp(Math.round(Number(m.data.rounds) || 0), 1, size);
        inv.remove(room, sid, t.id, m.id, 1);
        const keep = clamp(Math.round(Number(msg.keep) || 0), 0, size);
        if (keep > 0) { try { inv.add(room, sid, t.id, { kind: 'magazine', name: m.name, icon: m.icon, weight: m.weight, data: { ...m.data, rounds: keep, capacity: m.data.capacity || size } }); } catch { /* mochila cheia: o pente velho cai fora */ } }
        return { rounds, swap: true, source: 'magazine' };
      }
    }
    // munição solta: tira só o que falta (caixa aberta fica com o resto)
    let left = need, got = 0;
    for (const box of items.filter(x => x.kind === 'ammo' && (cal ? ncal(x.data?.caliber) === cal : byName(x)))) {
      const per = Math.max(1, Math.round(Number(box.data?.rounds) || 1));
      while (left > 0 && box.qty > 0) {
        if (per <= left) { box.qty -= 1; left -= per; got += per; }
        else { box.qty -= 1; got += left; const rest = per - left; left = 0; const part = { ...box, id: api.newId('it'), qty: 1, data: { ...box.data, rounds: rest } }; delete part.slot; items.push(part); }
      }
      if (!left) break;
    }
    if (!got) return { rounds: 0 };
    inv.commit(room, sid, t.id, items.filter(x => x.qty > 0));
    return { rounds: got, source: 'ammo' };
  };

  // ------------------------------------------------------------ desmembramento (pedido 49)
  H['gore.limb'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = ent(room, msg, msg.tokenId);
    if (t.kind !== 'token' || t.bleeds === false) return { ok: false };
    const gm = api.isGM(client);
    if (!t.gore?.dismember && !(gm && msg.force)) return { ok: false, off: true };
    budget(client, 6);
    const list = [].concat(msg.limbs || []).filter(l => R.LIMBS.includes(l) && !t.limbs?.[l]).filter((l, i, a) => a.indexOf(l) === i).slice(0, 4);
    if (!list.length) return { ok: false };
    const p = t.position;
    let dx = Math.random() - 0.5, dz = Math.random() - 0.5;
    if (Array.isArray(msg.from) && msg.from.length >= 3) { dx = p[0] - Number(msg.from[0]); dz = p[2] - Number(msg.from[2]); }
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const power = clamp(Number(msg.power) || 1, 0.4, 3);
    const h = t.size?.[1] ?? 1.6;
    const limbs = list.map(l => {
      const side = l.endsWith('L') ? -1 : l.endsWith('R') ? 1 : 0;
      const a = (Math.random() - 0.5) * 1.2 + side * 0.5;
      const sp = (2.2 + Math.random() * 2.5) * power;
      const vx = (dx * Math.cos(a) - dz * Math.sin(a)) * sp, vz = (dx * Math.sin(a) + dz * Math.cos(a)) * sp;
      const vy = (l === 'head' ? 3.5 : 2.2) + Math.random() * 2 * power;
      return { l, v: [r2(vx), r2(vy), r2(vz)], s: Math.floor(Math.random() * 1e6) };
    });
    // 1º o efeito (os clientes recortam o membro da imagem ainda inteira), depois o estado
    fx(room, sid, { type: 'gore.limb', id: t.id, limbs, p: p.map(r3), h: r2(h), n: power });
    const ch = {};
    for (const l of list) ch['limbs.' + l] = true;
    apply(room, sid, t, ch);
    // sangue: jato no sentido do golpe, poça embaixo, pedaços onde os membros caem
    const items = [decal(p[0], p[1] + 0.011, p[2], 0.9 + 0.3 * list.length, R.DECAL.POOL, Date.now() + 600, 0, Math.atan2(dz, dx))];
    items.push(decal(p[0] + dx * 1.1, p[1] + 0.012, p[2] + dz * 1.1, 1.1 * power, R.DECAL.STREAK, Date.now() + 120, 0, Math.atan2(dz, dx)));
    for (const L of limbs) {
      const T = (L.v[1] + Math.sqrt(L.v[1] * L.v[1] + 2 * 9.8 * h * 0.6)) / 9.8;
      items.push(decal(p[0] + L.v[0] * T, p[1] + 0.012, p[2] + L.v[2] * T, 0.5 + Math.random() * 0.3, R.DECAL.GORE, Date.now() + Math.round(T * 1000)));
    }
    addDecals(room, sid, items);
    return { ok: true, limbs: list };
  };
  H['gore.limbs'] = (client, room, msg) => {
    gmOnly(client);
    const t = ent(room, msg, msg.tokenId);
    apply(room, msg.sceneId, t, { limbs: null });
    return { ok: true };
  };

  // ------------------------------------------------------------ pintura com spray (pedido 63)
  const PAINT_MAX = 5000;
  function paintLayer(room, sid) {
    const sc = sceneOf(room, sid);
    if (!sc) return null;
    let L = Object.values(sc.entities).find(e => e.kind === 'paint');
    if (!L) {
      api.handlers['entity.create'](SYS, room, { sceneId: sid, entities: [{ kind: 'paint', name: 'Pintura (spray)', position: [0, 0, 0], dots: [], n: 0 }] });
      L = Object.values(sc.entities).find(e => e.kind === 'paint');
    }
    return L;
  }
  H['paint.add'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const cfg = cfgOf(room, sid);
    if (!api.isGM(client) && !cfg.paint?.players) throw new Error('Só o mestre pode pintar (ative "jogadores podem pintar" na aba 💥).');
    const raw = Array.isArray(msg.dots) ? msg.dots.slice(0, 60) : [];
    budget(client, Math.ceil(raw.length / 6));
    const dots = [];
    for (const d of raw) {
      if (!Array.isArray(d) || d.length < 9) continue;
      const v = d.slice(0, 9).map(Number);
      if (!v.every(Number.isFinite)) continue;
      const nl = Math.hypot(v[3], v[4], v[5]) || 1;
      dots.push([r3(v[0]), r3(v[1]), r3(v[2]), r3(v[3] / nl), r3(v[4] / nl), r3(v[5] / nl), clamp(r3(v[6]), 0.01, 1.5), (v[7] >>> 0) & 0xffffff, clamp(r2(v[8]), 0.02, 1)]);
    }
    if (!dots.length) return { ok: false };
    const L = paintLayer(room, sid);
    const ch = {};
    let n = L.n || 0;
    for (const d of dots) { ch['dots.' + (n % PAINT_MAX)] = d; n++; }
    ch.n = n;
    apply(room, sid, L, ch);
    return { ok: true, n };
  };
  H['paint.clear'] = (client, room, msg) => {
    gmOnly(client);
    const L = Object.values(sceneOf(room, msg.sceneId)?.entities || {}).find(e => e.kind === 'paint');
    if (L) apply(room, msg.sceneId, L, { dots: [], n: 0 });
    return { ok: true };
  };

  // sangue: acerto num ser vivo (decalques + ferimento + jorro para todos)
  H['gore.hit'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = ent(room, msg, msg.tokenId);
    if (t.kind !== 'token') throw new Error('Alvo inválido');
    const cf = cfgOf(room, sid);
    if (t.bleeds === false || !cf.blood.on || !(Number(cf.gore?.level ?? 1) > 0)) return { ok: false };
    const items = Array.isArray(msg.items) ? msg.items.slice(0, 48) : [];
    budget(client, items.length + 1);
    addDecals(room, sid, items);
    if (msg.wound) addWound(room, sid, t, msg.wound);
    if (msg.spray && Array.isArray(msg.spray.o)) fx(room, sid, { type: 'gore.spray', id: t.id, o: msg.spray.o.slice(0, 3).map(Number), d: (msg.spray.d || [0, 0, 1]).slice(0, 3).map(Number), l: items.filter(d => !(d[8] & 1)).map(d => [d[0], d[1], d[2], Math.max(0, (d[6] || 0) - Date.now())]).slice(0, 24), n: clamp(Number(msg.spray.n) || 1, 0.2, 3) });
    return { ok: true };
  };
  H['gore.add'] = (client, room, msg) => {
    const items = Array.isArray(msg.items) ? msg.items.slice(0, 48) : [];
    const cf = cfgOf(room, msg.sceneId);
    if (!(Number(cf.gore?.level ?? 1) > 0)) return { ok: false }; // V5 (84): quantidade 0 = sem sangue
    if (!cf.blood.on && client.user.role !== 'gm') return { ok: false };
    budget(client, items.length);
    addDecals(room, msg.sceneId, items);
    if (msg.spray && Array.isArray(msg.spray.o)) fx(room, msg.sceneId, { type: 'gore.spray', o: msg.spray.o.slice(0, 3).map(Number), d: (msg.spray.d || [0, 1, 0]).slice(0, 3).map(Number), l: items.map(d => [d[0], d[1], d[2], Math.max(0, (d[6] || 0) - Date.now())]).slice(0, 16), n: clamp(Number(msg.spray.n) || 1, 0.2, 3) });
    return { ok: true };
  };
  function addWound(room, sid, t, w) {
    const KINDS = ['cut', 'hole', 'bruise', 'burn', 'claw'];
    const wound = { k: KINDS.includes(w.k) ? w.k : 'cut', u: r3(clamp(Number(w.u) || 0.5, 0, 1)), v: r3(clamp(Number(w.v) || 0.6, 0, 1)), r: r2(Number(w.r) || 0), s: r2(clamp(Number(w.s) || 1, 0.3, 2.5)), t: Date.now() };
    const list = (t.wounds || []).slice(-(R.WOUND_MAX - 1));
    list.push(wound);
    apply(room, sid, t, { wounds: list });
  }
  H['gore.wound'] = (client, room, msg) => {
    const t = ent(room, msg, msg.tokenId);
    if (t.kind !== 'token' || t.bleeds === false) return { ok: false };
    budget(client, 1);
    addWound(room, msg.sceneId, t, msg.wound || {});
    return { ok: true };
  };
  const poolAt = new Map();
  H['gore.pool'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = ent(room, msg, msg.tokenId);
    if (t.kind !== 'token' || t.bleeds === false || !cfgOf(room, sid).blood.on || !(Number(cfgOf(room, sid).gore?.level ?? 1) > 0)) return { ok: false };
    const key = room.state.id + '|' + t.id;
    if (!msg.force && Date.now() - (poolAt.get(key) || 0) < 90000) return { ok: false, dup: true };
    poolAt.set(key, Date.now());
    const f = Number(t.facing) || 0;
    const size = (t.size?.[1] ?? 1.6);
    const off = 0.25 + size * 0.12;
    const y = Number.isFinite(msg.y) ? msg.y : t.position[1];
    const p = [t.position[0] - Math.cos(f) * off, y + 0.011, t.position[2] - Math.sin(f) * off];
    addDecals(room, sid, [decal(p[0], p[1], p[2], 0.85 + size * 0.35, R.DECAL.POOL, Date.now(), 0, f)]);
    fx(room, sid, { type: 'gore.pool', p, id: t.id });
    return { ok: true };
  };
  H['gore.clear'] = (client, room, msg) => {
    gmOnly(client);
    if (msg.tokenId) { const t = ent(room, msg, msg.tokenId); apply(room, msg.sceneId, t, { wounds: null }); return { ok: true }; }
    const L = layerOf(room, msg.sceneId, false);
    if (L) apply(room, msg.sceneId, L, { list: [], n: 0 });
    return { ok: true };
  };
}
