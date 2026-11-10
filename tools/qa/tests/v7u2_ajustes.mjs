// V7 (U-atmosfera2, bloco 3) — ajustes do mestre da atmosfera cyberpunk gravados na SALA (room.state.settings.cyberAtmos).
// Mestre grava 'cyberAtmos.rain' e 'cyberAtmos.holo' = false; uma chave desconhecida ('cyberAtmos.xyz') é descartada
// pelo servidor; uma jogadora que tenta gravar 'cyberAtmos.on' é recusada; o estado da jogadora recebe a sala (room.updated).
// pass = mestre gravou e a sala tem rain=false/holo=false, sem 'xyz'; jogadora recusada e sem 'on' = false na sala.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = {};
  const gm = await mainEval(page, `
    const app = window.vtt;
    let err = null;
    try { await app.socket.request('room.settings', { changes: { 'cyberAtmos.rain': false, 'cyberAtmos.holo': false, 'cyberAtmos.xyz': true } }, 30000); }
    catch (e) { err = String(e.message || e); }
    await new Promise(r => setTimeout(r, 800));
    return { err, room: app.store.state.settings?.cyberAtmos ?? null, hasXyz: 'xyz' in (app.store.state.settings?.cyberAtmos || {}) };`, 90000);
  out.gm = gm.r || { error: String(gm.e || '').slice(0, 300) };
  const pl = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  await pl.page.waitForTimeout(2500);
  out.player = (await mainEval(pl.page, `
    const app = window.vtt;
    let refused = null;
    try { await app.socket.request('room.settings', { changes: { 'cyberAtmos.on': false } }, 20000); } catch (e) { refused = String(e.message || e); }
    await new Promise(r => setTimeout(r, 600));
    return { refused, seenRoom: app.store.state.settings?.cyberAtmos ?? null };`, 90000)).r || null;
  // volta ao padrão (tudo ligado) para não deixar a sala cega
  await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.rain': true, 'cyberAtmos.holo': true } }, 30000); return 1;`, 60000);
  try { await pl.ctx.close(); } catch {}
  out.pass = !!out.gm.room && out.gm.room.rain === false && out.gm.room.holo === false && out.gm.hasXyz === false && !out.gm.err
    && !!out.player && !!out.player.refused && out.player.seenRoom?.on !== false;
  return out;
};
