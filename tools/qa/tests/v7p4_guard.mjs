// V7-P4: proteção do agrupamento de construções (engine/staticLots.js). Força os dois gatilhos (exceção na
// montagem e quadro de montagem > 500 ms) numa cidade gerada e confere: lote desligado, malhas originais de volta
// (sem lotHidden e visíveis), aviso na tela. Pass se os dois gatilhos desligarem e a cena segue com paredes visíveis.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('city', { size: 'medium', seed: 3, night: false });
    window.vtt.engine.settings.staticLots = true;
    for (let i = 0; i < 60 && !(window.vtt.scenes._lots?.batches.size); i++) await t.sleep(250);
    const sc = window.vtt.scenes; const walls = () => sc.viewsOf('wall');
    const snap = () => { const w = walls(); return { paredes: w.length, lotadas: w.filter(v => v.mesh?.userData.lotHidden).length,
      escondidasSemLote: w.filter(v => v.mesh && !v.mesh.visible && !v.mesh.userData.lotHidden).length, lotes: sc._lots ? sc._lots.batches.size : -1 }; };
    const before = snap();
    const out = { antes: before, gatilhos: {} };
    // gatilho 1: exceção durante a montagem
    const L = sc._lots; const origRebuild = L._rebuild.bind(L);
    const k1 = [...L.groups.keys()][0] || null;
    L._rebuild = () => { throw new Error('V7-P4 teste: falha forçada'); };
    if (k1) { L.dirty.add(k1); L.flush(); }
    else { const w = walls().find(v => v.mesh); L.markDirty(w); L.flush(); }
    out.gatilhos.excecao = { off: L.off, motivo: L.offReason, depois: snap(), toast: !!document.querySelector('.toast') };
    // reabre para o gatilho 2 (agrupamento volta a montar)
    L._rebuild = origRebuild; L.off = false; L.offReason = null;
    window.vtt.engine.settings.staticLots = true; await t.sleep(800);
    const mid = snap();
    // gatilho 2: montagem de um quadro passa de 500 ms
    L._rebuild = (key) => { const t0 = performance.now(); while (performance.now() - t0 < 520); return origRebuild(key); };
    const w2 = walls().find(v => v.mesh && !v.mesh.userData.lotHidden) || walls().find(v => v.mesh);
    L.markDirty(w2); L.flush();
    out.gatilhos.quadroLongo = { off: L.off, motivo: L.offReason, antesDoGatilho: mid, depois: snap() };
    L._rebuild = origRebuild;
    // sync() com o agrupamento desligado não deve religar nem perder paredes
    await t.sleep(600);
    out.depoisSync = snap();
    out.pass = out.gatilhos.excecao.off === true && out.gatilhos.quadroLongo.off === true
      && out.gatilhos.excecao.depois.escondidasSemLote === 0 && out.gatilhos.excecao.depois.lotadas === 0
      && out.gatilhos.quadroLongo.depois.escondidasSemLote === 0 && out.gatilhos.quadroLongo.depois.lotadas === 0;
    return out;`, 600000);
  // mainEval devolve o envelope {ok, r, e}: o resultado do teste é r.r (ou o erro, se a página falhou)
  return r.ok ? r.r : { error: r.e };
};
