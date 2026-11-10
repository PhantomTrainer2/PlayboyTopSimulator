// V6 item 24 — morto não se mexe (só o mestre). Mede: (1) ossos/raiz do boneco morto parados com estados que animam
// (frio, fome, bêbado, conversa); (2) a jogadora dona não move/levanta o corpo (WASD, arrastar, pular, console);
// (3) o mestre move.
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 90000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const S = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id;
    const R = C.DEFAULT_RECIPE;
    const mk = (name, x) => createEntity('token', { name, position: [x, 0, 0], facing: 0, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ownerIds: [pid] });
    await st.createEntities([mk('Morta', 0), mk('Viva', 3)]);
    await new Promise(r => setTimeout(r, 3000));
    const id = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    const morta = id('Morta');
    app.playFx({ type: 'anim', tokenId: morta, name: 'death' });
    await new Promise(r => setTimeout(r, 2500));
    // estados que costumam animar o corpo
    await st.updateEntity(morta, { drunk: 0.6, 'states.frio': { on: true, auto: true }, 'states.fome': { on: true, auto: true } }).catch(e => null);
    await new Promise(r => setTimeout(r, 2500));
    return { morta, viva: id('Viva'), pose: st.entity(morta).pose };
  `);
  // (1) o corpo fica parado?
  const still = await ev(page, `
    const app = window.vtt, v = app.scenes.view(${JSON.stringify(S.morta)});
    const THREE = await import('three');
    const bones = []; v.root.traverse(o => { if (o.isBone) bones.push(o); });
    const snap = () => bones.map(b => b.getWorldPosition(new THREE.Vector3()));
    const a = snap(), pa = v.root.position.clone();
    await new Promise(r => setTimeout(r, 3000));
    const b = snap();
    let maxd = 0, who = ''; a.forEach((p, i) => { const d = p.distanceTo(b[i]); if (d > maxd) { maxd = d; who = bones[i].name; } });
    return { bones: bones.length, maxBone: Math.round(maxd * 1000) / 1000, who, root: Math.round(pa.distanceTo(v.root.position) * 1000) / 1000, anim: v.animState, pose: v.e.pose };
  `);
  // (2) a jogadora tenta mover o corpo
  const pl = await ev(P.page, `
    const app = window.vtt, st = app.store, id = ${JSON.stringify(S.morta)};
    const before = st.entity(id).position.slice();
    const out = { gate: app.interaction.moveGate?.(st.entity(id)) };
    out.console1 = await app.socket.request('entity.update', { sceneId: st.viewSceneId, id, changes: { position: [before[0] + 2, before[1], before[2]] } }).then(() => 'aceito').catch(e => e.message);
    out.console2 = await app.socket.request('entity.update', { sceneId: st.viewSceneId, id, changes: { position: [before[0] + 2, before[1], before[2]], pose: null } }).then(() => 'aceito').catch(e => e.message);
    out.console3 = await app.socket.request('entity.update', { sceneId: st.viewSceneId, id, changes: { pose: null } }).then(() => 'aceito').catch(e => e.message);
    out.console4 = await app.socket.request('entity.update', { sceneId: st.viewSceneId, id, changes: { facing: 2 } }).then(() => 'aceito').catch(e => e.message);
    // 3ª pessoa + W por 1,5 s
    app.cameras.setMode('follow', { view: app.scenes.view(id) });
    await new Promise(r => setTimeout(r, 800));
    return { ...out, before };
  `);
  await P.page.keyboard.down('KeyW'); await new Promise(r => setTimeout(r, 1500)); await P.page.keyboard.up('KeyW');
  await P.page.keyboard.press('Space'); await new Promise(r => setTimeout(r, 1500));
  const after = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(S.morta)}); return { pos: e.position, pose: e.pose, facing: e.facing };`);
  const viva = await ev(P.page, `
    const app = window.vtt, st = app.store, id = ${JSON.stringify(S.viva)}, p = st.entity(id).position;
    return await app.socket.request('entity.update', { sceneId: st.viewSceneId, id, changes: { position: [p[0] + 1, p[1], p[2]] } }).then(() => 'aceito').catch(e => e.message);`);
  // (3) o mestre move
  const gm = await ev(page, `
    const app = window.vtt, st = app.store, id = ${JSON.stringify(S.morta)}, p = st.entity(id).position;
    await st.updateEntity(id, { position: [p[0], p[1], p[2] + 2] });
    await new Promise(r => setTimeout(r, 500));
    return st.entity(id).position;`);
  await page.screenshot({ path: `${outDir}/dead.png` });
  const moved = Math.hypot(after.pos[0] - pl.before[0], after.pos[2] - pl.before[2]);
  const pass = S.pose === 'dead' && still.root < 0.01 && pl.console4 !== 'aceito' && pl.console1 !== 'aceito' && pl.console2 !== 'aceito' && pl.console3 !== 'aceito'
    && moved < 0.05 && after.pose === 'dead' && viva === 'aceito' && Math.abs(gm[2] - after.pos[2] - 2) < 0.05;
  return { S, still, pl, after, moved, viva, gm, pass };
};
