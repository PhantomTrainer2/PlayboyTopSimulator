// V8 (V1) — capturas da flora: vistas baixa/alta/zonas, posição real da câmera. MAP=village|forest|japan-feudal
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV1(page);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta', MAP = process.env.MAP || 'village';
  await setup(page, { Q });
  const out = { orig, Q, MAP };
  out.gen = await genMap(page, MAP, +(process.env.SEED || 7));
  out.wait = await settleWarm(page, 60000);
  const views = JSON.parse(process.env.VIEWS || '[["a",[14,2.2,14],[0,0.6,0]],["b",[0,30,30],[0,0,0]],["c",[-20,6,-20],[-5,0.5,-5]]]');
  out.cams = {};
  for (const [name, pos, tgt] of views) {
    out.cams[name] = await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); const c = app.engine.camera; c.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 3500)); return [c.position.x, c.position.y, c.position.z, app.cameras.mode];`, 30000);
    await page.screenshot({ path: `${outDir}/shot-${name}.png` });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
