// V5-K (98): encostar na parede (braços e pernas cruzados / pé na parede) e na árvore (em pé, sentado descansando,
// mãos atrás da cabeça). Boneco, PNG e imagem comum. Mede o alinhamento: distância do token à face da parede/tronco
// e direção (de costas para a parede = olhando para fora). Prints de frente e de lado. Também confere que andar
// desencosta e que o menu do botão direito na parede oferece "encostar".
import { joinAsGM } from '../lib.mjs';
import { ev, setup, look, anims, sleep } from './v5k_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await setup(page, { wallZ: -3, tree: [9, 0, 0], tokens: [
    { name: 'Boneca', kind: 'doll', at: [-2.5, 0, -1.4], facing: -1.2 }, { name: 'PNG', kind: 'png', at: [0, 0, -1.6], facing: 0 }, { name: 'Imagem', kind: 'image', at: [2.5, 0, -1.5] },
    { name: 'Arvore1', kind: 'doll', at: [9, 0, 2] }, { name: 'Arvore2', kind: 'doll', at: [10.6, 0, 0.4] }, { name: 'Arvore3', kind: 'png', at: [7.6, 0, 0.6] },
  ] });
  const ids = S.ids;
  out.leans = await ev(page, `const so = window.vtt.social, I = ${JSON.stringify(ids)};
    return [await so.lean(I.Boneca, 'wall'), await so.lean(I.PNG, 'wall_foot'), await so.lean(I.Imagem, 'wall'),
      await so.lean(I.Arvore1, 'tree_sit'), await so.lean(I.Arvore2, 'tree'), await so.lean(I.Arvore3, 'tree_rest')];`);
  await sleep(2500);
  out.anims = await anims(page, ids);
  // alinhamento: parede em z = -3 (espessura 0,2 → face em z = -2,9); tronco do carvalho de 6 m em (9, 0)
  out.align = await ev(page, `const st = window.vtt.store, I = ${JSON.stringify(ids)}, res = {};
    const norm = a => { a = a % (2 * Math.PI); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };
    for (const k of ['Boneca', 'PNG', 'Imagem']) { const e = st.entity(I[k]); res[k] = { gap: +(e.position[2] + 2.9).toFixed(3), facingErr: +Math.abs(norm((e.facing || 0) - Math.PI / 2)).toFixed(3), social: e.social?.s, wall: e.social?.id === ${JSON.stringify(S.wall)} }; }
    const tree = st.entity(${JSON.stringify(S.tree)});
    const { trunkOf } = await import('/js/actions/social.js');
    const T = trunkOf(tree);
    for (const k of ['Arvore1', 'Arvore2', 'Arvore3']) { const e = st.entity(I[k]); const dx = e.position[0] - T.x, dz = e.position[2] - T.z; res[k] = { gap: +(Math.hypot(dx, dz) - T.r).toFixed(3), facingErr: +Math.abs(norm((e.facing || 0) - Math.atan2(dz, dx))).toFixed(3), social: e.social?.s, tree: e.social?.id === tree.id }; }
    res.trunkR = +T.r.toFixed(3);
    return res;`);
  // costas do boneco desenhado × parede: x da tela das costas no quadro de lado (medido pelo esqueleto do quadro)
  await look(page, [0, 0, -2], { yaw: 0, dist: 7, height: 0.5, wait: 3000 });
  await page.screenshot({ path: `${outDir}/lean-front.png` });
  await look(page, [-1, 0, -2], { yaw: 75, dist: 6.5, height: 0.5, wait: 3000 });
  await page.screenshot({ path: `${outDir}/lean-side.png` });
  await look(page, [9, 0, 0.8], { yaw: 20, dist: 6.5, height: 0.8, wait: 3000 });
  await page.screenshot({ path: `${outDir}/tree-front.png` });
  await look(page, [9, 0, 0.8], { yaw: 100, dist: 6, height: 0.8, wait: 3000 });
  await page.screenshot({ path: `${outDir}/tree-side.png` });
  // menu do botão direito na parede (pelo provedor do menu): encostar o token selecionado
  out.wallMenu = await ev(page, `const app = window.vtt, THREE = await import('three');
    app.interaction.select?.([${JSON.stringify(ids.Boneca)}]);
    const sel = app.interaction.selectedEntities().map(e => e.id);
    const items = []; app._extraMenuItems(items, { entity: app.store.entity(${JSON.stringify(S.wall)}), point: new THREE.Vector3(-2.5, 1, -2.9) });
    return { sel, labels: items.filter(i => i && i.label).map(i => i.label) };`);
  // andar desencosta
  await ev(page, `await window.vtt.store.moveToken(${JSON.stringify(ids.Boneca)}, [-2.5, 0, 1], 0); return 1;`);
  let after = null;
  for (let i = 0; i < 15; i++) { await sleep(400); after = await ev(page, `return window.vtt.store.entity(${JSON.stringify(ids.Boneca)}).social || null;`); if (!after) break; }
  out.afterWalk = after;
  out.afterAnim = (await anims(page, { b: ids.Boneca })).b;
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  const A = out.align;
  const okWall = k => A[k] && A[k].wall && A[k].gap > 0.12 && A[k].gap < 0.45 && A[k].facingErr < 0.05;
  const okTree = k => A[k] && A[k].tree && A[k].gap > 0.12 && A[k].gap < 0.5 && A[k].facingErr < 0.05;
  out.pass = out.leans.every(Boolean) && okWall('Boneca') && okWall('PNG') && okWall('Imagem') && okTree('Arvore1') && okTree('Arvore2') && okTree('Arvore3')
    && out.anims.Boneca === 'lean_wall' && (!S.puppetOk || out.anims.PNG === 'lean_wall_foot') && out.anims.Arvore1 === 'sit_tree' && out.anims.Arvore2 === 'lean_wall' && (!S.puppetOk || out.anims.Arvore3 === 'sit_tree_rest')
    && out.wallMenu.labels.some(l => /Encostado/.test(l)) && !out.afterWalk && !out.pageErrors.length;
  return out;
};
