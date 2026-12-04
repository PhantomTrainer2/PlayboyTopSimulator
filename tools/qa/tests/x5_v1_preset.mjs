// V8 (V1) — troca de preset em jogo (alta -> media -> alta -> ultra -> alta): programas novos e pior quadro. ORIG=1 mede o código de antes.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV1(page); await joinAsGM(page, base); await setup(page, { Q: 'alta' });
  const out = { orig }; out.gen = await genMap(page, 'village', 7); out.wait = await settleWarm(page, 60000);
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0.1, 14, 18); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 5000)); return 1;`, 30000);
  out.preset = await ev(page, `
    const app = window.vtt, R = app.engine.renderer, E = app.engine; const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    const keyOf = p => (p.name || '?') + '|' + String(p.cacheKey).slice(0, 60); const run = async (name) => { const p0 = R.info.programs.length; const before = new Set(R.info.programs.map(keyOf)); const fts = []; let last = performance.now(); const off = E.onUpdate(() => { const n = performance.now(); fts.push(n - last); last = n; }, 1e9);
      E.applyGraphics({ ...QUALITY_PRESETS[name] }); await new Promise(r => setTimeout(r, 7000)); if (off) off(); const sorted = [...fts].sort((a, b) => a - b);
      const added = R.info.programs.map(keyOf).filter(k => !before.has(k)); const names = {}; for (const k of added) { const n = k.split('|')[0]; names[n] = (names[n] || 0) + 1; } return { name, added: names, newPrograms: R.info.programs.length - p0, worst: +Math.max(...fts).toFixed(1), p99: +sorted[Math.floor(sorted.length * 0.99)].toFixed(1), frames: fts.length }; };
    const r = []; for (const n of ['media', 'alta', 'media', 'alta']) r.push(await run(n)); return r;`, 120000);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
