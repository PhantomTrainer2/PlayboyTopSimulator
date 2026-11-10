// V6 pacote E (item 26) — NPCs easter egg.
//  1) ajustes: só o mestre grava (jogadora recusada pelo servidor); o servidor limpa valores inválidos; seção em ⚙️ Ajustes
//  2) chance forçada 1/1 (isolado): cidade → personagens modernos, nenhum repetido; vila → só Assassin's Creed
//  3) chance forçada 1/1 (grupo): famílias/conversas viram o elenco inteiro (tamanho do grupo = elenco), conversando juntos
//  4) 1 de cada por mapa: gerar de novo NA MESMA cena com chance forçada não repete quem já está lá
//  5) cria na cena (como o diálogo): boneco com a receita do personagem, ficha automática com a descrição; prints
//  6) chance normal (1 em 100): muitos mapas → proporção ~1% por NPC e ~1% por grupo
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const ev = async (pg, code, t = 120000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await ev(page, `
    window.__e = {
      async mods() { const G = await import('/js/engine/generators.js'); await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); await import('/js/build/city.js'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); return G; },
      E: () => import('/js/npc/easterEggs.js'), C: () => import('/js/npc/eggCatalog.js'),
      set: c => window.vtt.socket.request('room.settings', { changes: c }),
      sleep: ms => new Promise(r => setTimeout(r, ms)),
    }; return 1;`);

  // ---------------------------------------------------------------- 1) ajustes
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  out.playerRefused = await ev(P.page, `try { await window.vtt.socket.request('room.settings', { changes: { 'easterEggs.solo': 1 } }); return false; } catch (err) { return String(err.message || err); }`);
  out.sanitize = await ev(page, `
    const e = window.__e, st = window.vtt.store;
    await e.set({ 'easterEggs.solo': 'abc', 'easterEggs.group': -7, 'easterEggs.series.foo': true, 'easterEggs.series.house': 'x', 'easterEggs.on': 1 }); await e.sleep(400);
    const a = JSON.parse(JSON.stringify(st.state.settings.easterEggs || {}));
    await e.set({ easterEggs: { on: true, solo: 100, group: 100, series: {} } }); await e.sleep(300);
    return { after: a, ok: a.solo === 100 && a.group === 1 && a.on === true && a.series?.house === true && !('foo' in (a.series || {})) };`);
  out.ui = await ev(page, `
    const app = window.vtt;
    const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 500));
    const d = [...document.querySelectorAll('details.mod-settings')].find(x => x.querySelector('summary')?.textContent.includes('NPCs especiais'));
    if (!d) return { found: false };
    d.open = true; d.scrollIntoView();
    const nums = d.querySelectorAll('input[type=number]');
    nums[0].value = '50'; nums[0].dispatchEvent(new Event('change')); await new Promise(r => setTimeout(r, 700));
    const v = app.store.state.settings.easterEggs?.solo;
    return { found: true, checks: d.querySelectorAll('input[type=checkbox]').length, nums: nums.length, soloAfterUi: v };`);
  await page.screenshot({ path: `${outDir}/e-eggs-settings.png` });
  await ev(page, `await window.__e.set({ 'easterEggs.solo': 100 }); return 1;`);

  // ---------------------------------------------------------------- 2/3/4) chance forçada (dados, sem criar)
  out.forced = await ev(page, `
    const e = window.__e, G = await e.mods(), { applyEasterEggs, findGroups } = await e.E(), { EGG_CHARS, EGG_SERIES } = await e.C();
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const CC = { normalize: C.normalize, DEFAULT_RECIPE: C.DEFAULT_RECIPE, BASE_PRESETS: C.BASE_PRESETS, dollTokenSize };
    const AC = new Set(EGG_SERIES.assassins.cast);
    const res = {};
    // isolado 1/1 (grupos desligados na prática)
    const m1 = G.generateMap('city', { size: 'small', seed: 21 });
    const s1 = applyEasterEggs(m1.entities, { settings: { easterEggs: { solo: 1, group: 100000 } }, seed: 'a', C: CC });
    const ids1 = m1.entities.filter(x => x.npc?.egg).map(x => x.npc.egg);
    res.soloCity = { solo: s1.solo, groups: s1.groups, chars: ids1.length, unique: new Set(ids1).size, anyAC: ids1.some(i => AC.has(i)), recipes: m1.entities.filter(x => x.npc?.egg && x.media?.type === 'doll' && x.media.recipe?.v === 2).length };
    const m2 = G.generateMap('village', { size: 'small', seed: 22 });
    const s2 = applyEasterEggs(m2.entities, { settings: { easterEggs: { solo: 1, group: 100000 } }, seed: 'b', C: CC });
    const ids2 = m2.entities.filter(x => x.npc?.egg).map(x => x.npc.egg);
    res.soloVillage = { solo: s2.solo, chars: ids2, onlyAC: ids2.every(i => AC.has(i)), unique: new Set(ids2).size === ids2.length };
    // grupo 1/1
    const m3 = G.generateMap('city', { size: 'medium', seed: 23 });
    const before = findGroups(m3.entities).map(g => ({ kind: g.kind, n: g.list.length }));
    const s3 = applyEasterEggs(m3.entities, { settings: { easterEggs: { solo: 100000, group: 1 } }, seed: 'c', C: CC });
    const eg = m3.entities.filter(x => x.npc?.egg);
    const bySeries = {}; for (const t of eg) (bySeries[t.npc.series] ||= []).push(t);
    const talkOk = Object.entries(bySeries).map(([sid, l]) => { const gs = new Set(l.map(t => t.social?.g).filter(Boolean)); return { sid, n: l.length, cast: EGG_SERIES[sid].cast.length, talkGroups: gs.size, sameGroup: new Set(l.map(t => t.groupId || 'rua')).size }; });
    res.group = { groupsBefore: before.length, kinds: before.reduce((a, g) => { a[g.kind] = (a[g.kind] || 0) + 1; return a; }, {}), converted: s3.groups, series: s3.series, perSeries: talkOk, unique: new Set(eg.map(t => t.npc.egg)).size === eg.length,
      castFull: talkOk.every(s => s.n === s.cast) };
    // grupo AC numa vila (família medieval → elenco de Assassin's Creed)
    const m4 = G.generateMap('village', { size: 'medium', seed: 24 });
    const s4 = applyEasterEggs(m4.entities, { settings: { easterEggs: { solo: 100000, group: 1 } }, seed: 'd', C: CC });
    res.groupVillage = { converted: s4.groups, series: s4.series, chars: s4.chars.length };
    // 1 por mapa: a cena já tem Jane e House → não repetem
    const m5 = G.generateMap('city', { size: 'small', seed: 25 });
    const existing = [{ kind: 'token', npc: { egg: 'jane' } }, { kind: 'token', npc: { egg: 'house' } }];
    const s5 = applyEasterEggs(m5.entities, { settings: { easterEggs: { solo: 1, group: 1 } }, existing, seed: 'e', C: CC });
    res.existing = { chars: s5.chars, noRepeat: !s5.chars.includes('jane') && !s5.chars.includes('house'), unique: new Set(s5.chars).size === s5.chars.length };
    // desligado
    const m6 = G.generateMap('city', { size: 'small', seed: 26 });
    const s6 = applyEasterEggs(m6.entities, { settings: { easterEggs: { on: false, solo: 1, group: 1 } }, seed: 'f', C: CC });
    res.off = s6.chars.length;
    // série desligada
    const m7 = G.generateMap('city', { size: 'small', seed: 27 });
    const s7 = applyEasterEggs(m7.entities, { settings: { easterEggs: { solo: 1, group: 1, series: { house: false, mentalist: false } } }, seed: 'g', C: CC });
    res.seriesOff = { chars: s7.chars, ok: !s7.chars.some(i => ['house', 'mentalist'].includes(EGG_CHARS[i].series)) };
    return res;`, 600000);
  const F = out.forced;
  out.forcedOk = F.soloCity.unique === F.soloCity.chars && F.soloCity.chars >= 10 && !F.soloCity.anyAC && F.soloCity.recipes === F.soloCity.chars
    && F.soloVillage.onlyAC && F.soloVillage.unique && F.soloVillage.chars.length >= 5
    && F.group.converted >= 3 && F.group.unique && F.group.castFull && F.groupVillage.converted >= 1
    && F.existing.noRepeat && F.existing.unique && F.off === 0 && F.seriesOff.ok;

  // ---------------------------------------------------------------- 5) criar na cena como o diálogo (grupo forçado na cidade pequena)
  out.created = await ev(page, `
    const e = window.__e, app = window.vtt, st = app.store, G = await e.mods();
    await e.set({ easterEggs: { on: true, solo: 1, group: 1, series: {} } }); await e.sleep(400);
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Ovos de páscoa' }) });
    st.viewScene(sc.id); await e.sleep(1500);
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0 });
    const m = G.generateMap('city', { size: 'small', seed: 31, night: false });
    let ents = structuredClone(m.entities);
    const stats = await app.easterEggs.apply(ents, { sceneId: null, quiet: true });
    const f = await import('/js/npc/cityFolk.js'); await f.dressGenerated(app, ents);
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await e.sleep(6000);
    const eggs = Object.values(st.scene.entities).filter(x => x.kind === 'token' && x.npc?.egg);
    window.__eggs = eggs.map(x => ({ id: x.id, name: x.name, p: x.position, egg: x.npc.egg }));
    // de novo na MESMA cena, chance forçada: ninguém repete
    const m2 = G.generateMap('city', { size: 'small', seed: 32, night: false });
    const ents2 = structuredClone(m2.entities);
    const s2 = await app.easterEggs.apply(ents2, { sceneId: sc.id, quiet: true });
    const have = new Set(eggs.map(x => x.npc.egg));
    const actors = eggs.map(x => st.state.actors?.[x.actorId]).filter(Boolean);
    const sheet = actors.find(a => /Gregory House|Patrick Jane|Sherlock/.test(a.name)) || actors[0];
    const notes = sheet ? Object.values(sheet.data || {}).filter(v => typeof v === 'string' && v.includes(' — ')).join(' | ').slice(0, 220) : null;
    return { stats: { solo: stats?.solo, groups: stats?.groups, series: stats?.series }, inScene: eggs.length, names: eggs.map(x => x.name), dolls: eggs.filter(x => x.media?.type === 'doll' && x.media.recipe).length,
      secondPass: s2?.chars || [], secondNoRepeat: !(s2?.chars || []).some(i => have.has(i)), actors: actors.length, sheetName: sheet?.name, sheetNotes: notes, scene: sc.id };`, 600000);
  out.createdOk = out.created.inScene >= 8 && out.created.dolls === out.created.inScene && out.created.secondNoRepeat && out.created.actors >= Math.min(out.created.inScene, 5) && !!out.created.sheetNotes;
  // prints: um grupo de série de perto e um personagem sozinho
  for (const [k, who] of [['house', /House/], ['jane', /Patrick Jane/], ['sherlock', /Sherlock/], ['lucifer', /Lucifer/]]) {
    const ok = await ev(page, `
      const L = window.__eggs.find(x => ${who}.test(x.name)); if (!L) return false;
      const app = window.vtt; app.cameras.setMode('orbit');
      app.engine.camera.position.set(L.p[0] + 3.2, L.p[1] + 2.2, L.p[2] + 3.2); app.cameras.controls.target.set(L.p[0], L.p[1] + 1, L.p[2]); app.cameras.controls.update();
      // telhado fora para ver dentro de casa
      const v = app.scenes; await new Promise(r => setTimeout(r, 2500)); return true;`);
    if (ok) await page.screenshot({ path: `${outDir}/e-eggs-${k}.png` });
  }
  await ev(page, `await window.__e.set({ easterEggs: { on: true, solo: 100, group: 100, series: {} } }); return 1;`);

  // ---------------------------------------------------------------- 6) proporção com a chance normal
  out.ratio = await ev(page, `
    const e = window.__e, G = await e.mods(), { applyEasterEggs, findGroups, eggEligible } = await e.E();
    let adults = 0, all = 0, solo = 0, groups = 0, gTot = 0, eggs = 0, maps = 0;
    for (let s = 0; s < 60; s++) for (const type of ['city', 'village', 'japan-modern']) {
      const m = G.generateMap(type, { size: s % 2 ? 'small' : 'medium', seed: 1000 + s });
      const E = m.entities;
      all += E.filter(x => x.kind === 'token' && x.npc).length;
      adults += E.filter(x => eggEligible(x, { child: false })).length;
      gTot += findGroups(E).length;
      const st = applyEasterEggs(E, { settings: { easterEggs: {} }, seed: 'r' + s + type });
      solo += st.solo; groups += st.groups; eggs += st.chars.length; maps++;
    }
    return { maps, npcs: all, adultsEligible: adults, solo, soloPct: +(solo / adults * 100).toFixed(2), groupsTotal: gTot, groups, groupPct: +(groups / gTot * 100).toFixed(2), eggs, eggsPerMap: +(eggs / maps).toFixed(2) };`, 900000);
  out.ratioOk = out.ratio.soloPct > 0.5 && out.ratio.soloPct < 1.6 && out.ratio.groupPct < 3;

  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !!(out.playerRefused && /mestre|GM|permiss/i.test(out.playerRefused) && out.sanitize?.ok && out.ui?.found && out.ui.soloAfterUi === 50 && out.forcedOk && out.createdOk && out.ratioOk && !out.errors.length);
  return out;
};
