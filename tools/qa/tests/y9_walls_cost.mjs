// V9 (1.1b/c) — custo A/B na MESMA rodada e na MESMA cena: A = código do jogo; B = protótipo (y9_proto_*); C = B + grama mais longa; D = C + árvore detalhada até 64 m; A2 = A de novo (deriva).
// Por preset e pose: ms de quadro, CPU do desenho, GPU, chamadas e triângulos. Também o pop-in: trocas por quadro ao cruzar o limite e no limite parado.
// Env: MAPS=village,city PRESETS=alta,ultra,media PHASES=A,B,C,A2 N=90 SHOTS=1 ; rodar com GPU=1
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, serve, Y_HELPERS } from './y9_walls_lib.mjs';
import { FILES, SWAPS } from './y9_proto_swaps.mjs';
const MAPS = (process.env.MAPS || 'village,city').split(','), PRESETS = (process.env.PRESETS || 'alta,ultra,media').split(','), PHASES = (process.env.PHASES || 'A,B,C,D,A2').split(','), N = Number(process.env.N || 90);
// grama proposta: alcance por preset e fração do alcance em que cada camada some
export const GRASS_R = { baixa: 55, media: 85, alta: 115, ultra: 140 };
const FADE = [[`ground: 0.42, tuft: 0.72,`, `ground: 0.6, tuft: 0.86,`], [`weed: 0.55,`, `weed: 0.7,`], [`small: 0.7, cover: 0.4`, `small: 0.82, cover: 0.55`]];

