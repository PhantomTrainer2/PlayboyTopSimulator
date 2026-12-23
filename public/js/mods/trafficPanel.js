// V9 (3.2e/f): trânsito — a parte do mestre.
//  - Painel 🚦 Trânsito: ligar, quantidade, semáforos (automático, amarelo piscando, desligados), roubo pelos jogadores e
//    "Ligar trânsito nesta cena" para mapas salvos sem trânsito novo.
//  - Menu do veículo: "Pôr no trânsito" (cria o motorista) e "Tirar do trânsito".
//  - Cena cyberpunk salva com o grafo antigo (v1) é convertida SOZINHA, uma única vez, quando o mestre a abre. O servidor
//    dá a trava por cena ('traffic.convert'): com dois mestres, só um converte. Falhou no meio: desfaz tudo.
//    Nunca apaga nem move carro com ocupante, itens, motorista jogador, dono, referência ou montaria.
import { createEntity } from '../shared/entities.js';
import { makeRng } from '../engine/generators.js';
import { buildRoadGraph, roadNet } from '../build/cyberGraph.js';
import { planSignals, planTrafficFleet, newTrafficId, FLEET_CAP, FLEET_MAX } from '../build/trafficSetup.js';

const CAR = /^veh:(sedan|hatch|sports|suv|pickup|van|police|taxi)$/;
const STREET = /^(Rua|Avenida|Travessa|Alameda)\b/i;
const REF_KEYS = ['vehicleId', 'mountId', 'furniture.id', 'carry.id', 'held.entity', 'climbing.id']; // os do server/handlers.js
const AUTO_WAIT_MS = 3000; // deixa a cena terminar de montar antes de converter sozinho
const BATCH = 100;

const getRef = (o, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
// Tóquio (mão esquerda): pelo nome, ou pelos postes de enfeite do gerador SEM as placas de cruzamento (só a cidade
// moderna as tem; um semáforo do catálogo posto pelo mestre nela não a torna Tóquio)
const isTokyo = sc => {
  if (/t[óo]quio|jap[ãa]o/i.test(sc.name || '')) return true;
  const list = Object.values(sc.entities || {});
  return list.some(e => e.primitive === 'pack:traffic-light') && !list.some(e => e.primitive === 'pack:street-corner' && e.params?.sign);
};
// cidade fantasma: `mood` é da própria cena (build/city.js); as ruas dela se chamam 'Rua abandonada'
const isGhost = sc => sc.mood === 'horror' || /fantasma/i.test(sc.name || '') || Object.values(sc.entities || {}).some(e => e.primitive === 'floor' && e.name === 'Rua abandonada');

/** Trechos de rua refeitos pelos pisos de asfalto com nome de rua (mapas salvos sem grafo). Pontes viram um trecho só. */
export function roadSegsFromFloors(entities) {
  const segs = [];
  for (const e of entities) {
    if (e.kind !== 'prop' || e.primitive !== 'floor' || e.params?.material !== 'asphalt' || !STREET.test(e.name || '')) continue;
    if (Math.abs(Math.sin(e.rotation?.[1] || 0)) > 0.01 || (e.position?.[1] ?? 9) > 0.5) continue;
    const w = +e.params.w, d = +e.params.d, [x, , z] = e.position;
    if (!(w > 0 && d > 0) || Math.max(w, d) < 12 || Math.min(w, d) < 5) continue;
    segs.push(w >= d ? { axis: 'x', c: z, w: d, a: x - w / 2, b: x + w / 2 } : { axis: 'z', c: x, w, a: z - d / 2, b: z + d / 2 });
  }
  segs.sort((p, q) => (p.axis < q.axis ? -1 : p.axis > q.axis ? 1 : p.c - q.c || p.a - q.a));
  const out = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && last.axis === s.axis && Math.abs(last.c - s.c) < 0.1 && s.a - last.b <= 14) last.b = Math.max(last.b, s.b);
    else out.push({ ...s });
  }
  return out;
}

/** Tamanho do mapa salvo (o gerador não grava): pelo lado da área, com os limites de cada estilo. */
function sizeOf(sc, style) {
  const S = sc.bounds?.size || 300;
  const [small, medium] = style === 'cyber' ? [270, 400] : style === 'toquio' ? [215, 265] : [275, 330];
  return S < small ? 'small' : S < medium ? 'medium' : 'large';
}

