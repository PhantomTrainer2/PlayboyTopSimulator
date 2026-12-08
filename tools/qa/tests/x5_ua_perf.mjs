// V8 (U-A) — cidade média: desenhos/triângulos/GPU/programas. Rode UMA vez com ORIG=1 (arquivos de antes) e uma sem (novo); compare.
// Câmera de rua (3ª pessoa) e aérea. Programas: contados depois do aquecimento; "novos em jogo" = programas criados ao girar a câmera depois do warm.
// A cidade é a mesma semente nos dois lados, mas o novo tem mais prédios (apartamentos) + urbanismo: o A/B mede o pacote inteiro.
import { boot, genCity, cam, sleep, progs, setTime } from './x5_ua_lib.mjs';
import { measureGpu } from './x5_v1_lib.mjs';
export default async ({ page, base }) => {
  await boot(page, base, process.env.Q || 'high');
  const seed = Number(process.env.SEED || 1);
  const g = await genCity(page, { size: process.env.SIZE || 'medium', seed }, { settle: 4000 });
  const b = g.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const out = { orig: !!process.env.ORIG, gen: { n: g.n, pending: g.pending, genMs: g.genMs, urban: g.city.urban && { crossings: g.city.urban.crossings, hydrants: g.city.urban.hydrants, benches: g.city.urban.benches, bins: g.city.urban.bins, lots: g.city.urban.lots.length, planters: g.city.urban.planters, lotCars: g.city.urban.lotCars } } };
  const views = { rua: [[cx, 2.4, cz + 30], [cx, 3, cz]], alto: [[cx + 40, 60, cz + 60], [cx, 0, cz]] };
  for (const [k, v] of Object.entries(views)) await cam(page, v[0], v[1], 2500);
  out.progsWarm = await progs(page);
  for (const [k, v] of Object.entries(views)) { await cam(page, v[0], v[1], 2500); out[k] = await measureGpu(page, 4000); }
  const p0 = await progs(page);
  for (const a of [0, 1.6, 3.2, 4.8]) await cam(page, [cx + Math.sin(a) * 40, 3, cz + Math.cos(a) * 40], [cx, 3, cz], 1500);
  out.newProgsInPlay = (await progs(page)) - p0;
  // noite: as luzes são um conjunto fixo (maxLights), então não deve nascer programa novo; compara o total depois de varrer a cidade à noite
  await setTime(page, 22);
  for (const [k, v] of Object.entries(views)) { await cam(page, v[0], v[1], 2500); out['noite_' + k] = await measureGpu(page, 3000); }
  const p1 = await progs(page);
  for (const a of [0, 1.6, 3.2, 4.8]) await cam(page, [cx + Math.sin(a) * 40, 3, cz + Math.cos(a) * 40], [cx, 3, cz], 1500);
  out.progsNight = p1; out.newProgsNightPlay = (await progs(page)) - p1;
  out.pass = true;
  return out;
};
