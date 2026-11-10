// V7-Q item 23: "eventualmente, no mapa de terror, tokens somem ao correr — continuam móveis, mas desaparecem".
// Vila assombrada (e cidade fantasma com HMAP=horror-city): pega um NPC que nasceu DENTRO de uma casa, o mestre segue
// em 3ª pessoa e corre com ele para fora (e o leva para longe, ~35 m); a casa fica longe da câmera (o nível de
// detalhe esconde o interior das casas longe). O token não pode sumir (camada escondida / fora da cena) em nenhum
// momento. Também confere com uma jogadora dona de um token que corre para longe de uma casa.
// OLD=1 serve o cityLod.js sem o conserto.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async (p, c, t) => { const r = await mainEval(p, c, t); if (!r.ok) throw new Error(r.e); return r.r; };

// o token está sendo desenhado? (na cena, visível, sem a camada escondida do nível de detalhe)
const VIS = `const shown = v => { if (!v || !v.root.visible || !v.root.parent) return false; let hid = false; v.root.traverse(o => { if ((o.isMesh || o.isSprite) && o.layers.mask === (1 << 30)) hid = true; }); return !hid && !v._lodHidden; };`;

export default async ({ page, browser, base, outDir, msgs }) => {
  if (process.env.OLD === '1') await routeSwap(page, { 'mods/cityLod.js': JSON.parse(process.env.OLD_SWAP || '[]') });
  const roomId = await joinAsGM(page, base);
  const type = process.env.HMAP || 'horror-village';
  const out = { type };
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    await import('/js/build/establishments.js'); await import('/js/build/church.js');
    const m = generateMap('${type}', { size: 'small', seed: ${Number(process.env.SEED || 5)}, night: true });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    await new Promise(r => setTimeout(r, 9000));
    const ents = Object.values(st.scene.entities);
    const roofs = ents.filter(e => e.roof && e.footprint && e.groupId);
    const inside = (f, p) => p[0] > f.minX + 0.6 && p[0] < f.maxX - 0.6 && p[2] > f.minZ + 0.6 && p[2] < f.maxZ - 0.6;
    const npcs = [];
    for (const t of ents.filter(e => e.kind === 'token' && e.npc)) { const r = roofs.find(r => inside(r.footprint, t.position)); if (r) npcs.push({ id: t.id, name: t.name, at: t.position, f: r.footprint, gid: r.groupId }); }
    return { n: ents.length, roofs: roofs.length, npcsInside: npcs.length, pick: npcs[0] || null, lod: app.cityLod?.stats };`, 300000);
  const P = out.setup.pick;
  if (!P) { out.pass = false; out.note = 'nenhum NPC dentro de casa'; return out; }
  // mestre segue o NPC em 3ª pessoa e corre para fora pela porta mais perto (ou leva para fora) e para longe
  out.gm = await ev(page, `${VIS}
    const app = window.vtt, st = app.store, P = ${JSON.stringify(P)};
    const v = app.scenes.view(P.id);
    app.interaction.select([P.id]);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 1500));
    const rows = [];
    const f = P.f, cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2;
    // direção para fora (lado mais perto do contorno)
    const dirs = [[f.minX - 2, cz], [f.maxX + 2, cz], [cx, f.minZ - 2], [cx, f.maxZ + 2]];
    let best = dirs[0], bd = 1e9; for (const d of dirs) { const dd = Math.hypot(d[0] - v.displayPos.x, d[1] - v.displayPos.z); if (dd < bd) { bd = dd; best = d; } }
    const ux = (best[0] - cx), uz = (best[1] - cz), ul = Math.hypot(ux, uz) || 1;
    // corre em 3ª pessoa por 3 s (paredes podem segurar — tudo bem), depois "sai correndo" para longe em passos
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    app.cameras.followYaw = Math.atan2(-ux, -uz);
    kd('ShiftLeft', 'Shift'); kd('KeyW', 'w');
    const t0 = performance.now();
    while (performance.now() - t0 < 3000) { app.cameras.followYaw = Math.atan2(-ux, -uz); rows.push([Math.round(performance.now() - t0), shown(v) ? 1 : 0]); await new Promise(r => setTimeout(r, 100)); }
    ku('KeyW', 'w'); ku('ShiftLeft', 'Shift');
    for (let k = 0; k <= 14; k++) {
      const d = 2 + k * 2.5, x = best[0] + ux / ul * d, z = best[1] + uz / ul * d;
      const y = app.scenes.surfaceHeightAt(x, z, 5, P.id);
      v.displayPos.set(x, y, z); v.targetPos.copy(v.displayPos);
      await st.moveToken(P.id, [x, y, z]).catch(() => null);
      await new Promise(r => setTimeout(r, 450));
      rows.push([Math.round(performance.now() - t0), shown(v) ? 1 : 0, +Math.hypot(x - cx, z - cz).toFixed(1)]);
    }
    await new Promise(r => setTimeout(r, 1500));
    rows.push([Math.round(performance.now() - t0), shown(v) ? 1 : 0, 'fim']);
    return { hiddenFrames: rows.filter(r => !r[1]).length, n: rows.length, lod: app.cityLod?.stats, end: v.displayPos.toArray().map(n => +n.toFixed(1)), rows: rows.slice(-8) };`, 120000);
  await page.screenshot({ path: `${outDir}/${type}-gm-follow.png` });
  // câmera do mestre longe (vista de cima) — o NPC tem que continuar aparecendo onde está
  out.gmFar = await ev(page, `${VIS}
    const app = window.vtt, v = app.scenes.view(${JSON.stringify(P.id)});
    app.cameras.setMode('orbit'); const p = v.displayPos;
    app.engine.camera.position.set(p.x + 8, 14, p.z + 8); app.cameras.controls.target.set(p.x, p.y, p.z); app.cameras.controls.update();
    app.interaction.select([]);
    await new Promise(r => setTimeout(r, 2500));
    return { shown: shown(v), lod: app.cityLod?.stats };`);
  await page.screenshot({ path: `${outDir}/${type}-gm-far.png` });
  // jogadora: dona do NPC (virou dela), segue em 3ª pessoa e corre — no cliente dela e no do mestre
  const pm = [];
  const { ctx, page: pp } = await joinAsPlayer(browser, base, roomId, 'Jogadora', pm);
  const uid = await ev(pp, `return window.vtt.store.user.id;`);
  const P2 = await ev(page, `
    const st = window.vtt.store, ents = Object.values(st.scene.entities);
    const roofs = ents.filter(e => e.roof && e.footprint && e.groupId);
    const inside = (f, p) => p[0] > f.minX + 0.6 && p[0] < f.maxX - 0.6 && p[2] > f.minZ + 0.6 && p[2] < f.maxZ - 0.6;
    const t = ents.find(e => e.kind === 'token' && e.npc && e.id !== ${JSON.stringify(P.id)} && roofs.some(r => inside(r.footprint, e.position)));
    if (!t) return null;
    await st.updateEntity(t.id, { ownerIds: ['${uid}'] });
    const r = roofs.find(r => inside(r.footprint, t.position));
    return { id: t.id, f: r.footprint };`);
  if (P2) {
    await sleep(2000);
    const runAway = async (pg) => ev(pg, `${VIS}
      const app = window.vtt, st = app.store, P = ${JSON.stringify(P2)};
      const v = app.scenes.view(P.id); const f = P.f, cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2;
      const rows = [];
      for (let k = 0; k <= 14; k++) {
        const x = f.maxX + 2 + k * 2.5, z = cz;
        const y = app.scenes.surfaceHeightAt(x, z, 5, P.id);
        v.displayPos.set(x, y, z); v.targetPos.copy(v.displayPos);
        await st.moveToken(P.id, [x, y, z]).catch(() => null);
        await new Promise(r => setTimeout(r, 450));
        rows.push(shown(v) ? 1 : 0);
      }
      return rows;`, 60000);
    await ev(pp, `const app = window.vtt, v = app.scenes.view(${JSON.stringify(P2.id)}); app.interaction.select([${JSON.stringify(P2.id)}]); app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 1200)); return true;`);
    const prow = await runAway(pp);
    const gmSees = await ev(page, `${VIS} const app = window.vtt, v = app.scenes.view(${JSON.stringify(P2.id)}); const p = v.displayPos; app.cameras.setMode('orbit'); app.engine.camera.position.set(p.x + 6, 10, p.z + 6); app.cameras.controls.target.set(p.x, p.y, p.z); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2000)); return shown(v);`);
    const pSees = await ev(pp, `${VIS} const app = window.vtt, v = app.scenes.view(${JSON.stringify(P2.id)}); await new Promise(r => setTimeout(r, 1500)); return shown(v);`);
    await pp.screenshot({ path: `${outDir}/${type}-player.png` });
    out.player = { hiddenWhileRunning: prow.filter(x => !x).length, gmSees, pSees };
  }
  await ctx.close();
  out.errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  out.pass = out.gm.hiddenFrames === 0 && out.gmFar.shown && (!out.player || (out.player.hiddenWhileRunning === 0 && out.player.gmSees && out.player.pSees)) && !out.errs.length;
  return out;
};
