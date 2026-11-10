// V7 pacote T (mapas de terror) — desempenho da cidade fantasma: gera como o diálogo (lotes + NPCs vestidos), mede
// ms por quadro (intervalo, CPU do laço, GPU) em 3 vistas + ms dos ticks dos tokens. Qualidade "media" (Q=…).
// BEFORE=1 serve os arquivos do pacote como estavam antes (tools/qa/out/v7t_before) e desliga os módulos novos.
// TYPE (horror-city), SIZE (medium), SEED (7). Informativo: pass = sem erro de página e números medidos.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

const QA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BEFORE_DIR = path.join(QA, 'out', 'v7t_before');
// arquivos NOVOS do pacote: no "antes" viram módulos vazios
const NEW_EMPTY = ['mods/horrorScenes.js'];

export async function serveBefore(page) {
  const bodies = new Map();
  const walk = (dir, rel = '') => { for (const f of readdirSync(dir)) { const p = path.join(dir, f), r = rel ? rel + '/' + f : f; if (statSync(p).isDirectory()) walk(p, r); else bodies.set(r, readFileSync(p, 'utf8')); } };
  if (existsSync(BEFORE_DIR)) walk(BEFORE_DIR);
  for (const r of NEW_EMPTY) bodies.set(r, 'export function install() {}\n');
  await page.route('**/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
  return [...bodies.keys()];
}

export default async ({ page, base, outDir, msgs }) => {
  const before = process.env.BEFORE === '1';
  if (before) await serveBefore(page);
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const Q = process.env.Q || 'media', TYPE = process.env.TYPE || 'horror-city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 7);
  const out = { before, Q, TYPE, SIZE, SEED };
  out.setup = (await mainEval(page, `
    const t = window.__t, st = t.app.store;
    await t.quality('${Q}');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const sc = g.map.scene;
    await st.updateScene(st.viewSceneId, { 'environment': sc.environment, 'weather': sc.weather, 'vision.fogOfWar': false, 'grade': sc.grade || {}, mood: sc.mood || null, bounds: sc.bounds }).catch(() => null);
    window.__t.bounds = sc.bounds;
    const ents = Object.values(st.scene.entities);
    const tok = ents.filter(e => e.kind === 'token');
    return { genMs: g.genMs, createMs: g.createMs, worstFrame: g.worstFrame, n: g.n, kinds: t.count(g.map.entities), tokens: tok.length,
      monsters: tok.filter(e => e.media?.recipe?.horror).length, corpses: tok.filter(e => e.pose === 'dead').length, acts: tok.filter(e => e.hact).length, scenes: tok.filter(e => e.hscene).length, rigs: tok.filter(e => e.rig).length,
      bounds: sc.bounds, weather: sc.weather };`, 900000)).r;
  await page.waitForTimeout(8000);
  const b = out.setup?.bounds || { minX: -60, minZ: -60, size: 120 };
  const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2, S = b.size;
  const VIEWS = { overview: [cx, S * 0.6, cz + S * 0.7, cx, 0, cz], mid: [cx - S * 0.2, 22, cz + S * 0.2, cx, 0, cz - 10], street: [cx - 6, 2.2, cz + 4, cx + 20, 1.2, cz + 4] };
  out.views = {};
  for (const [k, c] of Object.entries(VIEWS)) {
    out.views[k] = (await mainEval(page, `const t = window.__t; t.cam(${c.join(',')}); await t.sleep(3000); return await t.measure(150);`, 120000)).r;
    await page.screenshot({ path: `${outDir}/t_perf_${before ? 'before' : 'after'}_${k}.png` });
  }
  // custo por quadro dos ticks dos tokens (todos) e do laço inteiro do app
  out.ticks = (await mainEval(page, `
    const t = window.__t, app = t.app, tv = app.scenes.tokens();
    t.cam(${VIEWS.mid.join(',')}); await t.sleep(1500);
    if (!tv.length) return null;
    const P = tv[0].constructor.prototype, orig = P.tick; let acc = 0, frames = 0;
    P.tick = function (...a) { const t0 = performance.now(); try { return orig.apply(this, a); } finally { acc += performance.now() - t0; } };
    const F = app._frame, fr = []; app._frame = function (...a) { const t0 = performance.now(); try { return F.apply(this, a); } finally { fr.push(performance.now() - t0); } };
    const h = () => { frames++; }; app.frameHooks.push(h);
    await t.frames(150);
    P.tick = orig; app._frame = F; app.frameHooks.splice(app.frameHooks.indexOf(h), 1);
    fr.sort((a, b) => a - b);
    return { tokens: tv.length, tickMsPerFrame: +(acc / Math.max(1, frames)).toFixed(2), loopMed: +fr[fr.length >> 1].toFixed(2), loopP90: +fr[Math.floor(fr.length * 0.9)].toFixed(2) };`, 60000)).r;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && !!out.views?.overview?.frame;
  return out;
};
