// V8 "P1 fechamento" — prova 4 correções já feitas:
//  a) 1.6g placas: toda 'store-sign' DENTRO de prédio (supermercado, shopping, hospital, cidade moderna) tem o painel
//     (origem y + 2,45) a ≤ 2,9 m do piso do andar. Fachadas (origem ~0,3–0,75 no térreo) e o 'ESTACIONAMENTO' da
//     cobertura do shopping são exceções esperadas e saem separadas no relatório.
//  b) 1.6h bancos: 'bench-park' (frente = +Z local; rotation[1] = giro) não aponta para parede a < 1 m e, havendo parede
//     a < 2 m, o encosto (−Z) está mais perto dela que a frente. Cidade moderna + shopping. Feito em Node (paredes das
//     entidades, vários mapas/sementes) e no app (app.scenes.segments) em shopping e cidade.
//  c) 1.2b menu de contexto (ui/dom.js): pointerenter + 600 ms não abre o grupo; clique abre; Esc com foco no canvas fecha.
//  d) A2c anel do token: opacidade do baseMat parado 0,22 / hover 0,55 / selecionado 0,85 + screenshot de perto na grama.
// Uso: cd tools/qa && node run.mjs http://localhost:3905 tests/x5_opus_p1.mjs out/x5opus > out/x5opus.json
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { ev, shot } from './v5l_lib.mjs';

const ROOT = new URL('../../../public/js/', import.meta.url);

// ------------------------------------------------------------------------------------------ a) placas (Node)
const PANEL_UP = 2.45, MAX_REL = 2.9;
function checkSigns(ents, FLOOR_H) {
  const floors = {};
  for (const e of ents) if (e.primitive === 'floor') (floors[e.level || 0] ||= []).push(e.position[1]);
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  const base0 = floors[0]?.length ? med(floors[0]) : 0;
  const floorY = L => (floors[L]?.length ? med(floors[L]) : base0 + L * FLOOR_H);
  const out = { inside: 0, worst: -Infinity, bad: [], facade: [], rooftop: [] };
  for (const e of ents) {
    if (!/(^|:)store-sign$/.test(e.primitive || '')) continue;
    const L = e.level || 0, rel = e.position[1] - floorY(L), top = rel + PANEL_UP, text = e.params?.text || '';
    if (/ESTACIONAMENTO/.test(text)) { out.rooftop.push({ text, level: L, panel: +top.toFixed(2) }); continue; }
    if (L === 0 && rel >= 0.25 && rel < 1.2) { out.facade.push({ text, originY: +e.position[1].toFixed(2), panel: +top.toFixed(2) }); continue; }
    out.inside++;
    if (top > out.worst) out.worst = top;
    if (top > MAX_REL) out.bad.push({ text, level: L, originY: +e.position[1].toFixed(2), panel: +top.toFixed(2) });
  }
  out.worst = out.inside ? +out.worst.toFixed(2) : null;
  return out;
}

