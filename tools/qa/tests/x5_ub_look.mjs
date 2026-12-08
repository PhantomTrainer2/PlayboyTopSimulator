// V8 (U-B) — fotos em 3ª pessoa de cada estabelecimento (fachada de dia e de noite, canto, teto). KINDS=hospital,school,... SEED=3 VIEWS=front,corner,roof
import { boot, gen, setTime, cam, views, progs, sleep } from './x5_ub_lib.mjs';
export default async ({ page, base, outDir }) => {
  const E = process.env;
  const kinds = (E.KINDS || 'hospital').split(',');
  const seed = Number(E.SEED || 3), vs = (E.VIEWS || 'front,corner,roof').split(','), times = (E.TIMES || 'day,night').split(',');
  await boot(page, base, E.Q || 'high');
  const out = { shots: [] };
  for (const kind of kinds) {
    const [type, extra] = kind.split(':');
    const opts = { size: E.SIZE || 'medium', seed, night: false, style: 'modern', ...(extra ? { culture: extra } : {}) };
    const r = await gen(page, type, opts);
    out[kind] = { n: r.n, pending: r.pending, rooftop: r.rooftop, fakeint: r.fakeint, box: r.box, genMs: r.genMs };
    const V = views(r.box);
    for (const t of times) {
      await setTime(page, t === 'night' ? 22 : 14);
      for (const v of vs) {
        await cam(page, V[v][0], V[v][1], 1600);
        const f = `${outDir}/${kind.replace(':', '_')}-${t}-${v}.png`;
        await page.screenshot({ path: f });
        out.shots.push(f);
      }
    }
    out[kind].progs = await progs(page);
  }
  out.pass = true;
  return out;
};
