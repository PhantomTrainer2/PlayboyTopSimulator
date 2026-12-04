// V8 C3 — escavação real do leito: altura do heightfield no centro ≈ nível − profundidade (lida do terreno, não do shader),
// persistente (outro cliente entra depois), sem recorte duplo, margem em rampa, mapa antigo igual até escavar.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, mkScene, fps, cam, sleep } from './x5_c3_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v; if (info !== undefined) out.checks[k + '_info'] = info; };
  out.scene = await mkScene(page);
  const probe = `
    const app = window.vtt, st = app.store, tv = app.scenes.viewsOf('terrain')[0], w = st.entity(window.__wid);
    const { waterInfo } = await import('/js/engine/water.js');
    const pts = [[0, 0], [3, 2], [-5, -3], [7.5, 0], [0, 5.5], [12, 0]];
    const rows = pts.map(([x, z]) => { const i = waterInfo(w, x, z); return { x, z, terr: +tv.surfaceHeightAt(x, z).toFixed(3), virt: i ? +(w.position[1] - i.bed).toFixed(3) : null, bed: i ? +i.bed.toFixed(3) : null }; });
    return { rows, hOffset: +tv.hOffset.toFixed(3), hRange: +tv.hRange.toFixed(3), mh: tv.e.maxHeight, carved: w.carved ? true : false, isCarved: app.water.isCarved(w), holes: window.vtt.water.holes.texture ? 'tex' : 'none' };`;
  out.before = await ev(page, probe);
  ok('antes: terreno plano (y≈0,01) no centro', Math.abs(out.before.rows[0].terr - 0.01) < 0.02, out.before.rows[0]);
  ok('antes: mapa antigo sem escavar (carved ausente, recorte ligado)', !out.before.carved && !out.before.isCarved);
  out.carve = await ev(page, `const r = await window.vtt.water.carve(window.__wid); await new Promise(r => setTimeout(r, 2500)); return r;`);
  ok('carve devolveu ok', out.carve.ok === true, out.carve);
  out.after = await ev(page, probe);
  const worst = Math.max(...out.after.rows.filter(r => r.bed > 0.2).map(r => Math.abs(r.terr - r.virt)));
  ok('depois: heightfield no centro ≈ nível − profundidade (±8 cm)', Math.abs(out.after.rows[0].terr - out.after.rows[0].virt) < 0.08, out.after.rows[0]);
  ok('depois: todos os pontos fundos batem com o perfil do leito (±12 cm)', worst < 0.12, { worst });
  ok('depois: centro realmente fundo (< −2,5 m)', out.after.rows[0].terr < -2.5);
  ok('depois: fora do lago intacto (12,0 ≈ 0,01)', Math.abs(out.after.rows[5].terr - 0.01) < 0.05, out.after.rows[5]);
  ok('depois: faixa do terreno cresceu (hOffset < −3,5)', out.after.hOffset < -3.5, { hOffset: out.after.hOffset, mh: out.after.mh });
  ok('depois: água marcada como escavada (sem recorte)', out.after.carved && out.after.isCarved);
  // leito sem buraco: o raycast de cima acha o fundo escavado (não o vazio) e o terreno existe sob toda a água
  out.ray = await ev(page, `
    const app = window.vtt; const THREE = await import('three');
    const rc = new THREE.Raycaster(new THREE.Vector3(0, 6, 0), new THREE.Vector3(0, -1, 0));
    const hit = rc.intersectObjects(app.scenes.surfaces ? app.scenes.surfaces() : [], true)[0];
    const y = app.scenes.surfaceHeightAt(0, 0, 6);
    const edge = app.scenes.surfaceHeightAt(7.7, 0, 6);
    return { y, edge, hit: hit ? hit.point.y : null };`);
  ok('superfície do cenário no centro = leito escavado', out.ray.y < -2.5, out.ray);
  await cam(page, [13, 8, 15], [0, -1, 0]);
  await page.screenshot({ path: `${outDir}/carved_top.png` });
  await ev(page, `const app = window.vtt; app.scenes.viewsOf('terrain')[0]; const g = app.scenes.viewsOf('terrain')[0]; return 1;`);
  await cam(page, [9, 0.3, 11], [0, -2, 0]);
  await page.screenshot({ path: `${outDir}/carved_side.png` });
  // câmera DENTRO d'água olhando a margem escavada
  await cam(page, [-1, -1.2, 6], [4, -2.4, 0]);
  await page.screenshot({ path: `${outDir}/carved_under.png` });
  // outro cliente (jogadora) entra depois: lê o leito dos blocos gravados (persistência)
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(1500);
  out.player = await ev(P.page, `
    const app = window.vtt, tv = app.scenes.viewsOf('terrain')[0], w = Object.values(app.store.scene.entities).find(e => e.kind === 'water');
    const { waterInfo } = await import('/js/engine/water.js'); const i = waterInfo(w, 0, 0);
    return { terr: +tv.surfaceHeightAt(0, 0).toFixed(3), virt: +(w.position[1] - i.bed).toFixed(3), hOffset: +tv.hOffset.toFixed(2), carved: app.water.isCarved(w) };`);
  ok('persistente: outro cliente lê o mesmo leito (±8 cm)', Math.abs(out.player.terr - out.player.virt) < 0.08 && out.player.carved, out.player);
  await P.page.screenshot({ path: `${outDir}/carved_player.png` });
  await P.ctx.close();
  // redimensionar refaz a escavação (lago maior)
  await ev(page, `const st = window.vtt.store; await st.updateEntity(window.__wid, { size: [24, 18] }); await new Promise(r => setTimeout(r, 4500)); return 1;`);
  out.resized = await ev(page, `
    const app = window.vtt, tv = app.scenes.viewsOf('terrain')[0], w = app.store.entity(window.__wid);
    return { carved: app.water.isCarved(w), x10: +tv.surfaceHeightAt(10, 0).toFixed(2), x11: +tv.surfaceHeightAt(11, 0).toFixed(2) };`);
  ok('redimensionar: escavou de novo (x=10 dentro do lago novo fica fundo? raso na rampa) e marca válida', out.resized.carved && out.resized.x10 < -0.1, out.resized);
  out.fps = await fps(page, 4000);
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU stall/i.test(m)).slice(0, 8);
  out.pass = Object.entries(out.checks).filter(([k]) => !k.endsWith('_info')).every(([, v]) => v === true) && out.errors.length === 0;
  return out;
};
