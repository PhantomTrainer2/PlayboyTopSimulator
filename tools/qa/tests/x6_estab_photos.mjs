// X6 (P6/P7/P8) — fotos no navegador: biblioteca (frente, escadaria no lote da cidade e avulsa), fonte do shopping (luz própria,
// dia e noite) e igreja com o jardim lateral no lote da cidade. SEED=3 SIZE=medium. Saída: out/x6_estab/*.png (passe esta pasta como outDir).
import { boot, gen, setTime, cam, progs, sleep, ev } from './x5_ub_lib.mjs';
const run0 = i => (i.stairs[0].params.n - 1) * i.stairs[0].params.tread / 2; // metade do comprimento dos degraus
export default async ({ page, base, outDir }) => {
  const E = process.env, seed = Number(E.SEED || 3), size = E.SIZE || 'medium';
  await boot(page, base, E.Q || 'high');
  const out = { shots: [] };
  const shot = async name => { const f = `${outDir}/${name}.png`; await page.screenshot({ path: f }); out.shots.push(f); };
  // ---- biblioteca avulsa (frente)
  const lib = await gen(page, 'library', { size: 'medium', seed: 3, night: false, style: 'modern' });
  const st0 = await ev(page, `const G = await import('/js/engine/generators.js'); const m = G.generateMap('library', { size: 'medium', seed: 3, night: false, style: 'modern' }); const e = m.entities.find(q => q.primitive === 'pack:lib-grand-stairs'); return { pos: e.position, run: (e.params.n - 1) * e.params.tread };`);
  await setTime(page, 14);
  await cam(page, [st0.pos[0] - 7, 2.6, st0.pos[2] + 11], [st0.pos[0], 1.6, st0.pos[2] - 4], 2200); await shot('biblioteca-avulsa-frente');
  // ---- cidade: biblioteca, igreja, shopping
  const city = await gen(page, 'city', { size, seed, style: 'modern', night: false });
  out.city = { n: city.n, pending: city.pending };
  const info = await ev(page, `
    const G = await import('/js/engine/generators.js'); try { await import('/js/build/church.js'); } catch (e) { }
    const m = G.generateMap('city', ${JSON.stringify({ size, seed, style: 'modern', night: false })});
    const pick = (pred) => m.entities.filter(pred).map(e => ({ p: e.primitive, name: e.name, pos: e.position, rot: e.rotation, params: e.params, g: e.groupId }));
    const B = m.city.buildings;
    return { lib: B.find(b => b.kind === 'library'), church: B.find(b => b.kind === 'church'), mall: B.find(b => b.kind === 'mall'),
      stairs: pick(e => e.primitive === 'pack:lib-grand-stairs'), podium: pick(e => e.primitive === 'pack:lib-podium'), door: m.entities.filter(e => e.kind === 'door' && /entrada/i.test(e.name || '') && B.find(b => b.kind === 'library')?.groupId === e.groupId).map(e => ({ bottom: e.bottom, a: e.a, b: e.b })), fountainLib: pick(e => e.primitive === 'pack:lib-fountain'), tower: pick(e => e.primitive === 'pack:bell-tower'), portal: pick(e => e.primitive === 'pack:church-portal'),
      planters: pick(e => e.primitive === 'pack:planter-box' && /igreja/.test(e.groupId || '')), mallFountain: pick(e => e.primitive === 'pack:mall-fountain' && e.name === 'Fonte'), mallSkin: pick(e => e.primitive === 'pack:mall-glass-skin'), mallLight: pick(e => e.name === 'Luz da fonte') };`, 120000);
  const dirOf = th => [Math.sin(th), Math.cos(th)];
  // ---- física real (TokenPhysics.constrain + raycast do chão): subir a escada andando, entrar pela lateral e pela mureta
  if (info.stairs[0]) {
    out.walk = await ev(page, `
      const app = window.vtt, ph = app.physics, sc = app.scenes;
      const s = ${JSON.stringify(info.stairs[0])}, pod = ${JSON.stringify(info.podium[0])}, door = ${JSON.stringify(info.door[0] || null)};
      const th = s.rot[1], f = [Math.sin(th), Math.cos(th)], lat = [f[1], -f[0]], H = s.params.h, run = (s.params.n - 1) * s.params.tread, ground = s.pos[1] - H;
      const W = (a, b) => [s.pos[0] + f[0] * a + lat[0] * b, s.pos[2] + f[1] * a + lat[1] * b];
      const tok = { kind: 'token', id: 'x6probe', collider: { radius: 0.25, height: 1.7 } };
      const step = (from, to) => { const gy = sc.surfaceHeightAt(to[0], to[1], from[1] + 0.5); const r = ph.constrain(tok, from, [to[0], gy, to[1]]); return { pos: [r.pos[0], gy, r.pos[2]], blocked: r.blocked }; };
      // anda como um token arrastado: a cada passo o alvo fica a no máx. 0,25 m da posição REAL (alvo longe demais atrás de uma parede contorna a ponta dela: vale para qualquer parede)
      const walk = (a0, b0, a1, b1, extra = 10) => { let [x, z] = W(a0, b0), y = sc.surfaceHeightAt(x, z, ground + 1.2), blocked = 0, minY = y, maxY = y; const e = W(a1, b1), L = Math.hypot(e[0] - x, e[1] - z), n = Math.ceil(L / 0.25) + extra; for (let i = 1; i <= n; i++) { const dx = e[0] - x, dz = e[1] - z, d = Math.hypot(dx, dz) || 1, k = Math.min(0.25, d) / d, r = step([x, y, z], [x + dx * k, z + dz * k]); if (r.blocked) blocked++; [x, y, z] = r.pos; minY = Math.min(minY, y); maxY = Math.max(maxY, y); } return { x, y, z, blocked, minY, maxY, a: (x - s.pos[0]) * f[0] + (z - s.pos[2]) * f[1], b: (x - s.pos[0]) * lat[0] + (z - s.pos[2]) * lat[1] }; };
      const up = walk(run / 2 + 1.0, 0, -run / 2 - 1.6, 0, 6);                       // pé da escada → patamar, pela linha de centro
      const sideL = walk(-run / 2 - 1.5, pod.params.w / 2 + 1.5, -run / 2 - 1.5, 0);   // do chão, contra a lateral do pódio (lado +)
      const sideR = walk(-run / 2 - 1.5, -(pod.params.w / 2 + 1.5), -run / 2 - 1.5, 0);
      const cheek = walk(run / 2 + 0.1, s.params.w / 2 + 1.5, run / 2 + 0.1, 0);   // do chão, contra a mureta
      const door0 = door ? door.bottom : null;
      return { ground, door: door0, up, sideL, sideR, cheek, podW: pod.params.w, stairW: s.params.w, landing: s.pos[1] };`, 60000);
    const w = out.walk, up = w.up;
    out.walkOk = {
      sobe: Math.abs(up.y - (w.landing + 0.0)) < 0.05 && up.blocked === 0 && up.a < -run0(info) - 1.0,
      patamarNaPorta: w.door != null && Math.abs(up.y - w.door) < 0.06,
      lateralBarrada: [w.sideL, w.sideR].every(q => Math.abs(q.b) >= w.podW / 2 + 0.2 + 0.25 - 0.05 && q.minY > w.ground - 0.05 && q.blocked > 0),
      murettaBarrada: Math.abs(w.cheek.b) >= w.stairW / 2 + 0.28 + 0.05 - 0.05 && w.cheek.minY > w.ground - 0.05 && w.cheek.blocked > 0,
    };
  }
  // biblioteca na cidade
  if (info.stairs[0]) {
    const s = info.stairs[0], d = dirOf(s.rot[1]), lat = [d[1], -d[0]];
    const P = (a, b, y) => [s.pos[0] + d[0] * a + lat[0] * b, y, s.pos[2] + d[1] * a + lat[1] * b];
    await cam(page, P(9, 4, 2.4), P(-4, 0, 2.6), 2400); await shot('biblioteca-cidade-frente');
    const ft = info.fountainLib[0]; // fonte frontal, junto ao patamar (faixa lateral do lote)
    if (ft) { const toF = [ft.pos[0] - s.pos[0], ft.pos[2] - s.pos[2]], lf = (toF[0] * lat[0] + toF[1] * lat[1]) > 0 ? 1 : -1; await cam(page, [ft.pos[0] + d[0] * 5 - lat[0] * lf * 3, 2.2, ft.pos[2] + d[1] * 5 - lat[1] * lf * 3], [ft.pos[0], 1.0, ft.pos[2]], 2400); await shot('biblioteca-cidade-fonte-frontal'); }
  }
  // igreja com jardim (lote da cidade)
  if (info.tower[0] && info.planters[0]) {
    const t = info.portal[0], th = t.rot[1], d = dirOf(th), lat = [d[1], -d[0]];
    const ch = info.church, W = ch.rect.x1 - ch.rect.x0 - 7;
    const tl = (info.tower[0].pos[0] - ch.x) * lat[0] + (info.tower[0].pos[2] - ch.z) * lat[1]; // lado da torre (eixo lateral)
    const gs = tl > 0 ? -1 : 1; // jardim no lado oposto
    const Q = (a, b, y) => [ch.x + d[0] * a + lat[0] * b * gs, y, ch.z + d[1] * a + lat[1] * b * gs];
    // para a frente da igreja: a = distância ao longo da fachada para fora; b = para o lado do jardim
    await cam(page, Q(18, W / 2 + 4, 3.2), Q(3, W / 2 + 2.6, 0.5), 2600); await shot('igreja-cidade-jardim');
    await cam(page, Q(14, 0, 3.0), Q(0, 0, 3.4), 2400); await shot('igreja-cidade-frente');
  }
  // fonte do shopping (corredor interno): dia e noite
  if (info.mallFountain[0]) {
    const f = info.mallFountain[0], th = info.mallSkin[0]?.rot?.[1] || 0, d = dirOf(th); // eixo do corredor = +z local do prédio
    for (const [t, tag] of [[14, 'dia'], [22, 'noite']]) {
      await setTime(page, t);
      await cam(page, [f.pos[0] + d[0] * 5.2, 1.9, f.pos[2] + d[1] * 5.2], [f.pos[0], 0.9, f.pos[2]], 2600); await shot(`shopping-fonte-${tag}`);
    }
  }
  out.progs = await progs(page);
  out.pass = out.shots.length >= 6 && !!out.walkOk && Object.values(out.walkOk).every(Boolean);
  return out;
};
