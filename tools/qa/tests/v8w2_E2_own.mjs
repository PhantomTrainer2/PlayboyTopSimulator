// V8 pacote E2 (orçamento, custo próprio): desenhos (draw calls) e entidades de UMA oficina cyber (garagem nova) e de
// UMA loja cy-workshop (a que ela substitui no gerador), cada uma sozinha na cena, contra a cena vazia.
// O A/B de cidade inteira mistura o rearranjo aleatório do mapa (um lote novo muda o sorteio do resto); este teste mede
// só o custo do próprio lote, com a mesma câmera. Env: SIZE=small|medium|large (padrão small), SEED (padrão 1), Q (padrão alta).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'small', SEED = +(process.env.SEED || 1), Q = process.env.Q || 'alta';
  await mainEval(page, `const t = window.__t; await t.quality('${Q}'); await t.mods(); return 1;`, 120000);
  // câmera de cima (a mesma para os três casos): a oficina inteira cabe no quadro
  const view = async () => mainEval(page, `
    const t = window.__t; t.cam(0, 26, 9, 0, 0, 0); await t.sleep(5000);
    const m = await t.measure(90); return { calls: m.calls, frame: m.frame ?? null, n: Object.keys(window.vtt.store.scene?.entities || {}).length };`, 300000);
  const place = async (code) => mainEval(page, `
    const t = window.__t, st = t.app.store; await t.clear();
    const ents = structuredClone(await (async () => { ${code} })());
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await t.sleep(15000); return ents.length;`, 600000);
  const out = { SIZE, SEED, Q, rows: {} };
  out.rows.vazio = { ...((await view()).r || {}), ents: 0 };
  // LOT=1 (padrão): o lote da cidade ('cy-garage', versão enxuta); LOT=0: o estabelecimento completo ('cybergarage')
  const LOT = process.env.LOT !== '0';
  const g = await place(LOT
    ? `const t = window.__t; const G = await t.mods(); const r = G.EXTRA_BUILDINGS['cy-garage']({ origin: [0, 0], rotation: 0, seed: ${SEED}, size: '${SIZE}', theme: 'cyber', style: 'modern', baseY: 0 }); return r.entities;`
    : `const t = window.__t; const G = await t.mods(); const m = G.generateMap('cybergarage', { size: '${SIZE}', seed: ${SEED} }); return m.entities;`);
  out.rows.garagem = { ...((await view()).r || {}), ents: g.r ?? null, err: g.e ?? null };
  const w = await place(`const t = window.__t; const G = await t.mods(); const r = G.EXTRA_BUILDINGS['cy-workshop']({ origin: [0, 0], rotation: 0, seed: ${SEED}, size: '${SIZE}', theme: 'cyber', style: 'modern', baseY: 0 }); return r.entities;`);
  out.rows.oficinaSubstituida = { ...((await view()).r || {}), ents: w.r ?? null, err: w.e ?? null };
  const d = (k) => (out.rows[k].calls ?? 0) - (out.rows.vazio.calls ?? 0);
  out.delta = { garagem: d('garagem'), oficinaSubstituida: d('oficinaSubstituida') };
  out.deltaEnts = { garagem: (out.rows.garagem.ents ?? 0), oficinaSubstituida: (out.rows.oficinaSubstituida.ents ?? 0) };
  return out;
};
