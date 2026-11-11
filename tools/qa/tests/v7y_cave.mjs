// V7-Y (3, item 40): entrada de caverna no morro da cidade medieval, caverna gerada e ligada por ATP (ida e volta).
//  1) GM gera a cidade (SIZE, SEED, colinas, fosso ligado) numa cena nova e cria as entidades em lotes;
//  2) liga a ATP "Entrada da caverna" à caverna gerada (build/caveLink.js, o mesmo módulo do diálogo);
//  3) confere: ATPs numeradas pelo servidor com destino nos dois sentidos; boca num morro (saliência do terreno);
//  4) jogadora: entra na ATP da cidade → cai na caverna (cena ativa trocada); sai pela saída → volta à cidade;
//  5) print da boca do morro (GM) e da jogadora na caverna.
// Env: SIZE (medium), SEED (3). pass = tudo conferido e sem erro de página.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, browser, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3);
  const out = { size: SIZE, seed: SEED, checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinAsGM(page, base);
  const ev = async (pg, code, t = 300000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };

  // ---------------------------------------------------------------- 1) cidade + 2) caverna ligada (caminho do diálogo)
  out.build = await ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createScene } = await import('/js/shared/entities.js');
    const { linkCave } = await import('/js/build/caveLink.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const t0 = performance.now();
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED}, relief: 'hills', moat: 'on', cave: true });
    const genMs = performance.now() - t0;
    const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Cidade QA (caverna)' }) });
    const sid = r.id;
    const t1 = performance.now();
    const ids = await createInBatches(app, m.entities, sid);
    const createMs = performance.now() - t1;
    st.viewScene(sid);
    await app.socket.request('scene.activate', { id: sid });
    await new Promise(res => setTimeout(res, 1500));
    const idx = m.entities.findIndex(e => e.kind === 'gmarea' && e.name === 'Entrada da caverna');
    const cityAtp = ids.length === m.entities.length ? ids[idx] : Object.values(st.state.scenes[sid].entities).find(e => e.kind === 'gmarea' && e.name === 'Entrada da caverna')?.id;
    const mouth = m.entities.find(e => e.name === 'Boca da caverna');
    const tv = app.scenes.viewsOf('terrain')[0];
    const sy = (x, z) => tv?.surfaceHeightAt(x, z) ?? 0;
    const mx = mouth.position[0], mz = mouth.position[2];
    let ring = 0; for (let j = 0; j < 6; j++) ring += sy(mx + 9 * Math.cos(j * Math.PI / 3), mz + 9 * Math.sin(j * Math.PI / 3)); ring /= 6;
    const hill = sy(mx, mz) - ring;
    const linked = await linkCave(app, { seed: ${SEED}, citySid: sid, cityAtp, createInBatches });
    await new Promise(res => setTimeout(res, 800));
    const citySc = st.state.scenes[sid], caveSc = st.state.scenes[linked.caveSid];
    const A = citySc.entities[linked.cityAtp], B = caveSc.entities[linked.caveAtp];
    return { genMs: Math.round(genMs), createMs: Math.round(createMs), n: m.entities.length, sid, caveSid: linked.caveSid,
      cityAtp: linked.cityAtp, caveAtp: linked.caveAtp, cityAtpPos: A?.position, caveAtpPos: B?.position,
      A: A && { mode: A.mode, num: A.num, name: A.name, dest: A.dest, cross: A.cross }, B: B && { mode: B.mode, num: B.num, name: B.name, dest: B.dest, cross: B.cross },
      caveName: caveSc?.name, caveN: Object.keys(caveSc?.entities || {}).length, hill: +hill.toFixed(2), mouth: [mx, mz].map(v => +v.toFixed(2)),
      mouthH: +sy(mx, mz).toFixed(2), ringH: +ring.toFixed(2), bridges: m.entities.filter(e => e.name === 'Ponte do fosso').length, moat: !!m.entities.find(e => e.name === 'Fosso'),
      caveRock: Object.values(caveSc?.entities || {}).filter(e => e.kind === 'wall' && e.name === 'Rocha').length,
      // fosso: terreno sob a água (nível 0,15 m; o terreno acima de 0,45 m esconderia a água) e a primeira ponte
      moatTerrMax: (() => { const f = m.entities.find(e => e.name === 'Fosso'); let mx2 = -1e9; for (const p of f?.path || []) mx2 = Math.max(mx2, sy(p[0], p[1])); return +mx2.toFixed(2); })(),
      bridge: (() => { const b = m.entities.find(e => e.name === 'Ponte do fosso'); return b ? b.position : null; })() };
  `, 900000);
  out.checks.caveLinked = !!out.build.A && !!out.build.B && out.build.A.dest === out.build.caveAtp && out.build.B.dest === out.build.cityAtp
    && out.build.A.mode === 'teleport' && out.build.B.mode === 'teleport' && Number.isInteger(out.build.A.num) && Number.isInteger(out.build.B.num) && out.build.A.num !== out.build.B.num;
  out.checks.caveScene = /Caverna/.test(out.build.caveName || '') && out.build.caveN >= 60 && out.build.caveRock >= 20;
  out.checks.hillEntrance = out.build.hill >= 0.4;
  out.checks.moatBridges = out.build.moat && out.build.bridges >= 4;
  out.checks.moatFlat = out.build.moat && out.build.moatTerrMax < 0.45; // o terreno sob o fosso não sobe acima da água

  // ---------------------------------------------------------------- 3) jogadora atravessa ida e volta
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pp = P.page;
  await sleep(1500);
  const sid = out.build.sid, cAtp = out.build.cityAtpPos;
  await ev(page, `const app = window.vtt, st = app.store; const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'Heroína', position: [${cAtp[0] - 6}, 0, ${cAtp[2]}], ownerIds: [pid], facing: 0 })], '${sid}');
    await new Promise(r => setTimeout(r, 900)); return 1;`);
  const tokId = await ev(page, `return Object.values(window.vtt.store.state.scenes['${sid}'].entities).find(e => e.name === 'Heroína')?.id || null;`);
  out.tokId = tokId;
  const pEval = code => ev(pp, `const app = window.vtt, st = app.store, s = app.socket;
    return (async () => { ${code} })();`);
  await pEval(`await new Promise(r => setTimeout(r, 1200)); return 1;`);
  // entra na ATP da cidade (andando até o centro dela)
  // o cliente real grava a altura do chão (displayPos.y); a ATP do morro está a ~4 m, então y=0 cairia fora da faixa da área
  out.toCaveReq = await pEval(`return await s.request('token.move', { sceneId: '${sid}', id: '${tokId}', position: [${cAtp[0]}, ${cAtp[1]}, ${cAtp[2]}] });`);
  await sleep(3500);
  out.inCave = await pEval(`const st = window.vtt.store; const t = st.state.scenes['${out.build.caveSid}']?.entities?.['${tokId}'];
    return { active: st.state.activeSceneId, inCave: !!t, pos: t?.position?.map(n => +n.toFixed(2)) || null, cityHas: !!st.state.scenes['${sid}']?.entities?.['${tokId}'] };`);
  // espera e tira a foto da jogadora na caverna
  await P.page.screenshot({ path: `${outDir}/v7y_cave-player-in.png` });
  // sai da ATP da saída (andando para fora) e entra de novo: volta à cidade
  const sp = out.build.caveAtpPos;
  await pEval(`await s.request('token.move', { sceneId: '${out.build.caveSid}', id: '${tokId}', position: [${sp[0] + 5}, 0, ${sp[2]}] }); await new Promise(r => setTimeout(r, 500)); return 1;`);
  out.backReq = await pEval(`return await s.request('token.move', { sceneId: '${out.build.caveSid}', id: '${tokId}', position: [${sp[0]}, 0, ${sp[2]}] });`);
  await sleep(3500);
  out.back = await pEval(`const st = window.vtt.store; const t = st.state.scenes['${sid}']?.entities?.['${tokId}'];
    return { active: st.state.activeSceneId, inCity: !!t, pos: t?.position?.map(n => +n.toFixed(2)) || null };`);
  // mestre: confere o lado do mestre (cena ativa e o token nas duas cenas)
  out.gmSide = await ev(page, `const st = window.vtt.store; return { active: st.state.activeSceneId, inCity: !!st.state.scenes['${sid}']?.entities?.['${tokId}'], inCave: !!st.state.scenes['${out.build.caveSid}']?.entities?.['${tokId}'] };`);
  // print da boca do morro, no GM
  await ev(page, `const app = window.vtt; app.store.viewScene('${sid}'); app.cameras.setMode('orbit'); const mx = ${out.build.mouth[0]}, mz = ${out.build.mouth[1]};
    app.engine.camera.position.set(mx + 9, 7, mz + 9); app.cameras.controls.target.set(mx, ${out.build.mouthH + 1}, mz); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await page.screenshot({ path: `${outDir}/v7y_cave-mouth.png` });
  // print do fosso com uma ponte de perto (vista alta, sobre a ponte do portão)
  const bp = out.build.bridge || [0, 0, 0];
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); const bx = ${bp[0]}, bz = ${bp[2]};
    app.engine.camera.position.set(bx + 16, 16, bz + 16); app.cameras.controls.target.set(bx, 0, bz); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await page.screenshot({ path: `${outDir}/v7y_cave-moat.png` });
  await P.ctx.close();

  out.checks.toCave = out.inCave.active === out.build.caveSid && out.inCave.inCave;
  out.checks.backCity = out.back.active === sid && out.back.inCity && Math.hypot(out.back.pos[0] - cAtp[0], out.back.pos[2] - cAtp[2]) < 3;
  out.checks.gmSees = out.gmSide.active === sid && out.gmSide.inCity && !out.gmSide.inCave;
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  out.checks.noErrors = out.errors.length === 0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
