// V8 (S3, 1.6d): paredes/chãos sumindo. Gera uma cidade pequena (prédios de vários andares), liga o agrupamento de
// construções (staticLots), alterna o corte de andares (manual 0/1/2 e modo "corte") e volta ao normal; confere que TODA
// parede/piso que deveria estar visível está: malha própria visível OU escondida pelo lote com lote vivo (nunca "invisível
// sem lote"). Também confere que o token seguido/controlado nunca tem o próprio andar oculto, e que os lotes têm bounds certos.
import { mainEval, joinAsGM } from '../lib.mjs';
const CHECK = `
  const app = window.vtt, S = app.scenes, lots = S._lots;
  const liveBatch = new Set(); if (lots) for (const b of lots.batches.values()) for (const m of b.hidden) liveBatch.add(m);
  const bad = [];
  let walls = 0, lotted = 0;
  for (const v of S.views.values()) {
    const k = v.e?.kind;
    if (k !== 'wall' && !(k === 'prop' && ['floor', 'roof'].includes(v.e.primitive))) continue;
    if (!v.root.visible || v._shadowOnly || !v.root.parent || v._lodHidden) continue;
    const meshes = []; if (k === 'wall') { if (v.mesh && v._state === 'intact') meshes.push(v.mesh); } else v.content?.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) {
      walls++;
      if (m.userData.lotHidden) { lotted++; if (!liveBatch.has(m)) bad.push([v.e.id, k, 'lotHidden sem lote vivo']); continue; }
      if (!m.visible && !m.userData.noPick && !m.userData.helper && m.material) bad.push([v.e.id, k, 'mesh.visible=false sem lote']);
    }
  }
  // bounds dos lotes: a esfera tem que conter as malhas originais
  let boundsBad = 0;
  if (lots) for (const b of lots.batches.values()) {
    const sph = b.mesh.geometry.boundingSphere; if (!sph) { boundsBad++; continue; }
    for (const m of b.hidden) { m.updateWorldMatrix(true, false); const p = new m.position.constructor().setFromMatrixPosition(m.matrixWorld); if (p.distanceTo(sph.center) > sph.radius + 1) { boundsBad++; break; } }
  }
  const ft = app.cameras.followTarget; const ftId = ft?.e?.id; if (ftId && app.levels.hidden.has(ftId)) bad.push([ftId, 'token', 'token seguido em levels.hidden']);
  return { walls, lotted, batches: lots ? lots.batches.size : 0, bad: bad.slice(0, 8), nBad: bad.length, boundsBad, hidden: app.levels.hidden.size };`;
