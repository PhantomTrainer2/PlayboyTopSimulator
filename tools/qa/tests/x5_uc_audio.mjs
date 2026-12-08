// V8 (U-C, 16) — áudio da boate: mede corte do passa-baixas, ganho de oclusão e presença com o ouvinte dentro, na porta e a 10 m de fora.
// SIZE=medium|large|small. Esperado: dentro = cheio e nítido; fora = abafado (corte baixo, ganho bem menor); 10 m fora = ainda menor.
import { boot, gen, ev, sleep } from './x5_uc_lib.mjs';
export default async ({ page, base, outDir }) => {
  const E = process.env;
  await boot(page, base, 'high');
  const out = { sizes: {} };
  for (const size of (E.SIZES || 'small,medium,large').split(',')) {
    const r = await gen(page, 'nightclub', { size, seed: Number(E.SEED || 3), night: true, style: 'modern' }, { settle: 2000 });
    await page.mouse.click(640, 360).catch(() => {});
    const b = r.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const setup = await ev(page, `
      const app = window.vtt, { SHOW } = await import('/js/places/show.js');
      await app.audio.resume?.();
      app.audio.setEar = () => {};            // o "ouvido" é conduzido pelo teste (a trilha sonora o refaria a cada 0,1 s)
      SHOW.on = true;
      for (let i = 0; i < 30 && !app.places.music.state().playing; i++) await new Promise(r => setTimeout(r, 300));
      return { ctx: app.audio.ctx?.state, st: app.places.music.state(), show: SHOW.on };`, 60000);
    const pts = { dentro_centro: [cx, 1.6, cz], dentro_fundo: [cx, 1.6, b.z0 + 2], dentro_porta: [cx, 1.6, b.z1 - 1.2], porta_fora: [cx, 1.6, b.z1 + 1.5], fora_5m: [cx, 1.6, b.z1 + 5], fora_10m: [cx, 1.6, b.z1 + 10], fora_10m_lado: [b.x1 + 10, 1.6, cz] };
    const res = {};
    for (const [k, p] of Object.entries(pts)) {
      res[k] = await ev(page, `
        const app = window.vtt; app.audio._earPos = [${p.join(',')}];
        await new Promise(r => setTimeout(r, 2200));
        const s = app.places.music.state();
        return { cutoff: Math.round(s.cutoff), occGain: +s.occGain.toFixed(3), presence: +s.presence.toFixed(3), db: +(20 * Math.log10(Math.max(1e-4, s.occGain))).toFixed(1) };`, 30000);
    }
    out.sizes[size] = { box: b, setup, res };
  }
  const m = out.sizes.medium?.res;
  out.pass = !!m && m.dentro_centro.cutoff > 10000 && m.dentro_centro.occGain > 0.8 && m.porta_fora.cutoff < 4000 && m.fora_10m.occGain <= m.porta_fora.occGain && m.fora_10m.occGain < 0.5 * m.dentro_centro.occGain;
  return out;
};
