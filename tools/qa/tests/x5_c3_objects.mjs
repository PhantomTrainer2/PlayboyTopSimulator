// V8 C3 — objetos na água: barril de madeira boia, caixa de metal/bigorna/itens afundam até o leito REAL (terreno escavado) ou
// virtual (lago antigo), posição final igual em outro cliente (servidor grava), balanço só visual, respingo na entrada.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, mkScene, cam, sleep } from './x5_c3_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v; if (info !== undefined) out.checks[k + '_info'] = info; };
  out.scene = await mkScene(page, { carve: true });
  // lago ANTIGO (sem escavar) ao lado: leito virtual
  await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const L = app.water.presets.find(p => p.id === 'lago').ch;
    await st.createEntities([createEntity('water', { ...L, name: 'Lago antigo', position: [22, 0.15, 0], size: [10, 10], depth: 3, round: null })]);
    await new Promise(r => setTimeout(r, 1500)); return 1;`);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(1500);
  // conta respingos
  await ev(page, `const fx = window.vtt.water.fx; window.__spl = 0; const o = fx.splash.bind(fx); fx.splash = (...a) => { window.__spl++; return o(...a); }; return 1;`);
  out.make = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const mk = (name, primitive, x, z, extra = {}) => createEntity('prop', { name, primitive, position: [x, 0, z], ...extra });
    const r = await st.createEntities([
      mk('Barril de madeira', 'pack:barrel-wine', 2, 1),
      mk('Caixa de madeira', 'pack:crate-wood', -3, 2),
      mk('Bigorna de metal', 'pack:anvil', 1, -2),
      mk('Cofre de metal', 'pack:safe', -2, -3),
      mk('Moedas', 'pack:item-coins', 3.5, -1),
      mk('Mesa', 'pack:dining-table', 0, 4),
      mk('Barril lago antigo', 'pack:barrel-wine', 22, 1),
      mk('Bigorna lago antigo', 'pack:anvil', 23, -1),
    ]);
    window.__ids = r.ids; await new Promise(r => setTimeout(r, 500));
    return r.ids;`);
  const [barrel, crate, anvil, safe, coins, table, oldBarrel, oldAnvil] = out.make;
  // série da altura VISUAL da bigorna durante a descida (raiz da malha) — só visual
  out.fall = await ev(page, `
    const app = window.vtt; const v = app.scenes.view(${JSON.stringify(anvil)}); const ys = [];
    for (let i = 0; i < 50; i++) { ys.push(+v.root.position.y.toFixed(2)); await new Promise(r => setTimeout(r, 100)); }
    return { ys, entityY: v.e.position[1] };`);
  await sleep(2500);
  const read = `
    const app = window.vtt, st = app.store, tv = app.scenes.viewsOf('terrain')[0];
    const { waterInfo } = await import('/js/engine/water.js');
    const W = Object.values(st.scene.entities).find(e => e.kind === 'water' && e.name === 'Lago antigo');
    const g = id => { const e = st.entity(id); const v = app.scenes.view(id); return { y: +e.position[1].toFixed(3), x: e.position[0], z: e.position[2], ty: tv.surfaceHeightAt(e.position[0], e.position[2]), rootY: +v.root.position.y.toFixed(3) }; };
    const ids = ${JSON.stringify(out.make)};
    const o = Object.fromEntries(['barrel','crate','anvil','safe','coins','table','oldBarrel','oldAnvil'].map((k, i) => [k, g(ids[i])]));
    const i2 = waterInfo(W, 23, -1); o.oldBed = +(W.position[1] - i2.bed).toFixed(3);
    return o;`;
  out.gm = await ev(page, read);
  const g = out.gm;
  ok('barril de madeira boia (y = nível calmo 0,15)', Math.abs(g.barrel.y - 0.15) < 0.02, g.barrel);
  ok('caixa de madeira boia', Math.abs(g.crate.y - 0.15) < 0.02, g.crate);
  ok('bigorna de metal afunda até o leito do terreno (±8 cm)', Math.abs(g.anvil.y - g.anvil.ty) < 0.08 && g.anvil.y < -2, g.anvil);
  ok('cofre de metal afunda até o leito do terreno (±8 cm)', Math.abs(g.safe.y - g.safe.ty) < 0.08 && g.safe.y < -2, g.safe);
  ok('moedas afundam', Math.abs(g.coins.y - g.coins.ty) < 0.08 && g.coins.y < -1.5, g.coins);
  ok('mesa (estrutura) não mexe', g.table.y === 0, g.table);
  ok('lago antigo: bigorna no leito virtual (±5 cm)', Math.abs(g.oldAnvil.y - g.oldBed) < 0.05, { y: g.oldAnvil.y, bed: g.oldBed });
  ok('lago antigo: barril boia', Math.abs(g.oldBarrel.y - 0.15) < 0.02, g.oldBarrel);
  // balanço só visual: a raiz do barril sobe/desce com as ondas e difere da entidade
  const bob = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(barrel)}); const a = []; for (let i = 0; i < 25; i++) { a.push(+v.root.position.y.toFixed(3)); await new Promise(r => setTimeout(r, 120)); } return { min: Math.min(...a), max: Math.max(...a), entity: v.e.position[1] };`);
  ok('barril balança (visual varia ≥ 1 cm) e a entidade fica parada em 0,15', bob.max - bob.min > 0.01 && Math.abs(bob.entity - 0.15) < 0.02, bob);
  ok('descida visual animada (≥ 6 alturas distintas, decrescentes)', new Set(out.fall.ys).size >= 6 && out.fall.ys[0] > out.fall.ys[out.fall.ys.length - 1] + 1.5, { ys: out.fall.ys.filter((_, i) => i % 5 === 0) });
  out.spl = await ev(page, `return window.__spl;`);
  ok('respingos na entrada (≥ 4: o limite é 4 por segundo)', out.spl >= 4, out.spl);
  // outro cliente vê a mesma posição final (servidor gravou)
  out.pl = await ev(P.page, `
    const st = window.vtt.store; const ids = ${JSON.stringify(out.make)};
    return ids.map(id => +st.entity(id).position[1].toFixed(3));`);
  const same = out.pl.every((y, i) => Math.abs(y - [g.barrel, g.crate, g.anvil, g.safe, g.coins, g.table, g.oldBarrel, g.oldAnvil][i].y) < 0.011);
  ok('outro cliente: mesmas alturas finais', same, out.pl);
  await cam(page, [9, 2.5, 11], [0, -1.5, 0]);
  await page.screenshot({ path: `${outDir}/objects_gm.png` });
  await cam(page, [4, -1.0, 5], [0, -3, 0]);
  await page.screenshot({ path: `${outDir}/objects_under.png` });
  await P.page.screenshot({ path: `${outDir}/objects_player.png` });
  await P.ctx.close();
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU stall/i.test(m)).slice(0, 8);
  out.pass = Object.entries(out.checks).filter(([k]) => !k.endsWith('_info')).every(([, v]) => v === true) && out.errors.length === 0;
  return out;
};
