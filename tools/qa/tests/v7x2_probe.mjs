// V7-X2 sonda: importa os módulos novos na página e mostra o erro de carregamento (se houver).
import { joinAsGM } from '../lib.mjs';
import { ev } from './v5d_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await page.waitForTimeout(3000);
  const out = {};
  for (const m of ['/js/vehicles/engine.js', '/js/vehicles/engineView.js', '/js/mods/vehicles.js', '/js/vehicles/controls.js', '/js/vehicles/manager.js']) {
    out[m] = await ev(page, `try { await import(${JSON.stringify(m)}); return 'ok'; } catch (e) { return String(e && e.stack || e).slice(0, 400); }`, 60000);
  }
  out.vtt = await ev(page, `return { vtt: !!window.vtt, vehicles: !!(window.vtt && window.vtt.vehicles), keys: Object.keys(window.vtt || {}).slice(0, 60) };`, 30000);
  out.pass = true;
  return out;
};
