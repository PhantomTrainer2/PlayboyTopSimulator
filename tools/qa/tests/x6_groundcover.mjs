// V8 (P1 + P2 / CLAUDE V5 4.1 e 4.4) — cobertura de solo (trevo, musgo, folhas/pétalas caídas) e densidade própria da vegetação.
// Gera uma vila medieval e um mapa japonês e confere:
//  - instâncias dos novos tipos > 0 (stats().cover), nada perdido por falta de páginas (lostLayer.cover);
//  - desenhos da flora <= 14 (stats().drawCalls e meshes visíveis do floraGroup);
//  - A/B no mesmo processo (ring.coverK 1 x 0): chamadas de desenho e tempo de quadro;
//  - P2: floraDensity (baixa/ultra/auto) muda instâncias/raio do anel em tempo real, persiste em settings.graphics + localStorage,
//    e NÃO muda com a troca de preset; 0 programas de shader nascem no quadro (PD: via RENDER) ao trocar a densidade e ao andar.
// Fotos de perto do chão em tools/qa/out/x6_groundcover/ (vila: v-*.png, Japão: j-*.png).
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

// como genMap (x5_v1_lib), mas em lotes menores e com nova tentativa: com o PC carregado o ack do servidor passa de 15 s
async function genMap(page, type, seed) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    try { await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); } catch (e) { }
    const m = G.generateMap(${JSON.stringify(type)}, { size: 'small', seed: ${seed} });
    for (let i = 0; i < m.entities.length; i += 120) { const part = m.entities.slice(i, i + 120); for (let k = 0; ; k++) { try { await st.createEntities(part); break; } catch (e) { if (k >= 3) throw e; await new Promise(r => setTimeout(r, 3000)); } } }
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    await new Promise(r => setTimeout(r, 5000));
    const tv = app.scenes.viewsOf('terrain')[0];
    return { n: m.entities.length, bounds: m.scene?.bounds || null, terrain: tv ? { size: tv.size, res: tv.res } : null };`, 300000);
}

const FLORA = `const app = window.vtt, tv = app.scenes.viewsOf('terrain')[0], fl = tv.flora;`;

async function phase(page, outDir, tag, mapType, seed, out, msgs) {
  const o = out[tag] = {};
  await joinAsGM(page, out.base);
  await setup(page, { Q: 'alta' });
  o.gen = await genMap(page, mapType, seed);
  o.settle = await settleWarm(page, 90000);
  await ev(page, PD, 30000);
  // vista alta no centro: enche o anel
  const look = (pos, tgt, wait = 3500) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); const c = app.engine.camera; return [c.position.x, c.position.y, c.position.z];`, 60000);
  await look([0.1, 14, 18], [0, 0, 0], 7000);
  const info = () => ev(page, `${FLORA} const s = fl.stats(); let vis = 0; for (const L of fl.layers) if (L.mesh.visible) vis++;
    let meshes = 0; tv.floraGroup.traverse(m => { if (m.isMesh && m.visible) meshes++; });
    return { cover: s.cover, perCover: s.perLayer.cover, instances: s.instances, drawCalls: s.drawCalls, meshesVisible: meshes, layersVisible: vis, lostCover: s.lostLayer.cover, lostLayers: s.lostLayer, gen: s.gen, coverTrisPerInst: fl.layers.find(L => L.name === 'cover').geo.index.count / 3, coverVertsPerInst: fl.layers.find(L => L.name === 'cover').geo.attributes.position.count, lost: s.lost, overflow: s.overflow, pending: s.pending, radius: s.radius, density: s.density, biome: s.biome, perLayer: s.perLayer, hwmCover: fl.layers.find(L => L.name === 'cover').hwm + '/' + fl.layers.find(L => L.name === 'cover').pages };`);
  o.stats = await info();

  // ---- A/B (cobertura ligada x desligada): chamadas de desenho e tempo médio de quadro
  const meas = () => ev(page, `${FLORA} const R = app.engine.renderer; R.info.autoReset = false; R.info.reset(); const dts = []; let last = performance.now(); let n = 0;
    await new Promise(res => { const f = () => { const t = performance.now(); dts.push(t - last); last = t; if (++n >= 90) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const calls = R.info.render.calls / n, tris = R.info.render.triangles / n; R.info.autoReset = true; dts.shift(); dts.sort((a, b) => a - b);
    return { calls: +calls.toFixed(1), tris: Math.round(tris), p50: +dts[dts.length >> 1].toFixed(1), p95: +dts[Math.floor(dts.length * 0.95)].toFixed(1) };`, 90000);
  o.abOn = await meas();
  await ev(page, `${FLORA} fl.coverK = 0; fl.invalidateAll(); await new Promise(r => setTimeout(r, 7000)); return 1;`, 60000);
  o.abOffStats = await info();
  o.abOff = await meas();
  await ev(page, `${FLORA} fl.coverK = 1; fl._lostL.fill(0); fl._lost = 0; fl.invalidateAll(); await new Promise(r => setTimeout(r, 11000)); return 1;`, 60000);
  o.stats2 = await info();
  // anel parado por 10 s: nada de regeneração contínua (gen estável) e nenhuma perda em nenhuma camada
  await sleep(3000); o.idle0 = await info(); await sleep(10000); o.idle1 = await info();

  // ---- fotos de perto: células com mais trevo / musgo / folhas / pétalas
  const pick = await ev(page, `${FLORA}
    const best = { clover: null, moss: null, leaf: null, petal: null }, idx = { clover: 0, moss: 1, leaf: 2, petal: 3 };
    for (const c of fl.cells.values()) { if (!c.cv || c.d > 30) continue; for (const k in idx) { const n = c.cv[idx[k]]; if (n > (best[k]?.n || 0)) best[k] = { n, x: (c.cx + 0.5) * 8, z: (c.cz + 0.5) * 8 }; } }
    for (const k in best) if (best[k]) best[k].y = tv.surfaceHeightAt(best[k].x, best[k].z) ?? 0;
    return best;`);
  o.pick = pick;
  let shot = 0;
  for (const [k, b] of Object.entries(pick)) {
    if (!b) continue;
    // 2 fotos por tipo: rasante (câmera a 0,5 m do chão) e de cima/perto (1,4 m)
    for (const [nm, h, dist] of [['rente', 0.55, 1.8], ['perto', 1.5, 2.6]]) {
      const pos = [b.x + dist * 0.7, b.y + h, b.z + dist * 0.7], tgt = [b.x, b.y + 0.02, b.z];
      await look(pos, tgt, 3200);
      await page.screenshot({ path: `${outDir}/${tag[0]}-${k}-${nm}.png` });
      shot++;
    }
  }
  o.shots = shot;
  // foto geral (câmera de jogador, altura de olho)
  await look([6, 2.0, 8], [-2, 0.2, -2], 3500);
  await page.screenshot({ path: `${outDir}/${tag[0]}-geral.png` });

  // ---- P2: densidade própria — troca em tempo real, 0 programas RENDER
  await look([0.1, 14, 18], [0, 0, 0], 6000);
  o.p2 = {};
  await ev(page, `window.__pd.mark('dens'); return 1;`);
  const step = async (lvl) => {
    await ev(page, `window.vtt.applyGraphics({ floraDensity: ${JSON.stringify(lvl)} }); return 1;`);
    await sleep(8000);
    return ev(page, `${FLORA} const s = fl.stats(); return { lvl: ${JSON.stringify(lvl)}, density: s.density, radius: s.radius, instances: s.instances, cover: s.cover, drawCalls: s.drawCalls, preset: app.engine.settings.preset, floraDensity: app.engine.settings.floraDensity };`, 60000);
  };
  o.p2.auto0 = await step('auto');
  o.p2.baixa = await step('baixa');
  o.p2.ultra = await step('ultra');
  o.p2.media = await step('media');
  // o painel de Ajustes expõe o controle
  o.p2.panelHasField = await ev(page, `const src = await (await fetch('/js/ui/panels/settingsPanel.js')).text(); return /path: 'floraDensity'/.test(src);`);

  // ---- andar no campo (câmera atravessa várias células) com PD
  const walk = [[-40, -40], [-20, -10], [0, 0], [25, 12], [40, 30], [20, 40], [-10, 30], [-30, 5]];
  for (const [x, z] of walk) { await look([x, 3.0, z + 6], [x, 0.3, z], 1800); }
  await sleep(2500);
  o.rep = await ev(page, `const r = window.__pd.report('dens', { full: false }); return { before: r.before, after: r.after, byVia: r.byVia, render: r.byVia?.RENDER || 0 };`, 60000);
  o.statsEnd = await info();
  // (fora da janela do PD: trocar o PRESET recompila pós-processamento, o que não é da flora)
  try {
  await step('baixa');
  await ev(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); await window.vtt.applyGraphics({ ...QUALITY_PRESETS.ultra, preset: 'ultra' }); return 1;`, 180000);
  await sleep(7000);
  o.p2.presetUltraKeeps = await ev(page, `${FLORA} const s = fl.stats(); return { radius: s.radius, density: s.density, floraDensity: app.engine.settings.floraDensity, preset: app.engine.settings.preset };`);
  o.p2.auto = await step('auto');   // 'auto' com preset ultra => raio 100 / densidade 1.6
  await ev(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); await window.vtt.applyGraphics({ ...QUALITY_PRESETS.alta, preset: 'alta' }); return 1;`, 180000);
  await sleep(7000);
  o.p2.persist = await ev(page, `const g = window.vtt.settings.graphics || {}; let ls = null; for (const k of Object.keys(localStorage)) { try { const j = JSON.parse(localStorage.getItem(k)); if (j && j.graphics && 'floraDensity' in j.graphics) ls = j.graphics.floraDensity; } catch { } } return { settingsGraphics: g.floraDensity, localStorage: ls };`);
  } catch (e) { o.p2.presetErr = String(e).slice(0, 300); }
  o.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return o;
}

