// V7 (U-atmosfera2, bloco 3): a música de bar atenua com a distância? Render OFFLINE com o mesmo PannerNode do mod
// (equalpower, inverse, refDistance 3, rolloff 1.4, maxDistance 60) e o ouvinte na origem olhando -Z (como o motor
// põe o ouvinte em coordenadas do mundo). Compara RMS a 4 m, 10 m, 25 m e 50 m. pass = RMS cai a cada passo.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const mod = await import('/js/mods/cyberAtmos.js');
    const SR = 44100, DUR = 3;
    const rmsAt = async (d) => {
      const c = new OfflineAudioContext(2, SR * DUR, SR);
      const pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse';
      pan.refDistance = 3; pan.rolloffFactor = 1.4; pan.maxDistance = 60;
      pan.positionX.value = 0; pan.positionY.value = 1.5; pan.positionZ.value = -d;
      pan.connect(c.destination);
      mod.scheduleBar(c, pan, 0.05, 0, 1);
      const buf = await c.startRendering(); const x = buf.getChannelData(0); let s = 0;
      for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      return +Math.sqrt(s / x.length).toFixed(5);
    };
    const out = {}; for (const d of [4, 10, 25, 50]) out['d' + d] = await rmsAt(d);
    const v = Object.values(out);
    return { rms: out, pass: v[0] > v[1] && v[1] > v[2] && v[2] > v[3] && v[3] > 0 };`, 120000);
  return { ...(r.r || { error: String(r.e || '').slice(0, 300) }), pass: !!(r.r && r.r.pass) };
};
