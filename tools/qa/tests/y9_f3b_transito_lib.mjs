// V9 (3.2e/f): apoio dos testes Node do trânsito — gera o mapa, monta uma sala com o módulo do servidor de verdade
// (server/mods/cyberTraffic.js) e um applyEntityChanges que aplica as chaves "a.b" como o servidor.
const root = new URL('../../../public/js/', import.meta.url);
export const G = await import(new URL('engine/generators.js', root));
for (const f of ['establishments', 'city', 'themes', 'themeCity', 'ghostCity']) await import(new URL(`build/${f}.js`, root));
export const CG = await import(new URL('build/cyberGraph.js', root));
export const TL = await import(new URL('shared/trafficLights.js', root));

export function setPath(o, k, v) { const p = k.split('.'); let c = o; for (let i = 0; i < p.length - 1; i++) c = (c[p[i]] ||= {}); c[p[p.length - 1]] = v; }

/** Mapa gerado → { id: entidade } (quem não tem id ganha um, como o servidor faz no entity.create). */
export function entitiesOf(map) {
  const out = {};
  let n = 0;
  for (const e of map.entities) { const id = e.id && !out[e.id] ? e.id : 'g' + (n++); out[id] = { ...e, id }; }
  return out;
}

export async function makeServer(register) {
  const sent = [], hooks = [];
  const api = {
    handlers: {}, entityChangeHooks: hooks,
    isGM: c => c.user?.role === 'gm',
    broadcast: (room, msg) => { if (msg) sent.push({ kind: 'bc', msg }); },
    send: (c, msg) => sent.push({ kind: 'send', cid: c.cid, msg }),
    applyChanges: (o, ch) => { for (const k in ch) setPath(o, k, ch[k]); },
    sendActorChange() {}, scheduleSave() {},
    applyEntityChanges: (client, room, sid, e, ch) => { for (const k in ch) setPath(e, k, ch[k]); for (const h of hooks) h(client, room, sid, e, ch); },
  };
  api.handlers['room.settings'] = (client, room, msg) => { for (const k in msg.changes || {}) setPath(room.state.settings, k, msg.changes[k]); };
  api.handlers['entity.create'] = (client, room, msg) => { for (const e of msg.entities) room.state.scenes[msg.sceneId].entities[e.id] = e; };
  api.handlers['entity.delete'] = (client, room, msg) => { for (const id of msg.ids) delete room.state.scenes[msg.sceneId].entities[id]; };
  register(api);
  return { api, sent, T: api.trafficSim };
}

export function makeRoom(entities, traffic, { bounds, settings = {}, actors = {} } = {}) {
  const scene = { id: 's1', entities, traffic, bounds: bounds || { minX: -200, minZ: -200, size: 400 } };
  return { state: { activeSceneId: 's1', scenes: { s1: scene }, settings, actors, systems: {}, users: { gm: { role: 'gm' }, pj: { role: 'player' } } },
    clients: new Set([{ user: { id: 'gm', role: 'gm' }, cid: 'gm1' }]), hostCid: 'gm1' };
}
