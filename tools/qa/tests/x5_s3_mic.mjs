// V8 (S3, 1.5a): liga/desliga o microfone e o "ouvir minha voz" várias vezes e confere: um único AudioContext (em
// 'running'), nós de captura sem vazamento, ganho do master inalterado e retorno da voz sempre desligado ao parar o mic.
// O microfone é um stream sintético (oscilador no MESMO contexto do jogo). O que o headless NÃO reproduz: o modo
// "comunicação" do Windows, o Bluetooth caindo para HFP e a microfonia física (alto-falante → microfone).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  await page.mouse.click(800, 450);
  await page.waitForTimeout(1500);
  out.setup = (await mainEval(page, `
    const app = window.vtt, A = app.audio;
    await A.unlock();
    // conta contextos novos e conexões vivas de nós de captura/saída de stream
    window.__ctxNew = 0;
    const AC = window.AudioContext;
    window.AudioContext = function (...a) { window.__ctxNew++; return new AC(...a); }; window.AudioContext.prototype = AC.prototype;
    const links = new Map();
    const oc = AudioNode.prototype.connect, od = AudioNode.prototype.disconnect;
    AudioNode.prototype.connect = function (d, ...r) { let s = links.get(this); if (!s) links.set(this, s = new Set()); s.add(d); return oc.call(this, d, ...r); };
    AudioNode.prototype.disconnect = function (...a) { if (!a.length) links.delete(this); else { const s = links.get(this); if (s) s.delete(a[0]); } return od.apply(this, a); };
    window.__live = () => { const n = {}; for (const [node, s] of links) { if (!s.size) continue; const t = node.constructor.name; if (/MediaStream|AudioWorklet/.test(t)) n[t] = (n[t] || 0) + 1; } return n; };
    window.__ctx0 = A.ctx;
    return { state: A.ctx.state, master: A.master.gain.value, lim: [A.limiter.threshold.value, A.limiter.ratio.value, A.limiter.release.value] };
  `)).r;
  const cycle = `
    const app = window.vtt, A = app.audio, rtc = app.rtc;
    const ctx = A.ctx;
    const o = ctx.createOscillator(); o.frequency.value = 330; const g = ctx.createGain(); g.gain.value = 0.3; o.connect(g);
    const d = ctx.createMediaStreamDestination(); g.connect(d); o.start();
    await rtc.setMic(true, null, { stream: d.stream }); app.attachLocalMic?.();
    const { toggleMonitor } = await import('/js/comms/voiceFxUI.js');
    const r = { micOn: rtc.micEnabled, hasLocal: !!rtc.localStream };
    r.monOn = toggleMonitor(app, true); r.monNodes = !!app.comms._monitor;
    await new Promise(r => setTimeout(r, 300));
    r.state1 = ctx.state;
    toggleMonitor(app, false); r.monOff = !app.comms._monitor;
    toggleMonitor(app, true);               // deixa ligado de propósito: stopMic tem que derrubar sozinho
    await rtc.stopMic();
    r.monAfterStop = !!app.comms._monitor;  // esperado: false
    r.micAfter = rtc.micEnabled;
    o.stop(); g.disconnect();
    r.state2 = ctx.state; r.master = A.master.gain.value; r.same = A.ctx === window.__ctx0; r.ctxNew = window.__ctxNew; r.live = window.__live();
    return r;`;
  out.cycles = [];
  for (let i = 0; i < 5; i++) {
    out.cycles.push((await mainEval(page, cycle, 20000)).r);
    await page.waitForTimeout(300);
  }
  // limitador: efeitos somados + música não podem fazer o compressor "bombear"
  out.limiter = (await mainEval(page, `
    const A = window.vtt.audio, L = A.limiter;
    const run = async names => { let min = 0; for (const n of names) A.playOneShot(n, { volume: 1 });
      for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 50)); min = Math.min(min, L.reduction); } await new Promise(r => setTimeout(r, 1200)); return +min.toFixed(2); };
    const real = ['footstep', 'door-open', 'dice', 'ping'], extreme = ['explosion', 'thunder', 'glass', 'bell'];
    const out = { realista: await run(real), extremo: await run(extreme) };
    // A/B: mesmo som extremo com o limitador antigo (-4 dB, 12:1, release 0,2)
    const keep = [L.threshold.value, L.knee.value, L.ratio.value, L.release.value];
    L.threshold.value = -4; L.knee.value = 4; L.ratio.value = 12; L.release.value = 0.2;
    out.extremoAntigo = await run(extreme);
    out.realistaAntigo = await run(real);
    [L.threshold.value, L.knee.value, L.ratio.value, L.release.value] = keep;
    out.state = A.ctx.state;
    return out;
  `, 30000)).r;
  const c = out.cycles;
  const lastLive = JSON.stringify(c[c.length - 1]?.live), firstLive = JSON.stringify(c[0]?.live);
  out.stable = lastLive === firstLive;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.setup?.state === 'running' && c.length === 5
    && c.every(x => x.micOn === true && x.monOn === true && x.monOff === true && x.monAfterStop === false && x.micAfter === false
      && x.state1 === 'running' && x.state2 === 'running' && x.same === true && x.ctxNew === 0 && x.master === out.setup.master)
    && out.stable && out.limiter?.realista > -1.5 && !out.errors.length;
  return out;
};
