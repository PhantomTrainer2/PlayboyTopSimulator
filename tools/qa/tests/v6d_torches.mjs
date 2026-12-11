// V6 pacote D — item 16 ("tochas flutuando nos parques das vilas") e luzes sem suporte, só pela saída dos geradores.
// Para cada mapa (vários tamanhos/sementes):
//  - tocha de parede (pack:torch-wall): o suporte do modelo fica de 1,55 a 1,8 m acima da origem → a origem tem que
//    estar no chão e haver uma parede (ou muro/paliçada/torre) atrás dela (≤ 0,35 m) cobrindo essa altura;
//  - luz com chama (Tocha/Lampião/Velas/Braseiro/Fogueira/Lareira/Forja): precisa de um objeto que a "segure" a ≤ 0,8 m
//    (tocha, braseiro, vela, candelabro, lareira, fogueira, poste…), senão é uma luz no ar sem fonte visível.
// Env: MAPS (lista separada por vírgula), SIZES (small,medium,large), SEEDS (1..5). Saída: pass = zero problemas.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const E = process.env;
  const MAPS = (E.MAPS || 'village,horror-village,medieval-city,tavern,dungeon,church,monster-camp,city,horror-city,graveyard,camp,puzzle-dungeon').split(',');
  const SIZES = (E.SIZES || 'small,medium,large').split(','), SEEDS = (E.SEEDS || '1,2,3,4,5').split(',');
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); await import('/js/build/city.js');
    const FLAME = /tocha|lampi|vela|braseiro|fogueira|lareira|forja|fogo|candelabro|lustre/i;
    const HOLDER = /torch-wall|brazier|candle|candelabra|chandelier|fireplace|campfire|bonfire|fire-pit|streetlight|lamp|lantern|forge|stove|oven|altar|ritual|cauldron|tent|pyre|furnace|shrine|ceiling/i;
    const out = {}, worst = [];
    let total = 0, torches = 0;
    for (const type of ${JSON.stringify(MAPS)}) for (const size of ${JSON.stringify(SIZES)}) for (const seed of ${JSON.stringify(SEEDS)}) {
      let m; try { m = G.generateMap(type, { size, seed, night: true, ...(${JSON.stringify(process.env.RELIEF || "")} ? { relief: ${JSON.stringify(process.env.RELIEF || "")} } : {}) }); } catch (e) { out[type + ':' + size + ':' + seed] = 'ERRO ' + e.message; continue; }
      const E = m.entities;
      const walls = E.filter(e => e.kind === 'wall' || e.kind === 'door' || e.kind === 'window');
      const props = E.filter(e => e.kind === 'prop' && e.position);
      // V8: objetinhos da vila (postes 'pack:vv-prop' k=lamp, etc.) vêm FUNDIDOS num 'pack:tower-decor' por célula; expande para posições do mundo (rotação 0)
      const holders = props.slice();
      for (const p of props) if (p.primitive === 'pack:tower-decor') for (const it of p.params?.items || []) holders.push({ primitive: it.id, params: it.p, position: [p.position[0] + it.x, p.position[1] + it.y, p.position[2] + it.z] });
      const probs = [];
      // muros e paliçadas feitos de props (fence/muralha/torre/paliçada): caixa aproximada pelos params
      const solidProps = props.filter(p => /^(fence|pack:(palisade|wall-|castle|tower|gate|watchtower)|castle:|wall)/.test(p.primitive || '') || /muralha|muro|paliçada|torre|portão/i.test(p.name || ''));
      const wallBehind = (x, y0, y1, z, ry) => {
        // ponto 0,2 m atrás da tocha (−Z local)
        const bx = x - Math.sin(ry) * 0.2, bz = z - Math.cos(ry) * 0.2;
        for (const w of walls) {
          const ax = w.a[0], az = w.a[1], dx = w.b[0] - ax, dz = w.b[1] - az, L2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((bx - ax) * dx + (bz - az) * dz) / L2));
          const d = Math.hypot(bx - ax - dx * t, bz - az - dz * t);
          const bot = w.bottom || 0, top = bot + (w.kind === 'wall' ? (w.height ?? 3) : w.kind === 'door' ? (w.height ?? 2.2) + 0.6 : (w.sill ?? 0.9) + (w.height ?? 1.2) + 0.6);
          if (d <= (w.thickness ?? 0.2) / 2 + 0.25 && bot <= y0 + 0.05 && top >= y1 - 0.05) return w.kind + ':' + (w.name || '');
        }
        for (const p of solidProps) if (Math.hypot(p.position[0] - bx, p.position[2] - bz) < Math.max(1.2, (p.params?.length || 0) / 2 + 0.3)) return 'prop:' + (p.name || p.primitive);
        return null;
      };
      for (const t of props.filter(p => p.primitive === 'pack:torch-wall')) {
        torches++;
        const [x, y, z] = t.position, ry = t.rotation?.[1] || 0;
        const y0 = y + 1.55, y1 = y + 2.0; // suporte e cabo do modelo
        const w = wallBehind(x, y0, y1, z, ry);
        if (!w) probs.push({ what: 'tocha sem parede', name: t.name, y: y, p: [x, z].map(v => Math.round(v * 10) / 10), g: String(t.groupId || '').slice(0, 10) });
      }
      for (const l of E.filter(e => e.kind === 'light' && e.position && FLAME.test(e.name || ''))) {
        const [x, y, z] = l.position;
        // V8: os postes de lampião da vila são 'pack:vv-prop' com params.k='lamp' (o nome do modelo está em k) e a luz da forja fica ~0,82 m à frente da forja
        const h = holders.find(p => HOLDER.test((p.primitive || '') + ' ' + (p.params?.k || '') + ' ' + (p.params?.kind || '')) /* V8: pack:inn-decor guarda o modelo em params.kind (ex.: 'wall-lantern' do portão do horror-village) */ && Math.hypot(p.position[0] - x, p.position[2] - z) < (/chandelier/.test(p.primitive || '') ? 2.2 : 1.0) && Math.abs(p.position[1] - y) < 3);
        if (!h) probs.push({ what: 'luz sem fonte', name: l.name, y: Math.round(y * 100) / 100, p: [x, z].map(v => Math.round(v * 10) / 10), g: String(l.groupId || '').slice(0, 10) });
      }
      total += probs.length;
      const by = {}; for (const q of probs) { const k = q.what + ' · ' + q.name; by[k] = (by[k] || 0) + 1; }
      out[type + ':' + size + ':' + seed] = { n: E.length, probs: probs.length, by };
      if (probs.length && worst.length < 30) worst.push(...probs.slice(0, 3).map(q => ({ map: type + ':' + size + ':' + seed, ...q })));
    }
    return { total, torches, out, worst };
  `, 900000);
  return { r, pass: !!r.ok && r.r.total === 0 };
};
