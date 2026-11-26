// W3 (rostos): ação do mestre "Converter NPCs desta cena para o rosto clássico".
// Cena: 3 NPCs fv3 + 1 NPC fv1 + 1 NPC fv2 + 1 token de jogador fv3 (ownerIds = jogador).
// Checa: só os NPCs fv3 viram fv2 (corpo/roupa/cabelo iguais); jogador intacto; sobrevive a reload;
// jogador que entra depois vê fv2; jogador não dispara (servidor recusa); Ctrl+Z restaura fv3; Ctrl+Y refaz.
// node run.mjs http://localhost:3881 tests/w3_converte_rosto.mjs out/w3_rosto
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';

const SEED = 4242;

export default async ({ page, browser, base, outDir, msgs }) => {
  const R = {};
  const ok = (k, v, extra) => { R[k] = { ok: !!v, ...(extra !== undefined ? { extra } : {}) }; };

  // ---------------------------------------------------------------- mesa e jogador
  const roomId = await joinAsGM(page, base, 'Mestre QA');
  const pl = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  const playerId = (await mainEval(pl.page, 'return vtt.store.user.id;')).r;

  // ---------------------------------------------------------------- cena: NPCs e a ficha da jogadora
  const seed = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const sceneId = vtt.store.viewSceneId;
    const fv = (rec, v) => ({ ...rec, face: { ...rec.face, fv: v } });
    const base3 = i => C.faceWithPreset(C.randomRecipe(${SEED} + i, { face: 3 }), null, ${SEED} + i, 3);
    const mk = (name, x, rec, extra = {}) => ({ kind: 'token', name, position: [x, 0.02, 0], disposition: 'neutral', media: { type: 'doll', recipe: rec }, ...extra });
    const list = [
      mk('NPC A', 0, base3(1)), mk('NPC B', 2, base3(2)), mk('NPC C', 4, base3(3)),
      mk('NPC fv1', 6, fv(base3(4), 1)), mk('NPC fv2', 8, C.faceWithPreset(C.randomRecipe(${SEED} + 5, { face: 2 }), null, ${SEED} + 5, 2)),
      mk('Jogadora', 10, base3(6), { ownerIds: [${JSON.stringify(playerId)}] }),
    ];
    const r = await vtt.store.createEntities(list, sceneId);
    await new Promise(r => setTimeout(r, 800));
    return { sceneId, n: (r?.ids || []).length };
  `, 120000);
  if (!seed.ok) throw new Error(seed.e);
  const sceneId = seed.r.sceneId;
  const snap = async (p, ids) => (await mainEval(p, `const S = vtt.store.state.scenes[${JSON.stringify(sceneId)}]; const out = {}; for (const [n, id] of ${JSON.stringify(ids)}) { const e = S?.entities?.[id]; out[n] = e ? { fv: e.media?.recipe?.face?.fv, recipe: e.media?.recipe || null } : null; } return out;`)).r;
  const idsOf = async p => (await mainEval(p, `const S = vtt.store.state.scenes[${JSON.stringify(sceneId)}]; return Object.values(S.entities).filter(e => e.kind === 'token').map(e => [e.name, e.id]);`)).r;
  const pairs = await idsOf(page);
  const idOf = n => (pairs.find(([x]) => x === n) || [])[1];
  const NAMES = ['NPC A', 'NPC B', 'NPC C', 'NPC fv1', 'NPC fv2', 'Jogadora'];
  const IDS = NAMES.map(n => [n, idOf(n)]);
  ok('cena_montada', IDS.every(([, id]) => !!id), IDS);
  const before = await snap(page, IDS);
  ok('antes_fv3', before['NPC A'].fv === 3 && before['NPC B'].fv === 3 && before['NPC C'].fv === 3 && before['Jogadora'].fv === 3 && before['NPC fv1'].fv === 1 && before['NPC fv2'].fv === 2, before);

  // ---------------------------------------------------------------- jogador não dispara (servidor recusa)
  const deny = await mainEval(pl.page, `try { await vtt.socket.request('npc.faceConvert', { sceneId: ${JSON.stringify(sceneId)} }); return 'ACEITO'; } catch (e) { return String(e.message || e); }`);
  ok('jogador_recusado', deny.ok && /mestre/i.test(deny.r), deny.r);
  const afterDeny = await snap(page, IDS);
  ok('jogador_nao_mudou', JSON.stringify(afterDeny) === JSON.stringify(before), null);

  // ---------------------------------------------------------------- mestre: botão nos Ajustes + diálogo com a contagem
  await mainEval(page, `const app = window.vtt; const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 500)); const d = [...document.querySelectorAll('details.mod-settings')].find(x => x.querySelector('summary').textContent.includes('Rostos dos NPCs')); d.open = true; d.scrollIntoView(); return !!d;`);
  await page.locator('details.mod-settings', { hasText: 'Rostos dos NPCs' }).locator('button', { hasText: 'Converter NPCs' }).click();
  await page.waitForSelector('.modal-back .modal', { timeout: 10000 });
  const dlg = await page.locator('.modal-back .modal').innerText();
  ok('dialogo_contagem', /Converter 3 NPCs/.test(dlg), dlg.slice(0, 160));
  await page.locator('.modal-back .modal-actions button.primary').click();
  await page.waitForTimeout(2000);
  const mid = await snap(page, IDS);
  ok('npc_fv2', ['NPC A', 'NPC B', 'NPC C'].every(n => mid[n].fv === 2), mid);
  ok('fv1_intacto', JSON.stringify(mid['NPC fv1']) === JSON.stringify(before['NPC fv1']));
  ok('fv2_intacto', JSON.stringify(mid['NPC fv2']) === JSON.stringify(before['NPC fv2']));
  ok('jogadora_intacta', JSON.stringify(mid['Jogadora']) === JSON.stringify(before['Jogadora']));
  // corpo, roupa, cabelo, cor e nome do preset: só o rosto muda
  const keep = r => { const c = JSON.parse(JSON.stringify(r)); delete c.face; delete c.marks; return c; };
  ok('so_rosto_muda', ['NPC A', 'NPC B', 'NPC C'].every(n => JSON.stringify(keep(mid[n].recipe)) === JSON.stringify(keep(before[n].recipe))), ['NPC A', 'NPC B', 'NPC C'].map(n => Object.keys(before[n].recipe.face).filter(k => JSON.stringify(before[n].recipe.face[k]) !== JSON.stringify(mid[n].recipe.face[k]))));
  // o sprite em cache tem que repintar: a chave de mídia da view mostra o fv novo
  const viewKey = await mainEval(page, `const v = vtt.scenes?.view?.(${JSON.stringify(idOf('NPC A'))}); return v?.mediaKey ? v.mediaKey.includes('"fv":2') || v.mediaKey.includes('"fv": 2') : null;`);
  ok('sprite_repinta', viewKey.r === true, viewKey.r);

  // ---------------------------------------------------------------- jogador que entra depois vê fv2
  const late = await joinAsPlayer(browser, base, roomId, 'Jogador tarde QA', msgs);
  await late.page.waitForTimeout(1500);
  const lateSeen = await snap(late.page, IDS);
  ok('entrante_ve_fv2', ['NPC A', 'NPC B', 'NPC C'].every(n => lateSeen[n].fv === 2) && lateSeen['Jogadora'].fv === 3, lateSeen);
  await late.ctx.close();

  // ---------------------------------------------------------------- Ctrl+Z restaura fv3; Ctrl+Y refaz
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  await page.mouse.click(700, 450);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(2000);
  const undone = await snap(page, IDS);
  ok('desfazer_fv3', ['NPC A', 'NPC B', 'NPC C'].every(n => undone[n].fv === 3 && JSON.stringify(undone[n].recipe) === JSON.stringify(before[n].recipe)), undone);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(2000);
  const redone = await snap(page, IDS);
  ok('refazer_fv2', ['NPC A', 'NPC B', 'NPC C'].every(n => redone[n].fv === 2), redone);
  // ---------------------------------------------------------------- sobrevive a reload (estado convertido, depois do Ctrl+Y)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.scene-canvas', { timeout: 90000 });
  await page.waitForTimeout(2500);
  const reloaded = await snap(page, IDS);
  ok('sobrevive_reload', ['NPC A', 'NPC B', 'NPC C'].every(n => reloaded[n].fv === 2) && reloaded['Jogadora'].fv === 3, reloaded);

  // ---------------------------------------------------------------- erros de página
  const bad = msgs.filter(m => /pageerror|TypeError|ReferenceError/.test(m) && /npc|Face|faceWith|rosto/i.test(m));
  ok('sem_erro_js', bad.length === 0, bad.slice(0, 3));

  await pl.ctx.close();
  const pass = Object.values(R).every(v => v.ok);
  return { pass, checks: R };
};
