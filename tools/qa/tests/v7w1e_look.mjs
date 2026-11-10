// V7 W1e — fotos de conferência do supermercado grande por seções (sem pass/fail de visual; pass = fotos saíram).
// Vistas: de cima (salão inteiro, telhado de laje escondido na VISÃO), de fora (fachada) e de dentro, no meio de
// cada corredor (entre duas fileiras de gôndolas), olhando para a ponta. Câmera de corredor a 1,6 m, alvo a 1,2 m.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    await f.gen('market-big', { size: 'large', seed: 5, style: 'modern', culture: 'italian' });
    await f.hideRoofs(true);
    // a laje do telhado continua desenhada mesmo com roofHidden (medido: afterVisible/rootVisible): esconde a vista aqui, só no teste
    for (const e of Object.values(st.scene.entities)) if (e.roof) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const prim = e => (e.primitive || '').replace(/^pack:/, '');
    const shelves = ents.filter(e => prim(e) === 'grocery-shelf').map(e => e.position);
    const corr = ents.filter(e => prim(e) === 'store-sign' && /^CORREDOR/.test(e.params?.text || '')).map(e => ({ t: e.params.text, p: e.position }));
    const xs = shelves.map(p => p[0]), zs = shelves.map(p => p[2]);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    const all = ents.filter(e => e.position).map(e => e.position);
    const ext = { x0: Math.min(...all.map(p => p[0])), x1: Math.max(...all.map(p => p[0])), z0: Math.min(...all.map(p => p[2])), z1: Math.max(...all.map(p => p[2])) };
    return { box, ext, corr: corr.map(c => ({ t: c.t, p: c.p })) };
  `, 240000);
  const { box, ext, corr } = g.r;
  const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
  // corredor n fica ENTRE as fileiras n e n+1: ponto médio entre as placas de fileiras vizinhas
  const aisleZ = k => k === 0 ? corr[0].p[2] - (corr[1].p[2] - corr[0].p[2]) / 2 : (corr[k - 1].p[2] + corr[k].p[2]) / 2;
  const shots = [];
  const shot = async (name, cam) => {
    await mainEval(page, `const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/${name}.png` }); shots.push(name);
  };
  await shot('v7w1e_cima', [cx, 40, cz + 14, cx, 0, cz]);
  await shot('v7w1e_fora', [cx, 4, ext.z1 + 14, cx, 1.2, cz]);
  for (let k = 0; k <= 3 && k < corr.length; k++) {
    const z = aisleZ(k);
    await shot(`v7w1e_corredor${k + 1}`, [box.x0 - 1.0, 1.6, z, box.x1, 1.2, z]);
  }
  return { pass: shots.length >= 5, shots, corridors: corr.length, box };
};
