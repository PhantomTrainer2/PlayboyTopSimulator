// Ajudantes dos testes do pacote O (V5, temperatura): cena com bonecos (com/sem casaco), paredes, porta, aparelhos.
import { ev, sleep, look } from './v5k_lib.mjs';
export { ev, sleep, look };

/** Cria entidades na cena atual. specs: lista de { t: 'doll'|'wall'|'door'|'prop'|'catalog', ... }. → ids por nome */
export async function build(page, specs) {
  return ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const specs = ${JSON.stringify(specs)};
    const list = [];
    for (const s of specs) {
      if (s.t === 'doll') {
        const R = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
        if (s.noCoat) R.clothes.outer = { id: 'none' };
        if (s.outer) R.clothes.outer = { id: s.outer, color: '#4a3a2a' };
        list.push(createEntity('token', { name: s.name, position: s.at, facing: s.facing ?? Math.PI / 2, ownerIds: s.owner ? [s.owner] : [], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ...(s.extra || {}) }));
      } else if (s.t === 'wall') list.push(createEntity('wall', { name: s.name, a: s.a, b: s.b, height: 3, thickness: 0.2 }));
      else if (s.t === 'door') list.push(createEntity('door', { name: s.name, a: s.a, b: s.b, state: s.state || 'closed', height: 2.2 }));
      else if (s.t === 'catalog') { const ents = primitiveEntities(s.prim, s.at, { rotY: s.rot || 0, data: { name: s.name, ...(s.data || {}) } }); list.push(...ents); }
      else if (s.t === 'light') list.push(createEntity('light', { name: s.name, type: 'point', position: s.at, intensity: s.intensity ?? 6, distance: s.distance ?? 12, color: s.color || '#ffd9b0' }));
    }
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 2500));
    const ids = {};
    for (const s of specs) if (s.name) ids[s.name] = Object.values(st.scene.entities).find(e => e.name === s.name)?.id || null;
    return ids;
  `, 120000);
}

/** Lê barras, estados automáticos e a temperatura sentida (servidor → store). */
export async function temps(page, ids) {
  return ev(page, `const st = window.vtt.store; const out = {};
    for (const [k, id] of Object.entries(${JSON.stringify(ids)})) { const e = id && st.entity(id); if (!e) continue;
      out[k] = { cold: e.needs?.cold ?? null, heat: e.needs?.heat ?? null, frio: e.states?.frio ? +(+e.states.frio.s).toFixed(2) + (e.states.frio.auto ? 'a' : '') : null, calor: e.states?.calor ? +(+e.states.calor.s).toFixed(2) + (e.states.calor.auto ? 'a' : '') : null, thermo: e.thermo || null, tbuff: e.tbuff || null }; }
    return out;`);
}
/** Detalhamento do servidor (temp.info). */
export const info = (page, id) => ev(page, `return (await window.vtt.socket.request('temp.info', { sceneId: window.vtt.store.viewSceneId, tokenId: '${id}' })).info;`);
/** Pede algo ao servidor e devolve { ok, e }. */
export const tryReq = (page, t, payload) => ev(page, `try { const r = await window.vtt.socket.request('${t}', { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(payload)} }); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; }`);
