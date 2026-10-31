// Ajudantes dos testes do pacote Q2 (V5: água, bombeiros e barro): cena com terreno (grama + trilha de terra), lago,
// pias, poço, hidrante, cadeira de madeira (para pegar fogo), bonecos com ficha; leitura de recipientes, barro, tanque.
import { ev, sleep, look } from './v5k_lib.mjs';
export { ev, sleep, look };

/**
 * opts: { terrain: true, lake: [x, z, w, d] | null, props: [{ name, prim, at, ry?, extra? }], tokens: [{ name, sex, at, owner?, facing? }] }
 * → ids por nome (+ 'Nome:actor')
 */
export async function q2Scene(page, { terrain = true, lake = [-14, 0, 10, 8], props = [], tokens = [], hour = 12 } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'environment.timeOfDay': ${hour}, 'vision.fogOfWar': false, weather: { type: 'none', intensity: 0 } });
    const sys = st.system(st.state.settings.defaultSystem);
    const type = Object.keys(sys.actorTypes || {})[0];
    const list = [];
    if (${!!terrain}) {
      const { terrainEntity } = await import('/js/engine/generators.js');
      list.push(terrainEntity(70, [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: [[-30, 8], [0, 8], [30, 8]], radius: 2.2, strength: 1 }], { density: 18, height: 0.3 }));
    }
    const L = ${JSON.stringify(lake)};
    if (L) list.push(createEntity('water', { name: 'Lago QA', position: [L[0], L[1], L[2]], size: [L[3] ?? 10, L[4] ?? 8], waterKind: 'lake', depth: 1.8 }));
    for (const s of ${JSON.stringify(tokens)}) {
      const base = createActorData(sys, type);
      const a = await app.socket.request('actor.create', { actor: { name: s.name, systemId: sys.id, type: base.type, data: base.data, visibility: 'all', ownerIds: s.owner ? [s.owner] : [] } });
      const R = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      R.base = s.sex === 'f' ? 'fem' : 'masc';
      list.push(createEntity('token', { name: s.name, position: s.at, facing: s.facing ?? Math.PI / 2, actorId: a.id, ownerIds: s.owner ? [s.owner] : [], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }));
    }
    for (const p of ${JSON.stringify(props)}) {
      const ents = primitiveEntities(p.prim, p.at);
      ents[0].name = p.name;
      ents[0].rotation = [0, p.ry || 0, 0];
      Object.assign(ents[0], p.extra || {});
      list.push(...ents);
    }
    for (let i = 0; i < list.length; i += 200) await st.createEntities(list.slice(i, i + 200));
    await new Promise(r => setTimeout(r, 3000));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const ids = {};
    for (const s of ${JSON.stringify(tokens)}) { ids[s.name] = by(s.name); ids[s.name + ':actor'] = st.entity(ids[s.name])?.actorId || null; }
    for (const p of ${JSON.stringify(props)}) ids[p.name] = by(p.name);
    ids.lake = by('Lago QA');
    return ids;
  `, 180000);
}

/** Recipientes do token: { nome: { id, water, cap } } */
export const vessels = (page, tokId) => ev(page, `const { vesselCap, waterIn } = await import('/js/firewater/model.js');
  const out = {}; for (const it of (window.vtt.inventory.get('${tokId}')?.items || [])) { const c = vesselCap(it); if (c) out[it.name] = { id: it.id, water: waterIn(it), cap: c }; } return out;`);
/** Pede algo ao servidor e devolve { ok, r | e }. */
export const tryReq = (page, t, payload) => ev(page, `try { const r = await window.vtt.socket.request('${t}', { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(payload)} }); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; }`);
export async function waitFor(page, code, ms = 20000, step = 400) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(page, code)) return true; await sleep(step); }
  return false;
}
export const fwCfg = (page, changes) => ev(page, `return (await window.vtt.socket.request('fw.cfg', { changes: ${JSON.stringify(changes)} })).ok;`);
export const ent = (page, id, path) => ev(page, `const e = window.vtt.store.entity('${id}'); return e ? ${path ? `(${path})(e)` : 'e'} : null;`);
/** Fogo da grama numa região (servidor). */
export const wfState = (page, x, z, r) => ev(page, `const s = await window.vtt.socket.request('wildfire.state', { sceneId: window.vtt.store.viewSceneId, x: ${x}, z: ${z}, r: ${r} }); return { burning: s.burning, burnt: s.burnt, fuel: s.fuel, fuelCells: s.fuelCells };`);
