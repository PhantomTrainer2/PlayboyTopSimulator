// V5-R (84): sangue no sentido do corte. Espadachim (espada) golpeia de lado → o rastro corre pelo chão para o lado do
// corte, passa pela mesa no caminho (mancha no tampo) e acaba na parede mais próxima (respingo vertical). Corte explícito
// para a DIREITA → parede da direita. Quantidade 0 (mestre) → nenhum sangue. A jogadora vê os mesmos decalques.
// Prints: r-spray-top.png, r-spray-wall.png, r-spray-right.png
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, look, sleep, decals, req } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await arena(page, {
    table: [1.8, 0, -2.4],
    tokens: [{ name: 'Espadachim', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo', kind: 'doll', at: [1.2, 0, 0], facing: Math.PI, hp: 300 }],
  });
  const I = S.ids;
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(I.Espadachim)}, 'tpl:espada'); return 1;`);
  await sleep(5000); // a mesa só entra na cena depois de pré-aquecida
  out.tableY = await ev(page, `const sc = window.vtt.scenes; return [sc.surfaceHeightAt(1.9, -2.3, 2.4), !!sc.view(${JSON.stringify(S.table)})?.content];`);
  const before = await decals(page);
  // golpe lateral de verdade (anima, rola, aplica o dano e o sangue)
  await ev(page, `await window.vtt.arms.attackTarget(${JSON.stringify(I.Espadachim)}, ${JSON.stringify(I.Alvo)}, { style: 'slash', formula: '2', visibleRoll: false, approach: false }); return 1;`, 30000);
  await sleep(3000);
  const a1 = await decals(page);
  const fresh = a1.list.slice(before.n);
  // golpe lateral (destro): a lâmina vai da direita para a esquerda de quem bate → sangue para -z (parede N em z = -5)
  out.slash = {
    n: fresh.length,
    wall: fresh.filter(d => d[5] & 1).map(d => +d[2].toFixed(2)),
    floorMinZ: Math.min(...fresh.filter(d => !(d[5] & 1)).map(d => d[2])),
    onTable: fresh.filter(d => !(d[5] & 1) && d[1] > 0.4).length,
    pts: fresh.filter(d => !(d[5] & 1)).map(d => [+d[0].toFixed(2), +d[1].toFixed(2), +d[2].toFixed(2), d[4]]),
  };
  await look(page, [1.4, 0, -2], { yaw: 0, dist: 0.01, height: 9, ty: 0, wait: 1800 });
  await page.screenshot({ path: `${outDir}/r-spray-top.png` });
  await look(page, [2.2, 0, -4.2], { yaw: 15, dist: 4.2, height: 1.4, ty: 0.7, wait: 1500 });
  await page.screenshot({ path: `${outDir}/r-spray-wall.png` });
  // corte para a DIREITA de quem bate (+z) → parede S (z = 5)
  const b2 = (await decals(page)).n;
  await ev(page, `const app = window.vtt; app.blood.hit(${JSON.stringify(I.Alvo)}, { from: [0, 1, 0], type: 'cortante', amount: 1.4, cut: [0, 1] }); return 1;`);
  await sleep(2500);
  const a2 = await decals(page);
  const f2 = a2.list.slice(b2);
  out.right = { n: f2.length, wall: f2.filter(d => d[5] & 1).map(d => +d[2].toFixed(2)), floorMaxZ: Math.max(...f2.filter(d => !(d[5] & 1)).map(d => d[2])) };
  await look(page, [1.2, 0, 2.5], { yaw: 180, dist: 0.01, height: 8, ty: 0, wait: 1500 });
  await page.screenshot({ path: `${outDir}/r-spray-right.png` });
  // quantidade 3 × 1 (mais manchas) e 0 (nada)
  await req(page, 'destr.cfg', { changes: { 'gore.level': 3 } });
  await sleep(500);
  const b3 = (await decals(page)).n;
  await ev(page, `window.vtt.blood.hit(${JSON.stringify(I.Alvo)}, { from: [0, 1, 0], type: 'cortante', amount: 1.4, cut: [0, 1] }); return 1;`);
  await sleep(2000);
  out.level3 = (await decals(page)).n - b3;
  await req(page, 'destr.cfg', { changes: { 'gore.level': 0 } });
  await sleep(500);
  const b4 = (await decals(page)).n;
  await ev(page, `await window.vtt.arms.attackTarget(${JSON.stringify(I.Espadachim)}, ${JSON.stringify(I.Alvo)}, { style: 'slash', formula: '2', visibleRoll: false, approach: false }); window.vtt.blood.hit(${JSON.stringify(I.Alvo)}, { cut: [0, 1] }); return 1;`, 30000);
  await sleep(2500);
  out.level0 = (await decals(page)).n - b4;
  out.level0Server = await req(page, 'gore.hit', { tokenId: I.Alvo, items: [[1, 0.01, 1, 0.5, 0, 0, Date.now(), 1, 0]] });
  await req(page, 'destr.cfg', { changes: { 'gore.level': 1 } });
  // jogadora vê os mesmos decalques
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  await sleep(2500);
  out.playerDecals = (await decals(J.page)).n;
  out.gmDecals = (await decals(page)).n;
  // a malha instanciada acompanha a lista (atualização incremental das manchas novas) e as matrizes não estão zeradas
  out.mesh = await ev(page, `const v = window.vtt.scenes.viewsOf('decals')[0], THREE = await import('three'); const m = new THREE.Matrix4(); let zero = 0;
    for (let i = 0; i < v.mesh.count; i++) { v.mesh.getMatrixAt(i, m); if (Math.abs(m.elements[0]) + Math.abs(m.elements[2]) < 1e-6) zero++; } return { count: v.mesh.count, zero };`);
  out.playerMesh = await ev(J.page, `return window.vtt.scenes.viewsOf('decals')[0].mesh.count;`);
  await J.ctx.close();
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  out.pass = out.slash.wall.some(z => z < -4.6) && out.slash.floorMinZ < -3.5 && out.slash.onTable > 0
    && out.right.wall.some(z => z > 4.6) && out.right.floorMaxZ > 3.5
    && out.level3 > out.right.n && out.level0 === 0 && out.level0Server.ok && out.level0Server.r?.ok === false
    && out.playerDecals === out.gmDecals && out.mesh.count === out.gmDecals && out.mesh.zero === 0 && out.playerMesh === out.gmDecals && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