export default async ({ page, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  out.gen = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('city', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.createEntities([createEntity('token', { name: 'HeroiQA', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 6000));
    const lv = {}; for (const e of Object.values(st.scene.entities)) if (e.kind === 'wall') lv[e.level ?? 'x'] = (lv[e.level ?? 'x'] || 0) + 1;
    app.engine.settings.staticLots = true;
    await new Promise(r => setTimeout(r, 3000));
    return { n: m.entities.length, wallLevels: lv, lots: app.scenes._lots ? { on: app.scenes._lots.on, off: app.scenes._lots.off, why: app.scenes._lots.offReason, batches: app.scenes._lots.batches.size } : null };
  `, 180000)).r;
  await mainEval(page, `window.vtt.levels._repairWalls = () => {}; return 1;`); // prova a correção da causa SEM a rede de segurança
  const steps = {};
  steps.inicio = (await mainEval(page, CHECK)).r;
  for (const m of [0, 1, 2, null]) {
    await mainEval(page, `window.vtt.levels.manual = ${m}; await new Promise(r => setTimeout(r, 1500)); return 1;`);
    steps['manual_' + m] = (await mainEval(page, CHECK)).r;
  }
  await mainEval(page, `const app = window.vtt; app.settings.roofMode = 'cutaway'; const tok = Object.values(app.store.scene.entities).find(e => e.kind === 'token'); app.interaction.select?.([tok.id]); await new Promise(r => setTimeout(r, 1500)); app.settings.roofMode = 'xray'; await new Promise(r => setTimeout(r, 1500)); return 1;`);
  steps.corte_e_volta = (await mainEval(page, CHECK)).r;
  // custo da oclusão fracionária numa cidade (µs por chamada; cada fonte chama ~8×/s)
  out.bench = (await mainEval(page, `
    const A = window.vtt.audio, fn = A._occlusionFn; const info = { open: 0 }; let t0 = performance.now(), n = 3000, acc = 0;
    for (let i = 0; i < n; i++) { const a = [Math.random() * 120 - 60, 1, Math.random() * 120 - 60], b = [a[0] + Math.random() * 40 - 20, 1, a[2] + Math.random() * 40 - 20]; acc += fn(a, b, info); }
    return { us: +((performance.now() - t0) / n * 1000).toFixed(1), segs: window.vtt.scenes.segments.length, avgW: +(acc / n).toFixed(2) };`, 60000)).r;
  // falsos positivos da regra dentro/fora: pares a menos de 30 m SEM nenhuma parede na linha reta que a regra "dentro × fora" sobe para ≥ 0,75
  out.dentroFora = (await mainEval(page, `
    const { SegGrid } = await import('/js/shared/segGrid.js');
    const app = window.vtt, A = app.audio, S = app.scenes;
    const g = new SegGrid(S.segments, { cell: 4, filter: s => s.sound });
    let clear = 0, raised = 0, n = 0; const ex = [];
    while (n < 4000) {
      n++;
      const a = [Math.random() * 100 - 50, 1, Math.random() * 100 - 50], ang = Math.random() * 6.283, d = 3 + Math.random() * 27, b = [a[0] + Math.cos(ang) * d, 1, a[2] + Math.sin(ang) * d];
      if (g.countCrossings(a[0], a[2], b[0], b[2], null) > 0) continue;
      clear++;
      const w = A.occlusionAcross(g, S.soundPortals, a, b, null);
      if (w >= 0.75) { raised++; if (ex.length < 3) ex.push([a.map(x => +x.toFixed(1)), b.map(x => +x.toFixed(1))]); }
    }
    return { clear, raised, pct: +(raised / Math.max(1, clear) * 100).toFixed(2), ex };`, 120000)).r;
  // FASE 2 — configuração do mestre do usuário: ULTRA/SSR, agrupamento DESLIGADO (padrão), modo de telhado padrão (xray),
  // câmera orbitando/aproximando de um prédio de vários andares e seguindo o token. (Sem GPU: SSR/artefatos visuais não aparecem aqui.)
  // V9 (F3P-4): a qualidade nova é preparada em segundo plano (minutos numa cidade) e o jogo segue: mede a espera e os quadros dela
  out.trocaUltra = (await mainEval(page, `
    const app = window.vtt, { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    const fr = []; let last = performance.now(), on = true; const t0 = last, loop = () => { if (!on) return; const n = performance.now(); fr.push(n - last); last = n; requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    await app.applyGraphics({ ...app.engine.settings, ...QUALITY_PRESETS.ultra, preset: 'ultra', staticLots: false });
    const espera = performance.now() - t0, q = [...fr].sort((a, b) => a - b); fr.length = 0;
    app.settings.roofMode = 'xray'; app.levels.manual = null;
    await new Promise(r => setTimeout(r, 3000)); on = false;
    return { preset: app.engine.settings.preset, esperaS: +(espera / 1000).toFixed(1), quadros: q.length, p50: Math.round(q[q.length >> 1]), p99: Math.round(q[Math.floor(q.length * 0.99)]), pior: Math.round(q.at(-1)), acima200: q.filter(x => x > 200).length, piorDepois: Math.round(Math.max(...fr)) };`, 360000)).r;
  const tower = (await mainEval(page, `
    const st = window.vtt.store, g = {};
    for (const e of Object.values(st.scene.entities)) if (e.groupId && (e.kind === 'wall' || e.roof)) { const k = e.groupId; (g[k] ||= { n: 0, lv: new Set(), x: 0, z: 0 }); g[k].n++; g[k].lv.add(e.level ?? 0); const p = e.a || e.position; g[k].x += p[0]; g[k].z += (e.a ? p[1] : p[2]); }
    const best = Object.entries(g).sort((a, b) => b[1].lv.size - a[1].lv.size || b[1].n - a[1].n)[0];
    return best ? { id: best[0], floors: best[1].lv.size, x: best[1].x / best[1].n, z: best[1].z / best[1].n } : null;`)).r;
  out.tower = tower;
  if (tower) {
    for (const dist of [6, 12, 25, 45]) for (const az of [0, 1.6, 3.2, 4.8]) {
      const key = 'ultra_d' + dist + '_a' + az;
      await mainEval(page, `
        const app = window.vtt, cam = app.engine.camera, tk = Object.values(app.store.scene.entities).find(e => e.kind === 'token');
        await app.store.moveToken?.(tk.id, [${tower.x}, 0, ${tower.z}]).catch(() => {});
        app.cameras.target.set(${tower.x}, 1.2, ${tower.z});
        cam.position.set(${tower.x} + Math.cos(${az}) * ${dist}, ${dist} * 0.7 + 2, ${tower.z} + Math.sin(${az}) * ${dist});
        app.cameras.controls.update(); cam.updateMatrixWorld(true);
        await new Promise(r => setTimeout(r, 700)); return 1;`);
      steps[key] = (await mainEval(page, CHECK)).r;
    }
    await page.screenshot({ path: `${outDir}/paredes-ultra.png` });
  }
  out.steps = steps;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = Object.values(steps).every(s => s.nBad === 0 && s.boundsBad === 0) && !out.errors.length;
  return out;
};
