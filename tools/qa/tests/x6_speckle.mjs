// V8 (P1) — diagnóstico do pontilhado escuro de perto no trevo/musgo: mesma câmera com (a) padrão, (b) flora sem receber sombra,
// (c) sombras desligadas, (d) sombras e GTAO desligados. Fotos em out/x6_speckle/.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
async function genMap(page, type, seed) {
  return ev(page, `
    const app = window.vtt, st = app.store; const G = await import('/js/engine/generators.js');
    try { await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); } catch (e) { }
    const m = G.generateMap(${JSON.stringify(type)}, { size: 'small', seed: ${seed} });
    for (let i = 0; i < m.entities.length; i += 120) { const part = m.entities.slice(i, i + 120); for (let k = 0; ; k++) { try { await st.createEntities(part); break; } catch (e) { if (k >= 3) throw e; await new Promise(r => setTimeout(r, 3000)); } } }
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    await new Promise(r => setTimeout(r, 5000)); return m.entities.length;`, 300000);
}
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base); await setup(page, { Q: 'alta' });
  const out = { gen: await genMap(page, 'japan-feudal', 5) };
  out.settle = await settleWarm(page, 90000);
  const look = (pos, tgt, wait = 3500) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`, 60000);
  await look([0.1, 14, 18], [0, 0, 0], 7000);
  const b = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0], L = tv.flora.layers.find(l => l.name === 'cover'); let best = null; const A = L.off.array, T = L.tin.array;
    for (let i = 0; i < L.hwm * 32; i++) { if (A[i * 4] > 1e6 || T[i * 4 + 3] !== 1) continue; const d = Math.hypot(A[i * 4] - 0.1, A[i * 4 + 1] - 18); if (!best || d < best.d) best = { d, x: A[i * 4], z: A[i * 4 + 1] }; } best.y = tv.surfaceHeightAt(best.x, best.z) ?? 0; return best;`);
  out.pick = b;
  const shot = async nm => { await look([b.x + 0.9, b.y + 0.7, b.z + 0.9], [b.x, b.y + 0.02, b.z], 3500); await page.screenshot({ path: `${outDir}/${nm}.png` }); };
  await shot('a-padrao');
  // (b) só a malha 'cover' visível (sem grama/ervas por cima)
  await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; for (const L of tv.flora.layers) if (L.name !== 'cover') L.mesh.visible = false; return 1;`);
  await shot('b-so-cover');
  // (c) só a flora: o terreno some (se o pontilhado sumir, é o terreno atravessando a almofada)
  await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; out = 0; tv.__hid = []; for (const c of tv.root.children) if (c !== tv.floraGroup && c.visible) { tv.__hid.push(c); c.visible = false; } return tv.__hid.length;`);
  await shot('c-sem-terreno');
  await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; for (const c of tv.__hid) c.visible = true; return 1;`);
  // (d) sem MSAA
  await ev(page, `window.vtt.applyGraphics({ msaa: 0 }); return 1;`, 180000);
  await sleep(4000); await shot('d-sem-msaa');
  return out;
};
