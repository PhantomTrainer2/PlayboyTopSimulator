// V9 (2.3g/2.3h) — pesca: quando a tensão da linha zera, o peixe escapa NA HORA; e a piada do lixo diz "peixe-bosta".
// Mede, no navegador (mestre, lago QA), o tempo entre a tensão chegar a 0 e a sessão de pesca acabar:
//   caso A: fisga e não recolhe nada (progresso fica em 0,04);  caso B: recolhe 0,45 s e solta (progresso > 0,05).
// Passa: nos dois casos a sessão acaba em ≤ 0,30 s depois de tensão = 0, com aviso "frouxa". 2.3h: fishing.js sem "peixe-bota".
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM, mainEval } from '../lib.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ev = async (page, code, t = 90000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const S = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([
      createEntity('water', { name: 'Lago QA', position: [0, 0.15, 9], size: [16, 12], waterKind: 'lake', depth: 1.8 }),
      createEntity('token', { name: 'Pescador', position: [0, 0, 0], facing: Math.PI / 2 }),
    ]);
    await new Promise(r => setTimeout(r, 3000));
    const tok = Object.values(st.scene.entities).find(e => e.name === 'Pescador');
    window.__toasts = []; const t0 = app.toast; app.toast = (m, ...a) => { window.__toasts.push({ m: String(m), t: performance.now() }); return t0.call(app, m, ...a); };
    return { tok: tok.id, hasFishing: !!app.water?.fishing };
  `);
  const runCase = (holdMs) => ev(page, `
    const app = window.vtt, F = app.water.fishing, id = ${JSON.stringify(S.tok)};
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const ok = await F.start(id, [0, 0.15, 6]);
    if (!ok) return { err: 'start falhou' };
    for (let i = 0; i < 60 && F.session?.state !== 'wait'; i++) await sleep(100);
    F._biteNow();
    for (let i = 0; i < 60 && F.session?.state !== 'bite'; i++) await sleep(100);
    if (F.session?.state !== 'bite') return { err: 'sem mordida', st: F.session?.state };
    F.hook();
    const s0 = { ...F.session };
    if (${holdMs} > 0) { F.press(true); await sleep(${holdMs}); F.press(false); }
    const s1 = { ...F.session };
    const n0 = window.__toasts.length;
    let tZero = null, tEnd = null, last = null;
    const tStart = performance.now();
    await new Promise(res => { const f = () => { const s = F.session, now = performance.now();
      if (s) { last = { tension: s.tension, progress: s.progress, state: s.state }; if (tZero === null && s.tension <= 0) tZero = now; }
      else { tEnd = now; return res(); }
      if (now - tStart > 8000) return res();
      requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const msgs = window.__toasts.slice(n0).map(x => x.m);
    if (F.session) F.stop?.();
    await sleep(600);
    return { s0, s1, last, zeroToEndMs: tZero !== null && tEnd !== null ? Math.round(tEnd - tZero) : null, endedAfterMs: tEnd !== null ? Math.round(tEnd - tStart) : null,
      stillFishing8s: tEnd === null, msgs };
  `);
  const A = await runCase(0);
  await page.waitForTimeout(1500);
  const B = await runCase(450);
  const src = readFileSync(path.join(ROOT, 'public/js/water/fishing.js'), 'utf8');
  const H = { peixeBota: (src.match(/peixe-bota/gi) || []).length, peixeBosta: (src.match(/peixe-bosta/gi) || []).length };
  // a sessão pode acabar no MESMO quadro em que a tensão zera (a amostra por rAF nunca vê o 0): vale tensão final < 0,05 e fim imediato
  const okCase = c => !c.err && ((c.zeroToEndMs !== null && c.zeroToEndMs <= 300) || (c.zeroToEndMs === null && c.endedAfterMs !== null && c.last?.tension < 0.05)) && c.msgs.some(m => /frouxa/i.test(m));
  const pass = { g_A: okCase(A), g_B: okCase(B), B_snapped: /arrebentou/i.test((B.msgs || []).join(' ')), h: H.peixeBota === 0 && H.peixeBosta >= 1 };
  return { S, A, B, H, pass, PASS: pass.g_A && pass.g_B && pass.h };
};
