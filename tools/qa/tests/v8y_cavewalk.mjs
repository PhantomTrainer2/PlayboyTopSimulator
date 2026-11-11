// V8-Y (item 1): a jogadora ANDA (tecla W, 3ª pessoa) da aproximação até a ATP "Entrada da caverna" no morro e cai na caverna.
// Diferente de v7y_cave (que manda token.move direto), aqui o tempo e a subida são os do movimento real.
// Gera a cidade (SIZE, SEED, colinas, fosso e caverna), cria a jogadora 10 m antes da ATP (lado da cidade), virada para a ATP,
// segura W até entrar na caverna (limite WALK_S). Mede: tempo até a ATP, maior subida em 0,3 s e quedas de altura.
// pass = entrou na caverna dentro do limite, sem erro de página.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3), WALK_S = Number(process.env.WALK_S || 25);

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { size: SIZE, seed: SEED, checks: {} };
  const roomId = await joinAsGM(page, base);
  const ev = async (pg, code, t = 300000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  out.build = await ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const { linkCave } = await import('/js/build/caveLink.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED}, relief: 'hills', moat: 'on', cave: true });
    const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Cidade QA (andar)' }) });
    const sid = r.id;
    const ids = await createInBatches(app, m.entities, sid);
    st.viewScene(sid);
    await app.socket.request('scene.activate', { id: sid });
    await new Promise(res => setTimeout(res, 2000));
    const idx = m.entities.findIndex(e => e.kind === 'gmarea' && e.name === 'Entrada da caverna');
    const cityAtp = ids.length === m.entities.length ? ids[idx] : null;
    const linked = await linkCave(app, { seed: ${SEED}, citySid: sid, cityAtp, createInBatches });
    await new Promise(res => setTimeout(res, 800));
    const atp = m.entities[idx].position;
    // lado da cidade: a origem é o centro da cidade; a jogadora nasce 10 m antes da ATP, de frente para ela
    const L = Math.hypot(atp[0], atp[2]), ux = atp[0] / L, uz = atp[2] / L;
    const sx = atp[0] + ux * 10, sz = atp[2] + uz * 10;
    const fac = Math.atan2(atp[2] - sz, atp[0] - sx);
    const tv = app.scenes.surfaceHeightAt(sx, sz);
    return { sid, caveSid: linked.caveSid, cityAtp: linked.cityAtp, atp, start: [sx, sz], fac, ground: +(tv ?? 0).toFixed(2), atpGround: +app.scenes.surfaceHeightAt(atp[0], atp[2]).toFixed(2) };
  `, 900000);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pp = P.page;
  await sleep(1500);
  const sid = out.build.sid;
  await ev(page, `const app = window.vtt, st = app.store; const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'Andarilha', position: [${out.build.start[0]}, ${out.build.ground}, ${out.build.start[1]}], ownerIds: [pid], facing: ${out.build.fac} })], '${sid}');
    await new Promise(r => setTimeout(r, 2500)); return 1;`);
  const tokId = await ev(page, `return Object.values(window.vtt.store.state.scenes['${sid}'].entities).find(e => e.name === 'Andarilha')?.id || null;`);
  out.tokId = tokId;
  await sleep(4000);
  // 3ª pessoa seguindo o token, sem jogar mais nada
  const follow = await mainEval(pp, `const app = window.vtt; const v = app.scenes.view('${tokId}'); if (!v) return null;
    app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 800)); return app.cameras.mode;`);
  out.followMode = follow.ok ? follow.r : follow.e;
  const sample = `(() => { const app = window.vtt, st = app.store, v = app.scenes.view('${tokId}'); const inCave = !!st.state.scenes['${out.build.caveSid}']?.entities?.['${tokId}'];
    if (inCave || !v) return { inCave, active: st.state.activeSceneId, y: null };
    return { inCave: false, active: st.state.activeSceneId, x: v.displayPos.x, y: v.displayPos.y, z: v.displayPos.z }; })()`;
  await pp.keyboard.down('KeyW');
  const t0 = Date.now(); const samples = []; let entered = false;
  while (Date.now() - t0 < WALK_S * 1000) {
    await sleep(300);
    const s = await mainEval(pp, `return ${sample};`);
    if (!s.ok) break;
    samples.push({ t: +((Date.now() - t0) / 1000).toFixed(1), ...s.r });
    if (s.r.inCave) { entered = true; break; }
  }
  await pp.keyboard.up('KeyW');
  const pos = samples.filter(s => s.y != null);
  let maxRise = 0, maxDrop = 0;
  for (let i = 1; i < pos.length; i++) { const dy = pos[i].y - pos[i - 1].y; if (dy > maxRise) maxRise = dy; if (-dy > maxDrop) maxDrop = -dy; }
  out.walk = { entered, secs: samples.length ? samples[samples.length - 1].t : null, nSamples: samples.length,
    yStart: pos.length ? +pos[0].y.toFixed(2) : null, yEnd: pos.length ? +pos[pos.length - 1].y.toFixed(2) : null, atpGround: out.build.atpGround,
    maxRise03s: +maxRise.toFixed(2), maxDrop03s: +maxDrop.toFixed(2), last: pos.length ? pos[pos.length - 1] : null };
  await P.page.screenshot({ path: `${outDir}/v8y_cavewalk-end.png` }).catch(() => {});
  await P.ctx.close();
  out.checks.enteredCave = entered;
  out.checks.noErrors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).length === 0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