export default async ({ page, base, outDir, msgs }) => {
  const out = { base };
  const vil = await phase(page, outDir, 'village', 'village', 7, out, msgs);
  const jap = await phase(page, outDir, 'japan', 'japan-feudal', 5, out, msgs);
  const ok = (t, c) => (out.checks ??= {})[t] = !!c;
  for (const [tag, o] of [['village', vil], ['japan', jap]]) {
    ok(tag + ':clover>0', o.stats2.cover.clover > 0);
    ok(tag + ':leaf>0', o.stats2.cover.leaf > 0);
    ok(tag + ':moss>0', o.stats2.cover.moss > 0);
    ok(tag + ':drawCalls<=14', o.stats2.drawCalls <= 14 && o.stats2.meshesVisible <= 14);
    ok(tag + ':nothing-lost', (o.stats2.lostCover || 0) === 0);
    ok(tag + ':no-loss-any-layer', Object.values(o.idle1.lostLayers).reduce((a, b) => a + b, 0) === 0);
    ok(tag + ':gen-stable-10s', o.idle1.gen - o.idle0.gen <= 2);
    ok(tag + ':0-RENDER-programs', o.rep.render === 0 && !(o.rep.byVia?.RENDER));
    ok(tag + ':p2-lowers-and-raises', o.p2.baixa.instances < o.p2.auto0.instances && o.p2.ultra.radius === 100 && o.p2.baixa.radius === 40 && o.p2.media.radius === 60);
    ok(tag + ':p2-keeps-over-preset', o.p2.presetUltraKeeps.radius === 40 && o.p2.presetUltraKeeps.floraDensity === 'baixa' && o.p2.auto.radius === 100);
    ok(tag + ':p2-persisted', o.p2.persist.settingsGraphics === 'auto' && o.p2.persist.localStorage === 'auto' && o.p2.panelHasField);
    ok(tag + ':no-page-errors', o.errors.length === 0);
  }
  ok('japan:petal>0', jap.stats2.cover.petal > 0);
  ok('village:no-petal', vil.stats2.cover.petal === 0);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
