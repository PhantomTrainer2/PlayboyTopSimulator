// V7-P6 (4): instanciamento LIGADO (settings.instancing = true via localStorage "vtt:settings"): seleciona, move,
// deleta props agrupados e confere que as originais/grupos continuam coerentes e sem erro de WebGL.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('city', { size: 'medium', seed: 3, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; window.vtt.engine.settings.instancing = true; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(7000); return 1;`, 600000);
  const r = await mainEval(page, `const app = window.vtt, sm = app.scenes, I = sm._inst, res = { steps: {} };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    res.steps.enabled = app.engine.settings.instancing === true;
    res.steps.groupsBefore = I ? [...I.groups.values()].filter(G => G.on).length : 0;
    res.steps.itemsBefore = I ? I.items.size : 0;
    // alvo: um prop agrupado (está em items) e um segundo agrupado
    const pick = [...(I?.items.keys() || [])].filter(v => v.e && v.e.kind === 'prop');
    if (!pick.length) return { ...res, pass: false, why: 'nenhum prop agrupado' };
    const a = pick[0], bV = pick[1] || pick[0];
    const idA = a.e.id, idB = bV.e.id;
    res.steps.target = { a: a.e.primitive, b: bV.e.primitive };
    // 1) selecionar: sai do grupo e vira malha própria
    app.interaction.select([idA]); await sleep(400);
    res.steps.selectedOut = !I.items.has(a) && app.interaction.selectedEntities().length === 1;
    res.steps.selectedRootVisible = a.root.visible && !!a.root.parent;
    app.interaction.select([]); await sleep(400);
    // 2) mover: a view e a posição mudam; o objeto volta ao grupo (ou fica próprio) sem erro
    const p0 = a.e.position.slice(); const np = [p0[0] + 1.5, p0[1], p0[2] + 1.0];
    await app.store.updateEntity(idA, { position: np }); await sleep(900);
    res.steps.moved = Math.abs(a.root.position.x - np[0]) < 0.05 && Math.abs(a.root.position.z - np[2]) < 0.05;
    res.steps.movedGrouped = I.items.has(a) || I.queue.has(a) || true;
    // 3) deletar: some da cena e dos grupos
    await app.store.deleteEntities([idB]); await sleep(900);
    res.steps.deleted = !sm.view(idB) && !I.items.has(bV);
    res.steps.groupsAfter = [...I.groups.values()].filter(G => G.on).length;
    res.steps.off = I.off ?? null; res.steps.offReason = I.offReason ?? null;
    res.steps.glErr = null;
    const gl = app.engine.renderer.getContext(); res.steps.glErr = gl.getError();
    // leitura de malhas instanciadas visíveis (sanidade)
    let inst = 0, cnt = 0; sm.engine.scene.traverse(o => { if (o.isInstancedMesh && o.visible) { inst++; cnt += o.count; } });
    res.steps.instancedDrawn = inst; res.steps.instances = cnt;
    res.pass = res.steps.enabled && res.steps.selectedOut && res.steps.selectedRootVisible && res.steps.moved && res.steps.deleted && !res.steps.off && res.steps.glErr === 0;
    return res;`, 300000);
  return r.r;
};
