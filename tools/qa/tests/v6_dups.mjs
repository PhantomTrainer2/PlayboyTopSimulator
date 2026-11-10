// V6 itens 2/19 — procura objetos duplicados nos geradores: mesmo tipo/primitivo no mesmo lugar (exato) ou um dentro do
// outro (mesmo primitivo a < 30 cm). Só gera (não cria na mesa). Todos os tipos registrados, tamanho pequeno e médio.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    const types = Object.keys(G.GENERATORS || {}).length ? Object.keys(G.GENERATORS) : (window.vtt.mapTypes || G.MAP_TYPES).map(t => t.id);
    const res = {};
    for (const type of types) for (const size of ['small', 'medium']) for (const seed of [1, 2]) {
      let m; try { m = G.generateMap(type, { size, seed }); } catch (e) { res[type + ':' + size] = 'ERRO ' + e.message; continue; }
      const key = e => [e.kind, e.primitive || e.asset || e.model?.url || e.name || '', e.kind === 'wall' ? JSON.stringify([e.a, e.b, e.bottom || 0]) : ''].join('|');
      const exact = new Map(), near = [];
      const byKey = new Map();
      for (const e of m.entities) {
        const p = e.position || (e.a ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : null);
        if (!p) continue;
        const k = key(e);
        const ek = k + '@' + p.map(v => Math.round(v * 50)).join(',') + '/' + (e.rotation || []).map(v => Math.round(v * 20)).join(',');
        exact.set(ek, (exact.get(ek) || 0) + 1);
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push(p);
      }
      const ex = {}; for (const [k, n] of exact) if (n > 1) { const name = k.split('@')[0]; ex[name] = (ex[name] || 0) + n - 1; }
      const nr = {};
      for (const [k, ps] of byKey) { if (ps.length > 400 || /^(wall|floor|light|terrain|water)\|/.test(k)) continue; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const a = ps[i], b = ps[j]; if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.3 && Math.abs(a[1] - b[1]) < 0.3) nr[k] = (nr[k] || 0) + 1; } }
      res[type + ':' + size + ':' + seed] = { n: m.entities.length, exact: ex, near: nr };
    }
    return { types, res };
  `, 600000);
  return { r, pass: !!r.ok };
};
