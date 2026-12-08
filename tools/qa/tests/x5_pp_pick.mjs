// V8 P-PIPE (4.1a) — clique e menu de contexto com o quadro maior: humano padrão, centauro e Vanguarda em cena, mouse real do navegador.
// Para cada um: (a) clique esquerdo no corpo seleciona o token certo; (b) clique no vazio do quadro (dentro do plano, fora do desenho) NÃO seleciona;
// (c) um humano B ATRÁS, visto através da parte vazia do plano de A, é selecionado (A não rouba o clique); (d) botão direito: menu do token certo no corpo
// e do token de trás em (c), e nenhum menu de token no vazio. Os pontos são achados varrendo uma grade de pixels no plano de A (raio no plano × scenes.pick).
// OLD=1 liga o quadro antigo (PP.frame/cel off, sem workers) para comparar. Saída: <out>/pick-<tipo>[-old].png + resultado.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const OLD = !!process.env.OLD;
  await ev(`
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const FM = await import('/js/characters/framing.js'), DM = await import('/js/characters/dollMedia.js');
    if (${OLD}) { const S = DM.service(); for (const W of [...(S.workers || [])]) S._dropWorker(W); S.clear(); FM.PP.frame = false; FM.PP.cel = false; }
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Clique P-PIPE' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0 });
    window.__ctx = []; app.interaction.on('contextmenu', info => window.__ctx.push(info.entity ? info.entity.id : null));
    return 1;`);
  const results = {};
  for (const kind of ['padrao', 'cent', 'vg']) {
    // limpa tokens anteriores e cria A (e, depois, B)
    await ev(`
      const app = window.vtt, st = app.store;
      const old = [...app.scenes.views.values()].filter(v => v.e?.kind === 'token').map(v => v.e.id); if (old.length) await st.deleteEntities(old);
      const { createEntity } = await import('/js/shared/entities.js'); const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
      const DR = await import('/js/dnd/races.js'), LK = await import('/js/dnd/look.js'), FR = await import('/js/characters/warFactionRecipe.js');
      let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      let r;
      if ('${kind}' === 'padrao') r = C.normalize(C.DEFAULT_RECIPE);
      else if ('${kind}' === 'cent') { r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r = LK.applyRaceLook(r, DR.resolveRace('centauro', null), { rnd }); r.clothes.top = { id: 'tshirt', color: '#7a8fb0' }; r = C.normalize(r); }
      else r = C.normalize(FR.factionUnitRecipe('vanguarda', 'escudeiro', { order: FR.VG_ORDERS[0].id, k: 0, seed: 9100 }));
      const A = createEntity('token', { name: 'A', position: [0, 0, 0], facing: Math.PI / 2, showName: false, media: { type: 'doll', recipe: r }, size: dollTokenSize(r), noSheet: true });
      await st.createEntities([A]);
      await new Promise(r => setTimeout(r, 7000)); return 1;`);
    // câmera de frente (altura do meio do plano de A), + helpers de grade no navegador
    const info = await ev(`
      const app = window.vtt; const THREE_V = app.engine.camera.position.constructor;
      const va = [...app.scenes.views.values()].find(x => x.e?.name === 'A'); const g = va.mesh.geometry; g.computeBoundingBox(); const bb = g.boundingBox;
      va.mesh.updateWorldMatrix(true, false);
      const c0 = va.mesh.localToWorld(new THREE_V(bb.min.x, bb.min.y, 0)), c1 = va.mesh.localToWorld(new THREE_V(bb.max.x, bb.max.y, 0));
      const planeH = c1.y - c0.y, planeW = Math.abs(c1.x - c0.x) || (bb.max.x - bb.min.x) * va.mesh.scale.x, ym = (c0.y + c1.y) / 2;
      app.cameras.setMode('orbit'); app.engine.camera.position.set(0, ym, Math.max(7, planeH * 3)); app.cameras.controls.target.set(0, ym, 0); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2500));
      window.__grid = (nameA) => { // varre os pixels do plano de A: { body:[...], empty:[...], who: {id→n} }
        const cam = app.engine.camera; cam.updateMatrixWorld(); const rc = app.engine.renderer.domElement.getBoundingClientRect();
        const v = [...app.scenes.views.values()].find(x => x.e?.name === nameA); v.mesh.updateWorldMatrix(true, false);
        const toPx = p => { const q = p.clone().project(cam); return [rc.left + (q.x * .5 + .5) * rc.width, rc.top + (-q.y * .5 + .5) * rc.height]; };
        const a = toPx(v.mesh.localToWorld(new THREE_V(bb.min.x, bb.max.y, 0))), b = toPx(v.mesh.localToWorld(new THREE_V(bb.max.x, bb.min.y, 0)));
        const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
        const pts = []; const N = 40; const ray = new (app.scenes.raycaster.constructor)(); ray.layers.enableAll();
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
          const px = x0 + (i + .5) / N * (x1 - x0), py = y0 + (j + .5) / N * (y1 - y0);
          const ndc = { x: ((px - rc.left) / rc.width) * 2 - 1, y: -(((py - rc.top) / rc.height) * 2 - 1) };
          ray.setFromCamera(ndc, cam); const planeHit = ray.intersectObject(va.mesh, false).length > 0;
          const pk = app.scenes.pick(ndc); pts.push({ px, py, plane: planeHit, id: pk ? pk.id : null });
        }
        return { pts, box: [x0, y0, x1, y1], idA: v.e.id };
      };
      return { planeH, planeW, ym, size: va.e.size, idA: va.e.id };`);
    const grid = async () => ev(`return window.__grid('A');`);
    const clean = async () => { await page.keyboard.press('Escape'); await ev(`window.vtt.interaction.clearSelection(); window.__ctx.length = 0; return 1;`); };
    const click = async (p, right) => { await clean(); await page.mouse.move(p.px, p.py); await page.mouse.click(p.px, p.py, right ? { button: 'right' } : {}); await page.waitForTimeout(450); return ev(`return { sel: [...window.vtt.interaction.selected], ctx: window.__ctx.slice() };`); };
    const R = { info };
    // 1) sem B: pixels de corpo (pick = A) e de vazio (plano atingido, pick = nulo)
    let G = await grid();
    const body = G.pts.filter(p => p.id === G.idA), empty = G.pts.filter(p => p.plane && !p.id);
    R.pixels = { planeHits: G.pts.filter(p => p.plane).length, body: body.length, empty: empty.length, emptyFrac: +(empty.length / Math.max(1, G.pts.filter(p => p.plane).length)).toFixed(3) };
    // corpo: pixel de corpo mais perto do centroide dos pixels de corpo; vazio: pixel vazio mais longe do corpo, dentro do plano
    const cen = body.reduce((s, p) => [s[0] + p.px / body.length, s[1] + p.py / body.length], [0, 0]);
    body.sort((p, q) => Math.hypot(p.px - cen[0], p.py - cen[1]) - Math.hypot(q.px - cen[0], q.py - cen[1]));
    const bp = body[0]; const rb = await click(bp, false); R.bodyLeft = { px: [Math.round(bp.px), Math.round(bp.py)], sel: rb.sel, ok: rb.sel.length === 1 && rb.sel[0] === G.idA };
    const rbr = await click(bp, true); R.bodyRight = { ctx: rbr.ctx, ok: rbr.ctx[0] === G.idA };
    // 3 pontos vazios: canto superior, lateral e canto inferior do plano (todos dentro do plano atingido)
    const pickEmpty = (fx, fy) => empty.slice().sort((p, q) => Math.hypot((p.px - G.box[0]) / (G.box[2] - G.box[0]) - fx, (p.py - G.box[1]) / (G.box[3] - G.box[1]) - fy) - Math.hypot((q.px - G.box[0]) / (G.box[2] - G.box[0]) - fx, (q.py - G.box[1]) / (G.box[3] - G.box[1]) - fy))[0];
    R.empty = [];
    for (const [fx, fy] of [[0.04, 0.05], [0.96, 0.5], [0.04, 0.95], [0.5, 0.03]]) {
      const ep = pickEmpty(fx, fy); if (!ep) { R.empty.push({ fx, fy, none: true }); continue; }
      const l = await click(ep, false), r = await click(ep, true);
      R.empty.push({ fx, fy, px: [Math.round(ep.px), Math.round(ep.py)], sel: l.sel, ctx: r.ctx, ok: l.sel.length === 0 && !r.ctx.includes(G.idA) });
    }
    // 2) B atrás de A: tenta posições laterais até haver pixel em que o plano de A é atingido mas o pick é B
    await ev(`
      const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js'); const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
      const hr = C.normalize(C.DEFAULT_RECIPE); const B = createEntity('token', { name: 'B', position: [0.5 * ${info.planeW}, 0, -0.9], facing: Math.PI / 2, showName: false, media: { type: 'doll', recipe: hr }, size: dollTokenSize(hr), noSheet: true });
      await st.createEntities([B]); await new Promise(r => setTimeout(r, 7000)); return 1;`);
    let behind = [], tried = [];
    for (const fx of [0.5, 0.42, 0.58, 0.34, 0.66]) {
      await ev(`const app = window.vtt; const v = [...app.scenes.views.values()].find(x => x.e?.name === 'B'); await app.store.updateEntity(v.e.id, { position: [${fx} * ${info.planeW}, 0, -0.9] }); await new Promise(r => setTimeout(r, 1800)); return 1;`);
      G = await grid(); const idB = await ev(`return [...window.vtt.scenes.views.values()].find(x => x.e?.name === 'B').e.id;`);
      behind = G.pts.filter(p => p.plane && p.id === idB); tried.push({ fx, n: behind.length });
      if (behind.length >= 3) { R.idB = idB; break; }
    }
    R.behindTried = tried; R.behindPixels = behind.length;
    if (behind.length) {
      behind.sort((p, q) => p.px - q.px); const picks = [behind[0], behind[Math.floor(behind.length / 2)], behind[behind.length - 1]];
      R.behind = [];
      for (const p of picks) { const l = await click(p, false), r = await click(p, true); R.behind.push({ px: [Math.round(p.px), Math.round(p.py)], sel: l.sel, ctx: r.ctx, ok: l.sel.length === 1 && l.sel[0] === R.idB && r.ctx[0] === R.idB }); }
    }
    await clean();
    await page.screenshot({ path: `${outDir}/pick-${kind}${OLD ? '-old' : ''}.png` });
    results[kind] = R;
  }
  const errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 6);
  const ok = Object.values(results).every(r => r.bodyLeft.ok && r.bodyRight.ok && r.empty.every(e => e.none || e.ok) && r.behind?.length && r.behind.every(b => b.ok));
  return { pass: ok && !errors.length, old: OLD, results, errors };
};
