// V7-X (41) — carga visível do porta-malas e da caçamba: o conteúdo do inventário do veículo aparece em 3D com a
// tampa aberta (pelo botão de inventário, como a jogadora faz), some com a tampa fechada, agrupa em "pilha de N"
// acima de 24 peças desenhadas (sem sair do porta-malas), fica vazio quando esvazia e aparece também na tela da
// jogadora. Cobre sedã, hatch, SUV, van e picape. Prints: v7x-<veículo>-open.png, v7x-trunk-pile.png, v7x-trunk-empty.png.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';

const KINDS = [
  { kind: 'food', name: 'Caixa de bolachas', icon: '🍪', weight: 2, data: {} },
  { kind: 'drink', name: 'Garrafa de vinho', icon: '🍷', weight: 1.2, data: {} },
  { kind: 'seed', name: 'Saco de sementes', icon: '🌰', weight: 3, data: {} },
  { kind: 'food', name: 'Latas', icon: '🥫', weight: 0.5, data: {} },
];

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { errors: [] };
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  await P.page.waitForTimeout(800);
  const names = [['Sedan X', 'veh:sedan', 0], ['Hatch X', 'veh:hatch', 8], ['SUV X', 'veh:suv', 16], ['Van X', 'veh:van', 26], ['Picape X', 'veh:pickup', 36]];
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const L = ${JSON.stringify(names)};
    await st.createEntities(L.map(([name, primitive, x]) => createEntity('prop', { name, primitive, position: [x, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 } })));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = Object.fromEntries(L.map(([n]) => [n, E(n)]));
    for (let i = 0; i < 240 && !Object.values(ids).every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    return ids;`, 180000);
  const ids = out.ids;
  const info = (id, pg = page) => ev(pg, `
    const app = window.vtt, mgr = app.vehicles.manager, rt = mgr.rt.get(${JSON.stringify(id)}) || {};
    const meta = mgr.metaOf(${JSON.stringify(id)});
    const g = rt.cargo?.group || null;
    let meshes = 0; if (g) g.traverse(c => { if (c.isMesh) meshes++; });
    return { flag: !!app.store.entity(${JSON.stringify(id)})?.vehicle?.trunk, trunkCargo: !!meta?.trunkCargo, trunkA: +(rt.trunkA || 0).toFixed(3), built: !!g, visible: g ? g.visible : null, meshes, drawn: rt.cargo?.drawn ?? 0, hidden: rt.cargo?.hidden ?? 0, total: rt.cargo?.total ?? 0, pile: !!rt.cargo?.hidden, items: (app.store.entity(${JSON.stringify(id)})?.inventory?.items || []).reduce((n, x) => n + (x.qty || 1), 0) };`);
  const addItems = (id, list) => ev(page, `
    const app = window.vtt; const K = ${JSON.stringify(KINDS)}; const L = ${JSON.stringify(list)};
    for (const [i, qty] of L) await app.inventory.add(${JSON.stringify(id)}, { ...K[i % K.length], qty });
    await new Promise(r => setTimeout(r, 1200));
    return true;`, 120000);
  const openLid = id => ev(page, `const app = window.vtt; let err = null; try { await app.inventory.open(${JSON.stringify(id)}); } catch (e) { err = String(e); } await new Promise(r => setTimeout(r, 2600)); return { err, ui: !!app.inventoryUI, flag: !!app.store.entity(${JSON.stringify(id)})?.vehicle?.trunk };`, 60000);
  const vid = n => ids[n];
  const X = { "Hatch X": 8, "SUV X": 16, "Van X": 26 };

  // 1) sedã vazio, tampa fechada
  out.sedanEmpty = await info(vid('Sedan X'));
  // 2) sedã com 4 itens (tampa fechada → escondido); depois abre pelo inventário (sobe a tampa)
  await addItems(vid('Sedan X'), [[0, 1], [1, 1], [2, 2]]);
  out.sedanClosed = await info(vid('Sedan X'));
  out.openDiag = await openLid(vid('Sedan X'));
  // a janela de inventário tapa a carga na foto: fecha a janela (a tampa desce junto) e sobe de novo pelo menu
  await ev(page, `const app = window.vtt, id = ${JSON.stringify(vid('Sedan X'))}; app.inventoryUI.close(id); await new Promise(r => setTimeout(r, 1500)); if (!app.store.entity(id)?.vehicle?.trunk) await app.store.interact(id, 'trunk'); await new Promise(r => setTimeout(r, 2200)); return true;`, 60000);
  await look(page, [0, 0.6, 0], { yaw: 150, dist: 5.5, height: 2.4, wait: 1800 });
  out.sedanOpen = await info(vid('Sedan X'));
  await page.screenshot({ path: `${outDir}/v7x-sedan-open.png` });
  // 3) a jogadora (outra tela) vê a mesma carga
  await look(P.page, [0, 0.6, 0], { yaw: 150, dist: 5.5, height: 2.4, wait: 1800 }).catch(() => {});
  out.playerSees = await info(vid('Sedan X'), P.page);
  // 4) 12 pilhas de 3 → 36 peças: no máximo 24 desenhadas, o resto em "pilha de N" (drawn + hidden = total)
  await addItems(vid('Sedan X'), Array.from({ length: 12 }, (_, i) => [i, 3]));
  out.sedanPile = await info(vid('Sedan X'));
  await look(page, [0, 0.6, 0], { yaw: 150, dist: 5.5, height: 2.4, wait: 1800 });
  await page.screenshot({ path: `${outDir}/v7x-trunk-pile.png` });
  // 5) esvazia → fundo vazio
  await ev(page, `const app = window.vtt, id = ${JSON.stringify(vid('Sedan X'))}; const it = (app.store.entity(id)?.inventory?.items || []).slice(); for (const x of it) await app.inventory.remove(id, x.id, x.qty || 1); await new Promise(r => setTimeout(r, 1500)); return true;`, 120000);
  await look(page, [0, 0.6, 0], { yaw: 150, dist: 5.5, height: 2.4, wait: 1800 });
  out.sedanEmptyAgain = await info(vid('Sedan X'));
  await page.screenshot({ path: `${outDir}/v7x-trunk-empty.png` });

  // 6) hatch, SUV, van: porta traseiro aberto com carga (sem entrar no banco de trás / no vidro)
  for (const [n, file] of [['Hatch X', 'hatch'], ['SUV X', 'suv'], ['Van X', 'van']]) {
    await addItems(vid(n), [[0, 2], [1, 2], [2, 1], [3, 3]]);
    await ev(page, `await window.vtt.store.interact(${JSON.stringify(vid(n))}, 'trunk'); await new Promise(r => setTimeout(r, 2600)); return true;`, 60000);
    await look(page, [X[n], 0.6, 0], { yaw: 160, dist: 6.5, height: 2.6, wait: 1800 });
    out[file] = await info(vid(n));
    await page.screenshot({ path: `${outDir}/v7x-${file}-open.png` });
  }
  // 7) picape: caçamba (regressão)
  await addItems(vid('Picape X'), [[0, 4], [1, 2]]);
  out.pickup = await info(vid('Picape X'));

  const okOpen = s => s.trunkCargo ? (s.visible === true && s.drawn > 0) : true;
  out.pass = out.sedanEmpty.built === false && out.sedanEmpty.items === 0
    && out.sedanClosed.visible === false && out.sedanClosed.drawn > 0
    && out.sedanOpen.visible === true && out.sedanOpen.trunkA > 0.2 && out.sedanOpen.meshes > 0
    && out.playerSees.visible === true && out.playerSees.drawn === out.sedanOpen.drawn
    && out.sedanPile.drawn <= 24 && out.sedanPile.drawn + out.sedanPile.hidden === out.sedanPile.total && out.sedanPile.total === out.sedanPile.items && out.sedanPile.items >= 36 && out.sedanPile.hidden > 0
    && out.sedanEmptyAgain.built === false
    && okOpen(out.hatch) && okOpen(out.suv) && okOpen(out.van)
    && out.pickup.visible === true && out.pickup.drawn > 0;
  await P.ctx?.close?.().catch(() => {});
  return out;
};
