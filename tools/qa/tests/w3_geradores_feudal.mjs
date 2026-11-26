// W3 (geradores, 1) — Japão feudal (e inverno): entidades e desenhos (draw calls) por configuração, no navegador.
// Para cada tipo x tamanho x semente: gera o mapa, espera as views, e mede (a) entidades da cena e moradores (tokens) e
// (b) desenhos por quadro (renderer.info.render.calls, média de 5 amostras, vista de cima do centro da vila).
// Variáveis: TYPES (padrão japan-feudal,japan-feudal-inverno), SIZES (small,medium,large), SEEDS (1,2,3,4,5).
// node run.mjs http://localhost:3891 tests/w3_geradores_feudal.mjs out/w3_geradores_now
import { F_HELPERS } from './v5f_lib.mjs';
const list = (env, def) => (process.env[env] || def).split(',').map(s => s.trim()).filter(Boolean);
export default async ({ page, base, outDir, msgs }) => {
  const { mainEval, joinAsGM } = await import('../lib.mjs');
  // TAG=antes: serve themeFeudal.js sem a fusão de almofadas (o código de antes), para comparar entidades e draw calls
  if (process.env.TAG === 'antes') {
    await page.route('**/js/build/themeFeudal.js*', async route => {
      const r = await route.fetch();
      const b = (await r.text()).split('\r\n').join('\n');
      if (!b.includes('entities: fuseDecorSets(ents),')) throw new Error('assinatura não encontrada');
      await route.fulfill({ response: r, body: b.replace('entities: fuseDecorSets(ents),', 'entities: ents,'), contentType: 'application/javascript' });
    });
  }
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  await mainEval(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0 });`);
  const types = list('TYPES', 'japan-feudal,japan-feudal-inverno'), sizes = list('SIZES', 'small,medium,large'), seeds = list('SEEDS', '1,2,3,4,5');
  const rows = [];
  for (const type of types) for (const size of sizes) for (const seed of seeds) {
    const r = await mainEval(page, `
      const f = window.__f, st = f.app.store, R = f.app.engine.renderer, cam = f.app.engine.camera;
      await f.clear();
      const m = await f.gen('${type}', { size: '${size}', seed: ${seed} });
      await f.sleep(7000);
      const E = Object.values(st.scene.entities);
      const tokens = E.filter(e => e.kind === 'token').length;
      const props = E.filter(e => e.kind === 'prop').length;
      // vista de cima do centro: a vila inteira no quadro (a mesma para antes e depois)
      const half = ({ small: 40, medium: 60, large: 90 })['${size}'];
      f.cam(0, half * 1.1, half * 0.9, 0, 0, 0);
      await f.frames(20);
      const calls = [];
      R.info.autoReset = false;
      for (let i = 0; i < 5; i++) { R.info.reset(); await f.frames(2); calls.push(R.info.render.calls / 2); }
      R.info.autoReset = true;
      calls.sort((a, b) => a - b);
      return { type: '${type}', size: '${size}', seed: ${seed}, ents: E.length, generated: m.entities.length, tokens, props, calls: calls[2], callsMin: calls[0], callsMax: calls[4] };`, 300000);
    if (!r.ok) { rows.push({ type, size, seed, error: r.e }); continue; }
    rows.push(r.r);
  }
  return { rows, errors: msgs?.filter?.(m => /error/i.test(String(m?.text || m))).slice(0, 10) ?? [] };
};
