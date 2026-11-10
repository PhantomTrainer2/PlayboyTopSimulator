// V6 (item 3) — água embaixo de terra não é desenhada nem povoada:
//  - superfície (engine/water.js): o oceano já tira do índice os quadrados dentro da ilha; aqui entra o teste do TERRENO
//    acima do nível (morro/relevo pintado dentro do mar, de um lago ou de um rio) → WaterSurface.setCoverTest;
//  - bacia (water/basin.js): BASIN_HOOKS.buried(x, z, nível) — corais, algas, pedras, troncos e peixes não nascem onde o
//    terreno fica acima da água (ambiente que não dá para alcançar).
// Tudo refeito só quando um terreno ou uma água muda (espera de 300 ms); nada por quadro.
import { BASIN_HOOKS } from './basin.js';

const MARGIN = 0.3; // acima da maior onda: o morro cobre a água de verdade

export function installLandCut(app) {
  const sc = app.scenes;
  let terr = [];
  let timer = 0;

  function refresh() {
    terr = [];
    for (const tv of sc.viewsOf('terrain')) {
      if (!tv.heights || !Number.isFinite(tv.minX) || !Number.isFinite(tv.size) || !tv.root?.visible) continue;
      let mx = -Infinity;
      const H = tv.heights;
      for (let i = 0; i < H.length; i++) if (H[i] > mx) mx = H[i];
      terr.push({ tv, maxY: mx * tv.hRange + tv.hOffset, x0: tv.minX, z0: tv.minZ, x1: tv.minX + tv.size, z1: tv.minZ + tv.size });
    }
    apply();
  }

  /** Terreno acima de `level` (+ margem) em todos os cantos e no centro da caixa? */
  function covers(x0, z0, x1, z1, level) {
    const k = level + MARGIN;
    for (const t of terr) {
      if (t.maxY <= k || x0 < t.x0 || z0 < t.z0 || x1 > t.x1 || z1 > t.z1) continue;
      const tv = t.tv;
      if ((tv.surfaceHeightAt(x0, z0) ?? -1e9) > k && (tv.surfaceHeightAt(x1, z0) ?? -1e9) > k && (tv.surfaceHeightAt(x0, z1) ?? -1e9) > k
        && (tv.surfaceHeightAt(x1, z1) ?? -1e9) > k && (tv.surfaceHeightAt((x0 + x1) / 2, (z0 + z1) / 2) ?? -1e9) > k) return true;
    }
    return false;
  }

  function apply() {
    for (const v of sc.viewsOf('water')) {
      const w = v.water;
      if (!w?.setCoverTest || !v.e?.position) continue;
      const need = terr.some(t => t.maxY > v.e.position[1] + MARGIN);
      if (need) w.setCoverTest(covers);
      else if (w._cover) w.setCoverTest(null);
      // decoração/peixes da bacia refeitos sem o que ficou embaixo de terra (só se há terreno acima desta água)
      const buried = terr.some(t => t.maxY > v.e.position[1]);
      if (v.basin && (buried || v._lcBuried)) { v.basin.key = ''; v.basin.oceanCell = null; try { v.basin.update(v.e); } catch (err) { console.warn('[água] bacia', err); } }
      v._lcBuried = buried;
    }
  }

  // decoração submersa: terreno acima da água naquele ponto = enterrada
  BASIN_HOOKS.buried = (x, z, level) => {
    for (const t of terr) {
      if (t.maxY <= level || x < t.x0 || z < t.z0 || x > t.x1 || z > t.z1) continue;
      const y = t.tv.surfaceHeightAt(x, z);
      if (y !== null && y > level) return true;
    }
    return false;
  };
  BASIN_HOOKS.version = 0;

  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { try { refresh(); BASIN_HOOKS.version++; } catch (err) { console.warn('[água] terra por cima', err); } }, 300); };
  const watch = e => { if (e?.kind === 'terrain' || e?.kind === 'water') schedule(); };
  sc.on('entity.added', watch);
  sc.on('entity.changed', watch);
  sc.on('entity.removed', (id, kind) => { if (kind === 'terrain' || kind === 'water') schedule(); });
  sc.on('loaded', schedule);
  schedule();
  return { refresh, covers };
}
