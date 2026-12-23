// V9 (3.2g, passo 0 do P4) — o tabuleiro elevado tapa a rua na visão de cima/órbita do mestre? E o corte de telhados que
// já existe (seletor de andar + `roof`/`roofHidden`) serve para escondê-lo sem código novo?
// Usa o viaduto de Tóquio (`jp-viaduct`) de uma cidade gerada: hoje ele não tem `level` nem `roof`; o teste só grava esses
// campos (dados) e mede o que a câmera desenha em cada modo. Prints: top_*.png e orb_*.png na pasta de saída.
// Uso (em tools/qa): GPU=1 node run.mjs http://localhost:3631 tests/y9_f3b_metro_corte.mjs out/y9_f3b_metro
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { writeFileSync } from 'node:fs';

const LIB = `
  const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
  const via = () => Object.values(st.scene.entities).find(e => /jp-viaduct/.test(e.primitive || ''));
  /** Malhas do viaduto que a câmera desenha (só-sombra e invisível não contam). */
  const drawn = () => {
    const v = app.scenes.view(via().id); let n = 0, all = 0, chain = true;
    for (let o = v.root; o; o = o.parent) if (!o.visible) chain = false;
    v.root.traverse(o => { if (!o.isMesh) return; all++; let vis = chain; for (let p = o; p && p !== v.root; p = p.parent) if (!p.visible) vis = false; if (vis && !o.material?.userData?.shadowOnly) n++; });
    return { drawn: n, meshes: all, shadowOnly: !!v._shadowOnly };
  };
`;
const run = (page, code, timeout = 120000) => mainEval(page, LIB + code, timeout).then(r => { if (!r.ok) throw new Error(r.e); return r.r; });

export default async ({ page, base, outDir }) => {
  const out = { steps: {} };
  const save = () => writeFileSync(outDir + '/corte.json', JSON.stringify(out, null, 1));
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  out.setup = await run(page, `
    const t = window.__t; await t.quality('media'); // 'alta' derrubou a aba uma vez (Target crashed) no print
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await wait(1500);
    const g = await t.gen('japan-modern', { size: 'small', seed: 3, night: false });
    const m = g.map, flat = {};
    for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat['vision.globalLight'] = true; flat.bounds = m.scene.bounds;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    await wait(15000);
    const v = via();
    return v ? { pos: v.position, l: v.params.l, w: v.params.w, level: v.level ?? null, roof: !!v.roof } : null;
  `, 900000);
  if (!out.setup) { out.pass = false; out.err = 'mapa sem jp-viaduct'; return out; }
  const [vx, , vz] = out.setup.pos;
  // um token na rua, embaixo do tabuleiro, selecionado pelo mestre
  out.token = await run(page, `
    const { createEntity } = await import('/js/shared/entities.js');
    const tk = createEntity('token', { name: 'Sob o viaduto', position: [${vx} + 5, 0.06, ${vz} + 0.3] });
    await st.createEntities([tk]); await wait(2500);
    app.interaction.select?.([tk.id]);
    return tk.id;
  `);
  const cam = async (kind) => run(page, kind === 'top'
    ? `window.__t.cam(${vx}, 62, ${vz} + 0.5, ${vx}, 0, ${vz}); await window.__t.frames(40); return true;`
    : `window.__t.cam(${vx} + 24, 30, ${vz} + 30, ${vx}, 3, ${vz}); await window.__t.frames(40); return true;`);
  const shot = async (name, code) => {
    out.steps[name] = await run(page, code + ` await wait(900); await window.__t.frames(30); return { ...drawn(), manual: app.levels.manual, roofMode: app.settings.roofMode || 'xray', widget: [...(app.levels.widget?.querySelectorAll('button') || [])].map(b => b.textContent), widgetShown: app.levels.widget?.style.display !== 'none' };`);
    for (const k of ['top', 'orb']) { await cam(k); await page.waitForTimeout(700); await page.screenshot({ path: `${outDir}/${k}_${name}.png` }); }
    save();
  };
  await shot('1_hoje_auto', `app.levels.manual = null;`);
  await shot('2_hoje_T', `app.levels.manual = 0;`);
  await run(page, `await st.updateEntities([{ id: via().id, changes: { level: 2, roof: true, roofHidden: false } }]); await wait(3000); return true;`);
  await shot('3_roof_auto', `app.levels.manual = null; app.levels._renderWidget();`);
  await shot('4_roof_T', `app.levels.manual = 0;`);
  await shot('5_roofHidden', `app.levels.manual = null; await st.updateEntities([{ id: via().id, changes: { roofHidden: true } }]);`);
  await shot('6_volta', `await st.updateEntities([{ id: via().id, changes: { roofHidden: false } }]);`);
  const s = out.steps;
  out.checks = {
    hojeTapa: s['1_hoje_auto'].drawn > 0 && s['2_hoje_T'].drawn > 0,
    seletorT: s['4_roof_T'].drawn === 0,
    botaoTelhado: s['5_roofHidden'].drawn === 0,
    autoMantem: s['3_roof_auto'].drawn > 0,
    volta: s['6_volta'].drawn > 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  save();
  return out;
};