// ------------------------------------------------------------------------------------------ b) bancos
/** Distância (m) do ponto até o primeiro segmento ao longo da direção (dx,dz), ou Infinity além de `max`. */
function rayHit(px, pz, dx, dz, segs, max) {
  let best = Infinity;
  for (const s of segs) {
    const ex = s.b[0] - s.a[0], ez = s.b[1] - s.a[1];
    const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((s.a[0] - px) * ez - (s.a[1] - pz) * ex) / den, u = ((s.a[0] - px) * dz - (s.a[1] - pz) * dx) / den;
    if (t >= 0 && t <= max && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}
/** segs: [{a,b,bottom,top}] só de parede/porta/janela. flip = gira o banco 180° (mutação: tem que falhar). */
function checkBenches(benches, segs, flip = false) {
  const r = { n: 0, nearWall: 0, bad: [] };
  for (const b of benches) {
    const th = (b.rotation?.[1] || 0) + (flip ? Math.PI : 0), fx = Math.sin(th), fz = Math.cos(th); // frente = +Z local
    const y = b.position[1] + 0.5;
    const S = segs.filter(s => (s.bottom ?? 0) <= y && (s.top ?? 3) >= y);
    const dF = rayHit(b.position[0], b.position[2], fx, fz, S, 1.5), dB = rayHit(b.position[0], b.position[2], -fx, -fz, S, 2);
    const dF2 = rayHit(b.position[0], b.position[2], fx, fz, S, 2);
    r.n++;
    const near = Math.min(dF2, dB) < 2;
    if (near) r.nearWall++;
    if (dF < 1 || (near && dB > dF2)) r.bad.push({ at: b.position.map(v => +v.toFixed(2)), rotY: +th.toFixed(2), front: +dF2.toFixed(2), back: +dB.toFixed(2) });
  }
  return r;
}
const wallSegs = ents => ents.filter(e => e.kind === 'wall' && e.a && e.b).map(w => ({ a: w.a, b: w.b, bottom: w.bottom || 0, top: (w.bottom || 0) + (w.height ?? 3) }));

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = { checks: {} };
  const ck = (n, v) => { out.checks[n] = !!v; };

  // ---- a) + b) em Node: gera os mapas pelo mesmo gerador do app
  const G = await import(new URL('engine/generators.js', ROOT));
  await import(new URL('build/establishments.js', ROOT));
  await import(new URL('build/city.js', ROOT));
  await import(new URL('build/themes.js', ROOT));
  for (const t of ['themeCity']) { try { await import(new URL(`build/${t}.js`, ROOT)); } catch { /* opcional */ } }

  const signCases = [['market-big', {}], ['mall', {}], ['hospital', {}], ['city', { style: 'modern' }]];
  out.signs = {}; let nIn = 0, nFacade = 0, nRoof = 0, nBad = 0, worst = -Infinity;
  for (const [type, extra] of signCases) {
    const row = out.signs[type] = { maps: 0, inside: 0, worst: null, facade: 0, rooftop: [], bad: [] };
    for (const size of ['small', 'medium']) for (const seed of [1, 2, 3]) {
      let m; try { m = G.generateMap(type, { size, seed, ...extra }); } catch (e) { row.bad.push({ size, seed, err: String(e.message).slice(0, 120) }); continue; }
      const r = checkSigns(m.entities, G.FLOOR_H);
      row.maps++; row.inside += r.inside; row.facade += r.facade.length; row.rooftop.push(...r.rooftop.map(x => `${size}#${seed} ${x.text} nível ${x.level} painel ${x.panel} m`));
      if (r.worst != null) row.worst = Math.max(row.worst ?? -Infinity, r.worst);
      row.bad.push(...r.bad.map(b => ({ size, seed, ...b })));
      nIn += r.inside; nFacade += r.facade.length; nRoof += r.rooftop.length; nBad += r.bad.length; if (r.worst != null) worst = Math.max(worst, r.worst);
    }
    row.rooftop = [...new Set(row.rooftop)].slice(0, 4);
    ck('placas_' + type + '_sem_violacao', row.maps >= 6 && row.inside > 0 && !row.bad.length);
  }
  { // mutação: a placa antiga (origem y = 2,3) tem que ser reprovada pela checagem
    const mm = G.generateMap('mall', { size: 'medium', seed: 1 });
    for (const e of mm.entities) if (/(^|:)store-sign$/.test(e.primitive || '') && (e.level || 0) === 0 && !/ESTACIONAMENTO|SHOPPING/.test(e.params?.text || '')) e.position[1] += 2.45;
    out.signMutation = checkSigns(mm.entities, G.FLOOR_H).bad.length;
    ck('placas_mutacao_y_antigo_e_detectada', out.signMutation > 0);
  }
  out.signsTotal = { inside: nIn, facade: nFacade, rooftop: nRoof, violations: nBad, worstPanelAboveFloor: +worst.toFixed(2) };

  out.benchNode = {}; let bN = 0, bNear = 0, bBad = 0, mutNear = 0, mutBad = 0;
  for (const [type, extra] of [['mall', {}], ['city', { style: 'modern' }]]) {
    const row = out.benchNode[type] = { maps: 0, benches: 0, nearWall: 0, bad: [] };
    for (const size of ['small', 'medium']) for (const seed of [1, 2, 3]) {
      const m = G.generateMap(type, { size, seed, ...extra });
      const benches = m.entities.filter(e => /(^|:)bench-park$/.test(e.primitive || ''));
      const segs = wallSegs(m.entities);
      const r = checkBenches(benches, segs), mut = checkBenches(benches, segs, true);
      row.maps++; row.benches += r.n; row.nearWall += r.nearWall; row.bad.push(...r.bad.map(b => ({ size, seed, ...b })));
      bN += r.n; bNear += r.nearWall; bBad += r.bad.length; mutNear += mut.nearWall; mutBad += mut.bad.length;
    }
    ck('bancos_node_' + type + '_ok', row.benches > 0 && !row.bad.length);
  }
  out.benchTotals = { benches: bN, nearWall: bNear, violations: bBad, mutacao180: { nearWall: mutNear, violacoes: mutBad } };
  ck('bancos_node_ha_bancos_perto_de_parede', bNear > 0);
  ck('bancos_mutacao_180_graus_e_detectada', mutBad > 0); // prova de que a checagem morde: o banco virado para a parede reprova

  // ---- c) + d) + b-no-app no navegador
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);

  // c) menu de contexto com grupo
  out.ctx = await ev(page, `
    const { contextMenu, closeContextMenu } = await import('/js/ui/dom.js');
    let ran = 0;
    contextMenu(420, 260, [{ icon: '📁', label: 'Grupo de teste', group: true, items: [{ icon: '🅰️', label: 'Item A', action: () => { ran++; } }, { icon: '🅱️', label: 'Item B', action: () => { ran++; } }] }, { icon: '🔹', label: 'Solto', action: () => { } }]);
    await new Promise(r => setTimeout(r, 150));
    const g = document.querySelector('.ctx-menu .ctx-group'), sub = g?.nextElementSibling;
    const r = g.getBoundingClientRect();
    return { hasMenu: !!document.querySelector('.ctx-menu'), hasGroup: !!g, subHidden0: sub?.hidden === true, cx: r.x + r.width / 2, cy: r.y + r.height / 2 };`);
  ck('ctx_menu_abriu_com_grupo_fechado', out.ctx.hasMenu && out.ctx.hasGroup && out.ctx.subHidden0);
  await page.evaluate(() => { const g = document.querySelector('.ctx-menu .ctx-group'); for (const t of ['pointerenter', 'mouseenter', 'pointerover', 'mouseover']) g?.dispatchEvent(new PointerEvent(t, { bubbles: t.endsWith('over'), pointerType: 'mouse' })); });
  await page.mouse.move(out.ctx.cx, out.ctx.cy); // e o ponteiro de verdade em cima do botão
  await page.waitForTimeout(600);
  out.ctxAfterHover = await ev(page, `const g = document.querySelector('.ctx-menu .ctx-group'); return { sub: g?.nextElementSibling?.hidden, open: g?.classList.contains('open') };`);
  ck('ctx_hover_600ms_continua_fechado', out.ctxAfterHover.sub === true && out.ctxAfterHover.open === false);
  await page.mouse.click(out.ctx.cx, out.ctx.cy);
  await page.waitForTimeout(200);
  out.ctxAfterClick = await ev(page, `const g = document.querySelector('.ctx-menu .ctx-group'); return { sub: g?.nextElementSibling?.hidden, open: g?.classList.contains('open') };`);
  ck('ctx_clique_abre_o_grupo', out.ctxAfterClick.sub === false && out.ctxAfterClick.open === true);
  // foco no canvas (não no menu) e Esc de verdade
  await ev(page, `const cv = window.vtt.engine.renderer.domElement; cv.tabIndex = cv.tabIndex < 0 ? 0 : cv.tabIndex; cv.focus(); return document.activeElement === cv;`);
  out.ctxFocusCanvas = await ev(page, `return document.activeElement === window.vtt.engine.renderer.domElement;`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  out.ctxAfterEsc = await ev(page, `return { menus: document.querySelectorAll('.ctx-menu').length };`);
  ck('ctx_esc_com_foco_no_canvas_remove_o_menu', out.ctxFocusCanvas && out.ctxAfterEsc.menus === 0);

  // d) anel do token na grama
  out.ring = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const G = await import('/js/engine/generators.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false, 'environment.timeOfDay': 14, 'environment.skyPreset': 'afternoon' });
    await st.createEntities([G.terrainEntity(40, [{ op: 'fill', layer: 'grass' }], { density: 7, height: 0.4 })]);
    await t.sleep(2500);
    const r = await st.createEntities([createEntity('token', { name: 'Anel QA', position: [0, 0, 0] })]);
    const id = r.ids[0];
    await t.sleep(1500);
    const gy = app.scenes.surfaceHeightAt(0, 0, 5);
    await st.updateEntity(id, { position: [0, Number.isFinite(gy) ? gy : 0, 0] });
    await t.sleep(800);
    globalThis.__ringId = id;
    const v = app.scenes.view(id);
    const op = async () => { await t.frames(6); return +v.baseMat.opacity.toFixed(3); };
    app.interaction.clearSelection?.(); app.interaction.emit('hover', null); const idle = await op();
    app.interaction.emit('hover', st.entity(id)); const hover = await op();
    app.interaction.emit('hover', null);
    app.interaction.select([id]); const selected = await op(); const selFlag = !!v.selected;
    app.interaction.clearSelection(); const idle2 = await op();
    return { id, gy, idle, hover, selected, selFlag, idle2 };`, 180000);
  const near = (a, b) => Math.abs(a - b) < 0.006;
  ck('anel_parado_0.22', near(out.ring.idle, 0.22) && near(out.ring.idle2, 0.22));
  ck('anel_hover_0.55', near(out.ring.hover, 0.55));
  ck('anel_selecionado_0.85', out.ring.selFlag && near(out.ring.selected, 0.85));
  // screenshots de perto: parado e selecionado (o anel fino + a sombra suave sob os pés)
  const closeCam = `
    const t = window.__t, app = t.app, v = app.scenes.view(globalThis.__ringId), p = v.root.position;
    app.cameras.setMode('orbit');
    app.engine.camera.position.set(p.x + 1.1, p.y + 1.25, p.z + 1.9);
    app.cameras.controls.target.set(p.x, p.y + 0.35, p.z); app.cameras.controls.update();
    await t.frames(30); await t.sleep(1200); return 1;`;
  await ev(page, `window.vtt.interaction.clearSelection?.(); window.vtt.interaction.emit('hover', null); return 1;`).catch(() => { });
  await ev(page, closeCam);
  // hover de verdade: ponteiro do mouse em cima do token deve acender o anel (mods/tokenHover.js ligado ao evento 'hover')
  const scr = await ev(page, `
    const app = window.vtt, v = app.scenes.view(globalThis.__ringId);
    app.interaction.setTool?.('select');
    const p = v.root.position.clone(); p.y += 0.9;
    const cam = app.engine.camera; cam.updateMatrixWorld(); p.project(cam);
    const cv = app.engine.renderer.domElement.getBoundingClientRect();
    return { x: cv.left + (p.x + 1) / 2 * cv.width, y: cv.top + (1 - p.y) / 2 * cv.height };`);
  // o overlay "Preparando gráficos…" (aquecimento de shaders) cobre o canvas e engole o ponteiro: dispensa antes do hover real
  await page.evaluate(() => document.querySelector('.warm-skip')?.click());
  await page.waitForFunction(() => !document.querySelector('.warm-overlay'), undefined, { timeout: 30000 }).catch(() => { });
  await page.mouse.move(scr.x + 30, scr.y + 30); await page.waitForTimeout(300);
  await page.mouse.move(scr.x, scr.y, { steps: 6 }); await page.waitForTimeout(500);
  out.ringMouse = await ev(page, `const v = window.vtt.scenes.view(globalThis.__ringId); await window.__t.frames(6); return { hover: window.vtt.interaction.hover, opacity: +v.baseMat.opacity.toFixed(3) };`);
  ck('anel_hover_com_ponteiro_real_0.55', out.ringMouse.hover === out.ring.id && near(out.ringMouse.opacity, 0.55));
  await page.mouse.move(5, 5); await page.waitForTimeout(200);

  out.lumIdle = await shot(page, `${outDir}/x5_opus_ring_idle.png`, { frames: 3 });
  await ev(page, `window.vtt.interaction.select([globalThis.__ringId]); await window.__t.frames(10); return 1;`);
  out.lumSel = await shot(page, `${outDir}/x5_opus_ring_selected.png`, { frames: 3 });
  await ev(page, `window.vtt.interaction.clearSelection(); return 1;`);

  // b) no app: shopping e cidade pelo app.scenes.segments (paredes/portas/janelas)
  out.benchApp = {};
  for (const [type, size, seed, extra] of [['mall', 'medium', 1, {}], ['city', 'small', 1, { style: 'modern' }]]) {
    const tag = `${type}_${size}_${seed}`;
    try {
      const r = await ev(page, `
        const t = window.__t, app = t.app, st = app.store;
        const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
        const { createScene } = await import('/js/shared/entities.js');
        const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
        st.viewScene(sc.id); await t.sleep(1500);
        await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
        const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(size)}, seed: ${seed} }, ${JSON.stringify(extra)}));
        await t.sleep(2500);
        app.scenes.rebuildSegments();
        const ents = st.scene.entities;
        const segs = app.scenes.segments.filter(s => { const k = ents[s.id]?.kind; return k === 'wall' || k === 'door' || k === 'window'; }).map(s => ({ a: s.a, b: s.b, bottom: s.bottom, top: s.top }));
        const benches = Object.values(ents).filter(e => /(^|:)bench-park$/.test(e.primitive || '')).map(e => ({ position: e.position, rotation: e.rotation }));
        return { n: g.n, nSegs: segs.length, benches, segs };`, 900000);
      const res = checkBenches(r.benches, r.segs), mut = checkBenches(r.benches, r.segs, true);
      out.benchApp[tag] = { entities: r.n, segments: r.nSegs, benches: res.n, nearWall: res.nearWall, bad: res.bad, mutacao180: { violacoes: mut.bad.length } };
      ck('bancos_app_' + tag + '_ok', res.n > 0 && r.nSegs > 0 && !res.bad.length);
    } catch (e) { out.benchApp[tag] = { err: String(e).slice(0, 300) }; ck('bancos_app_' + tag + '_ok', false); }
  }

  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  ck('sem_erros_de_pagina', !out.errors.length);
  out.failed = Object.entries(out.checks).filter(([, v]) => !v).map(([k]) => k);
  out.pass = !out.failed.length;
  return out;
};
