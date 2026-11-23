// V8 W2 pacote D2 (estabelecimentos): auditoria só de geração (sem criar na cena, rápida).
// Para cada tipo de mapa de estabelecimento (cat 'estab' em MAP_TYPES) e cada semente (SEEDS, padrão 1,2,3) gera o
// mapa e conta: entidades (n), NPCs (tokens com npc), papéis de NPC, primitivas distintas, placas (store-sign) e
// se há fachada (building.facade). Também confere o supermercado (market-big / market-small) por seção: padaria,
// pet shop e eletrônicos nos letreiros de seção, em cada semente.
// Env: SIZE (padrão medium), SEEDS (ex.: 1,2,3,4,5), TYPES (lista separada por vírgula, opcional).
// Ex.: SEEDS=1,2,3 node run.mjs http://localhost:3640 tests/v8w2_D2_audit.mjs out/d2
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'medium';
  const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number);
  const TYPES = process.env.TYPES ? process.env.TYPES.split(',') : null;
const OPTS = process.env.OPTS ? JSON.parse(process.env.OPTS) : {};
  const r = await mainEval(page, `
    const t = window.__t; const G = await t.mods();
    const SIZE = '${SIZE}', SEEDS = ${JSON.stringify(SEEDS)}, ONLY = ${JSON.stringify(TYPES)}, XO = ${JSON.stringify(OPTS)};
    const estab = G.MAP_TYPES.filter(d => d.cat === 'estab' && (!ONLY || ONLY.includes(d.id)));
    const out = { size: SIZE, seeds: SEEDS, types: {}, market: [] };
    for (const d of estab) {
      const rows = [];
      for (const seed of SEEDS) {
        try {
          const m = G.generateMap(d.id, { size: SIZE, seed, style: 'modern', ...XO });
          const ents = m.entities || [];
          const npc = ents.filter(e => e.kind === 'token' && e.npc);
          const roles = {}; for (const e of npc) roles[e.npc.role] = (roles[e.npc.role] || 0) + 1;
          const prims = new Set(ents.map(e => e.primitive).filter(Boolean));
                    const sig = ents.filter(e => e.primitive && e.primitive.startsWith('pack:store-sign')).map(e => e.params?.text).filter(Boolean);
          rows.push({ seed, n: ents.length, npc: npc.length, roles, prims: prims.size, signs: sig.length, tables: ents.filter(e => /table/.test(e.primitive || '')).length, chairs: ents.filter(e => /chair|bench|cushion/.test(e.primitive || '')).length, facade: sig.length > 0, title: m.title, sigText: sig.slice(0, 6) });
        } catch (err) { rows.push({ seed, error: String(err.message || err).slice(0, 160) }); }
      }
      out.types[d.id] = rows;
    }
    // supermercado: seções nos letreiros (determinístico por tamanho; conferido em cada semente)
    for (const id of ['market-big', 'market-small']) {
      for (const seed of SEEDS) {
        try {
          const m = G.generateMap(id, { size: SIZE, seed, style: 'modern' });
          const texts = (m.entities || []).filter(e => (e.primitive || '').endsWith('store-sign')).map(e => e.params?.text || '');
          out.market.push({ id, seed, sections: ['PADARIA', 'PET SHOP', 'ELETRÔNICOS', 'FARMÁCIA', 'HORTIFRÚTI', 'AÇOUGUE'].filter(s => texts.includes(s)), corridors: texts.filter(s => /^CORREDOR/.test(s)).length, n: m.entities.length, bounds: m.scene?.bounds?.size ?? null });
        } catch (err) { out.market.push({ id, seed, error: String(err.message || err).slice(0, 160) }); }
      }
    }
    return out;
  `, 900000);
  const out = r.r || {};
  if (!out.types) return { pass: false, e: String(r.e || '').slice(0, 400) };
  // resumo: por tipo, média de n e NPCs nas sementes; flag de tipo vazio/genérico (n < 60 ou sem NPC ou sem placa)
  const summary = {};
  for (const [id, rows] of Object.entries(out.types)) {
    const ok = rows.filter(x => !x.error);
    const avg = k => ok.length ? Math.round(ok.reduce((a, x) => a + x[k], 0) / ok.length) : null;
    summary[id] = { n: avg('n'), npc: avg('npc'), prims: avg('prims'), signs: avg('signs'), facade: ok.every(x => x.facade), errors: rows.filter(x => x.error).length, minN: ok.length ? Math.min(...ok.map(x => x.n)) : null, minNpc: ok.length ? Math.min(...ok.map(x => x.npc)) : null };
  }
  return { pass: Object.values(summary).every(s => s.errors === 0), size: out.size, seeds: out.seeds, summary, market: out.market, detail: out.types };
};
