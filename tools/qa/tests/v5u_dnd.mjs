// Pacote U (V5, pedidos 63–65) no app de verdade, mesa D&D 5e:
//  1) mestre: 6 raças pelo criador (cliques na aba 🧝 Raça) → tokens com ficha automática com os traços da raça;
//  2) jogadora: cria a ficha, escolhe Drow + camisão de malha + escudo + espada longa no criador → CA/ataque certos;
//  3) mestre: monstros do bestiário (billboards), inimigos aleatórios por ND, exército de 50 goblins (ms/quadro e
//     programas antes/depois; textura compartilhada; ficha própria para cada um).
// Prints em out/…/u_*.png. pass = tudo conferido e sem erro de página.
import { joinGMdnd, joinAsPlayer, mainEval } from './v5u_lib.mjs';
import { FRAMES } from './v5c_lib.mjs';
const MS = Number(process.env.MS || 3000);
/** Câmera em órbita numa posição/alvo (voo curtíssimo) e espera `ms` (pintura dos bonecos). */
const CAM = (pos, tgt, ms) => `const C = window.vtt.cameras; C.setMode('orbit'); C.flyTo(${JSON.stringify(pos)}, ${JSON.stringify(tgt)}, 0.05); await new Promise(r => setTimeout(r, ${ms})); return 1;`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinGMdnd(page, base);
  await mainEval(page, `window.vtt.cameras.focusOn([0, 0, 0]); return 1;`);

  // ---------------------------------------------------------------- 1) raças pelo criador (mestre)
  const races = [['Draconato', 'Draconato Vermelho (fogo)'], ['Tabaxi', null], ['Anão', 'Anão da Montanha'], ['Tiferino (Tiefling)', 'Tiferino de Zariel'], ['Minotauro', null], ['Goblin', null]];
  const made = [];
  for (let i = 0; i < races.length; i++) {
    const [race, sub] = races[i];
    await mainEval(page, `window.vtt.openCharacterCreator({ position: [${-5 + i * 2}, 0, 2] }); return 1;`);
    await page.waitForSelector('.dnd-race-grid button', { timeout: 15000 });
    // clique por texto exato no DOM: o localizador com regex falhava com "Tiferino (Tiefling)" (parênteses)
    await page.waitForTimeout(1200); // a grade pode ainda estar montando quando o primeiro botão aparece
    await page.evaluate((t) => { const b = [...document.querySelectorAll('.dnd-race-grid button')].find(x => x.textContent.trim() === t); if (!b) throw new Error('raça ausente: ' + t); b.click(); }, race);
    if (sub) await page.evaluate((t) => { const b = [...document.querySelectorAll('.cc2 button.chip')].find(x => x.textContent.trim() === t); if (!b) throw new Error('sub-raça ausente: ' + t); b.click(); }, sub);
    await page.waitForTimeout(400);
    if (i === 0) await page.screenshot({ path: `${outDir}/u_creator_race.png` });
    await page.locator('.cc2-actions button.primary').first().click(); // o Salvar fica em .cc2-actions (o seletor de Aparência também usa .primary)
    await page.waitForFunction(() => !document.querySelector('.cc2'), undefined, { timeout: 30000 });
    made.push(race);
  }
  await page.waitForTimeout(1500);
  const rs = await mainEval(page, `
    const st = window.vtt.store;
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.media?.type === 'doll');
    return toks.map(t => { const a = st.actor(t.actorId); return { name: t.name, race: t.media.recipe.race, feat: t.media.recipe.feat, h: t.media.recipe.body.height, dark: t.vision?.darkRange, type: a?.type, tipo: a?.data?.tipo, tam: a?.data?.tamanho, sent: a?.data?.sentidos, desl: a?.data?.deslocamento, acoes: (a?.data?.acoes || []).length, atk: (a?.data?.ataques || []).map(x => x.name) }; });`);
  out.races = rs.ok ? rs.r : rs.e;
  ok('6 raças com ficha D&D e traços', rs.ok && rs.r.length === 6 && rs.r.every(t => t.race?.id && t.type === 'monstro' && /Humanoide/.test(t.tipo || '') && t.acoes > 0), rs.r);
  ok('draconato: focinho e sopro na ficha', rs.ok && rs.r.some(t => t.race?.id === 'draconato' && t.feat?.snout === 'dragon' && t.atk.some(n => /Sopro/.test(n))));
  ok('anão: visão no escuro e 7,5 m', rs.ok && rs.r.some(t => t.race?.id === 'anao' && t.dark === 18 && t.desl === 7.5));
  ok('goblin pequeno (altura < 1,2 m)', rs.ok && rs.r.some(t => t.race?.id === 'goblin' && t.h < 1.2 && t.tam === 'Pequeno'));
  await mainEval(page, CAM([0, 2.2, 8], [0, 0.9, 2], 5000));
  await page.screenshot({ path: `${outDir}/u_races_scene.png` });

  // ---------------------------------------------------------------- 2) jogadora: Drow + camisão de malha + escudo + espada longa
  const P = await joinAsPlayer(browser, base, roomId, 'Lia', msgs);
  const pp = P.page;
  const mk = await mainEval(pp, `const r = await window.vtt.socket.request('actor.create', { actor: { name: 'Lia', type: 'personagem', systemId: 'dnd5e', data: {} } }); await new Promise(r => setTimeout(r, 600)); const a = window.vtt.store.myActor(); return { id: a?.id, at: a?.data?.atributos, ca: a?.data?.ca };`);
  out.player0 = mk.ok ? mk.r : mk.e;
  await mainEval(pp, `window.vtt.openCharacterCreator({ position: [4, 0, -3] }); return 1;`);
  await pp.waitForSelector('.dnd-race-grid button', { timeout: 15000 });
  await pp.locator('.dnd-race-grid button', { hasText: /^Elfo$/ }).first().click();
  await pp.locator('.cc2 button.chip:text-is("Drow (Elfo Negro)")').first().click();
  await pp.waitForTimeout(300);
  // V8 (1.3b): o criador do jogador NÃO tem a aba Equipamento (nem Monstros) e nunca grava equipamento escolhido na criação
  const playerTabs = await pp.evaluate(() => [...document.querySelectorAll('.cc2 .tab')].map(t => t.textContent.trim()));
  out.playerTabs = playerTabs;
  ok('jogadora: criador sem aba Equipamento/Monstros (V8 1.3b)', !playerTabs.some(t => /Equipamento|Monstros/.test(t)) && playerTabs.some(t => /Raça/.test(t)), playerTabs);
  await pp.screenshot({ path: `${outDir}/u_creator_equip_player.png` });
  await pp.locator('.cc2-actions button.primary').first().click(); // Salvar (o toggle Aparência também usa .primary)
  await pp.waitForFunction(() => !document.querySelector('.cc2'), undefined, { timeout: 30000 });
  await pp.waitForTimeout(1500);
  const pl = await mainEval(pp, `
    const st = window.vtt.store, a = st.myActor();
    const t = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.actorId === a.id);
    const d = a.data;
    return { raca: d.raca, at: d.atributos, ca: d.ca, inv: (d.inventario || []).map(i => i.name + ' ×' + i.qtd), tok: t ? { dark: t.vision?.darkRange } : null };`);
  out.player = pl.ok ? pl.r : pl.e;
  const P0 = out.player0?.at || {};
  ok('jogadora: Drow aplicado (+2 Des, +1 Car)', pl.ok && /Drow/.test(pl.r.raca) && pl.r.at.des === (P0.des || 0) + 2 && pl.r.at.car === (P0.car || 0) + 1, { before: P0, after: pl.r?.at });
  ok('jogadora: sem equipamento gravado pela criação (V8 1.3b)', pl.ok && !pl.r.inv.some(s => /Camisão de malha|Escudo|Espada longa|Arco curto|Flechas/.test(s)), pl.r?.inv);
  ok('jogadora: visão no escuro 36 m no token', pl.ok && pl.r.tok?.dark === 36);
  await mainEval(pp, CAM([4.6, 1.5, -0.6], [4, 0.85, -3], 5000));
  await pp.screenshot({ path: `${outDir}/u_player_token.png` });

  // V8 (1.3b): o equipamento escolhido na criação agora é só do mestre — mesmo Drow + camisão de malha + escudo + espada longa + arco, pelo criador do mestre
  await mainEval(page, `window.vtt.openCharacterCreator({ position: [8, 0, -3] }); return 1;`);
  await page.waitForSelector('.dnd-race-grid button', { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.locator('.dnd-race-grid button', { hasText: /^Elfo$/ }).first().click();
  await page.locator('.cc2 button.chip:text-is("Drow (Elfo Negro)")').first().click();
  await page.waitForTimeout(300);
  await page.locator('.cc2 .tab', { hasText: 'Equipamento' }).first().click();
  for (const nm of ['⛓️ Camisão de malha', '🛡️ Escudo', '⚔️ Espada longa', '🏹 Arco curto', '🏹 Flechas (20)']) await page.locator(`.dnd-item:has(span:text-is("${nm}"))`).first().click();
  await page.waitForTimeout(600);
  const sumTxt = await page.locator('.dnd-sum').first().innerText();
  out.playerSummary = sumTxt;
  await page.screenshot({ path: `${outDir}/u_creator_equip_gm.png` });
  await page.locator('.cc2-actions button.primary').first().click();
  await page.waitForFunction(() => !document.querySelector('.cc2'), undefined, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const gq = await mainEval(page, `
    const st = window.vtt.store;
    const t = Object.values(st.scene.entities).find(e => e.kind === 'token' && Math.abs(e.position[0] - 8) < 0.6 && Math.abs(e.position[2] + 3) < 0.6);
    const a = t && st.actor(t.actorId), d = a?.data || {};
    return { raca: d.raca, ca: d.ca, atk: (d.ataques || []).map(x => x.name + ' = ' + (x.formula || '')), inv: (d.inventario || []).map(i => i.name + ' ×' + i.qtd), tok: t ? { weapons: t.media?.recipe?.weapons, armor: t.media?.recipe?.clothes?.armor, dark: t.vision?.darkRange } : null };`);
  out.gmEquip = gq.ok ? gq.r : gq.e;
  ok('mestre: ataque com espada longa e arco', gq.ok && gq.r.atk.some(s => /Espada longa/.test(s)) && gq.r.atk.some(s => /Arco curto/.test(s)), gq.r?.atk);
  ok('mestre: inventário com camisão e flechas', gq.ok && (gq.r.inv.some(s => /Camisão de malha/.test(s)) || gq.r.tok?.armor?.id === 'chainmail') && gq.r.inv.some(s => /Flechas/.test(s)), gq.r?.inv);
  ok('mestre: boneco com escudo na outra mão e cota', gq.ok && gq.r.tok?.weapons?.some(w => w.mount === 'offhand' && /shield/.test(w.type)) && gq.r.tok?.weapons?.some(w => w.mount === 'hand' && w.type === 'sword') && gq.r.tok?.armor?.id === 'chainmail', gq.r?.tok);
  ok('mestre: visão no escuro 36 m no token', gq.ok && gq.r.tok?.dark === 36, gq.r?.tok);

  // ---------------------------------------------------------------- 3) monstros (mestre)
  const kinds = ['goblin', 'orc', 'esqueleto', 'lobo', 'urso-coruja', 'aranha-gigante', 'dragao-vermelho-jovem', 'olho-flutuante', 'mimico', 'cubo-gelatinoso', 'elemental-fogo', 'lich'];
  const sp = await mainEval(page, `
    const B = window.vtt.bestiary, ids = [];
    let x = -16;
    for (const id of ${JSON.stringify(kinds)}) { const m = B.get(id); const w = Math.max(1.5, m.height * 0.9); x += w / 2; ids.push(...await B.spawn(id, { position: [x, 0, 12], count: 1, select: false })); x += w / 2 + 0.6; }
    await new Promise(r => setTimeout(r, 2500));
    const st = window.vtt.store;
    return ids.map(id => { const e = st.entity(id), a = st.actor(e?.actorId); return { n: e?.name, mid: a?.data?.monstroId, ca: a?.data?.ca, pv: a?.data?.pv, nd: a?.data?.nd, atk: (a?.data?.ataques || []).length }; });`, 120000);
  out.monsters = sp.ok ? sp.r : sp.e;
  ok('monstros com ficha do bestiário', sp.ok && sp.r.length === kinds.length && sp.r.every(m => m.mid && m.ca > 0 && m.pv?.max > 0 && m.atk > 0), sp.r);
  await mainEval(page, CAM([-2, 4, 25], [-2, 1.3, 12], 6000));
  await page.screenshot({ path: `${outDir}/u_monsters.png` });

  // inimigos aleatórios por ND
  const enc = await mainEval(page, `
    const B = window.vtt.bestiary;
    const list = B.encounter({ nd: 3, env: 'floresta', mode: 'grupo' });
    const ids = await B.spawnGroups(list, { position: [14, 0, -10] });
    const one = B.encounter({ nd: 5, mode: 'um' });
    return { list, xp: B.encounterXp(list), n: ids.length, one };`, 120000);
  out.encounter = enc.ok ? enc.r : enc.e;
  ok('inimigos aleatórios por ND', enc.ok && enc.r.n === enc.r.xp.count && enc.r.n > 0 && enc.r.one.length === 1);

  // exército de 50 goblins: ms/quadro e programas antes/depois
  await mainEval(page, CAM([0, 9, -6], [0, 0.5, -22], 2500));
  const before = await mainEval(page, FRAMES(MS), 120000);
  const army = await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer, p0 = R.info.programs.length, t0 = performance.now();
    const ids = await app.bestiary.spawn('goblin', { position: [0, 0, -22], count: 50, formation: 'grade', rollHp: true });
    const dt = Math.round(performance.now() - t0);
    await new Promise(r => setTimeout(r, 3000));
    const st = app.store;
    const views = ids.map(id => app.scenes.views?.get?.(id) || app.scenes.viewOf?.(id)).filter(Boolean);
    const texs = new Set(views.map(v => v.mesh?.material?.map?.uuid).filter(Boolean));
    const actors = new Set(ids.map(id => st.entity(id)?.actorId).filter(Boolean));
    const hps = new Set(ids.map(id => st.actor(st.entity(id)?.actorId)?.data?.pv?.max));
    return { n: ids.length, spawnMs: dt, newProgs: R.info.programs.length - p0, views: views.length, textures: texs.size, actors: actors.size, hpVariety: hps.size };`, 180000);
  const after = await mainEval(page, FRAMES(MS), 120000);
  out.army = army.ok ? army.r : army.e;
  out.frames = { before: before.ok ? before.r : before.e, after: after.ok ? after.r : after.e };
  ok('exército: 50 tokens, 50 fichas', army.ok && army.r.n === 50 && army.r.actors === 50, army.r);
  ok('exército: 1 textura compartilhada', army.ok && (army.r.views === 0 || army.r.textures === 1), army.r);
  ok('exército: nenhum shader novo durante o jogo', army.ok && army.r.newProgs === 0 && after.ok && after.r.newProgs === 0, { spawn: army.r?.newProgs, after: after.r?.newProgs });
  await page.screenshot({ path: `${outDir}/u_army.png` });

  out.errors = msgs.filter(m => /pageerror|\[error\]|\[P error\]|P pageerror/i.test(m)).slice(0, 12);
  out.pass = Object.values(out.checks).every(v => v === true) && !out.errors.length;
  await P.ctx.close();
  return out;
};
