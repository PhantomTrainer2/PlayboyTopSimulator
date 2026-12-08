// V8 (U-C) — fotos em 3ª pessoa de cada estabelecimento (fachada de dia e de noite, canto, interior, topo). KINDS=store24,cafe,... SEED=3 VIEWS=front,corner,inside TIMES=day,night
import { boot, gen, setTime, cam, views, progs, TYPES } from './x5_uc_lib.mjs';
export default async ({ page, base, outDir }) => {
  const E = process.env;
  const kinds = (E.KINDS ? E.KINDS.split(',') : TYPES);
  const seed = Number(E.SEED || 3), vs = (E.VIEWS || 'front,corner,inside').split(','), times = (E.TIMES || 'day,night').split(',');
  await boot(page, base, E.Q || 'high');
  const out = { shots: [] };
  for (const kind of kinds) {
    const r = await gen(page, kind, { size: E.SIZE || 'medium', seed, night: false, style: 'modern' });
    out[kind] = { n: r.n, pending: r.pending, lights: r.lights, box: r.box, genMs: r.genMs };
    const V = views(r.box);
    for (const t of times) {
      await setTime(page, t === 'night' ? 22 : 14);
      for (const v of vs) {
        await cam(page, V[v][0], V[v][1], 1600);
        const f = `${outDir}/${kind}-${t}-${v}.png`;
        await page.screenshot({ path: f });
        out.shots.push(f);
      }
    }
    out[kind].progs = await progs(page);
  }
  out.pass = true;
  return out;
};
