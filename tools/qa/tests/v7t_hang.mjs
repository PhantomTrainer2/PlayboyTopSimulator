// V7 pacote T (item 3) — corpo pendurado (token com física): mede no navegador se a corda parte do ponto de
// fixação (rig.a), se o corpo fica abaixo do fim da corda, se não está deitado, e se conta como morto (scenes.isDead).
// Pass = tudo dentro da tolerância (corda ≤ 0,12 m do ponto; corpo inteiro abaixo da corda; lie ≈ 0; isDead true).
import * as THREE_ from 'three';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const out = {};
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const THREE = await import('three');
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 }).catch(() => null);
    const { hangedToken } = await import('/js/horror/acts.js');
    const { rngOf } = await import('/js/horror/acts.js');
    const R = rngOf(42);
    const e0 = hangedToken(2, 0, 2, 3.0, R, { by: 'hang' });
    const e1 = hangedToken(-2, 0, -2, 3.0, R, { by: 'feet' });
    await st.createEntities([{ ...e0, rig: { m: 'hang', a: [2, 3.0, 2], l: e0.rig.l } }, { ...e1, rig: { m: 'feet', a: [-2, 3.0, -2], l: e1.rig.l } }]);
    await new Promise(r => setTimeout(r, 6000));
    const ents = Object.values(st.scene.entities).filter(e => e.rig && (e.rig.m === 'hang' || e.rig.m === 'feet'));
    const rows = [];
    for (const e of ents) {
      const v = app.scenes.view(e.id);
      if (!v) { rows.push({ id: e.id, missing: true }); continue; }
      // ponta da corda (mundo) e caixa do corpo (mundo)
      v.root.updateMatrixWorld(true);
      const rope = v.root.children.find(c => c.geometry && c.geometry.type === 'CylinderGeometry' && c.visible !== undefined && c.scale && c.scale.y > 0.05);
      const top = rope ? new THREE.Vector3(0, 1, 0).applyMatrix4(rope.matrixWorld) : null; // ponto de cima da corda
      const endPt = rope ? new THREE.Vector3(0, 0, 0).applyMatrix4(rope.matrixWorld) : null;
      const box = new THREE.Box3().setFromObject(v.anim);
      rows.push({
        id: e.id, m: e.rig.m, a: e.rig.a, l: e.rig.l,
        ropeTop: top ? top.toArray().map(n => +n.toFixed(3)) : null,
        ropeEnd: endPt ? endPt.toArray().map(n => +n.toFixed(3)) : null,
        bodyMin: box.min.toArray().map(n => +n.toFixed(3)), bodyMax: box.max.toArray().map(n => +n.toFixed(3)),
        lie: v.act?.lie ?? null, isDead: app.scenes.isDead(e), pose: e.pose,
      });
    }
    return rows;`, 120000);
  out.rows = r.r || r.e;
  out.checks = (out.rows || []).map(x => {
    if (!x || x.missing || !x.ropeTop) return { id: x?.id, ok: false, why: 'sem corda/visão' };
    const dTop = Math.hypot(x.ropeTop[0] - x.a[0], x.ropeTop[1] - x.a[1], x.ropeTop[2] - x.a[2]);
    const bodyBelow = x.bodyMax[1] <= x.a[1] + 0.15;
    const hang = x.bodyMin[1] < x.a[1] - x.l * 0.9;
    return { id: x.id, m: x.m, dTop: +dTop.toFixed(3), bodyBelow, hangs: hang, lieOk: !x.lie || x.lie < 0.05, isDead: x.isDead, ok: dTop <= 0.12 && bodyBelow && hang && (!x.lie || x.lie < 0.05) && x.isDead };
  });
  await page.screenshot({ path: `${outDir}/v7t_hang.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = out.checks.length >= 2 && out.checks.every(c => c.ok) && !out.errors.length;
  return out;
};
