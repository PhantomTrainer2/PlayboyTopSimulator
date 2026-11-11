// V7 (H): quanto cada objeto estático custa no aquecimento (ms e programas), via routeSwap que instrumenta _warmStatic.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base }) => {
  await routeSwap(page, { 'engine/sceneManager.js': [[
    'for (const o of list) {',
    'for (const o of list) { const _t = performance.now(), _p = this.engine.renderer.info.programs.length; await this.warmObject(o).catch(() => { }); (window.__wl ||= []).push([o.type + ":" + o.name, Math.round(performance.now() - _t), this.engine.renderer.info.programs.length - _p]); continue;',
  ]] });
  await joinAsGM(page, base);
  return (await mainEval(page, `
    await new Promise(r => setTimeout(r, 6000));
    return (window.__wl || []).filter(x => x[1] > 0 || x[2] > 0);`, 60000)).r;
};
