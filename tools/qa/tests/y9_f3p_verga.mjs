// V9 (F3P-2) — a câmera de 3ª pessoa não entra na VERGA (parede acima do vão) nem no PEITORIL (abaixo da janela). Vila média, semente 1.
// Em até 24 vãos: personagem a 1,3 m da parede, dos dois lados, 24 giros × 3 inclinações. Compara, na MESMA cena, a grade antiga (só segments())
// com a do jogo. Reprova se a do jogo deixa a câmera dentro de verga/peitoril, ou se a antiga não deixa (o teste não estaria provando nada).
import { ev, openMap } from './y9_walls_lib.mjs';
export default async ({ page, base, msgs }) => {
  const open = await openMap(page, base, process.env.MAP || 'village', { size: 'medium', seed: 1, preset: 'alta' });
  const r = await ev(page, `
    const app = window.vtt, st = app.store, C = app.cameras, E = await import('/js/shared/entities.js'), { SegGrid } = await import('/js/shared/segGrid.js');
    const ex = []; for (const v of app.scenes.views.values()) if (v.camSegments && v.e?.render !== false) ex.push(...v.camSegments());
    const step = Math.max(1, Math.floor(ex.length / 24)), pick = ex.filter((s, i) => i % step === 0).slice(0, 24);
    await st.createEntities([E.createEntity('token', { name: 'QA verga', position: [0, 0, 0], gravity: false })]); await window.__t.sleep(1500);
    const tk = Object.values(st.scene.entities).find(e => e.name === 'QA verga'), tv = app.scenes.view(tk.id); C.setMode('follow', { view: tv });
    const NEW = C.wallFix, og = new SegGrid(app.scenes.segments, { cell: 4, filter: s => s.thickness > 0 && st.entity(s.id)?.render !== false });
    const OLD = (ox, oy, oz, dx, dy, dz, len, stop) => og.camFix(ox, oy, oz, dx, dy, dz, len, 0.15, 0.9, stop);
    // dentro da peça com 8 cm de folga: o plano de corte próximo (0,1 m) já fatia a parede
    const inside = p => ex.some(s => { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz), rx = p.x - s.a[0], rz = p.z - s.a[1], u = (rx * dx + rz * dz) / l, w = Math.abs(rz * dx - rx * dz) / l; return u > 0 && u < l && w < s.thickness / 2 + 0.08 && p.y > s.bottom && p.y < s.top; });
    const out = { pecas: ex.length, vaos: pick.length, antiga: { poses: 0, dentro: 0 }, jogo: { poses: 0, dentro: 0, ex: [] } };
    for (const s of pick) for (const side of [1, -1]) {
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz), o = (s.thickness / 2 + 1.3) * side, w = st.entity(s.id);
      const x = (s.a[0] + s.b[0]) / 2 - dz / l * o, z = (s.a[1] + s.b[1]) / 2 + dx / l * o, y = (w.bottom || 0);
      tv.displayPos.set(x, y, z); tv.targetPos?.set?.(x, y, z);
      for (const [k, f] of [['antiga', OLD], ['jogo', NEW]]) { C.wallFix = f; C.wallStop = false;
        for (const pit of [0.05, 0.22, 0.45]) for (let a = 0; a < 24; a++) { C.followYaw = a / 24 * Math.PI * 2; C.followPitch = pit; C.followDist = 3.2; C.update(1); C.update(1); const p = app.engine.camera.position; out[k].poses++; if (inside(p)) { out[k].dentro++; if (k === 'jogo' && out.jogo.ex.length < 6) out.jogo.ex.push({ w: w.name, cam: p.toArray().map(n => +n.toFixed(3)), peca: [s.bottom, s.top] }); } } }
    }
    C.wallFix = NEW; return out;`, 300000);
  const errors = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  return { pass: r.vaos >= 12 && r.antiga?.dentro > 0 && r.jogo?.dentro === 0 && !errors.length, n: open.n, ...r, errors };
};
