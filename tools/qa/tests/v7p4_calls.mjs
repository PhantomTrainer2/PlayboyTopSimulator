// V7-P4: chamadas de desenho (mediana por quadro, principal + sombra) de um mapa gerado, com o agrupamento
// DESLIGADO e depois LIGADO na mesma sessão. Qualidade via Q (padrão "media"). Informativo + pass se o lote ligou
// sem erro. Uso: TYPE=city SIZE=medium SEED=3 node run.mjs http://localhost:3398 tests/v7p4_calls.mjs out/v7p4
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  const Q = process.env.Q || 'media';
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('${Q}');
    await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); await t.sleep(2500); return 1;`, 600000);
  const off = (await mainEval(page, `const t = window.__t, app = window.vtt; app.engine.settings.staticLots = false;
    await t.sleep(1500); const m = await t.measure(60); return { ...m, lotes: app.scenes._lots?.batches.size ?? 0 };`, 300000)).r;
  const on = (await mainEval(page, `const t = window.__t, app = window.vtt; app.engine.settings.staticLots = true;
    for (let i = 0; i < 60 && !(app.scenes._lots?.batches.size); i++) await t.sleep(250);
    await t.sleep(1500); const m = await t.measure(60); const L = app.scenes._lots;
    return { ...m, lotes: L ? L.batches.size : 0, off: L ? L.off : null, motivo: L ? L.offReason : null };`, 300000)).r;
  const pass = !on.off && on.calls < off.calls;
  return { mapa: `${TYPE}/${SIZE}/seed${SEED}`, Q, desligado: off, ligado: on, reducaoCalls: off.calls ? +(100 * (1 - on.calls / off.calls)).toFixed(1) : null, pass };
};
