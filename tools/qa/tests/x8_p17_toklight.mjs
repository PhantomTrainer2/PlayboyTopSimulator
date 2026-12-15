// V8 (P17): NPC com luz própria escondido pelo corte de andar do cityLod (DETACH inclui 'token': a vista sai do grafo da cena).
// Critérios: (1) 0 programas RENDER (hook PD de x5_diag_progs_lib) em todo o percurso; (2) o nº de luzes visíveis no grafo
// (reais na cena + enchimentos de _padLights, contadas como o three: subárvore visible=false cortada, layers.test) é o mesmo
// com o NPC anexado e destacado; (3) sem erro de console; (4) seguir o NPC destacado: a câmera continua em 'follow' e o NPC volta ao grafo.
// HSTYLE=modern|medieval (padrão modern; hospital large seed 4). Sequência: ref no andar 2 (NPC anexado) → luz no NPC + settleWarm →
// mark do PD → ref no andar 0 (NPC destacado) → andar 2 (anexado) → andar 0 (destacado) → seguir o NPC (por último: o pruneToks
// tira o seguido do grupo). Limite: teleporte do token de referência, não caminhada.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export default async ({ page, base, msgs }) => {
  const style = process.env.HSTYLE === 'medieval' ? 'medieval' : 'modern';
  // CTRL=1: controle negativo — serve o sceneManager.js do commit 4105b36 sem a correção do _padLights (as 3 linhas que exigem a cadeia de pais chegar a
  // engine.scene voltam à forma anterior): o nº de luzes tem que mudar e/ou haver programa RENDER, e o teste tem que falhar. (O HEAD já traz a correção, então
  // servir 'HEAD' não servia de controle.) Se o trecho da correção não for achado o teste aborta: nunca vira um controle que não controla.
  if (process.env.CTRL === '1') {
    const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
    const src = execFileSync('git', ['show', '4105b36:public/js/engine/sceneManager.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); // commit com a correção: o controle é ELE sem as 3 linhas (não o disco, que outros agentes editam)
    const FIXED = /let on = !!l\.parent, top = l;\r?\n(\s*)for \(let p = l\.parent; p; p = p\.parent\) \{ top = p; if \(!p\.visible\) \{ on = false; break; \} \}\r?\n\s*if \(!on \|\| top !== this\.engine\.scene\) continue;/;
    if (!FIXED.test(src)) throw new Error('CTRL=1: trecho corrigido do _padLights não encontrado em sceneManager.js (o controle negativo não pode rodar)');
    const old = src.replace(FIXED, (m, ind) => `let on = !!l.parent;\n${ind}for (let p = l.parent; p; p = p.parent) if (!p.visible) { on = false; break; }\n${ind}if (!on) continue;`);
    await page.route('**/js/engine/sceneManager.js*', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: old }));
  }
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const setup = await mainEval(page, `
    const f = window.__f, app = window.vtt, st = app.store;
    await f.clear();
    await f.gen('hospital', { size: 'large', seed: 4, style: ${JSON.stringify(style)} });
    const E0 = await import('/js/build/establishments.js'); const want = E0.generateEstablishment('hospital', { seed: 4, style: ${JSON.stringify(style)}, size: 'large' }).entities.length;
    for (let i = 0; i < 400 && Object.keys(window.vtt.store.scene.entities).length < want; i++) await new Promise(r => setTimeout(r, 300));
    await f.ready(60000); await f.frames(40);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const { FLOOR_H } = await import('/js/engine/levels.js');
    const ents = Object.values(st.scene.entities);
    const lvl = e => typeof e.level === 'number' ? e.level : Math.floor(((e.position?.[1] ?? 0) + 0.6) / FLOOR_H);
    const npcs = ents.filter(e => e.kind === 'token' && e.npc && e.position);
    const byLvl = {}; for (const n of npcs) byLvl[lvl(n)] = (byLvl[lvl(n)] || 0) + 1;
    const npc = npcs.find(n => lvl(n) === 2) || npcs.find(n => lvl(n) >= 2);
    if (!npc) return { err: 'sem NPC no andar >= 2', byLvl };
    const { createEntity } = await import('/js/shared/entities.js');
    const tok = createEntity('token', { name: 'Ref andar', position: [npc.position[0] + 1.5, npc.position[1], npc.position[2]], facing: 0, disposition: 'neutral' });
    await st.createEntities([tok]);
    await new Promise(r => setTimeout(r, 1500));
    const rid = Object.values(st.scene.entities).find(e => e.name === 'Ref andar').id;
    app.cameras.setMode('follow', { view: app.scenes.view(rid) });
    await new Promise(r => setTimeout(r, 1500));
    return { rid, nid: npc.id, npcName: npc.name, npcPos: npc.position, npcLevel: lvl(npc), n: ents.length, npcs: npcs.length, byLvl, style: ${JSON.stringify(style)} };
  `, 400000);
  if (!setup.ok || setup.r.err) return { pass: false, setup };
  const S = setup.r;
  // luz no NPC (caminho normal do store), com o NPC ANEXADO (ref no andar dele); espera aquecer
  const pd = await mainEval(page, PD, 60000);
  const lightAdd = await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    const nid = ${JSON.stringify(S.nid)};
    const p0 = R.info.programs.length;
    await st.updateEntity(nid, { light: { intensity: 2, distance: 6, color: '#ffaa55' } });
    await new Promise(r => setTimeout(r, 1500));
    const v = app.scenes.view(nid);
    return { hasLight: !!v?.light, lightVisible: v?.light?.visible ?? null, attached: !!v?.root?.parent, detached: !!v?._lodDetached, programsDelta: R.info.programs.length - p0 };
  `, 60000);
  const wait = await settleWarm(page, Number(process.env.SETTLE_MS) || 240000);
  const mk = await mainEval(page, `return window.__pd.mark('toklight');`, 30000);
  // contagem de luzes como o three (projectObject): corta subárvore invisível, conta layers.test(camera.layers)
  const snap = (label, y, x, z, follow) => mainEval(page, `
    const app = window.vtt, st = app.store, sm = app.scenes, R = app.engine.renderer;
    const rid = ${JSON.stringify(S.rid)}, nid = ${JSON.stringify(S.nid)};
    const p0 = R.info.programs.length;
    const fr = []; let last = performance.now();
    const off = app.engine.on('rendered', () => { const n = performance.now(); fr.push(n - last); last = n; });
    ${follow ? `app.cameras.setMode('follow', { view: sm.view(nid) });` : `await st.updateEntity(rid, { position: [${x}, ${y}, ${z}] });`}
    await new Promise(r => setTimeout(r, ${follow ? 1000 : 2200}));
    off();
    const cam = app.engine.camera, sc = app.engine.scene, set = app.engine.settings;
    const C = { point: 0, spot: 0, dir: 0, pointSh: 0, spotSh: 0, realPoint: 0, realSpot: 0, padPoint: 0, padSpot: 0 };
    const walk = o => { if (o.visible === false) return;
      if (o.isLight && o.layers.test(cam.layers)) {
        const pad = !!o.userData._pad;
        if (o.isPointLight) { C.point++; if (o.castShadow && set.shadows) C.pointSh++; pad ? C.padPoint++ : C.realPoint++; }
        else if (o.isSpotLight) { C.spot++; if (o.castShadow && set.shadows) C.spotSh++; pad ? C.padSpot++ : C.realSpot++; }
        else if (o.isDirectionalLight) C.dir++;
      }
      for (const c of o.children) walk(c); };
    walk(sc);
    const v = sm.view(nid);
    const inScene = o => { for (let a = o; a; a = a.parent) if (a === sc) return true; return false; };
    return { label: ${JSON.stringify(label)}, camMode: app.cameras.mode, npc: { detached: !!v._lodDetached, hidden: !!v._lodHidden, parentNull: v.root.parent === null, inScene: inScene(v.root), lightObj: !!v.light, lightVisible: v.light?.visible ?? null, lightInScene: v.light ? inScene(v.light) : null },
      lights: C, worst: Math.max(...fr.slice(1)), frames: fr.length, programsDelta: R.info.programs.length - p0, lod: { ...app.cityLod.stats } };
  `, 60000).then(r => r.ok ? r.r : { label, err: r.e });
  const y2 = S.npcPos[1], x = S.npcPos[0] + 1.5, z = S.npcPos[2];
  const rows = [];
  rows.push(await snap('S0 ref andar 2 (NPC anexado)', y2, x, z));
  rows.push(await snap('S1 ref andar 0 (NPC destacado)', 0.02, x, z));
  rows.push(await snap('S2 ref andar 2 (reanexado)', y2, x, z));
  rows.push(await snap('S3 ref andar 0 (destacado)', 0.02, x, z));
  const follow = await snap('S4 seguir o NPC destacado', 0, 0, 0, true);
  rows.push(follow);
  const rep = await mainEval(page, `const r = window.__pd.report('toklight', { full: true }); return { byVia: r.byVia, before: r.before, after: r.after, fresh: r.fresh.map(f => ({ name: f.name, via: f.via, recreated: f.recreated, closestDiff: f.closestDiff, users: f.users, stack: (f.stack || []).slice(0, 8) })) };`, 60000);
  const R = rep.ok ? rep.r : { err: rep.e };
  const render = R.byVia?.RENDER || 0;
  const errs = msgs.filter(m => /^\[(error|pageerror)\]/.test(m) && !/favicon|Failed to load resource/.test(m));
  const totals = rows.map(r => r.lights ? `${r.lights.point}p/${r.lights.spot}s/${r.lights.pointSh}psh/${r.lights.spotSh}ssh` : null);
  const lightsConst = rows.every(r => r.lights) && new Set(totals).size === 1;
  const detachOk = rows[1].npc?.detached && rows[1].npc?.parentNull && rows[3].npc?.detached && rows[3].npc?.parentNull;
  const attachOk = rows[0].npc?.inScene && rows[2].npc?.inScene && !rows[0].npc?.detached && !rows[2].npc?.detached;
  const followOk = follow.camMode === 'follow' && follow.npc && !follow.npc.parentNull && follow.npc.inScene;
  const pass = render === 0 && lightsConst && errs.length === 0 && !!detachOk && !!attachOk && !!followOk && !!lightAdd.ok && lightAdd.r.hasLight;
  return { pass, render, lightsConst, totals, detachOk: !!detachOk, attachOk: !!attachOk, followOk: !!followOk, errs, setup: S, lightAdd, wait, pdMark: mk.ok ? mk.r.n : mk, rows, pd: R };
};