const PAGE = `
  const Y = window.__y, app = window.vtt, st = app.store, T = window.__t, B = st.scene.bounds || globalThis.__b, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
  const ids = () => { const s = new Map(); for (const v of app.scenes.views.values()) if (v._lodHidden && v.e) s.set(v.e.id, v.e.kind); return s; };
`;
export async function load(page, base, room, sceneId, n, bounds) {
  await page.goto('about:blank'); await page.goto(base + '/?room=' + room, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form, .scene-canvas', { timeout: 60000 });
  if (await page.$('.join-form')) { await page.fill('.join-form input[type=text]', 'Mestre QA'); if (await page.$('.join-form input[type=checkbox]')) await page.check('.join-form input[type=checkbox]').catch(() => 0); await page.fill('.join-form input[type=password]:visible', 'gm123').catch(() => 0); await page.click('.join-form button[type=submit]'); }
  await page.waitForSelector('.scene-canvas', { timeout: 60000 }); await page.waitForTimeout(2500);
  await ev(page, Y_HELPERS + ' return 1;', 60000);
  return ev(page, `const app = window.vtt, st = app.store, t = window.__t; globalThis.__b = ${JSON.stringify(bounds)}; const t0 = performance.now();
    if (st.viewSceneId !== ${JSON.stringify(sceneId)}) st.viewScene(${JSON.stringify(sceneId)});
    for (let i = 0; i < 400 && (Object.keys(st.scene?.entities || {}).length < ${n} || app.scenes.views.size < ${n} * 0.9); i++) await t.sleep(250);
    for (let i = 0; i < 200; i++) { if (![...app.scenes.views.values()].some(v => v.e?.kind === 'prop' && !v.content)) break; await t.sleep(300); }
    await app.scenes.progressive?.settle?.(90000).catch(() => null); await t.sleep(3000); window.__y.index(); return { ms: Math.round(performance.now() - t0), n: Object.keys(st.scene.entities).length, stuckWarm: window.__y.stuckWarm() };`, 300000);
}
export const setPreset = (page, p, extra = {}) => ev(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); const app = window.vtt; app.engine.applyGraphics({ ...QUALITY_PRESETS['${p}'], preset: '${p}', ...${JSON.stringify(extra)} }); await window.__t.sleep(5000); await app.scenes.progressive?.settle?.(40000).catch(() => null); await window.__t.sleep(1500); return 1;`, 120000);
export const measure = (page, n) => ev(page, PAGE + `
  const out = {}, big = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ))[0];
  const P = { rua: () => Y.free(cx + B.size * 0.02, Y.groundY(cx + B.size * 0.02, cz + B.size * 0.36) + 1.7, cz + B.size * 0.36, 0), 'órbita45': () => Y.orbit(cx, 0, cz, 45, 0.35, 0.8), 'tática100': () => Y.orbit(cx, 0, cz, 100, 0.75, 0.8), perto: () => { const f = big.f; Y.orbit((f.minX + f.maxX) / 2, 1.5, (f.minZ + f.maxZ) / 2, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 9, 0.3, 2.2); }, dentro: () => { const f = big.f, x = f.minX + (f.maxX - f.minX) * 0.25, z = (f.minZ + f.maxZ) / 2 + 0.6; Y.free(x, (f.bottom ?? 0) + 1.7, z, -Math.PI / 2); } };
  for (const [k, f] of Object.entries(P)) { f(); await Y.settle(6); await T.sleep(1600); const m = await T.measure(${n}); const L = app.cityLod.stats; out[k] = { f: m.frame, f90: m.frame90, cpu: m.cpu, gpu: m.gpu, calls: m.calls, mtri: +(m.tris / 1e6).toFixed(2), hid: L.hiddenViews + L.hiddenSmall + L.hiddenDoors, flora: app.scenes.viewsOf('terrain')[0]?.flora?.stats?.()?.instances ?? null }; }
  out.programs = app.engine.renderer.info.programs.length; return out;`, 300000);
const pop = page => ev(page, PAGE + `
  const D = app.cityLod.stats.dist || { near: 26 }, gs = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ)), g = gs[Math.floor(gs.length / 3)], f = g.f, x = (f.minX + f.maxX) / 2, z = (f.minZ + f.maxZ) / 2, half = (f.maxZ - f.minZ) / 2;
  const at = d => Y.orbit(x, 1.5, z, half + d, 0.12, 0);
  const run = async (fn, n) => { let prev = ids(), tog = 0, walls = 0, max = 0, frames = 0, worst = 0, last = performance.now(); for (let i = 0; i < n; i++) { fn(i / n); await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); worst = Math.max(worst, now - last); last = now; const c = ids(); let d = 0; for (const [k, q] of c) if (!prev.has(k)) { d++; if (q === 'wall') walls++; } for (const [k, q] of prev) if (!c.has(k)) { d++; if (q === 'wall') walls++; } tog += d; if (d) frames++; max = Math.max(max, d); prev = c; } return { trocas: tog, paredes: walls, quadrosComTroca: frames, maxPorQuadro: max, piorQuadroMs: Math.round(worst) }; };
  const out = { near: D.near };
  at(D.near + 12); await Y.settle(6); await T.sleep(500);
  out.aproximar = await run(u => at(D.near + 12 - 24 * u), 240);
  at(D.near + 1.5); await Y.settle(6); await T.sleep(500);
  out.limiteParado = await run(u => at(D.near + 0.4 * Math.sin(u * Math.PI * 2 * 8)), 320);
  at(D.near * 1.1 + 2); await Y.settle(30); const m = Y.measure(20), by = {}; for (const r of m.rows) if (/cityLod/.test(r.why)) by[r.kind] = (by[r.kind] || 0) + r.lost; out.pxQueSurgem = by; return out;`, 300000);

export default async ({ page, base, outDir, msgs }) => {
  const res = {}; mkdirSync(path.resolve(outDir), { recursive: true });
  for (const map of MAPS) {
    const R = res[map] = {};
    try {
      await page.unrouteAll?.().catch(() => 0);
      const open = await openMap(page, base, map, { preset: PRESETS[0] }); R.open = open;
      const room = new URL(page.url()).searchParams.get('room'), sid = await ev(page, 'return window.vtt.store.viewSceneId;');
      for (const ph of PHASES) {
        await page.unrouteAll?.().catch(() => 0);
        const t = ph[0]; if (t === 'B') await serve(page, FILES, SWAPS); if (t === 'C' || t === 'D') await serve(page, FILES, { ...SWAPS, 'build/floraArchetypes.js': FADE, ...(t === 'D' ? { 'engine/nature.js': [['const LOD_NEAR = 42;', 'const LOD_NEAR = 64;']] } : {}) });
        const H = R[ph] = { load: await load(page, base, room, sid, open.have, open.bounds) };
        for (const p of PRESETS) {
          await setPreset(page, p, t === 'C' || t === 'D' ? { grassRadius: GRASS_R[p] } : {}); H[p] = await measure(page, N);
          if (process.env.SHOTS === '1') { await ev(page, PAGE + `Y.free(cx + B.size * 0.02, Y.groundY(cx + B.size * 0.02, cz + B.size * 0.36) + 1.7, cz + B.size * 0.36, 0); await Y.settle(8); await T.sleep(1500); return 1;`); await page.screenshot({ path: path.join(outDir, `cost_${map}_${p}_${ph}_rua.png`) }); await ev(page, PAGE + `Y.orbit(cx, 0, cz, 45, 0.35, 0.8); await Y.settle(8); await T.sleep(1500); return 1;`); await page.screenshot({ path: path.join(outDir, `cost_${map}_${p}_${ph}_orb.png`) }); }
        }
        if (ph === 'A' || ph === 'B') { await setPreset(page, 'alta'); H.pop = await pop(page); }
        writeFileSync(path.join(outDir, 'y9_cost.json'), JSON.stringify(res, null, 1));
      }
    } catch (e) { R.error = String(e.stack || e).slice(0, 900); }
    writeFileSync(path.join(outDir, 'y9_cost.json'), JSON.stringify(res, null, 1));
  }
  return { ok: Object.values(res).every(r => !r.error), errors: Object.values(res).map(r => r.error).filter(Boolean), msgs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
