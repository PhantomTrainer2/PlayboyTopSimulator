// V8 pacote B (Japão feudal e Tóquio) — contagem sem renderizar: entidades, props e NPCs por mapa, tamanho e semente.
// Compara o servidor atual com o da cópia do HEAD (ex.: base em outra porta) pelo mesmo teste.
// CFG="japan-feudal:medium:4,japan-modern:medium:4" (padrão: feudal e Tóquio, tamanhos médio e grande, sementes 4-6)
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (e) { console.warn('[t] themeCity', e.message); } return 1;`, 120000);
  const CFG = (process.env.CFG || 'japan-feudal:medium:4,japan-feudal:medium:5,japan-feudal:medium:6,japan-modern:medium:4,japan-modern:medium:5,japan-modern:medium:6').split(',');
  const out = [];
  for (const c of CFG) {
    const [type, size, seed] = c.split(':');
    const r = await mainEval(page, `
      const G = await import('/js/engine/generators.js');
      const m = G.generateMap('${type}', { size: '${size}', seed: ${seed} });
      const E = m.entities, P = E.filter(e => e.kind === 'prop');
      const prim = {}; for (const p of P) { const k = String(p.primitive || '').replace(/^pack:/, ''); prim[k] = (prim[k] || 0) + 1; }
      const fused = P.filter(p => p.primitive === 'pack:jp-set');
      const fusedItems = fused.reduce((a, p) => a + (p.params?.items?.length || 0), 0);
      const pick = re => Object.entries(prim).filter(([k]) => re.test(k)).reduce((a, [, v]) => a + v, 0);
      const toks = E.filter(e => e.kind === 'token');
      return { n: E.length, props: P.length, tokens: toks.length, students: toks.filter(t => t.npc?.role === 'student').length,
        cat: prim['cat-jp'] || 0, trash: prim['trash-bags'] || 0, wires: prim['power-wires'] || 0, fusedSets: fused.length, fusedItems,
        sakura: prim['sakura'] || 0, matsu: prim['matsu'] || 0, momiji: prim['momiji'] || 0, ginkgo: prim['ginkgo'] || 0, pine: prim['pine'] || 0,
        fields: prim['flower-field'] || 0, bamboo: pick(/^bamboo/), sugi: prim['sugi'] || 0, niwaki: prim['niwaki'] || 0,
        jpPrims: Object.keys(prim).length, propsTotal: P.length, ents: E.length };`, 240000);
    out.push({ cfg: c, ...(r.r || { err: String(r.e).slice(0, 300) }) });
  }
  return { out, pass: out.every(o => !o.err) };
};
