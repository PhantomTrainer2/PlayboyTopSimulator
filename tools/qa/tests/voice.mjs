// Voz: (1) P2P bloqueado na jogadora "Bloqueada" (iceTransportPolicy relay sem TURN) → relé pelo servidor nos
// dois sentidos; (2) filtro "demônio" aplicado pelo mestre; (3) a jogadora "Normal" fala com o mestre por P2P.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
const OSC = (hz) => `
  const rtc = window.vtt.rtc; if (rtc.micEnabled) await rtc.stopMic();
  const c = new AudioContext(); await c.resume(); const o = c.createOscillator(); o.frequency.value = ${hz};
  const am = c.createGain(); am.gain.value = 0.5; o.connect(am);
  const d = c.createMediaStreamDestination(); am.connect(d); o.start(); window.__osc = c;
  await rtc.setMic(true, null, { stream: d.stream }); window.vtt.attachLocalMic?.(); return rtc.micEnabled;`;
const METER = name => `
  const app = window.vtt; let mx = 0, mxRelay = 0;
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 100));
    for (const [k, g] of app.rtc.graphs) { const u = app.store.state.users[g.userId]; if (u?.name !== ${JSON.stringify(name)}) continue; const m = g.meter('direct'); if (k.startsWith('relay:')) mxRelay = Math.max(mxRelay, m); else mx = Math.max(mx, m); } }
  return { p2p: +mx.toFixed(4), relay: +mxRelay.toFixed(4), conn: [...app.rtc.peers.values()].map(p => p.pc.connectionState), want: app.voiceRelay.debug().want.length };`;
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = {};
  const block = () => { const R = window.RTCPeerConnection; window.RTCPeerConnection = function (cfg) { return new R({ ...(cfg || {}), iceServers: [], iceTransportPolicy: 'relay' }); }; window.RTCPeerConnection.prototype = R.prototype; };
  const A = await joinAsPlayer(browser, base, roomId, 'Bloqueada', msgs, block);
  const B = await joinAsPlayer(browser, base, roomId, 'Normal', msgs);
  await page.mouse.click(800, 450); await A.page.mouse.click(600, 400); await B.page.mouse.click(600, 400);
  await mainEval(page, OSC(300)); await mainEval(A.page, OSC(440)); await mainEval(B.page, OSC(550));
  await page.waitForTimeout(9000);
  out.gmHearsBlocked = (await mainEval(page, METER('Bloqueada'))).r;
  out.gmHearsNormal = (await mainEval(page, METER('Normal'))).r;
  out.blockedHearsGM = (await mainEval(A.page, METER('Mestre QA'))).r;
  out.normalHearsGM = (await mainEval(B.page, METER('Mestre QA'))).r;
  await mainEval(page, `const app = window.vtt; const u = Object.values(app.store.state.users).find(u => u.name === 'Bloqueada'); await app.comms.state.setVoiceFx(u.id, { preset: 'demon' }); return 1;`);
  await A.page.waitForTimeout(1500);
  out.fxChain = (await mainEval(A.page, `const c = window.vtt.comms.changer; return c.nodes.map(n => n.constructor.name).join(',');`)).r;
  out.gmAfterFx = (await mainEval(page, METER('Bloqueada'))).r;
  await A.ctx.close(); await B.ctx.close();
  out.errors = msgs.filter(m => /pageerror|P error/i.test(m)).slice(0, 10);
  out.pass = out.gmHearsBlocked?.relay > 0.05 && out.blockedHearsGM?.relay > 0.05 && out.gmHearsNormal?.p2p > 0.01
    && out.normalHearsGM?.p2p > 0.01 && out.normalHearsGM?.relay === 0 && /AudioWorkletNode/.test(out.fxChain || '') && out.gmAfterFx?.relay > 0.05 && !out.errors.length;
  return out;
};
