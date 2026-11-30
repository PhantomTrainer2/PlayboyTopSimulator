// W4 (Japão): diagnóstico das fileiras de pachinko e do balcão de lámen (F.place falhando). Só leitura; sem mapa.
import { joinAsGM, mainEval } from '../lib.mjs';
import { ev } from './v5l_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await ev(page, `
    const G = await import('/js/engine/generators.js'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js');
    const out = [];
    const orig = G.Furnisher.prototype.place;
    G.Furnisher.prototype.place = function (id, x, z, rot = 0, o = {}) {
      const res = orig.call(this, id, x, z, rot, o);
      if (id === 'pachinko-row' || id === 'bar-counter') {
        const box = G.itemBox(id, x, z, rot, o.pad ?? 0);
        const hits = res ? [] : this.placed.filter(p => G.overlap(box, p, 0.02)).map(p => p.x0.toFixed(1) + ',' + p.x1.toFixed(1) + ',' + p.z0.toFixed(1) + ',' + p.z1.toFixed(1));
        const i = this.inner;
        out.push({ id, ok: !!res, x: +x.toFixed(2), z: +z.toFixed(2), rot: +rot.toFixed(2), inner: [i.x0, i.x1, i.z0, i.z1].map(v => +v.toFixed(2)), inside: !(box.x0 < i.x0 - 0.01 || box.x1 > i.x1 + 0.01 || box.z0 < i.z0 - 0.01 || box.z1 > i.z1 + 0.01), hits });
      }
      return res;
    };
    const res = {};
    for (const [k, seeds] of [['jp-pachinko', [1, 2, 3, 4, 5, 6, 7, 8]], ['jp-ramen', [1, 2, 3, 4, 5, 6, 7, 8]]]) {
      for (const s of seeds) {
        out.length = 0;
        const b = G.EXTRA_BUILDINGS[k]({ style: 'modern', seed: s, size: 'medium', origin: [0, 0], rotation: 0, baseY: 0, furnish: true, lights: true, night: true, theme: 'tokyo' });
        const nm = {}; for (const e of (b.entities || [])) if (e.kind === 'token') nm[e.name] = (nm[e.name] || 0) + 1;
        res[k + s] = JSON.parse(JSON.stringify(out)); res['dup_' + k + s] = { tokens: Object.values(nm).reduce((a, c) => a + c, 0), dups: Object.entries(nm).filter(([, c]) => c > 1) };
      }
    }
    return res;`, 120000);
  return r;
};
