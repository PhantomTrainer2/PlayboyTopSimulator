// V7 (H): filhos diretos da cena do motor (quem é "estático" e nunca passa por warmObject).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return (await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer;
    await new Promise(r => setTimeout(r, 9000));
    const rows = [];
    for (const c of app.engine.scene.children) {
      let n = 0, mats = 0, vis = 0; const types = new Set();
      c.traverse(o => { n++; if (o.visible) vis++; for (const m of [].concat(o.material || [])) if (m) { mats++; types.add(m.type); } });
      rows.push([c.type + (c.name ? ':' + c.name : ''), c.visible, n, vis, mats, [...types].join('/'), c === app.scenes.root ? 'SCENES.ROOT' : '']);
    }
    return { rows, progs: R.info.programs.length, sky: !!app.engine.scene.getObjectByName('sky') };`, 60000)).r;
};
