// V8 pacote B2 (item 5) — mapa antigo continua abrindo: entra numa mesa salva antes destas mudanças (cópia da pasta
// de dados em outra porta) como mestre, espera a cena montar e lê erros do console e contagens de entidades japonesas.
// Uso: run.mjs http://localhost:3746 tests/v8w2_B2_oldsave.mjs <pasta>  com ROOM=<id da sala> (cópia, nunca a real).
import { mainEval } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const ROOM = process.env.ROOM || 'rPYJgfMXv';
  await page.goto(base + '/?room=' + ROOM, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 90000 });
  await page.fill('.join-form input[type=text]', 'Mestre QA');
  await page.check('.join-form input[type=checkbox]');
  await page.fill('.join-form input[type=password]:visible', 'gm123');
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 90000 });
  await page.waitForTimeout(8000);
  const info = await mainEval(page, `
    const app = window.vtt, st = app.store, E = Object.values(st.scene?.entities || {});
    const prim = {}; for (const e of E) if (e.kind === 'prop') { const k = String(e.primitive || '').replace(/^pack:/, ''); prim[k] = (prim[k] || 0) + 1; }
    const ter = E.find(e => e.kind === 'terrain');
    return { scene: st.scene?.name, ents: E.length, kinds: E.reduce((a, e) => (a[e.kind] = (a[e.kind] || 0) + 1, a), {}),
      japan: ['sakura', 'matsu', 'momiji', 'ginkgo', 'flower-field', 'izakaya-bar', 'dog-jp', 'jp-set', 'torii', 'chochin'].map(k => [k, prim[k] || 0]),
      terrainGrass: ter ? { flowerPatches: ter.grass?.flowerPatches?.length ?? 0, fall: !!ter.grass?.fall } : null,
      natureDebug: (() => { try { return app.nature.debug().particles; } catch (e) { return 'erro: ' + e.message; } })() };`, 120000);
  await page.screenshot({ path: `${outDir}/oldsave_${ROOM}.png` });
  return { room: ROOM, info: info.r, errors: msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 12) };
};
