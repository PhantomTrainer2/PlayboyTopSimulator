// V8 P-WAR (4.2) — as 5 facções nos mapas de guerra gerados (sem sala: só o gerador no navegador).
// Para cada tipo de guerra (war, war_cidade, war_industrial, war_deserto) × formato (classic, todas, random, cada conflito) conta
// as unidades por facção, as 5 Ordens da Vanguarda, as estátuas e confere o céu ('dusk' não existe mais) e o determinismo
// (mesma semente → mesmo mapa; formato clássico = formato vazio). pass = 5 facções no formato "todas" em cada tipo, 5 Ordens, estátuas.
import { mainEval } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    await import('/js/build/themes.js'); await import('/js/build/themeWar.js'); await import('/js/build/warMaps.js');
    const WF = await import('/js/characters/warFactions.js');
    const factionOf = e => {
      const r = e.media?.recipe; if (!r) return null;
      const id = r.clothes?.armor?.id || '', hat = r.acc?.hat?.id || '';
      if (id === 'vg_plate' || hat === 'vg_helm') return 'vanguarda';
      if (id === 'sc_plate' || hat === 'sc_helm') return 'sucata';
      if (id === 'rn_plate' || hat === 'rn_helm') return 'renegados';
      if (r.horror?.plates) return 'enxame';
      if (r.horror?.core) return 'sepulcro';
      return 'classico';
    };
    const types = ['war', 'war_cidade', 'war_industrial', 'war_deserto'], layouts = ['', 'classic', 'random', 'todas', ...WF.WAR_CONFLICTS.map(c => c.id).filter(x => x !== 'todas')];
    const out = {}, problems = [];
    for (const type of types) {
      out[type] = {};
      for (const layout of layouts) {
        const t0 = performance.now();
        const m = G.generateMap(type, { size: 'medium', seed: 7, layout });
        const ms = Math.round(performance.now() - t0), E = m.entities, toks = E.filter(e => e.kind === 'token');
        const by = {}; for (const e of toks) { const f = factionOf(e) || 'outro'; by[f] = (by[f] || 0) + 1; }
        const orders = new Set(toks.filter(e => factionOf(e) === 'vanguarda').map(e => e.media.recipe.clothes.armor.color || e.media.recipe.clothes.armor.c1 || JSON.stringify(e.media.recipe.clothes.armor)));
        const statues = E.filter(e => e.kind === 'prop' && e.primitive === 'pack:statue').map(e => e.params?.kind);
        const sky = m.scene.environment.skyPreset;
        const sig = JSON.stringify(E.map(e => [e.kind, e.primitive || e.name, e.position]));
        out[type][layout || '(vazio)'] = { ms, n: E.length, tokens: toks.length, by, orders: orders.size, statues: statues.length, statueKinds: [...new Set(statues)], sky, sig: sig.length + ':' + [...sig].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) };
        if (sky === 'dusk') problems.push(type + ' céu dusk');
        if (layout === 'todas') {
          for (const f of ['vanguarda', 'enxame', 'sepulcro', 'sucata', 'renegados']) if (!by[f]) problems.push(type + ' todas: sem ' + f);
          if (orders.size < 5) problems.push(type + ' todas: só ' + orders.size + ' Ordens');
          if (statues.length < 5) problems.push(type + ' todas: só ' + statues.length + ' estátuas');
        }
        if (!layout || layout === 'classic') { if (by.vanguarda || by.enxame || by.sepulcro || by.sucata || by.renegados) problems.push(type + ' ' + (layout || 'vazio') + ': facções no formato clássico'); if (statues.length) problems.push(type + ' clássico com estátuas'); }
      }
      if (out[type]['(vazio)'].sig !== out[type].classic.sig) problems.push(type + ': vazio != classic');
      const again = G.generateMap(type, { size: 'medium', seed: 7, layout: 'todas' });
      const a = JSON.stringify(again.entities.map(e => [e.kind, e.primitive || e.name, e.position])).length;
      if (a + '' !== out[type].todas.sig.split(':')[0]) problems.push(type + ': todas não determinístico');
    }
    return { ok: true, out, problems };`, 240000);
  if (!r.ok) throw new Error(r.e);
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  const summary = {};
  for (const [t, v] of Object.entries(r.r.out)) summary[t] = { todas: v.todas, classic: { by: v.classic.by, n: v.classic.n }, random: { by: v.random.by }, vg_sucata: { by: v.vg_sucata.by, statueKinds: v.vg_sucata.statueKinds } };
  return { problems: r.r.problems, summary, errors, pass: !r.r.problems.length && !errors.length };
};
