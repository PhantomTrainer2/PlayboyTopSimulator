// V8 (U-A) — fotos em 3ª pessoa da cidade moderna: cruzamento (faixa + semáforo), placa de esquina, pátio comercial (vagas, carros, canteiro),
// mobiliário (hidrante/lixeira/banco/ponto de ônibus), skyline. De dia e de noite. SEED=1 LAYOUT=grid SIZE=medium VIEWS=cross,sign,lot,planter,furn,sky
import { boot, genCity, setTime, cam, progs, ev } from './x5_ua_lib.mjs';
export default async ({ page, base, outDir }) => {
  const E = process.env;
  const seed = Number(E.SEED || 1), vs = (E.VIEWS || 'cross,sign,lot,planter,furn,sky,tall').split(','), times = (E.TIMES || 'day,night').split(',');
  await boot(page, base, E.Q || 'high');
  const r = await genCity(page, { size: E.SIZE || 'medium', seed, ...(E.LAYOUT ? { layout: E.LAYOUT } : {}) });
  const out = { gen: { n: r.n, pending: r.pending, genMs: r.genMs, urban: r.city.urban }, shots: [] };
  // pontos de interesse a partir das entidades da cena
  const poi = await ev(page, `
    const L = Object.values(window.vtt.store.scene.entities);
    const first = f => L.find(f);
    const cwL = L.filter(e => e.primitive === 'pack:crosswalk').flatMap(e => (e.params.list || []).map(q => [e.position[0] + q[0], e.position[2] + q[1]]));
    const score = e => cwL.filter(q => Math.hypot(q[0] - e.position[0], q[1] - e.position[2]) < 12).length * 10 + (e.params.sig?.length || 0);
    const corner = L.filter(e => e.primitive === 'pack:street-corner' && e.params?.sign && e.params.sig?.length).sort((a, b) => score(b) - score(a))[0];
    const lot = first(e => e.name && /^Estacionamento/.test(e.name) && e.primitive === 'floor');
    const lotCars = lot ? L.filter(e => String(e.primitive).startsWith('veh:') && Math.abs(e.position[0] - lot.position[0]) < lot.params.w / 2 && Math.abs(e.position[2] - lot.position[2]) < lot.params.d / 2) : [];
    const planter = first(e => e.primitive === 'pack:planter-rim');
    const hyd = first(e => e.primitive === 'pack:fire-hydrant'), bus = first(e => e.primitive === 'pack:bus-stop'), bin = first(e => e.primitive === 'pack:trash-can' && e.position[1] < 0.5 && e.interact);
    return { corner: corner && { p: corner.position, sign: corner.params.sign, sig: corner.params.sig }, lot: lot && { p: lot.position, w: lot.params.w, d: lot.params.d, cars: lotCars.length }, planter: planter && planter.position, hyd: hyd?.position, bus: bus?.position, bin: bin?.position };`);
  if (E.LOT) poi.lot = { p: E.LOT.split(',').map(Number), w: 14, d: 11.5, cars: 0 }; // ORIG=1 não tem 'Estacionamento': LOT=x,y,z reaproveita o ponto do pátio da rodada nova
  out.poi = poi;
  const b = r.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const V = {};
  if (poi.corner) {
    const [x, , z] = poi.corner.p, [sx, sz] = [poi.corner.sign.x, poi.corner.sign.z];
    V.cross = [[x - 11, 2.3, z + 12], [x, 2.2, z]];
    V.cross2 = [[x + 14, 3.0, z + 6], [x, 2.2, z]];
    V.sign = [[x + sx, 2.35, z + sz + 3.4], [x + sx, 2.3, z + sz]];
    V.sign2 = [[x + sx + 3.4, 2.35, z + sz], [x + sx, 2.3, z + sz]];
  }
  if (poi.lot) V.lot = [[poi.lot.p[0] + 4, 13, poi.lot.p[2] + 17], [poi.lot.p[0], 0.5, poi.lot.p[2]]], V.lot2 = [[poi.lot.p[0] - 9, 2.4, poi.lot.p[2] + 10], [poi.lot.p[0], 0.8, poi.lot.p[2]]];
  if (poi.planter) V.planter = [[poi.planter[0] + 2, 3.2, poi.planter[2] + 8], [poi.planter[0], 0.6, poi.planter[2]]];
  const near = p => p && [[p[0] + 3, 2.0, p[2] + 4], [p[0], 0.8, p[2]]];
  if (poi.hyd) V.hydrant = near(poi.hyd);
  if (poi.bus) V.bus = [[poi.bus[0] + 6, 2.2, poi.bus[2] + 7], [poi.bus[0], 1.2, poi.bus[2]]];
  if (poi.bin) V.bin = near(poi.bin);
  const tall = (r.city.buildings || []).filter(q => q.rect).sort((a, b) => (b.floors || 0) - (a.floors || 0))[0];
  out.tall = tall && { kind: tall.kind, floors: tall.floors };
  if (tall) { const tx = (tall.rect.x0 + tall.rect.x1) / 2, tz = (tall.rect.z0 + tall.rect.z1) / 2; V.tall = [[tx + 45, 14 + (tall.floors || 2), tz + 55], [tx, 3 + (tall.floors || 2) * 1.5, tz]]; V.tall2 = [[tx - 38, 5, tz + 30], [tx, 3 + (tall.floors || 2) * 1.5, tz]]; }
  V.sky = [[cx + 70, 30, cz + 90], [cx, 6, cz]];
  V.aerial = [[cx + 0.1, 150, cz + 0.1], [cx, 0, cz]];
  for (const t of times) {
    await setTime(page, t === 'night' ? 22 : 14);
    for (const v of Object.keys(V)) {
      if (vs[0] !== 'all' && !vs.some(w => v.startsWith(w))) continue;
      await cam(page, V[v][0], V[v][1], 1800);
      const f = `${outDir}/${seed}-${t}-${v}.png`;
      await page.screenshot({ path: f });
      out.shots.push(f);
    }
  }
  out.progs = await progs(page);
  out.pass = true;
  return out;
};
