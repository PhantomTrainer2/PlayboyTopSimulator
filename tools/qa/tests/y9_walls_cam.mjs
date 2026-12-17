// V9 (1.1a) — câmera de 3ª pessoa nunca fica dentro da espessura de uma parede. Em N pontos (perto de paredes) × 16 giros compara
// três modos: hoje (wallFix desligado), sair (padrão da correção: atravessa, mas nunca fica dentro da espessura) e parar (opção: para na parede se sobrar ≥ 0,9 m).
// Conta as poses com a câmera dentro de uma parede ou do outro lado dela. Passa se "sair" e "parar" nunca ficam dentro. Rodar com PROTO=1 (ou depois de a correção entrar). Env: MAP=dungeon PRESET=alta
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { ev, openMap, serveProto } from './y9_walls_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const MAP = process.env.MAP || 'dungeon'; mkdirSync(path.resolve(outDir), { recursive: true });
  await serveProto(page);
  const open = await openMap(page, base, MAP, { preset: process.env.PRESET || 'alta', extra: /hospital|mall/.test(MAP) ? { style: 'modern' } : {} });
  const r = await ev(page, `
    const Y = window.__y, app = window.vtt, st = app.store, C = app.cameras, E = await import('/js/shared/entities.js'), G = await import('/js/shared/geometry.js');
    if (!C.wallFix) return { semCorrecao: true };
    const walls = Object.values(st.scene.entities).filter(e => e.kind === 'wall' && (e.bottom || 0) < 0.5 && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 2 && e.render !== false);
    const pts = []; for (let i = 0; i < walls.length && pts.length < 14; i += Math.max(1, Math.floor(walls.length / 14))) { const e = walls[i], dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz), o = (e.thickness ?? 0.2) / 2 + 0.6; pts.push([(e.a[0] + e.b[0]) / 2 - dz / l * o, (e.bottom || 0), (e.a[1] + e.b[1]) / 2 + dx / l * o]); }
    await st.createEntities([E.createEntity('token', { name: 'QA cam', position: pts[0], gravity: false })]); await window.__t.sleep(1500);
    const tk = Object.values(st.scene.entities).find(e => e.name === 'QA cam'), tv = app.scenes.view(tk.id); C.setMode('follow', { view: tv });
    const out = { pts: pts.length, parado: {}, girando: {} }, bad = [];
    const test = on => { const p = app.engine.camera.position, h = tv.displayPos; let inside = false, behind = false;
      for (const s of app.scenes.segments) { if (!(s.thickness > 0) || p.y < s.bottom || p.y > s.top) continue; const e = { a: s.a, b: s.b, bottom: s.bottom, height: s.top - s.bottom, thickness: s.thickness }; if (Y.inWall(e, p, 0)) inside = true; else if (h.y + 1.4 < s.top && G.segmentsIntersect(h.x, h.z, p.x, p.z, s.a[0], s.a[1], s.b[0], s.b[1])) behind = true; }
      return { inside, behind, d: Math.hypot(p.x - h.x, p.z - h.z) }; };
    const FIX = C.wallFix;
    for (const on of ['hoje', 'sair', 'parar']) {
      C.wallFix = on === 'hoje' ? null : FIX; C.wallStop = on === 'parar'; const A = { poses: 0, dentro: 0, atras: 0, dMin: 9 }, B = { quadros: 0, dentro: 0, atras: 0, passoMax: 0 };
      for (const [x, y, z] of pts) {
        await st.moveToken(tk.id, [x, y + 0.02, z], 0).catch(() => 0); tv.displayPos.set(x, y + 0.02, z); tv.targetPos?.set?.(x, y + 0.02, z);
        for (let a = 0; a < 16; a++) { C.followYaw = a / 16 * Math.PI * 2; C.followPitch = 0.22; C.followDist = 3.2; C.update(1); C.update(1); const t = test(on); A.poses++; if (t.inside) { A.dentro++; if (on === 'hoje' && bad.length < 3) bad.push([x, y, z, C.followYaw]); } if (t.behind) A.atras++; A.dMin = Math.min(A.dMin, t.d); }
        let px = null; for (let i = 0; i < 90; i++) { C.followYaw += 0.07; C.update(1 / 60); const t = test(on), p = app.engine.camera.position; B.quadros++; if (t.inside) B.dentro++; if (t.behind) B.atras++; if (px) B.passoMax = Math.max(B.passoMax, Math.hypot(p.x - px[0], p.z - px[1])); px = [p.x, p.z]; }
      }
      A.dMin = +A.dMin.toFixed(2); B.passoMax = +B.passoMax.toFixed(2); out.parado[on] = A; out.girando[on] = B;
    }
    const t0 = performance.now(); C.wallFix = FIX; for (let i = 0; i < 2000; i++) C.update(1 / 60); const t1 = performance.now(); C.wallFix = null; for (let i = 0; i < 2000; i++) C.update(1 / 60); out.usPorQuadro = +((t1 - t0) - (performance.now() - t1)).toFixed(2) / 2; C.wallFix = FIX; globalThis.__fix = FIX; out.bad = bad; globalThis.__tv = tv; globalThis.__tk = tk; return out;`, 300000);
  for (const [i, b] of (r.bad || []).entries()) for (const on of ['hoje', 'sair', 'parar']) {
    await ev(page, `const C = window.vtt.cameras, tv = globalThis.__tv; C.wallFix = '${on}' === 'hoje' ? null : globalThis.__fix; C.wallStop = '${on}' === 'parar'; await window.vtt.store.moveToken(globalThis.__tk.id, [${b[0]}, ${b[1]} + 0.02, ${b[2]}], 0).catch(() => 0); tv.displayPos.set(${b[0]}, ${b[1]} + 0.02, ${b[2]}); tv.targetPos?.set?.(${b[0]}, ${b[1]} + 0.02, ${b[2]}); C.followYaw = ${b[3]}; C.followPitch = 0.22; C.followDist = 3.2; C.update(1); C.update(1); await window.__t.sleep(900); return 1;`);
    await page.screenshot({ path: path.join(outDir, `cam_${MAP}_${i}_${on}.png`) });
  }
  const ok = ['sair', 'parar'].every(k => r.parado?.[k]?.dentro === 0 && r.girando?.[k]?.dentro === 0);
  return { pass: ok && !msgs.some(m => /pageerror/.test(m)), open: { n: open.n }, ...r };
};
