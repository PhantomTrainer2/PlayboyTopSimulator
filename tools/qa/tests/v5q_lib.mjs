// Ajudantes dos testes do pacote Q1 (V5, banheiro e higiene): banheiro com paredes/porta, vaso, chuveiro, bonecos
// (feminino/masculino) com ficha (Ordem Paranormal), leitura de barras/estado e da camada de sujeira.
import { ev, sleep, look } from './v5k_lib.mjs';
export { ev, sleep, look };

/**
 * Banheiro 4×3 m (x 0..4, z 0..3) com porta na frente (z = 3, x 1.6..2.4), vaso no fundo (x 0.7) e box de chuveiro
 * (x 3.4). tokens: [{ name, sex: 'f'|'m', at, owner?, facing? }]. → ids por nome + { toilet, shower, door }
 */
export async function bathScene(page, { tokens = [], door = 'closed', toiletAt = [0.7, 0, 0.35], showerAt = [3.45, 0, 0.55], room = true } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system(st.state.settings.defaultSystem);
    const type = Object.keys(sys.actorTypes || {})[0];
    const specs = ${JSON.stringify(tokens)};
    const list = [];
    for (const s of specs) {
      const base = createActorData(sys, type);
      const a = await app.socket.request('actor.create', { actor: { name: s.name, systemId: sys.id, type: base.type, data: base.data, visibility: 'all', ownerIds: s.owner ? [s.owner] : [] } });
      const R = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      R.base = s.sex === 'f' ? 'fem' : 'masc';
      if (s.mask) R.acc = { ...(R.acc || {}), mask: { id: s.mask, color: '#2e3038' } };
      list.push(createEntity('token', { name: s.name, position: s.at, facing: s.facing ?? Math.PI / 2, actorId: a.id, ownerIds: s.owner ? [s.owner] : [], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }));
    }
    const ex = [];
    if (${room}) {
      ex.push(createEntity('wall', { name: 'QB-fundo', a: [0, 0], b: [4, 0], height: 3, thickness: 0.15 }));
      ex.push(createEntity('wall', { name: 'QB-esq', a: [0, 0], b: [0, 3], height: 3, thickness: 0.15 }));
      ex.push(createEntity('wall', { name: 'QB-dir', a: [4, 0], b: [4, 3], height: 3, thickness: 0.15 }));
      ex.push(createEntity('wall', { name: 'QB-f1', a: [0, 3], b: [1.6, 3], height: 3, thickness: 0.15 }));
      ex.push(createEntity('wall', { name: 'QB-f2', a: [2.4, 3], b: [4, 3], height: 3, thickness: 0.15 }));
      ex.push(createEntity('door', { name: 'QB-porta', a: [1.6, 3], b: [2.4, 3], state: ${JSON.stringify(door)}, height: 2.2 }));
    }
    ex.push(createEntity('light', { name: 'Luz QA', type: 'point', position: [2, 2.6, 1.5], intensity: 9, distance: 12, color: '#fff2dd' }));
    ex.push(createEntity('prop', { name: 'Vaso QA', primitive: 'pack:toilet', position: ${JSON.stringify(toiletAt)}, rotation: [0, 0, 0], collider: 'box' }));
    ex.push(createEntity('prop', { name: 'Chuveiro QA', primitive: 'pack:shower', position: ${JSON.stringify(showerAt)}, rotation: [0, 0, 0], collider: 'none' }));
    await st.createEntities([...list, ...ex]);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const ids = { toilet: by('Vaso QA'), shower: by('Chuveiro QA'), door: by('QB-porta') };
    for (const s of specs) { ids[s.name] = by(s.name); ids[s.name + ':actor'] = st.entity(ids[s.name])?.actorId || null; }
    return ids;
  `, 120000);
}

/** Barras, token.bath e pendente de cada token. */
export async function bars(page, ids) {
  return ev(page, `const st = window.vtt.store, out = {};
    for (const [k, id] of Object.entries(${JSON.stringify(ids)})) { const e = id && st.entity(id); if (!e) continue;
      const n = e.needs || {};
      out[k] = { bladder: n.bladder ?? null, bowel: n.bowel ?? null, disgust: n.disgust ?? null, dirt: n.dirt ?? null, act: e.bath?.act?.k || null, acc: !!e.bath?.act?.acc, hold: e.bath?.hold ? Object.keys(e.bath.hold).join(',') : null, nose: !!e.bath?.nose, mask: e.bath?.mask?.name || null, soiled: e.bath?.soiled?.k || null, pose: e.pose || null, pos: e.position.map(v => +v.toFixed(2)) }; }
    return out;`);
}
/** Camada de sujeira: poças/pilhas e inundações. */
export async function filth(page) {
  return ev(page, `const L = Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'filth');
    if (!L) return { list: [], floods: {} };
    const fl = {};
    for (const [id, f] of Object.entries(L.floods || {})) fl[id] = { a: f.a, w: f.w, h: f.h, x0: f.x0, z0: f.z0, c: f.c, d: f.d, full: f.full };
    return { list: (L.list || []).map(f => ({ k: f.k, s: f.s, x: f.x, z: f.z })), floods: fl };`);
}
/** Células inundadas de um vaso → limites no mundo (min/max x/z dos centros). */
export async function floodBox(page, toiletId) {
  return ev(page, `const L = Object.values(window.vtt.store.scene.entities).find(e => e.kind === 'filth');
    const f = L?.floods?.['${toiletId}']; if (!f) return null;
    const { floodCells } = await import('/js/bathroom/model.js');
    const c = floodCells(f); let n = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) if (c[j * f.w + i]) { n++; const x = f.x0 + (i + 0.5) * f.c, z = f.z0 + (j + 0.5) * f.c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { n, area: +(n * f.c * f.c).toFixed(2), x0: +x0.toFixed(2), x1: +x1.toFixed(2), z0: +z0.toFixed(2), z1: +z1.toFixed(2), a: f.a, full: f.full };`);
}
/** Pede algo ao servidor e devolve { ok, r | e }. */
export const tryReq = (page, t, payload) => ev(page, `try { const r = await window.vtt.socket.request('${t}', { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(payload)} }); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; }`);
/** Espera uma condição (código JS que devolve true) até ms. */
export async function waitFor(page, code, ms = 20000, step = 500) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await ev(page, code)) return true; await sleep(step); }
  return false;
}
/** Configura a mesa (mestre). */
export const bathCfg = (page, changes) => ev(page, `return (await window.vtt.socket.request('bath.cfg', { changes: ${JSON.stringify(changes)} })).ok;`);
/** Define barras (mestre, needs.set). */
export const setBars = (page, ids, values) => ev(page, `return (await window.vtt.socket.request('needs.set', { sceneId: window.vtt.store.viewSceneId, tokenIds: ${JSON.stringify([].concat(ids))}, values: ${JSON.stringify(values)}, quiet: true })).ok;`);