/** Cópia da lista em que os veículos protegidos aparecem "com itens": o planejador não os move nem os retira. */
function protectedList(entities, actors) {
  const safe = new Set();
  for (const e of entities) for (const k of REF_KEYS) { const v = getRef(e, k); if (typeof v === 'string') safe.add(v); }
  for (const a of Object.values(actors || {})) for (const it of a?.inventory?.items || a?.inventory || []) if (it?.data?.vehicleId) safe.add(it.data.vehicleId);
  return entities.map(e => (e.kind === 'prop' && /^(veh|mount):/.test(e.primitive || '')
    && (safe.has(e.id) || e.hidden || e.ownerIds?.length || /^mount:/.test(e.primitive) || e.vehicle?.driverCid || e.inventory?.items?.length)
    ? { ...e, inventory: { ...(e.inventory || {}), items: e.inventory?.items?.length ? e.inventory.items : [{}] } } : e));
}

const chunks = list => Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));

export function install(app) {
  const gm = () => !!app.store?.isGM;
  let busy = false;

  async function dress(drivers) {
    try { const { dressGenerated } = await import('../npc/cityFolk.js'); await dressGenerated(app, drivers); } catch (err) { console.warn('[trânsito] motoristas', err); }
  }

  /** Converte a cena vista (grafo v1 ou sem grafo) para o trânsito v2. Devolve { ok, reason?, cars? }. */
  async function convert(sid = app.store.viewSceneId) {
    if (busy) return { ok: false, reason: 'busy' };
    busy = true;
    const st = app.store, call = (op, extra) => app.socket.request('traffic.convert', { sceneId: sid, op, ...extra }, 30000);
    const made = [], removed = [];
    let locked = false;
    try {
      const b = await call('begin');
      if (!b?.granted) return { ok: false, reason: b?.reason || 'denied' };
      locked = true;
      const sc = st.state.scenes[sid];
      const entities = Object.values(sc.entities || {});
      const cyber = !!(sc.environment?.cyberAtmos || sc.traffic?.nodes?.length);
      const tokyo = !cyber && isTokyo(sc), ghost = isGhost(sc);
      const style = cyber ? 'cyber' : tokyo ? 'toquio' : ghost ? 'fantasma' : 'moderno';
      const graph = b.graph ? structuredClone(b.graph) : buildRoadGraph(roadSegsFromFloors(entities), { left: tokyo });
      if (!graph?.edges?.length) throw new Error('não achei as ruas deste mapa: gere o mapa de novo para ter trânsito');
      if (ghost) graph.lights = 'flash';
      // postes de enfeite de Tóquio saem (os semáforos de verdade entram no lugar)
      const decor = tokyo ? entities.filter(e => e.primitive === 'pack:traffic-light') : [];
      const rest = tokyo ? entities.filter(e => e.primitive !== 'pack:traffic-light') : entities;
      const signals = planSignals(graph, rest);
      for (const i of signals.light) graph.nodes[i][3] = 1;
      for (const e of signals.create) e.id = newTrafficId('ts');
      let fleet = { create: [], remove: [], count: 0 };
      if (!ghost) {
        const max = st.state.settings?.traffic?.max;
        const hour = sc.environment?.timeOfDay ?? 12;
        fleet = planTrafficFleet({
          entities: protectedList(rest, st.state.actors), graph, rng: makeRng(sid + '-transito'), era: cyber ? 'cyberpunk' : 'moderno',
          night: cyber || hour >= 18.5 || hour < 6, cap: Number.isFinite(max) ? max : FLEET_CAP[sizeOf(sc, style)],
        });
      }
      await dress(fleet.create.filter(e => e.kind === 'token'));
      // primeiro cria, só depois remove
      for (const part of chunks(signals.create.concat(fleet.create))) { made.push(...part.map(e => e.id)); await st.createEntities(part, sid); }
      const gone = fleet.remove.concat(decor).map(e => st.state.scenes[sid].entities[e.id]).filter(Boolean).map(e => structuredClone(e));
      for (const part of chunks(gone)) { removed.push(...part); await st.deleteEntities(part.map(e => e.id), sid); }
      graph.target = fleet.count;
      const d = await call('done', { traffic: graph });
      if (!d?.granted) throw new Error('a trava da conversão se perdeu');
      locked = false;
      return { ok: true, cars: fleet.count, removed: gone.length };
    } catch (err) {
      console.warn('[trânsito] conversão desfeita', err);
      // desfaz: apaga o que criou e devolve o que tirou
      try {
        const have = st.state.scenes[sid]?.entities || {};
        const del = made.filter(id => have[id]);
        for (const part of chunks(del)) await st.deleteEntities(part, sid);
        const back = removed.filter(e => !st.state.scenes[sid]?.entities?.[e.id]);
        for (const part of chunks(back)) await st.createEntities(part, sid);
      } catch (e2) { console.warn('[trânsito] não consegui desfazer tudo', e2); }
      if (locked) await call('abort').catch(() => { });
      app.toast?.('🚦 Trânsito não ligado nesta cena: ' + (err?.message || err), 'error', 7000);
      return { ok: false, reason: 'error', error: String(err?.message || err) };
    } finally { busy = false; }
  }

  // ---------------------------------------------------------------- conversão sozinha da cena cyberpunk antiga
  const tried = new Set();
  let seen = null, since = 0, next = 0;
  app.frameHooks.push(() => {
    const t = performance.now();
    if (t < next) return;
    next = t + 500;
    const st = app.store, sid = st?.viewSceneId, sc = st?.scene;
    if (sid !== seen) { seen = sid; since = t; return; }
    if (t - since < AUTO_WAIT_MS || busy || !sc?.traffic?.nodes?.length || sc.traffic.v === 2 || !gm() || tried.has(sid)) return;
    if (st.state.settings?.traffic?.on === false || st.state.settings?.cyberAtmos?.traffic === false) return;
    tried.add(sid);
    convert(sid).then(r => { if (r.ok) app.toast?.(`🚦 Trânsito desta cena atualizado: ${r.cars} carros com motorista.`, 'info', 6000); });
  });

  // ---------------------------------------------------------------- um veículo entra ou sai do trânsito
  async function putIn(e) {
    const st = app.store, sc = st.scene;
    if (sc?.traffic?.v !== 2) return app.toast?.('Ligue o trânsito nesta cena primeiro (painel 🚦 Trânsito).', 'info');
    const [x, y, z] = e.position, net = roadNet(sc.traffic);
    const d = Math.min(...net.edges.map(E => { const l = Math.max(0, Math.min(E.len, (x - E.x0) * E.ux + (z - E.z0) * E.uz)); return Math.hypot(E.x0 + E.ux * l - x, E.z0 + E.uz * l - z); }));
    if (!(d <= 6) || y >= 0.5 || e.level > 0) return app.toast?.('Leve o carro para perto de uma faixa da rua (até 6 m).', 'info');
    if (app.vehicles.manager.ridersOf(e.id).length || e.vehicle?.driverCid) return app.toast?.('Tire os ocupantes do carro primeiro.', 'info');
    const car = { ...e, vehicle: { ...(e.vehicle || {}), traffic: true, wreck: false } };
    const plan = planTrafficFleet({ entities: [car], graph: sc.traffic, rng: makeRng(newTrafficId('r')), era: sc.environment?.cyberAtmos ? 'cyberpunk' : 'moderno', cap: 1 });
    const drivers = plan.create.filter(q => q.kind === 'token' && q.vehicleId === e.id);
    if (!drivers.length) return;
    await dress(drivers);
    // o carro entra no trânsito ANTES do motorista chegar: senão o cliente do mestre assumiria a direção dele
    await st.updateEntity(e.id, { 'vehicle.traffic': true, 'vehicle.engine': true });
    await st.createEntities(drivers);
  }
  async function takeOut(e) {
    const st = app.store;
    const drivers = app.vehicles.manager.ridersOf(e.id).filter(t => t.npc?.role === 'driver'); // o motorista NPC do trânsito (tem os pertences dele)
    // o motorista sai antes (sem ele o carro já fica parado); com a posição junto, o desenho fecha no lugar atual
    if (drivers.length) await st.deleteEntities(drivers.map(t => t.id));
    await st.updateEntity(e.id, { 'vehicle.traffic': false, 'vehicle.engine': false, position: e.position.slice(), rotation: (e.rotation || [0, 0, 0]).slice() });
  }
  const oops = err => app.toast?.(err.message, 'error');
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || !gm() || e.kind !== 'prop' || !CAR.test(e.primitive || '') || e.vehicle?.wreck || e.wreck) return null;
    return e.vehicle?.traffic
      ? [{ icon: '🚦', label: 'Tirar do trânsito', action: () => takeOut(e).catch(oops) }]
      : [{ icon: '🚦', label: 'Pôr no trânsito', action: () => putIn(e)?.catch(oops) }];
  });

  // ---------------------------------------------------------------- painel do mestre
  function render(el) {
    const st = app.store, cfg = st.state.settings?.traffic || {}, sc = st.scene;
    const set = (k, v) => app.socket.request('room.settings', { changes: { ['traffic.' + k]: v } }).catch(oops);
    const row = (...kids) => { const d = document.createElement('div'); d.className = 'form-row'; d.append(...kids); el.append(d); return d; };
    const text = s => { const n = document.createElement('span'); n.textContent = s; return n; };
    const check = (label, on, fn) => { const c = document.createElement('input'); c.type = 'checkbox'; c.checked = on; c.onchange = () => fn(c.checked); const l = document.createElement('label'); l.append(c, ' ' + label); row(l); return c; };
    el.replaceChildren();
    check('Trânsito ligado', cfg.on !== false, v => set('on', v)).dataset.tr = 'on';
    const auto = document.createElement('input'), qty = document.createElement('input'), val = text('');
    qty.type = 'range'; qty.min = 0; qty.max = FLEET_MAX; qty.step = 1; qty.dataset.tr = 'max';
    qty.value = Number.isFinite(cfg.max) ? cfg.max : (sc?.traffic?.target ?? FLEET_CAP.medium);
    const show = () => { val.textContent = ' ' + qty.value + ' carros'; };
    qty.oninput = show; qty.onchange = () => { auto.checked = false; set('max', +qty.value); };
    show();
    row(text('Quantidade '), qty, val);
    auto.type = 'checkbox'; auto.checked = !Number.isFinite(cfg.max); auto.onchange = () => set('max', auto.checked ? null : +qty.value);
    const al = document.createElement('label'); al.append(auto, ' quantidade do mapa'); row(al);
    const sel = document.createElement('select'); sel.dataset.tr = 'lights';
    for (const [v, label] of [['auto', 'Automático (verde, amarelo, vermelho)'], ['flash', 'Amarelo piscando'], ['off', 'Desligados']]) sel.append(new Option(label, v));
    sel.value = cfg.lights || 'auto'; sel.onchange = () => set('lights', sel.value);
    row(text('Semáforos '), sel);
    check('Jogadores podem roubar um carro parado', cfg.carjack !== false, v => set('carjack', v)).dataset.tr = 'carjack';
    const info = document.createElement('small');
    if (sc?.traffic?.v === 2) info.textContent = `Esta cena já tem trânsito (${sc.traffic.target ?? 0} carros no mapa).`;
    else {
      const b = document.createElement('button'); b.className = 'primary'; b.dataset.tr = 'convert'; b.textContent = '🚦 Ligar trânsito nesta cena';
      b.onclick = () => { b.disabled = true; convert().then(r => { if (r.ok) app.toast?.(`🚦 Trânsito ligado: ${r.cars} carros.`, 'info'); else if (r.reason !== 'error') app.toast?.({ done: 'Esta cena já tem trânsito.', off: 'O trânsito está desligado.', busy: 'Outro mestre está ligando o trânsito.' }[r.reason] || 'Não foi possível.', 'info'); render(el); }).catch(oops); };
      row(b);
      info.textContent = 'Para mapas salvos antes do trânsito: cria motoristas, carros e semáforos nas ruas. Carros com ocupantes, itens ou dono não são tocados.';
    }
    el.append(info);
  }
  app.extraPanels.push({ icon: '🚦', label: 'Trânsito', gm: true, render });

  app.trafficPanel = { convert, putIn, takeOut };
}
