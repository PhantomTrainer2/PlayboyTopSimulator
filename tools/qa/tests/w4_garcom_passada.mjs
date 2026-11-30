// W4 (garçom, item 34): passada com bandeja. Gera um restaurante, acha um garçom/barista que anda (npcWalkers) e amostra a
// animação ativa do boneco (view.custom.controller.curAnim): ANDANDO (ida e volta) = svc_walk_tray; PARADO na mesa/balcão =
// a animação de serviço original do NPC (svc_serve para garçom). Confere: a troca só muda nas transições de fase (sem piscar),
// a bandeja vale na mão (SVC_HELD), 0 programas de shader novos (renderer.info.programs) e 0 erros de console. 2 prints:
// andando e parado na mesa.
// Env: SIZE (padrão medium), SEED (padrão 1), SAMPLE_S (padrão 35), WARM_S (padrão 32), CONTROL=1 (controle: mantém svc_serve andando, para
// medir só o custo do deslocamento sem a animação nova; o teste NÃO deve passar nesse modo).
// Ex.: node run.mjs http://localhost:3881 tests/w4_garcom_passada.mjs out/w4_garcom
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base, msgs, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1), SAMPLE = +(process.env.SAMPLE_S || 35);
  const g = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const r = await t.gen('restaurant', { size: '${SIZE}', seed: ${SEED}, style: 'modern' });
    await t.sleep(2500);
    const toks = app.scenes.tokens().filter(v => v.e?.npc?.role === 'waiter' || v.e?.npc?.role === 'barista');
    // escolhe um que anda (rota existe com a câmera perto), de preferência o que usa svc_serve parado
    let pick = null, tried = 0;
    for (const v of toks) {
      const p = v.targetPos; t.cam(p.x + 4, p.y + 3, p.z + 4, p.x, p.y + 1, p.z); await t.sleep(700); tried++;
      if (v._walk?.r) { const nm = v._svcName; if (!pick || (nm === 'svc_serve' && pick.nm !== 'svc_serve')) pick = { id: v.e.id, nm }; if (nm === 'svc_serve') break; }
    }
    const hp = await import('/js/characters/paint/handProps.js');
    return { n: r.n, candidates: toks.length, tried, pick, tray: hp.SVC_HELD.svc_walk_tray, hasAnim: !!(await import('/js/characters/anims.js')).ANIMS.svc_walk_tray };
  `, 600000);
  if (!g.r || !g.r.pick) return { pass: false, e: String(g.e || 'sem garçom que anda').slice(0, 400), gen: g.r };
  const { id, nm: baseAnim } = g.r.pick;

  await mainEval(page, `const t = window.__t, v = t.app.scenes.tokens().find(x => x.e.id === '${id}'); const p = v.targetPos; t.cam(p.x + 4, p.y + 3, p.z + 4, p.x, p.y + 1, p.z); await t.sleep(2500);`);
  if (process.env.CONTROL) await mainEval(page, `const v = window.__t.app.scenes.tokens().find(x => x.e.id === '${id}'); v._walkOut = { anim: 'svc_serve', t: null };`);
  // fase 0 (aquecimento, ~1 ciclo): o próprio deslocamento do NPC compila alguns programas (controle CONTROL=1); fase 1
  // (câmera parada, sem prints): programas medidos entre WARM e WARM+SAMPLE; fase 2: prints de perto
  const WARM = +(process.env.WARM_S || 32);
  let progBeforeList = null, progAfterList = null;

  const samples = [];
  const shots = {};
  const t0 = Date.now();
  const stateJs = `
    const v = window.__t.app.scenes.tokens().find(x => x.e.id === '${id}');
    const q = v.root.position, d = v.displayPos;
    return { walking: !!v._walk?.walking, anim: v.custom?.controller?.curAnim || null, off: Math.hypot(q.x - d.x, q.z - d.z), x: q.x, y: q.y, z: q.z, h: v.root.rotation.y };`;
  while (Date.now() - t0 < (WARM + SAMPLE) * 1000 + 90000 && (Date.now() - t0 < (WARM + SAMPLE) * 1000 || !(shots.walk && shots.stop))) {
    if (progBeforeList === null && Date.now() - t0 >= WARM * 1000) progBeforeList = (await mainEval(page, `return window.vtt.engine.renderer.info.programs.map(p => p.name + '|' + p.cacheKey.length);`)).r;
    if (progAfterList === null && Date.now() - t0 >= (WARM + SAMPLE) * 1000) progAfterList = (await mainEval(page, `return window.vtt.engine.renderer.info.programs.map(p => p.name + '|' + p.cacheKey.length);`)).r;
    const s = (await mainEval(page, stateJs, 60000)).r;
    if (!s) break;
    s.s = +((Date.now() - t0) / 1000).toFixed(2);
    samples.push(s);
    const settled = samples.length >= 3 && samples.slice(-3).every(x => x.walking === s.walking);
    const want = s.walking ? (s.off > 0.5 && !shots.walk ? 'walk' : null) : (s.off > 0.9 && !shots.stop ? 'stop' : null);
    if (want && settled && Date.now() - t0 >= (WARM + SAMPLE) * 1000) {
      // câmera de perto, na altura do peito, de frente-lado para ver as pernas e a bandeja
      // W4 (estabelecimentos): com mais mesas perto do balcão a ida à mesa fica curta (~1,5 s): na passada, pula a 1ª aproximação (1,2 s) e usa 250 ms no ajuste final
      if (want !== 'walk') await mainEval(page, `const t = window.__t; t.cam(${s.x} + 2.4, ${s.y} + 1.3, ${s.z} + 2.4, ${s.x}, ${s.y} + 0.9, ${s.z}); await t.sleep(1200);`, 60000);
      // espera o aviso 'Preparando gráficos' sumir antes de fotografar
      for (let k = 0; k < 40 && await page.evaluate(() => document.body.innerText.includes('Preparando gráficos')); k++) await new Promise(r => setTimeout(r, 500));
      const cur = (await mainEval(page, stateJs, 60000)).r;
      await mainEval(page, `const t = window.__t; t.cam(${cur.x} + ${want === 'walk' ? Math.cos(cur.h) * 3.2 : 2.4}, ${cur.y} + 1.0, ${cur.z} + ${want === 'walk' ? -Math.sin(cur.h) * 3.2 : 2.4}, ${cur.x}, ${cur.y} + 0.9, ${cur.z}); await t.sleep(${want === 'walk' ? 250 : 700});`, 60000);
      const again = (await mainEval(page, stateJs, 60000)).r;
      if (!again || again.walking !== (want === 'walk') || (want === 'stop' && again.off < 0.9)) continue; // o NPC mudou de fase durante a espera: tenta de novo
      const file = `${want === 'walk' ? 'w4_garcom_andando' : 'w4_garcom_parado'}.png`;
      await page.screenshot({ path: `${outDir}/${file}` }).catch(() => {});
      const dbg = (await mainEval(page, `const v = window.__t.app.scenes.tokens().find(x => x.e.id === '${id}'); const c = window.vtt.engine.camera; return { rootY: +v.root.rotation.y.toFixed(3), meshY: +v.mesh.rotation.y.toFixed(3), meshX: +v.mesh.rotation.x.toFixed(3), sc: [v.mesh.scale.x, v.mesh.scale.y].map(n => +n.toFixed(3)), vis: v.mesh.visible, op: v.mesh.material?.opacity };`)).r;
      shots[want === 'walk' ? 'walk' : 'stop'] = { dbg, file, anim: again?.anim, walking: again?.walking };
    }
    await new Promise(r => setTimeout(r, 200));
  }

  if (progAfterList === null) progAfterList = (await mainEval(page, `return window.vtt.engine.renderer.info.programs.map(p => p.name + '|' + p.cacheKey.length);`)).r;
  const progBefore = progBeforeList.length, progAfter = progAfterList.length;
  const bag = new Map(); for (const n of progBeforeList) bag.set(n, (bag.get(n) || 0) + 1);
  const newProgs = progAfterList.filter(n => { const c = bag.get(n) || 0; if (c > 0) { bag.set(n, c - 1); return false; } return true; });
  const errs = (msgs || []).filter(m => /^\[(error|pageerror)\]/.test(m));
  const W = samples.filter(x => x.walking), S = samples.filter(x => !x.walking && x.off > 0.9);
  const walkOk = W.filter(x => x.anim === 'svc_walk_tray').length, stopOk = S.filter(x => x.anim === baseAnim).length;
  let animSwitch = 0, walkSwitch = 0;
  for (let i = 1; i < samples.length; i++) { if (samples[i].anim !== samples[i - 1].anim) animSwitch++; if (samples[i].walking !== samples[i - 1].walking) walkSwitch++; }
  const pass = !!g.r.tray && g.r.tray === 'tray' && g.r.hasAnim
    && W.length >= 3 && walkOk / W.length >= 0.8
    && S.length >= 3 && stopOk / S.length >= 0.8
    && animSwitch <= walkSwitch + 2
    && shots.walk?.anim === 'svc_walk_tray' && shots.stop?.anim === baseAnim
    && progAfter <= progBefore && errs.length === 0;
  return {
    pass, id, baseAnim, candidates: g.r.candidates, n: g.r.n, tray: g.r.tray,
    walking: { samples: W.length, svc_walk_tray: walkOk }, stopped: { samples: S.length, base: stopOk },
    switches: { anim: animSwitch, walkFlag: walkSwitch }, shots,
    programs: { before: progBefore, after: progAfter, novos: newProgs.slice(0, 12) }, errors: errs.length, errorSample: errs.slice(0, 3),
    seq: samples.filter((x, i) => i === 0 || x.anim !== samples[i - 1].anim).map(x => `${x.s}s:${x.anim}:${x.walking ? 'W' : 'P'}`),
  };
};
