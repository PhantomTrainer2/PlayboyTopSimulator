// W4 diag (itens 14/44): espelhamento do boneco simétrico no lado da arma. Mesmo golpe (atk_sword, espada 3D equipada),
// quadros congelados em 3 situações: (a) câmera do lado da arma (dir 6 → pinta dir 2 espelhado, comportamento atual),
// (b) mesmo lado com o espelhamento desligado (prep.symmetric = false → pinta dir 6 de verdade = prévia da correção),
// (c) câmera do outro lado (dir 2 sem espelho). Mede a profundidade da empunhadura 3D em relação ao plano do sprite.
//   node run.mjs http://localhost:3881 tests/w4_diag_anim_flipside.mjs out/w4_diag_flip > out/w4_diag_flip.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

async function pageFreeze(args) {
  const { atk, anim, f } = args;
  const app = window.vtt; const THREE = await import('three');
  const { ANIMS } = await import('/js/characters/anims.js');
  const av = app.scenes.view(atk), ctl = av.custom.controller, def = ANIMS[anim];
  av._hitStop = performance.now() + 1e8;
  ctl.local = { anim, t: (f + 0.5) / def.fps, dur: def.frames / def.fps, hold: true, rate: 0, src: 'local', name: anim };
  ctl.drawnKey = '';
  const tEnd = performance.now() + 5000; let ok = false;
  while (performance.now() < tEnd) { await new Promise(r => requestAnimationFrame(r)); if (ctl.curAnim === anim && ctl._hf?.frame === f && ctl.drawnKey) { ok = true; break; } }
  for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r));
  const h = app.arms.attachments.items.get(atk)?.holder;
  const cam = app.engine.camera.getWorldPosition(new THREE.Vector3());
  const mp = av.mesh.getWorldPosition(new THREE.Vector3());
  const toCam = cam.clone().sub(mp).setY(0).normalize();
  let gripDepth = null, tipDepth = null;
  if (h) { h.updateWorldMatrix(true, false); const g = (h.userData.grip || new THREE.Vector3()).clone().applyMatrix4(h.matrixWorld), t = h.userData.tip.clone().applyMatrix4(h.matrixWorld); gripDepth = +g.sub(mp).dot(toCam).toFixed(3); tipDepth = +t.sub(mp).dot(toCam).toFixed(3); }
  const c = new THREE.Vector3(-1.7, 0.9, 0).project(app.engine.camera), r = app.engine.renderer.domElement.getBoundingClientRect();
  return { ok, dir: ctl._hf?.dir, flip: ctl._hf?.flip, gripDepth, tipDepth, sx: Math.round(r.left + (c.x + 1) / 2 * r.width), sy: Math.round(r.top + (1 - c.y) / 2 * r.height) };
}

export default async ({ page, base, outDir, msgs }) => {
  mkdirSync(outDir, { recursive: true });
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [{ name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo', kind: 'doll', at: [-0.6, 0, 0], facing: Math.PI, hp: 900 }] });
  const atk = S.ids.Espadachim;
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:espada'); return 1;`);
  await sleep(3500);
  const out = {};
  const frames = [0, 3, 4, 5, 7];
  const run = async (tag, yaw, sym) => {
    await look(page, [-1.7, 0, 0], { yaw, dist: 3.0, height: 1.0, ty: 0.9, wait: 1200 });
    if (sym === false) await ev(page, `const c = window.vtt.scenes.view(${JSON.stringify(atk)}).custom.controller; c._symBak = c.prep.symmetric; c.prep.symmetric = false; return 1;`);
    for (const f of frames) {
      const r = await ev(page, 'return (' + pageFreeze.toString() + ')(' + JSON.stringify({ atk, anim: 'atk_sword', f }) + ')', 30000);
      out[`${tag}|q${f}`] = r;
      const cx = Math.max(0, Math.min(1600 - 480, r.sx - 240)), cy = Math.max(0, Math.min(900 - 540, r.sy - 290));
      await page.screenshot({ path: `${outDir}/${tag}-q${String(f).padStart(2, '0')}.png`, clip: { x: cx, y: cy, width: 480, height: 540 } });
    }
    await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(atk)}); v._hitStop = 0; v.custom.controller.local = null; if (v.custom.controller._symBak !== undefined) { v.custom.controller.prep.symmetric = v.custom.controller._symBak; delete v.custom.controller._symBak; } return 1;`);
    await sleep(500);
  };
  await run('a-ladoArma-espelhado', 0, true);
  await run('b-ladoArma-semEspelho', 0, false);
  await run('c-outroLado', 180, true);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  writeFileSync(`${outDir}/flip.json`, JSON.stringify(out, null, 1));
  return { pass: true, out };
};