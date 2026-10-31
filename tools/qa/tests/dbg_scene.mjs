import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await page.waitForTimeout(4000);
  const r = (await mainEval(page, `const app = window.vtt, st = app.store; return { view: st.viewSceneId, active: st.state?.activeSceneId, scenes: Object.keys(st.state?.scenes || {}), hasScene: !!st.scene, tmpl: !!app.scenes._tokTemplate, programs: app.engine.renderer.info.programs.length };`));
  return { r, log: msgs.slice(0, 30) };
};
