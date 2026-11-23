// V8 W2 D5 (correção do circuito): gera restaurantes com e sem fusão de decoração (__dsNoMerge) e confere que
// nenhuma entidade ligada a circuito (extra.circuit / powered / circuit) some ou fica dentro de um pack:dining-set.
// Para cada circuito: nº de entidades ligadas nas duas versões tem de ser igual. Interruptor e 'light' ficam de fora.
// Env: CULTURES (padrão japanese,italian), SEEDS (padrão 1,2). Ex.: node run.mjs http://localhost:3750 tests/v8w2_D5_circuit.mjs out/d5c
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const CULTURES = (process.env.CULTURES || 'japanese,italian').split(',');
  const SEEDS = (process.env.SEEDS || '1,2').split(',').map(Number);
  const r = await mainEval(page, `
    const t = window.__t; const G = await t.mods();
    const circOf = e => e.circuit || e.extra?.circuit || null;
    const poweredOf = e => !!(e.circuit || e.powered || e.extra?.circuit || e.extra?.powered);
    const tally = ents => {
      const by = {}; let fusedWithCircuit = 0;
      for (const e of ents) {
        if (e.primitive === 'pack:dining-set') { if (poweredOf(e)) fusedWithCircuit++; continue; }
        // o id do grupo muda a cada geração (estab-…); compara pelo sufixo (andar:cômodo:circuito)
        const c0 = circOf(e); const c = c0 ? String(c0).replace(/^[^:]*-[^:]*:/, '') : null;
        if (c) by[c] = (by[c] || 0) + 1;
      }
      return { by, fusedWithCircuit, switches: ents.filter(e => e.interact?.type === 'switch').length, sets: ents.filter(e => e.primitive === 'pack:dining-set').length };
    };
    const out = [];
    for (const cul of ${JSON.stringify(CULTURES)}) for (const seed of ${JSON.stringify(SEEDS)}) {
      globalThis.__dsNoMerge = true;
      const a = G.generateMap('restaurant', { size: 'medium', seed, style: 'modern', culture: cul });
      globalThis.__dsNoMerge = false;
      const b = G.generateMap('restaurant', { size: 'medium', seed, style: 'modern', culture: cul });
      const A = tally(a.entities), B = tally(b.entities);
      const keys = [...new Set([...Object.keys(A.by), ...Object.keys(B.by)])];
      const mismatch = keys.filter(k => (A.by[k] || 0) !== (B.by[k] || 0)).map(k => ({ circuit: k, sem: A.by[k] || 0, com: B.by[k] || 0 }));
      out.push({ cul, seed, circuits: keys.length, poweredSemFusao: Object.values(A.by).reduce((s, x) => s + x, 0), poweredComFusao: Object.values(B.by).reduce((s, x) => s + x, 0), mismatch, fusedWithCircuit: B.fusedWithCircuit, switchesSem: A.switches, switchesCom: B.switches, sets: B.sets, entsSem: a.entities.length, entsCom: b.entities.length });
    }
    globalThis.__dsNoMerge = false;
    return out;
  `, 900000);
  const rows = r.r || [];
  if (!rows.length) return { pass: false, e: String(r.e || '').slice(0, 400) };
  const pass = rows.every(x => x.mismatch.length === 0 && x.fusedWithCircuit === 0 && x.switchesSem === x.switchesCom);
  return { pass, rows };
};
