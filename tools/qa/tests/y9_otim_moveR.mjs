// V9 (otimização) — recorte por oclusão REAL (app.occlusion) com a câmera EM MOVIMENTO, na ordem normal do jogo (sem settle): da rua para
// dentro pela porta do maior prédio, contornando a quina e girando a órbita. A cada 2 quadros, logo depois do desenho, as malhas recortadas
// NAQUELE quadro são comparadas com o buffer de identificação da mesma câmera (window.__fc, y9_otim_fc.mjs). Bloqueante: 0 violações.
// Env: MAPS=city,mall,village PRESET=alta ; GPU=1
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, setPreset, O_HELPERS } from './y9_otim_lib.mjs';
import { FC } from './y9_otim_fc.mjs';
const MAPS = (process.env.MAPS || 'city,mall,village').split(','), PRESET = process.env.PRESET || 'alta';
const RUN = `
  const Y = window.__y, app = window.vtt, E = app.engine, cam = E.camera, st = app.store, fc = window.__fc;
  const big = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ))[0], f = big.f;
  const cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2, hw = (f.maxX - f.minX) / 2, hd = (f.maxZ - f.minZ) / 2, y0 = (f.bottom ?? 0) + 1.7;
  // porta de fachada do prédio: a mais longe do centro
  const doors = Object.values(st.scene.entities).filter(e => e.kind === 'door' && e.a && e.b && e.a[0] > f.minX - 1 && e.a[0] < f.maxX + 1 && e.a[1] > f.minZ - 1 && e.a[1] < f.maxZ + 1 && Math.abs((e.bottom || 0) - (f.bottom ?? 0)) < 0.5);
  const dm = doors.map(e => { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; return [Math.max(Math.abs(mx - cx) / hw, Math.abs(mz - cz) / hd), e, mx, mz]; }).sort((a, b) => b[0] - a[0])[0];
  if (dm) st.updateEntity(dm[1].id, { state: 'open' }).catch(() => {});
  const raf = () => new Promise(r => requestAnimationFrame(r)), lerp = (a, b, t) => a + (b - a) * t;
  app.occlusion.resetStats(); fc.start([], 2);
  let res;
  try {
    // 1) rua -> porta -> dentro (8 m fora até 5 m dentro), olhando para dentro
    if (dm) { const [, e, mx, mz] = dm, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1; let nx = -dz / l, nz = dx / l; if ((mx + nx - cx) ** 2 + (mz + nz - cz) ** 2 > (mx - cx) ** 2 + (mz - cz) ** 2) { nx = -nx; nz = -nz; }
      const yaw = Math.atan2(-nx, -nz); for (let i = 0; i <= 130; i++) { const t = i / 130, d = lerp(-8, 5, t); Y.free(mx + nx * d, y0, mz + nz * d, yaw + Math.sin(i * 0.08) * 0.5, -0.05); await raf(); } }
    // 2) contornando a quina a 3 m da fachada, olhando para o prédio
    for (let i = 0; i <= 160; i++) { const a = -0.6 + 1.2 * i / 160 + Math.PI / 4, x = cx + Math.cos(a) * (hw + 3) * 1.0, z = cz + Math.sin(a) * (hd + 3); const gx = Math.max(f.minX - 3, Math.min(f.maxX + 3, x)), gz = Math.max(f.minZ - 3, Math.min(f.maxZ + 3, z)); Y.free(gx, Y.groundY(gx, gz) + 1.7, gz, Math.atan2(-(cx - gx), -(cz - gz)) + Math.sin(i * 0.1) * 0.6, -0.05); await raf(); }
    // 3) órbita girando (perto e alto)
    for (let i = 0; i <= 180; i++) { Y.orbit(cx, 1.5, cz, Math.hypot(hw, hd) + 9 - 6 * Math.sin(i * 0.035), 0.3 + 0.25 * Math.sin(i * 0.05), i / 180 * Math.PI * 2); await raf(); }
  } finally { res = fc.stop(); }
  if (dm) st.updateEntity(dm[1].id, { state: dm[1].state || 'closed' }).catch(() => {});
  const s = app.occlusion.stats;
  res.porta = !!dm; res.off = app.occlusion.off; res.occ = { quadros: s.quadros, reaproveitados: s.reaproveitados, recortadasPorQuadro: +(s.recortadas / Math.max(1, s.quadros)).toFixed(1) };
  return res;`;
export default async ({ page, base, outDir, msgs }) => {
  const res = {}, file = path.join(path.resolve(outDir), 'occ_moveR.json'); mkdirSync(path.dirname(file), { recursive: true });
  let first = true;
  for (const map of MAPS) {
    try {
      res[map] = { open: await openMap(page, base, map, { preset: PRESET, join: first, extra: /hospital|mall/.test(map) ? { style: 'modern' } : {} }) }; first = false;
      await ev(page, O_HELPERS + ' return 1;');
      await ev(page, FC + ' return 1;');
      await setPreset(page, PRESET);
      res[map].move = await ev(page, RUN, 900000);
    } catch (e) { res[map] = { ...(res[map] || {}), error: String(e.stack || e).slice(0, 800) }; }
    writeFileSync(file, JSON.stringify(res, null, 1));
  }
  const viol = Object.values(res).reduce((a, r) => a + (r.move?.violacoes || 0), 0), conf = Object.values(res).reduce((a, r) => a + (r.move?.conferidos || 0), 0);
  return { pass: !Object.values(res).some(r => r.error || r.move?.off) && viol === 0 && conf > 0 && !msgs.some(m => /pageerror|GL_INVALID|\[error\]/.test(m) && !/glGetProgramiv: Program object expected/.test(m)), violacoes: viol, conferidos: conf, res: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.move || v.error])), msgs: msgs.filter(m => /pageerror|GL_INVALID/.test(m)).slice(0, 6) };
};
