// V7-P4: conta os avisos "GL_INVALID_VALUE glGetProgramiv" numa cidade gerada, com o agrupamento LIGADO (LOT=1)
// ou DESLIGADO (LOT=0). Pass = zero avisos na janela (carregamento + movimento de câmera parada).
// Não usa a proteção como resposta: `off` aparece no resultado para mostrar se ela disparou.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const LOT = process.env.LOT !== '0', TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  const Q = process.env.Q || 'media';
  const t0 = msgs.length;
  const r = await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('${Q}');
    window.vtt.engine.settings.staticLots = ${LOT};
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    for (let i = 0; i < 40; i++) await t.sleep(250);
    const L = window.vtt.scenes._lots;
    return { lotes: L ? L.batches.size : -1, off: L ? L.off : null, motivo: L ? L.offReason : null, calls: (window.vtt.engine.renderer.renderer || window.vtt.engine.renderer).info.render.calls };`, 600000);
  await new Promise(res => setTimeout(res, 3000));
  const warn = msgs.slice(t0).filter(m => m.includes('glGetProgramiv')).length;
  const pass = warn === 0;
  return { ...r, lotLigado: LOT, avisosGlGetProgramiv: warn, pass };
};
