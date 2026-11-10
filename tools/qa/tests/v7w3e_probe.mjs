// V7 W2e — diagnóstico (não é teste de passagem): conta os objetos da boate gerada por primitivo e por papel.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  return await mainEval(page, `
    const f = window.__f;
    await f.clear();
    const m = await f.gen('nightclub', { size: ${JSON.stringify(process.env.SIZE || 'large')}, seed: ${Number(process.env.SEED || 7)}, style: 'modern', culture: 'italian' });
    await f.ready(60000);
    const ents = Object.values(window.vtt.store.scene.entities);
    const prim = {}, roles = {};
    for (const e of ents) { const k = e.primitive || e.kind; prim[k] = (prim[k] || 0) + 1; if (e.npc?.role) roles[e.npc.role] = (roles[e.npc.role] || 0) + 1; }
    const stage = ents.filter(e => e.primitive === 'pack:dj-stage-big').map(e => e.position);
    const hall = ents.filter(e => e.kind === 'prop' && /boate|Pista|Salão/i.test(e.name || '')).length; const doors = ents.filter(e => e.kind === 'door' || e.primitive === 'door').map(e => [e.name, e.position?.map(v => +v.toFixed(1)), e.rotation?.[1]]); const dfl = ents.filter(e => e.primitive === 'pack:dance-floor').map(e => e.position); const pl = ents.filter(e => e.kind === 'token' && e.npc?.role === 'dj').map(e => e.position);
    return { doors, dfl, pl, n: ents.length, stage, roles, prim: Object.entries(prim).sort((a, b) => b[1] - a[1]).slice(0, 40), bldg: m.building?.size, hall };`, 200000);
};
