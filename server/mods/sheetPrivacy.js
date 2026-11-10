// V7 (8) — fichas privadas: o jogador só recebe a ficha inteira das fichas dele (ou das que o mestre liberou com
// visibility 'public' — ver canSeeActorFull em server/handlers.js). Os outros recebem só o resumo (nome, retrato,
// condições). Com `barsPublic` (o mestre marca em 🔑 Permissões) o resumo leva também as barras do token (PV, PM…)
// em `pubBars`, recalculadas aqui sempre que a ficha muda.
import { BUILTIN_SYSTEMS } from '../rooms.js';

export function register(api) {
  const { actorChangeHooks, sendActorChange, clone, scheduleSave } = api;
  if (!actorChangeHooks) return;
  const getP = (o, p) => String(p || '').split('.').reduce((x, k) => (x == null ? x : x[k]), o);

  function barsOf(room, a) {
    const sys = room.state.systems?.[a.systemId] || BUILTIN_SYSTEMS[a.systemId];
    if (!sys) return [];
    const types = sys.actorTypes || {};
    const td = types[a.type] || types[sys.defaultActorType] || Object.values(types)[0] || {};
    const defs = Array.isArray(td.tokenBars) ? td.tokenBars : (sys.tokenBars || []);
    const out = [];
    for (const b of defs.slice(0, 6)) {
      const r = getP(a.data, b.path) ?? getP(td.data, b.path);
      if (r == null) continue;
      const value = typeof r === 'object' ? Number(r.value) || 0 : Number(r) || 0;
      const max = typeof r === 'object' ? Number(r.max) || 0 : 0;
      out.push({ label: String(b.label || '').slice(0, 20), value, max, color: b.color || null });
    }
    return out;
  }

  actorChangeHooks.push((room, before, a, changes) => {
    const keys = Object.keys(changes || {});
    if (!keys.some(k => k === 'barsPublic' || k === 'data' || k.startsWith('data.') || k === 'type' || k === 'systemId')) return;
    const want = a.barsPublic ? barsOf(room, a) : null;
    const cur = a.pubBars || null;
    if (JSON.stringify(want) === JSON.stringify(cur)) return;
    const b = clone(a);
    if (want) a.pubBars = want; else delete a.pubBars;
    scheduleSave(room);
    sendActorChange(room, b, a, { pubBars: want });
  });
}
