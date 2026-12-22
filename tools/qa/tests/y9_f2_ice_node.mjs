// V9: arrancar no gelo tem que funcionar em qualquer FPS. Uso: node tests/y9_f2_ice_node.mjs [arquivo ice.js] (padrão: o da árvore)
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const file = path.resolve(process.argv[2] || new URL('../../../public/js/water/ice.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
globalThis.performance ??= { now: () => Date.now() };
const { installIce } = await import(pathToFileURL(file).href);
const { ICE_STATE } = await import(pathToFileURL(path.join(path.dirname(file), 'iceModel.js')).href);
Math.random = () => 0.999999; // nunca escorrega: só a arrancada interessa
const run = fps => {
  const app = { store: { scene: null }, frameHooks: [], scenes: { heightHooks: [], surfaceHooks: [], viewsOf: () => [] }, interaction: { followHooks: [], canControl: () => true }, contextMenuProviders: [], rules: null };
  installIce(app, { query: () => ({ info: { level: 0 } }) });
  ICE_STATE.solid = true;
  const v = { e: { id: 't' }, displayPos: { x: 0, y: 0.02, z: 0 } }, dt = 1 / fps;
  const go = (secs, dir) => { let sp = 0; for (let t = 0; t < secs; t += dt) { const ctx = { view: v, dt, dir: dir ? { x: 1, z: 0 } : null, speed: dir ? 2.9 : 0, run: false }; app.interaction.followHooks[0](ctx); sp = ctx.dir ? ctx.speed : 0; v.displayPos.x += sp * dt; } return sp; };
  const vel = go(2, true), x = v.displayPos.x; go(0.5, false); const slid = v.displayPos.x - x; const end = go(20, false);
  return { fps, andou2s: +x.toFixed(2), vel: +vel.toFixed(2), deslizou: +slid.toFixed(2), parou: end === 0 };
};
const rows = [30, 60, 100, 120, 144, 240].map(run), PASS = rows.every(r => r.andou2s > 2 && r.deslizou > 0.3 && r.parou);
console.log(JSON.stringify({ PASS, rows }, null, 1)); process.exit(PASS ? 0 : 1);
