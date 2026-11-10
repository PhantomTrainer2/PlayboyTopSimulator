// V6 pacote D — item 2 ("estruturas nascendo duplicadas, uma dentro da outra"): gera TODOS os tipos de mapa (pequeno e
// médio, 2 sementes) e procura, só na saída dos geradores:
//  - exatas: mesma entidade (tipo + primitiva/modelo/nome + parâmetros) na mesma posição/rotação; portas e janelas pela
//    parede (a/b/base), não pela position (que nelas é sempre 0,0,0 — era o falso positivo do v6_dups);
//  - próximas: mesma primitiva + mesmos parâmetros a < 30 cm (uma dentro da outra);
//  - luzes duplicadas: duas luzes a < 30 cm;
//  - pisos sobrepostos: dois `floor` na mesma altura (±2 cm) com sobreposição de área > 0,5 m² (z-fighting e desperdício);
//  - "em cima de": objeto cujo centro cai na caixa de outro e está acima dele (lista os pares para conferir com o
//    modelo do asset — ex.: computador em cima da mesa de escritório que já tem monitor).
// Env: TYPES (lista), SIZES (small,medium), SEEDS (1,2), STRICT=1 → pass só com zero exatas/próximas/luzes/pisos.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const E = process.env;
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); await import('/js/build/city.js');
    await import('/js/build/medieval.js'); await import('/js/build/horror.js'); await import('/js/build/themes.js'); await import('/js/build/dungeonPuzzles.js'); await import('/js/build/monsterCamp.js');
    const types = ${E.TYPES ? JSON.stringify(E.TYPES.split(',')) : 'G.MAP_TYPES.map(t => t.id)'};
    const PACK = G.PACK_FOOTPRINTS;
    const res = {}, tot = { exact: {}, near: {}, lights: 0, floors: {}, onTop: {}, dupOnTop: {} }, ex = [];
    const TABLEWARE = G.TABLEWARE || new Set(['restaurant-table', 'round-table', 'low-table', 'table-long']);
    const r2 = v => Math.round(v * 50) / 50;
    for (const type of types) for (const size of ${JSON.stringify((E.SIZES || 'small,medium').split(','))}) for (const seed of ${JSON.stringify((E.SEEDS || '1,2').split(','))}) {
      let m; try { m = G.generateMap(type, { size, seed }); } catch (e) { res[type + ':' + size + ':' + seed] = 'ERRO ' + e.message; continue; }
      const ents = m.entities;
      const id = e => [e.kind, e.primitive || e.model?.url || e.model || '', e.name || '', JSON.stringify(e.params || {})].join('|');
      const where = e => e.a ? [e.a[0], e.a[1], e.b[0], e.b[1], e.bottom || 0, e.level || 0].map(r2).join(',') : (e.position || [0, 0, 0]).map(r2).join(',') + '/' + (e.rotation || []).map(v => Math.round(v * 20)).join(',');
      const exact = new Map();
      for (const e of ents) { if (e.kind === 'terrain' || e.kind === 'token') continue; const k = id(e) + '@' + where(e); exact.set(k, (exact.get(k) || 0) + 1); }
      const exm = {};
      for (const [k, n] of exact) if (n > 1) { const nm = k.split('|').slice(0, 3).join('|'); exm[nm] = (exm[nm] || 0) + n - 1; tot.exact[nm] = (tot.exact[nm] || 0) + n - 1; if (ex.length < 12) ex.push({ map: type + ':' + size + ':' + seed, k: k.slice(0, 160) }); }
      // próximas (mesma primitiva e parâmetros, < 30 cm, centros na mesma altura ±30 cm)
      const props = ents.filter(e => e.kind === 'prop' && e.position);
      const byK = new Map();
      for (const e of props) { if (/^(floor|roof|stairs|wall|terrain|fence)$/.test(e.primitive)) continue; const k = id(e); if (!byK.has(k)) byK.set(k, []); byK.get(k).push(e); }
      const nr = {};
      for (const [k, list] of byK) {
        if (list.length > 600) continue;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const a = list[i].position, b = list[j].position;
          // mesma rotação (as de costas uma para a outra são os dois lados de uma parede: tocha/sujeira em cada face)
          const dr = Math.abs((((list[i].rotation?.[1] || 0) - (list[j].rotation?.[1] || 0)) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
          if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.3 && Math.abs(a[1] - b[1]) < 0.3 && dr < 0.2) { const nm = k.split('|').slice(0, 3).join('|'); nr[nm] = (nr[nm] || 0) + 1; tot.near[nm] = (tot.near[nm] || 0) + 1; }
        }
      }
      // luzes duplicadas
      const lights = ents.filter(e => e.kind === 'light' && e.position);
      let ld = 0;
      for (let i = 0; i < lights.length; i++) for (let j = i + 1; j < lights.length; j++) { const a = lights[i].position, b = lights[j].position; if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.3) ld++; }
      tot.lights += ld;
      // pisos sobrepostos NA MESMA ALTURA (±3 mm → z-fighting) com área real (retângulos girados) > 0,3 m²; faixa da rua
      // 1,5 cm acima do asfalto, tapete sobre o piso etc. são camadas de propósito (não contam)
      const floors = props.filter(e => e.primitive === 'floor' && e.params?.w && e.params?.d);
      const inside = (e, x, z) => { const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry), dx = x - e.position[0], dz = z - e.position[2]; return Math.abs(dx * c - dz * s) < e.params.w / 2 - 0.01 && Math.abs(dx * s + dz * c) < e.params.d / 2 - 0.01; };
      const ovl = (A, B) => { const S = A.params.w * A.params.d < B.params.w * B.params.d ? A : B, O = S === A ? B : A, ry = S.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry), st = 0.1; let n = 0; for (let u = -S.params.w / 2 + st / 2; u < S.params.w / 2; u += st) for (let v = -S.params.d / 2 + st / 2; v < S.params.d / 2; v += st) if (inside(O, S.position[0] + u * c + v * s, S.position[2] - u * s + v * c)) n++; return n * st * st; };
      const fo = {};
      for (let i = 0; i < floors.length; i++) for (let j = i + 1; j < floors.length; j++) {
        const A = floors[i], B = floors[j];
        if (Math.abs(A.position[1] - B.position[1]) > 0.003) continue;
        if (Math.hypot(A.position[0] - B.position[0], A.position[2] - B.position[2]) > (Math.hypot(A.params.w, A.params.d) + Math.hypot(B.params.w, B.params.d)) / 2) continue;
        const ov = ovl(A, B);
        if (ov > 0.3) { const nm = A.name + ' × ' + B.name; fo[nm] = (fo[nm] || 0) + 1; tot.floors[nm] = (tot.floors[nm] || 0) + 1; if (ex.length < 30) ex.push({ map: type + ':' + size + ':' + seed, floor: nm, ov: Math.round(ov * 10) / 10, a: A.position, b: B.position }); }
      }
      // "em cima de" (centro de B dentro da caixa de A e acima da base de A)
      const pk = props.filter(e => /^pack:/.test(e.primitive || ''));
      for (const B of pk) for (const A of pk) {
        if (A === B || B.position[1] <= A.position[1] + 0.1 || B.position[1] > A.position[1] + 2.4) continue;
        const ida = A.primitive.slice(5), m0 = PACK[ida]; if (!m0) continue;
        const bx = G.itemBox(ida, A.position[0], A.position[2], A.rotation?.[1] || 0, -0.02);
        if (B.position[0] > bx.x0 && B.position[0] < bx.x1 && B.position[2] > bx.z0 && B.position[2] < bx.z1) {
          const idb = B.primitive.slice(5), nm = ida + ' ⟵ ' + idb; tot.onTop[nm] = (tot.onTop[nm] || 0) + 1;
          // o modelo de A já traz B: duplicata visual (um dentro do outro)
          const dup = (ida === 'desk-office' && /^(computer|monitor|laptop)/.test(idb)) || (TABLEWARE.has(ida) && A.params?.set !== false && /^food-/.test(idb))
            || (ida === 'tv-stand' && /tv/.test(idb)) || (ida === 'nightstand' && /lamp/.test(idb)) || (ida === 'candelabra' && /candle/.test(idb)) || (/bookshelf|library-shelf/.test(ida) && /book/.test(idb));
          if (dup) { tot.dupOnTop[nm] = (tot.dupOnTop[nm] || 0) + 1; if (ex.length < 30) ex.push({ map: type + ':' + size + ':' + seed, dupOnTop: nm, at: A.position }); }
        }
      }
      res[type + ':' + size + ':' + seed] = { n: ents.length, exact: exm, near: nr, lights: ld, floors: fo };
    }
    return { types, tot, ex, res };
  `, 1200000);
  const t = r.ok ? r.r.tot : null;
  const sum = o => Object.values(o).reduce((s, v) => s + v, 0);
  // mapas temáticos (Japão/Tóquio/cyberpunk) estão com outro pacote: listados, mas fora da conta do STRICT
  const skip = new RegExp('^(' + (E.SKIP_TYPES ?? 'japan-feudal|japan-modern|cyberpunk') + '):');
  const per = r.ok ? r.r.res : {};
  const bad = !t ? -1 : Object.entries(per).filter(([k, v]) => typeof v === 'object' && !skip.test(k)).reduce((s, [, v]) => s + sum(v.exact) + sum(v.near) + v.lights + sum(v.floors), 0) + sum(t.dupOnTop);
  return { pass: !!r.ok && (!E.STRICT || bad === 0), bad, tot: t, ex: r.ok ? r.r.ex : r.e, per: r.ok ? Object.fromEntries(Object.entries(r.r.res).filter(([, v]) => typeof v === 'string' || Object.keys(v.exact).length || Object.keys(v.near).length || v.lights || Object.keys(v.floors).length)) : null };
};
