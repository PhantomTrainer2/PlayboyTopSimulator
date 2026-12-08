// V8 (U-C) — desenhos/triângulos/GPU/programas por estabelecimento, de dia e à noite. Rode UMA vez com ORIG=1 (arquivos de antes) e outra sem (novo).
// Cada prédio é gerado sozinho (mapa limpo), câmera de fachada e interior; "novos em jogo" = programas criados ao girar a câmera depois do aquecimento.
import { boot, gen, cam, setTime, progs, views, TYPES } from './x5_uc_lib.mjs';
import { measureGpu } from './x5_v1_lib.mjs';
export default async ({ page, base }) => {
  const E = process.env;
  await boot(page, base, E.Q || 'high');
  const out = { orig: !!E.ORIG, types: {} };
  const kinds = E.KINDS ? E.KINDS.split(',') : TYPES.filter(k => !(E.ORIG && k === 'store24'));
  for (const kind of kinds) {
    const r = await gen(page, kind, { size: E.SIZE || 'medium', seed: Number(E.SEED || 3), night: false, style: 'modern' });
    const V = views(r.box), o = { n: r.n, lights: r.lights, pending: r.pending, genMs: r.genMs };
    await setTime(page, 14);
    for (const v of ['front', 'inside']) await cam(page, V[v][0], V[v][1], 2200);
    o.progsWarm = await progs(page);
    for (const v of ['front', 'inside']) { await cam(page, V[v][0], V[v][1], 2200); o['dia_' + v] = await measureGpu(page, 3000); }
    await setTime(page, 22);
    for (const v of ['front', 'inside']) { await cam(page, V[v][0], V[v][1], 2200); o['noite_' + v] = await measureGpu(page, 3000); }
    o.progsNight = await progs(page);
    const p0 = o.progsNight, b = r.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (const a of [0, 1.6, 3.2, 4.8]) await cam(page, [cx + Math.sin(a) * 18, 2.5, cz + Math.cos(a) * 18], [cx, 2, cz], 1400);
    for (const v of ['front', 'inside', 'inside2', 'top']) await cam(page, V[v][0], V[v][1], 1400);
    o.newProgsInPlay = (await progs(page)) - p0;
    out.types[kind] = o;
  }
  out.pass = true;
  return out;
};
