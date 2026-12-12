// V8 P4: critério "0 programas via RENDER" — as facções (Zangão, um de armação de quitina e um de metal) em cena, depois do aquecimento
// (settleWarm) e com o hook PD instalado, ciclam parado/andando/correndo/atacando/morrendo nas 8 direções. Passa com 0 programas novos via RENDER
// (e 0 programas novos no total) entre o fim do aquecimento e o fim do ciclo. Env: Q (preset gráfico), IDS (roles/criaturas), STEP (ms por pose).
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  if (process.env.Q) await mainEval(page, `const app = window.vtt; const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} }); return 1;`, 60000);
  out.wait0 = await settleWarm(page);
  const pd = await mainEval(page, PD + '; return 1;', 60000); if (!pd.ok) throw new Error('PD: ' + pd.e);
  // 1) cria as três criaturas (o aquecimento do token é esperado: PRECOMPILE) e espera assentar
  const sp = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const WC = await import('/js/build/warCreatures.js');
    const t = app.cameras?.target?.toArray?.() || [0, 0, 0];
    const list = [['enxame', 'soldier'], ['enxame', 'sergeant'], ['sepulcro', 'soldier']];
    const ents = list.map(([f, r], i) => WC.factionCreatureToken(f, r, i, { x: t[0] + (i - 1) * 2.4, y: t[1], z: t[2], facing: 0 }));
    const r = await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 4000));
    return { ids: r.ids, names: ents.map(e => e.name), p: app.engine.renderer.info.programs.length };`, 90000);
  if (!sp.ok) throw new Error(sp.e);
  out.spawn = sp.r;
  out.wait1 = await settleWarm(page);
  const mk = await mainEval(page, `await new Promise(r => setTimeout(r, 1500)); return window.__pd.mark('cycle');`, 30000);
  out.mark = mk.r?.n;
  // 2) cicla: 8 direções × (parado, andando, correndo, atacando, morrendo); cada pose por STEP ms
  const STEP = +(process.env.STEP || 700);
  const cy = await mainEval(page, `
    const app = window.vtt, st = app.store, ids = ${JSON.stringify(sp.r.ids)};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const seen = {};
    const dm = id => { const v = app.scenes.view(id); if (!v) return null; for (const k of Object.keys(v)) { const o = v[k]; if (o && typeof o === 'object') { if ('curAnim' in o) return o; if (o.controller && 'curAnim' in o.controller) return o.controller; } } return null; };
    const note = () => { for (const id of ids) { const d = dm(id); if (d) (seen[id] ||= new Set()).add(d.curAnim); } };
    const base = {}; for (const id of ids) base[id] = st.entity(id).position.slice();
    for (let d = 0; d < 8; d++) {
      const f = d * Math.PI / 4;
      for (const id of ids) await st.updateEntity(id, { facing: f });
      await sleep(${STEP}); note();
      // andar e correr: passos curtos (velocidade) para a mesma direção
      for (const [spd, n] of [[0.35, 6], [0.9, 6]]) {
        for (let k = 0; k < n; k++) {
          for (const id of ids) { const p = base[id]; await st.updateEntity(id, { position: [p[0] + Math.sin(f) * spd * (k % 2 ? 0 : 1), p[1], p[2] + Math.cos(f) * spd * (k % 2 ? 0 : 1)] }); }
          await sleep(110); note();
        }
        for (const id of ids) await st.updateEntity(id, { position: base[id] });
        await sleep(300); note();
      }
      for (const nm of ['attack', 'hurt']) { for (const id of ids) await st.updateEntity(id, { anim: { name: nm } }); await sleep(${STEP}); note(); }
    }
    // morrendo: uma vez em cada criatura, e levanta de novo
    for (const id of ids) await st.updateEntity(id, { anim: { name: 'death' } });
    await sleep(2500); note();
    return { seen: Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v]])), p: app.engine.renderer.info.programs.length };`, 600000);
  if (!cy.ok) throw new Error(cy.e);
  out.cycle = cy.r;
  const rep = await mainEval(page, `
    const m = window.__pdMarks.cycle, log = window.__pdLog.slice(m.logLen);
    const R = window.vtt.engine.renderer.info.programs;
    return { newTotal: R.length - m.state.programs, render: log.filter(r => r.via === 'RENDER').map(r => ({ name: r.name, obj: r.obj, mat: r.mat, stack: (r.stack || []).slice(0, 6) })), precompile: log.filter(r => r.via === 'PRECOMPILE').length, frames: window.vtt.engine.renderer.info.render.frame - m.state.frame };`, 30000);
  out.report = rep.r;
  await page.screenshot({ path: `${outDir}/x8_p4_progs.png` });
  out.pass = !!rep.r && rep.r.render.length === 0 && rep.r.newTotal === 0 && Object.values(cy.r.seen).every(a => a.length >= 3);
  return out;
};
