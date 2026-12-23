// V9 (F3P-2) — paredes INTERNAS da cidade vistas de longe: parede longa aparece por várias janelas e sumia pelo corte por distância do cityLod.
// Cidade média, semente 1, alta: 192 poses em órbita (4 construções × distância 6/10/30 × elevação 0,3/0,35 × 8 giros). Toda parede que aparece na
// tela (quadro de identificação, ver y9_walls_lib.mjs) tem de estar desenhada. Custo: chamadas de desenho em 3 vistas (órbita, rua, tática), com a
// regra antiga (80 × janela) e a nova alternadas na MESMA cena; a nova pode gastar até 12% a mais.
// OLD=1 serve o cityLod.js do último commit: as perdas aparecem e o teste reprova (lá só se mede a regra que o arquivo tem).
// Rodar com GPU=1: node run.mjs <base> tests/y9_f3p_walls.mjs out/f3p_walls
import { ev, openMap, serve } from './y9_walls_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const OLD = process.env.OLD === '1', TOL = 12;

export default async ({ page, base, msgs }) => {
  if (OLD) await routeSwap(page, {}, ['mods/cityLod.js']);
  else await serve(page, {}, { 'mods/cityLod.js': [['gd > g.wFar[i] *', 'gd > (globalThis.__oldCut ? 80 * g.win : g.wFar[i]) *']] });
  const open = await openMap(page, base, 'city', { size: 'medium', seed: 1, preset: 'alta' });
  const r = await ev(page, `
    const Y = window.__y, app = window.vtt, st = app.store, R = app.engine.renderer, OLD = ${OLD};
    const groups = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ));
    const T = g => ({ x: (g.f.minX + g.f.maxX) / 2, z: (g.f.minZ + g.f.maxZ) / 2, y: (g.f.bottom ?? 0) + 1.5, rad: Math.hypot(g.f.maxX - g.f.minX, g.f.maxZ - g.f.minZ) / 2 });
    const pick = [0, 1, 2, 3].map(i => groups[Math.floor(i * (groups.length - 1) / 3)]);
    const poses = []; for (const g of pick) for (const d of [6, 10, 30]) for (const el of [0.3, 0.35]) for (let a = 0; a < 8; a++) poses.push([g, d, el, a / 8 * Math.PI * 2 + 0.2]);
    const len = e => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
    const lost = [], other = {}; let seen = 0;
    for (const [g, d, el, az] of poses) {
      const t = T(g); Y.orbit(t.x, t.y, t.z, t.rad + d, el, az); await Y.settle(3); const m = Y.measure(); seen += m.tot.wall?.seen || 0;
      for (const w of m.rows) {
        if (w.kind !== 'wall') continue;
        if (!/cityLod/.test(w.why)) { other[w.why] = (other[w.why] || 0) + 1; continue; }
        const e = st.scene.entities[w.id], G = Y.G.get(e.groupId), f = G.f, cp = app.engine.camera.position;
        const win = Math.max(1.2, ...Object.values(st.scene.entities).filter(q => q.kind === 'window' && q.groupId === e.groupId).map(q => Math.sqrt(len(q) * (q.height ?? 1.2))));
        const gd = Math.hypot(Math.max(f.minX - cp.x, 0, cp.x - f.maxX), Math.max((f.bottom ?? 0) - cp.y, 0, cp.y - (f.top ?? 3)), Math.max(f.minZ - cp.z, 0, cp.z - f.maxZ));
        lost.push({ pose: [+(t.rad + d).toFixed(1), el, +az.toFixed(2)], px: w.px, lost: w.lost, why: w.why, comprimento: +len(e).toFixed(2), win: +win.toFixed(2), gd: +gd.toFixed(1), corteAntigo: +(80 * win).toFixed(1), corteNovo: +(52 * Math.sqrt(len(e) * win)).toFixed(1) });
      }
    }
    const count = async () => { let n = 0; const orig = R.renderBufferDirect; R.renderBufferDirect = function () { n++; return orig.apply(this, arguments); }; const F = 20; try { for (let i = 0; i < F; i++) await new Promise(r => requestAnimationFrame(r)); } finally { R.renderBufferDirect = orig; } return Math.round(n / F); };
    const hiddenWalls = () => [...app.scenes.views.values()].filter(v => v.e?.kind === 'wall' && v._lodHidden).length;
    const far = T(pick[3]), cost = {};
    for (const [name, aim] of [['órbita', () => Y.orbit(far.x, far.y, far.z, far.rad + 10, 0.35, 1.77)], ['rua', () => Y.free(17.1, 1.7, -131.4, 5 / 8 * Math.PI * 2)], ['tática', () => Y.orbit(0, 0, 0, 160, 0.6, 0.5)]]) {
      const c = cost[name] = { antes: [], depois: [], escondidasAntes: null, escondidasDepois: null };
      for (const old of OLD ? [true] : [true, false, true, false, true]) { globalThis.__oldCut = old; aim(); await Y.settle(12); c[old ? 'antes' : 'depois'].push(await count()); c[old ? 'escondidasAntes' : 'escondidasDepois'] = hiddenWalls(); }
      const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
      if (!OLD) c['delta%'] = +((avg(c.depois) / avg(c.antes) - 1) * 100).toFixed(1);
    }
    globalThis.__oldCut = false;
    return { poses: poses.length, seen, lost, other, cost };`, 1200000);
  const errors = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  const pass = r.poses === 192 && r.seen > 1500 && r.lost.length === 0 && !errors.length && (OLD || Object.values(r.cost).every(c => c['delta%'] <= TOL));
  return { pass, old: OLD, open: { n: open.n, groups: open.groups, programs: open.programs }, poses: r.poses, seen: r.seen, lostN: r.lost.length, lost: r.lost.slice(0, 20), otherReasons: r.other, cost: r.cost, errors };
};
