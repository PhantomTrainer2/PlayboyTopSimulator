// V9 (4.1, P5a passo 2): aceite em jogo das plantas do pacote básico. Vila pequena (semente 7): as 9 peças do pacote e 5 de
// castleAssets entram no MEIO da partida; nenhum programa pode nascer no quadro, o número de luzes só muda pela luz do cogumelo luminoso
// (que a peça já tinha) e não pode haver erro de página. Fotos de perto e de longe.
// Uso: GPU=1 node run.mjs http://localhost:3721 tests/y9_f4_pecas.mjs out/y9_f4_pecas
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

const RUN = `
  const app = window.vtt, st = app.store, sc = app.scenes, info = app.engine.renderer.info, wait = ms => new Promise(r => setTimeout(r, ms));
  const { generateMap } = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js');
  const settle = async () => { let last = -1, still = 0; for (let i = 0; i < 90 && still < 5; i++) { await wait(1000); const n = info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; } };
  const look = async (p, t, ms) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(...p); app.cameras.controls.target.set(...t); app.cameras.controls.update(); await wait(ms); };
  const lights = () => { let n = 0; app.engine.scene.traverse(o => { if (o.isLight) n++; }); return n; };
  window.__t = { look, wait, st };
  const m = generateMap('village', { size: 'small', seed: 7 });
  for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
  await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
  await settle();
  await look([4, 4.5, 9], [0, 0.8, 0], 2500);
  const luzesAntes = lights();
  window.__pd.mark('novo');
  const ids = ['potted-plant', 'flowers', 'mushroom', 'mushroom-glow', 'fern', 'cactus', 'reeds', 'cactus-pot', 'bonsai'];
  const pacote = ids.map((id, i) => createEntity('prop', { name: 'QA ' + id, primitive: 'pack:' + id, params: {}, position: [(i % 5 - 2) * 1.5, 0, i < 5 ? 0 : 2], collider: 'none' }));
  // castleAssets numa fileira própria, atrás, para as peças grandes não esconderem as pequenas
  const castelo = [['hedge', { length: 4 }, -6, -3.5], ['flower-bed', { seed: 0 }, -2.4, -3], ['flower-bed', { seed: 1 }, 0, -3], ['market-tent', { goods: 'fruit', tiers: 1 }, 3, -4.5], ['market-tent', { goods: 'apoth', tiers: 1 }, 6.8, -4.5]]
    .map(([id, params, x, z]) => createEntity('prop', { name: 'QA ' + id, primitive: 'pack:' + id, params, position: [x, 0, z], collider: 'none' }));
  const novas = [...pacote, ...castelo];
  const feitas = (await st.createEntities(novas)).ids || [];   // o servidor é quem dá os ids
  await wait(12000);
  const rep = window.__pd.report('novo');
  const criadas = feitas.filter(id => { let n = 0; sc.views.get(id)?.root.traverse(o => { if (o.isMesh) n++; }); return n > 0; }).length;   // peças que de fato ganharam malha
  return { luzesAntes, luzesDepois: lights(), criadas, esperadas: novas.length, programas: { antes: rep.before, depois: rep.after, porCaminho: rep.byVia, render: rep.fresh.filter(f => f.via === 'RENDER').map(f => ({ name: f.name, users: f.users })) } };
`;

export default async ({ ctx, base, outDir }) => {
  const res = { errors: [] };
  const page = await ctx.newPage();
  page.on('pageerror', e => res.errors.push(e.message));
  page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
  if (process.env.ANTES) await routeSwap(page, {}, ['engine/assetPack.js', 'engine/assetPack2.js', 'build/castleAssets.js']);
  await joinAsGM(page, base);
  const ev = async (code, ms = 240000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
  await ev(PD);
  Object.assign(res, await ev(RUN));
  await page.screenshot({ path: `${outDir}/jogo_perto.png` });
  await ev(`await window.__t.look([0.5, 2.2, 5.4], [0, 0.6, 0.6], 2500); return 1;`);
  await page.screenshot({ path: `${outDir}/jogo_rente.png` });
  await ev(`await window.__t.look([-3.4, 2.1, 0.4], [-2.2, 0.4, -3.2], 2500); return 1;`);
  await page.screenshot({ path: `${outDir}/jogo_canteiros.png` });
  await ev(`await window.__t.look([4.6, 2.2, 0.2], [4.8, 1.1, -4.4], 2500); return 1;`);
  await page.screenshot({ path: `${outDir}/jogo_tendas.png` });
  await ev(`await window.__t.st.updateScene(window.__t.st.viewSceneId, { 'environment.timeOfDay': 0 }); await window.__t.wait(5000); return 1;`);
  await page.screenshot({ path: `${outDir}/jogo_noite.png` });
  await page.close();
  res.errors = res.errors.slice(0, 10);
  res.pass = !res.errors.length && res.criadas === res.esperadas && !res.programas.render.length && res.luzesDepois - res.luzesAntes <= 1;
  return res;
};
