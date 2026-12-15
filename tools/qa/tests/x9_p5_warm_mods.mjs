// V8 (P5) — aquecedores de módulos (água, pegadas, veículos) depois de uma troca de qualidade com a cena já carregada.
// Antes: water.js/footprints.js/vehicles/manager.js só aqueciam no evento 'loaded'; trocando alta→ultra com o mapa aberto, os
// programas com a contagem de luzes nova (17/5/2/1 → 22/6/3/1) nasciam no 1º uso, em RENDER (travada em jogo).
// Depois: cada um registra scenes.addWarmer(...) e o progressiveWarm refaz o aquecimento a cada troca de qualidade.
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x9_p5_warm_mods.mjs out/x9p5wm  (SEM Q: começa em alta)
// Começa em alta, troca para ultra, assenta; marca; provoca o 1º uso de cada módulo (poça/chuva/mergulho, pegadas, carros)
// com ~60 quadros cada. pass = 0 programas em RENDER de objetos DOS MÓDULOS (OWN) depois da marca e 0 erros; RENDER de outros donos
// (clima, buracos do chão, folhas) saem só como informação (otherObjs). MOTO=1 inclui uma moto (modelo fora de TEMPLATE_KINDS).
// CTRL=1 serve os 3 arquivos de a0fbe78 (antes da migração) e tem que falhar (RENDER >= 1).
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export default async ({ page, base, msgs }) => {
  if (process.env.CTRL === '1') {
    for (const rel of ['mods/water.js', 'mods/footprints.js', 'vehicles/manager.js', 'engine/groundCover.js']) {
      const body = execFileSync('git', ['show', 'a0fbe78:public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
      await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
    }
  }
  // SMPATCH=1: serve (sem editar o arquivo) o sceneManager.js com a correção PROPOSTA para pneus/aros: o warmObject também aquece os materiais de
  // substituição do g-buffer (SSR/GTAO) para InstancedMesh, não só para malha com ossos. Prova que a causa é essa e que a mudança resolve.
  if (process.env.SMPATCH === '1') {
    const rel = 'engine/sceneManager.js';
    let body = readFileSync(path.join(ROOT, 'public/js', rel), 'utf8');
    const a = 'if (ssrMats && o.isSkinnedMesh) for';
    if (!body.includes(a)) throw new Error('SMPATCH: trecho não encontrado em sceneManager.js');
    body = body.replace(a, 'if (ssrMats && (o.isSkinnedMesh || o.isInstancedMesh)) for');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  const out = { ctrl: process.env.CTRL === '1', smpatch: process.env.SMPATCH === '1' };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  out.w0 = await settleWarm(page, 120000);
  out.ml0 = await ev(page, `return window.vtt.engine.settings.maxLights;`);
  await ev(page, PD, 60000);
  await ev(page, `window.__pd.mark('q'); await __t2.quality('ultra'); return 1;`);
  out.w1 = await settleWarm(page, 180000);
  out.ml1 = await ev(page, `return window.vtt.engine.settings.maxLights;`);
  // folga: aquecedores em segundo plano (veículos, água) terminam e o quadro estabiliza antes de medir
  await ev(page, `await __t2.frames(40); await new Promise(res => setTimeout(res, 2500)); await __t2.frames(20); return 1;`, 60000);
  await ev(page, `window.__pd.mark('m'); return 1;`);

  // dono de cada programa pelo nome do objeto (Points = névoa/bolhas submersas; pegadas = malha do módulo; vehKey = tires/rims do kit)
  const OWN = { agua: /^Points<|pud|puddle|drops|rings|bobber|motes|bubbles/i, chao: /^gc-|groundCover/, pegadas: /pegadas/i, veiculos: /vehKey|^Mesh<Group<Group/ };
  // cada parte devolve os RENDER que nasceram entre a sua marca e o fim dos ~60 quadros
  const part = async (name, code) => {
    await ev(page, `window.__pd.mark(${JSON.stringify(name)}); return 1;`);
    let info = null, err = null;
    try { info = await ev(page, code, 120000); } catch (e) { err = String(e.message || e).slice(0, 300); }
    const r = await ev(page, `
      const rep = window.__pd.report(${JSON.stringify(name)}, { full: true });
      const log = (window.__pdLog || []).slice(window.__pdMarks[${JSON.stringify(name)}].logLen).filter(x => x.via === 'RENDER').map(x => ({ obj: x.obj, mat: x.mat, diff: x.closestDiff, objMat: x.objMat, objFlags: x.objFlags, ancestors: x.ancestors, warmedBy: x.warmedBy }));
      return { render: rep.byVia?.RENDER || 0, log };`, 60000);
    // RENDER de objetos do módulo (conta para o pass) x de outros donos (clima, buracos do chão, folhas: só informativo)
    const own = r.log.filter(x => OWN[name].test(x.obj || ''));
    return { owned: own.length, ownedLog: own, other: r.log.length - own.length, otherObjs: r.log.filter(x => !OWN[name].test(x.obj || '')).map(x => x.obj), ...r, info, err };
  };

  // (0) chão molhado e neve acumulada (engine/groundCover.js: malhas gc-wet/gc-puddles/gc-snow nascem invisíveis; 1º uso depois da troca)
  // wetGround/snowCover sem trocar o tipo de clima: não ligam as partículas (de outro módulo)
  out.chao = await part('chao', `
    const app = window.vtt, st = app.store, gc = app.groundCover;
    await st.updateScene(st.viewSceneId, { 'weather.wetGround': { enabled: true, startedAt: 1 }, 'weather.snowCover': { enabled: true, maxHeight: 0.3, accumulateMinutes: 1, startedAt: Date.now() - 3600000 } });
    __t2.cam(0, 6, 10, 0, 0, 0);
    for (let i = 0; i < 400 && !(gc.puddleMesh.visible && gc.snowMesh.visible); i++) await new Promise(res => setTimeout(res, 100));
    await __t2.frames(60);
    return { wet: gc.wetAmount, snow: gc.snowAmount, puddles: gc.puddleMesh.visible, snowMesh: gc.snowMesh.visible, wetMesh: gc.darkMesh.visible };`);

  // (a) água: lago + chuva (poças, gotas e anéis) + token que mergulha (névoa/bolhas submersas); câmera olhando a água
  out.agua = await part('agua', `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const L = app.water.presets.find(p => p.id === 'lago').ch;
    const r = await st.createEntities([
      createEntity('water', { ...L, name: 'Lago QA', position: [0, 0.15, 0], size: [16, 12], depth: 3, clarity: 0.9, round: null }),
      createEntity('token', { name: 'Nadador QA', position: [0, 0.15, 0], swim: 90 }),
      createEntity('prop', { name: 'Poca QA', primitive: 'water:puddle', position: [12, 0, 6], params: { radius: 1.4 } }),
    ]);
    for (let i = 0; i < 100 && !r?.ids?.every(id => app.scenes.views.get(id)); i++) await new Promise(res => setTimeout(res, 50));
    await st.updateScene(st.viewSceneId, { 'weather.type': 'rain', 'weather.intensity': 0.9 });
    __t2.cam(6, 4, 12, 6, 0, 3);
    await __t2.frames(60);
    const vis = { pud: app.water.puddles?.mesh?.visible ?? null, drops: app.water.fx?.drops?.visible ?? null, rings: app.water.fx?.rings?.visible ?? null };
    const tok = Object.values(st.scene.entities).find(e => e.name === 'Nadador QA');
    app.water.settle?.(tok);
    await app.water.dive?.(tok.id, 1.5);
    __t2.cam(0, -0.4, 5, 0, -0.4, 0);
    await __t2.frames(60);
    const uw = app.water._uw?.amount ?? null;
    await app.water.dive?.(tok.id, null);
    return { views: r?.ids?.length, vis, uwAmount: uw };`);

  // (b) pegadas: neve no chão e um token que anda alguns metros; câmera rente ao chão
  out.pegadas = await part('pegadas', `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: 'Andarilho QA', position: [30, 0, -20], facing: 0, vision: { enabled: false } })]);
    const id = r?.ids?.[0];
    for (let i = 0; i < 100 && !app.scenes.views.get(id); i++) await new Promise(res => setTimeout(res, 50));
    __t2.cam(33, 2.2, -16, 30, 0, -19);
    let n = 0; app.scenes.on('token.step', () => n++);
    for (let i = 1; i <= 12; i++) { await st.updateEntity(id, { position: [30 + i * 0.5, 0, -20] }); await new Promise(res => setTimeout(res, 380)); }
    // pegadas carimbadas direto (o chão da cena de teste não é neve/lama para o classify; sem trocar o clima, que é de outro módulo)
    const v = app.scenes.views.get(id);
    for (let i = 0; i < 12; i++) app.footprints.stamp(v, [30 + i * 0.5, 0, -20], 'snow', { hx: 1, hz: 0, side: i % 2 ? 1 : -1 });
    await __t2.frames(60);
    return { steps: n, live: app.footprints.state().live, meshVisible: app.engine.scene.getObjectByName('pegadas')?.visible ?? null };`);

  // (c) veículos: sedã, caminhão e moto com motoristas dentro, câmera olhando para eles
  out.veiculos = await part('veiculos', `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const R = C.DEFAULT_RECIPE;
    const doll = (name, x, z) => createEntity('token', { name, position: [x, 0, z], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } });
    await st.createEntities([
      createEntity('prop', { name: 'Carro QA', primitive: 'veh:sedan', position: [-40, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Caminhao QA', primitive: 'veh:truck', position: [-31, 0, 0], rotation: [0, 0, 0] }),
      ...(${JSON.stringify(process.env.MOTO === '1')} ? [createEntity('prop', { name: 'Moto QA', primitive: 'veh:motorcycle', position: [-46, 0, 0], rotation: [0, 0, 0] })] : []),
      doll('Motorista QA', -38, 2), doll('Caminhoneiro QA', -29, 2),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = { car: E('Carro QA'), truck: E('Caminhao QA'), moto: E('Moto QA'), drv: E('Motorista QA'), trk: E('Caminhoneiro QA') };
    for (let i = 0; i < 160 && ![ids.car, ids.truck, ids.moto].filter(Boolean).every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(res => setTimeout(res, 250));
    __t2.cam(-38, 3, 10, -38, 1, 0);
    await __t2.frames(30);
    const res = [];
    for (const [t, v, s] of [[ids.drv, ids.car, 0], [ids.trk, ids.truck, 0]]) res.push(await app.vehicles.enter(t, v, s).then(r => r?.result || 'ok', e => String(e)));
    await __t2.frames(40);
    // 1º uso dos materiais que só aparecem em jogo: faróis acesos e vidro trincado (sedã), carroceria queimada e vidro estourado (caminhão)
    await st.updateEntity(ids.car, { vehicle: { lights: true, glass: [1, 1, 1, 1, 1, 1, 1, 1] } });
    await st.updateEntity(ids.truck, { vehicle: { wreck: true } });
    await __t2.frames(60);
    return { enter: res, meta: [ids.car, ids.truck, ids.moto].filter(Boolean).map(id => !!app.vehicles.manager.metaOf(id)) };`);

  // linha de base antes da troca (do início ao assentar a ultra): só informativo
  out.fromQ = await ev(page, `
    const log = (window.__pdLog || []).slice(window.__pdMarks.q.logLen).filter(x => x.via === 'RENDER');
    const mlog = (window.__pdLog || []).slice(window.__pdMarks.q.logLen, window.__pdMarks.m.logLen).filter(x => x.via === 'RENDER').map(x => ({ obj: x.obj, mat: x.mat, diff: x.closestDiff, objMat: x.objMat, objFlags: x.objFlags, ancestors: x.ancestors, warmedBy: x.warmedBy }));
    return { renderDuringSwitch: mlog.length, all: mlog, renderTotal: log.length };`, 60000);
  // só informativo: o que já estava VISÍVEL na troca compila no 1º quadro com a contagem nova (o overlay "Preparando gráficos" cobre isso no jogo)
  // e o aquecedor chega depois; não é 1º uso, por isso não entra no pass. Só objetos dos módulos (sem o clima/água fora do escopo).
  out.fromQ.ownedDuringSwitch = out.fromQ.all.filter(x => Object.values(OWN).some(re => re.test(x.obj || ''))).map(x => x.obj);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.parts = { chao: out.chao.owned, agua: out.agua.owned, pegadas: out.pegadas.owned, veiculos: out.veiculos.owned, outros: out.chao.other + out.agua.other + out.pegadas.other + out.veiculos.other };
  out.pass = out.ml0 === 12 && out.chao.owned === 0 && out.agua.owned === 0 && out.pegadas.owned === 0 && out.veiculos.owned === 0
    && !out.chao.err && !out.agua.err && !out.pegadas.err && !out.veiculos.err && out.errors.length === 0;
  return out;
};
