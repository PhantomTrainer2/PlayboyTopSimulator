// V7 pacote R — item 11 ("os banners das casas ficam estáticos ao invés de se mover com as portas"): estandartes,
// tapeçarias e bandeiras não podem ficar pendurados na frente de uma porta (a folha abre e o pano fica no ar).
// Varre a saída dos geradores (vilas, cidade medieval, taverna, Japão feudal, igreja, acampamento, estabelecimentos
// medievais) e mede, para cada pano, se ele cobre o vão de alguma porta do mesmo andar.
// OLD=1 → roda com public/js/build/establishments.js do último commit (comparação antes/depois).
// Saída: pass = zero panos sobre portas (no código novo).
import { joinAsGM, mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base }) => {
  if (process.env.OLD) await routeSwap(page, {}, ['build/establishments.js']);
  await joinAsGM(page, base);
  const E = process.env;
  const MAPS = (E.MAPS || 'village,medieval-city,tavern,japan-feudal,church,monster-camp,horror-village').split(',');
  const SIZES = (E.SIZES || 'small,medium,large').split(','), SEEDS = (E.SEEDS || '1,2,3,4').split(',');
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    const EST = await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); await import('/js/build/city.js'); await import('/js/build/medieval.js'); await import('/js/build/themeFeudal.js'); await import('/js/build/monsterCamp.js');
    const W = { banner: 1.0, 'castle-banner': 0.9, tapestry: 1.9, 'tribe-banner': 1.1, noren: 1.2, 'papel-picado': 1.6 };
    const isCloth = p => /^pack:(banner|castle-banner|tapestry|tribe-banner|noren|papel-picado)$/.test(p.primitive || '');
    const check = (ents) => {
      const doors = ents.filter(e => e.kind === 'door' && e.a && e.b);
      const probs = [];
      let n = 0;
      for (const p of ents.filter(e => e.kind === 'prop' && e.position && isCloth(e))) {
        n++;
        const id = p.primitive.slice(5), w = W[id] || 1, ry = p.rotation?.[1] || 0;
        const [x, y, z] = p.position;
        // eixo do pano (X local girado): (cos ry, -sin ry)
        const ux = Math.cos(ry), uz = -Math.sin(ry);
        for (const d of doors) {
          if (Math.abs((d.bottom || 0) - y) > 1.2) continue;
          if (id === 'noren' && /sliding|shoji|fusuma/.test(d.doorType || '')) continue; // noren na porta de correr é o certo
          const ax = d.a[0], az = d.a[1], dx = d.b[0] - ax, dz = d.b[1] - az, L = Math.hypot(dx, dz) || 1;
          const tx = dx / L, tz = dz / L;
          // distância do pano à linha da porta
          const off = Math.abs((x - ax) * tz - (z - az) * tx);
          if (off > 0.45) continue;
          // sobreposição ao longo da porta (pano paralelo à parede)
          const c = (x - ax) * tx + (z - az) * tz, half = (w / 2) * Math.abs(ux * tx + uz * tz);
          const ov = Math.min(L, c + half) - Math.max(0, c - half);
          if (ov > 0.08) probs.push({ cloth: id, door: d.name, type: d.doorType || 'comum', ov: Math.round(ov * 100) / 100, p: [x, z].map(v => Math.round(v * 10) / 10) });
        }
      }
      return { n, probs };
    };
    const out = {}, worst = [];
    let total = 0, cloths = 0;
    for (const type of ${JSON.stringify(MAPS)}) for (const size of ${JSON.stringify(SIZES)}) for (const seed of ${JSON.stringify(SEEDS)}) {
      let m; try { m = G.generateMap(type, { size, seed }); } catch (e) { out[type + ':' + size + ':' + seed] = 'ERRO ' + e.message; continue; }
      const c = check(m.entities);
      cloths += c.n; total += c.probs.length;
      out[type + ':' + size + ':' + seed] = { n: c.n, probs: c.probs.length };
      if (c.probs.length && worst.length < 20) worst.push(...c.probs.slice(0, 3).map(q => ({ map: type + ':' + size + ':' + seed, ...q })));
    }
    // estabelecimentos medievais avulsos (cada um com várias sementes)
    const types = ['restaurant', 'shop', 'market-small', 'market-big', 'school', 'library', 'hospital', 'butcher', 'mall'];
    for (const t of types) for (const seed of [1, 2, 3, 4, 5, 6]) {
      let m; try { m = EST.generateEstablishment(t, { seed: t + seed, style: 'medieval', size: ['small', 'medium', 'large'][seed % 3] }); } catch (e) { out['est:' + t + ':' + seed] = 'ERRO ' + e.message; continue; }
      if (!m?.entities) continue;
      const c = check(m.entities);
      cloths += c.n; total += c.probs.length;
      out.estOk = (out.estOk || 0) + 1;
      if (c.probs.length) { out['est:' + t + ':' + seed] = { n: c.n, probs: c.probs.length }; if (worst.length < 30) worst.push(...c.probs.slice(0, 2).map(q => ({ map: 'est:' + t + ':' + seed, ...q }))); }
    }
    return { total, cloths, worst, estOk: out.estOk || 0, estErr: Object.entries(out).filter(([k, v]) => /^est:/.test(k) && typeof v === 'string').slice(0, 3), out };
  `, 900000);
  const res = r.ok ? r.r : { err: r.e };
  return { ...res, pass: r.ok && res.total === 0 && res.cloths > 0 && res.estOk > 0 };
};
