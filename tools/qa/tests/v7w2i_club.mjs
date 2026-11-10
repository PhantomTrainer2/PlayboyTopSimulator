// V7 pacote W2i (blocos 2–4) — boate média: mezanino com duas escadas andáveis (sobe ANDANDO até o camarote),
// convidados no camarote, roupas e cabelos de balada nos dançarinos/DJ/seguranças e música da boate (ligar/desligar/volume).
// Prints: v7w2i_club_pista.png (pista), v7w2i_club_camarote.png (subindo / em cima do camarote), v7w2i_club_top.png (vista de cima).
import { joinAsGM, mainEval } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { ev, follow, sleep } from './v5d_lib.mjs';

const CLUB_TOPS = ['club_sequin', 'club_neon_tank', 'club_mesh', 'tshirt_tiedye'];

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  // ---------------- 1) gera a boate média e conta o mezanino, os convidados e as roupas
  const gen = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    const oldIds = Object.keys(st.scene?.entities || {});
    for (let i = 0; i < oldIds.length; i += 100) await st.deleteEntities(oldIds.slice(i, i + 100));
    await new Promise(r => setTimeout(r, 400));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 23, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    // (lotes de 100: com 300 o servidor passa do limite de 15 s por pedido do socket)
    const { generateMap } = await import('/js/engine/generators.js');
    await import('/js/build/establishments.js'); await import('/js/build/church.js');
    const m = generateMap('nightclub', { seed: 3, size: 'medium', style: 'modern' });
    for (let i = 0; i < m.entities.length; i += 100) await st.createEntities(m.entities.slice(i, i + 100));
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const CLUB_TOP = ${JSON.stringify(CLUB_TOPS)};
    const ents = Object.values(st.scene.entities);
    const stairs = ents.filter(e => e.kind === 'prop' && e.stairs && e.stairs.fromLevel === 0 && e.stairs.toLevel === 1);
    const lvl1 = ents.filter(e => (e.level || 0) === 1);
    const vips = ents.filter(e => e.kind === 'token' && e.npc?.role === 'vip');
    const dancers = ents.filter(e => e.kind === 'token' && e.npc?.role === 'dancer');
    const isClub = r => !!r && (CLUB_TOP.includes(r.clothes?.top?.id) || r.acc?.hat?.id === 'led_headband' || String(r.hair?.style || '').startsWith('club_'));
    const withRecipe = dancers.filter(e => e.media?.recipe);
    const dj = ents.find(e => e.kind === 'token' && e.npc?.role === 'dj');
    const guards = ents.filter(e => e.kind === 'token' && e.npc?.role === 'guard');
    const tops = {}; for (const e of withRecipe) { const k = e.media.recipe.clothes?.top?.id; tops[k] = (tops[k] || 0) + 1; }
    const s0 = stairs[0];
    const stair = s0 ? { id: s0.id, bottom: s0.stairs.bottom, top: s0.stairs.top } : null;
    return {
      stairs: stairs.length, lvl1: lvl1.length, lvl1Kinds: [...new Set(lvl1.map(e => e.kind + ':' + (e.primitive || '')))].slice(0, 12),
      vips: vips.length, vipsLevel1: vips.filter(e => e.level === 1).length,
      dancers: dancers.length, dancersWithMedia: withRecipe.length, dancersClub: withRecipe.filter(e => isClub(e.media.recipe)).length,
      djClub: !!dj && isClub(dj.media?.recipe), guards: guards.length, guardsClub: guards.filter(e => isClub(e.media?.recipe)).length,
      topsSeen: tops, stair,
    };`, 120000);
  out.gen = gen.ok ? gen.r : { e: gen.e };
  const G = out.gen;
  // ---------------- 2) sobe a escada andando (3ª pessoa): token na base da escada, câmera seguindo
  if (G && G.stair) {
    const start = await ev(page, `
      const app = window.vtt, st = app.store;
      const { stairEnds } = await import('/js/engine/levels.js');
      const C = await import('/js/characters/catalog.js');
      const s = Object.values(st.scene.entities).find(e => e.id === ${JSON.stringify(G.stair.id)});
      const ends = stairEnds(s);
      const f = Math.atan2(ends.top[2] - ends.bottom[2], ends.top[0] - ends.bottom[0]);
      const start = [ends.bottom[0] - Math.cos(f) * 0.6, ends.bottom[1], ends.bottom[2] - Math.sin(f) * 0.6];
      start[1] = app.scenes.surfaceHeightAt(start[0], start[2], start[1] + 1);
      const { createEntity } = await import('/js/shared/entities.js');
      await st.createEntities([createEntity('token', { name: 'Teste Escada', position: start, facing: f, media: { type: 'doll', recipe: C.DEFAULT_RECIPE }, collider: { radius: 0.25, height: 1.7 } })]);
      await new Promise(r => setTimeout(r, 2000));
      const tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Teste Escada');
      const v = app.scenes.view(tok.id); v.displayPos.set(...start); v.targetPos.set(...start);
      await new Promise(r => setTimeout(r, 800));
      return { tok: tok.id, f, start };`, 120000);
    out.climb = { start: start.start };
    await follow(page, start.tok);
    await ev(page, `const { yawBehind } = await import('/js/engine/cameras.js'); window.vtt.cameras.followYaw = yawBehind(${start.f}); return true;`);
    await sleep(300);
    await page.keyboard.down('KeyW');
    const t0 = Date.now(); let maxY = 0, shot = false;
    while (Date.now() - t0 < 9000) {
      await sleep(60);
      const y = await ev(page, `return window.vtt.scenes.view(${JSON.stringify(start.tok)}).displayPos.y;`);
      maxY = Math.max(maxY, y);
      if (!shot && y > 2.8) { shot = true; await sleep(400); await page.screenshot({ path: `${outDir}/v7w2i_club_camarote.png` }); }
      if (maxY > 2.9) break;
    }
    await page.keyboard.up('KeyW');
    await sleep(600);
    out.climb.maxY = +maxY.toFixed(3);
    out.climb.endY = await ev(page, `return +window.vtt.scenes.view(${JSON.stringify(start.tok)}).displayPos.y.toFixed(3);`);
    out.climb.ok = maxY >= 2.85;
  }
  // ---------------- 3) fotos: pista e vista de cima
  await mainEval(page, `const f = window.__f; f.cam(0, 2.2, -14, 0, 1.6, -2); await f.frames(40); return true;`);
  await sleep(1500);
  await page.screenshot({ path: `${outDir}/v7w2i_club_pista.png` });
  await mainEval(page, `const f = window.__f; f.cam(0, 30, -26, 0, 0, -4); await f.frames(30); return true;`);
  await sleep(1200);
  await page.screenshot({ path: `${outDir}/v7w2i_club_top.png` });
  // ---------------- 4) música: liga e confere se tocou (o contexto de áudio precisa de um clique do usuário)
  await page.mouse.click(640, 360).catch(() => {});
  await sleep(800);
  out.music = await ev(page, `
    const app = window.vtt, M = app.places.music;
    const ctxState = app.audio?.ctx?.state ?? null;
    await new Promise(r => setTimeout(r, 1500));
    const playing = M.state().playing;
    const items = M.menu();
    const before = M.state();
    items[0].action(); await new Promise(r => setTimeout(r, 400));
    const off = M.state();
    items[0].action(); await new Promise(r => setTimeout(r, 400));
    const onAgain = M.state();
    const lvl0 = M.state().level; items[1].action(); const lvl1 = M.state().level;
    return { before, ctxState, playing, off, onAgain, levelBefore: lvl0, levelAfter: lvl1, labels: items.map(i => i.label) };`, 60000);
  out.errors = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  const M = out.music || {};
  out.pass = !!G && G.stairs === 2 && G.vipsLevel1 >= 4 && G.lvl1 > 0
    && G.dancersWithMedia >= Math.floor(G.dancers * 0.9) && G.dancersClub >= Math.floor(G.dancersWithMedia * 0.9)
    && (!G.dj || G.djClub) && !!out.climb?.ok
    && M.off?.on === false && M.onAgain?.on === true && M.levelBefore !== M.levelAfter && out.errors.length === 0;
  out.audioNote = M.ctxState === 'running' ? 'contexto de áudio rodando' : 'contexto de áudio NÃO rodando (sem gesto do usuário): só o menu foi testado';
  return out;
};
