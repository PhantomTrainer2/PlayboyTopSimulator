// W5 (cyber, item 2): variedade dos carros voadores. Cena cyberpunk media (semente 4, trafego ativo).
//  - lista os voadores (id, modelo, cor) e as silhuetas distintas (hash da geometria: n.o de vertices + grupos + caixa);
//  - programas do renderizador (nao pode crescer), draw calls num ponto fixo e draw calls do grupo 'trafego-cyber';
//  - um print de cada voador (camera seguindo a malha).
// Variavel: TAG (antes|depois) -> nome do arquivo de saida dos prints.
import { writeFileSync, mkdirSync } from 'node:fs';
import { sleep, look } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base, outDir }) => {
  const TAG = process.env.TAG || 'antes';
  const res = { tag: TAG };
  res.setup = await setup(page, base, 'cyberpunk', { size: 'medium', seed: 4 });
  await ev(page, `const app = window.vtt, st = app.store; await app.socket.request('scene.activate', { id: st.viewSceneId }, 30000); return 1;`, 60000);
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.traffic_int': 1 } }); return 1;`, 60000);
  await sleep(30000);
  res.fly = await ev(page, `
    const app = window.vtt, THREE = await import('three');
    const rows = app.trafficCyber.rows.filter(([, q]) => q.fly);
    const grp = app.engine.scene.getObjectByName('trafego-cyber');
    const sig = g => { g.computeBoundingBox(); const b = g.boundingBox; return [g.attributes.position.count, g.groups.length, +(b.max.x - b.min.x).toFixed(2), +(b.max.y - b.min.y).toFixed(2), +(b.max.z - b.min.z).toFixed(2)].join('/'); };
    const meshes = grp ? grp.children : [];
    const sigs = [...new Set(meshes.map(m => sig(m.geometry)))];
    return { n: rows.length, rows: rows.map(([id, q]) => ({ id, kind: q.kind, color: q.color, y: q.y })), meshes: meshes.length, silhuetasDistintas: sigs.length, sigs,
      drawsGrupo: meshes.reduce((s, m) => s + (m.visible ? m.geometry.groups.length || 1 : 0), 0) };`, 60000);
  // vista fixa e alta sobre o centro: draw calls e programas
  const T = [0, 0, 0];
  await look(page, T, { yaw: 30, dist: 40, height: 30, aim: 0, wait: 2500 });
  res.meas = await ev(page, `const r = await window.__t.measure(90); const R = window.vtt.engine.renderer; return { calls: r.calls, programs: r.programs, progNames: [...new Set((R.info.programs || []).map(p => p.name + ':' + (p.cacheKey || '').length))].length, frame: r.frame, tris: r.tris };`, 120000);
  // prints
  const dir = `${outDir}/voadores-${TAG}`; mkdirSync(dir, { recursive: true });
  await ev(page, `
    const app = window.vtt, THREE = await import('three');
    window.__fol = null;
    if (!window.__folHook) { window.__folHook = true; app.frameHooks.push(() => {
      const f = window.__fol; if (!f || !f.mesh.parent) return;
      const p = f.mesh.position, a = f.mesh.rotation.y + f.az;
      app.engine.camera.position.set(p.x + Math.sin(a) * f.dist, p.y + f.h, p.z + Math.cos(a) * f.dist);
      app.cameras.controls.target.set(p.x, p.y, p.z); app.cameras.controls.update();
    }); }
    app.cameras.setMode('orbit'); app.cameras.flight = null; return 1;`, 30000);
  res.shots = [];
  for (let i = 0; i < 6; i++) {
    const info = await ev(page, `
      const app = window.vtt, fl = app.trafficCyber.rows.filter(([, q]) => q.fly); const pk = fl[${i}] || fl[0]; if (!pk) return null;
      const id = pk[0], q = pk[1];
      const grp = app.engine.scene.getObjectByName('trafego-cyber');
      let best = null, bd = 1e9; for (const m of grp.children) { const d = Math.hypot(m.position.x - q.x, m.position.y - q.y, m.position.z - q.z); if (d < bd) { bd = d; best = m; } }
      if (!best || bd > 6) return { miss: bd };
      window.__fol = { mesh: best, dist: 8.5, h: 2.6, az: 0.9 + (id % 3) * 0.7 };
      return { id, kind: q.kind, color: q.color, groups: best.geometry.groups.length, verts: best.geometry.attributes.position.count };`, 30000);
    if (!info || info.miss) { res.shots.push(info); continue; }
    await sleep(1200);
    const r = await ev(page, `
      const app = window.vtt, cv = app.engine.renderer.domElement;
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 2) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
      return c.toDataURL('image/png');`, 60000);
    writeFileSync(`${dir}/voador_${i}.png`, Buffer.from(r.split(',')[1], 'base64'));
    res.shots.push(info);
  }
  await ev(page, `window.__fol = null; return 1;`);
  // vitrine: as 4 silhuetas lado a lado (gancho de teste app.trafficCyber.makeFlier; so existe depois da mudanca)
  const has = await ev(page, `return typeof window.vtt.trafficCyber.makeFlier === 'function';`);
  res.showcase = has;
  if (has) {
    // 1) programas antes/depois de pôr as 4 silhuetas NA FRENTE da câmera atual (sem mover a câmera: mover traz objetos
    //    novos para o quadro e compila programas que nada têm a ver com os voadores)
    res.progAntesVitrine = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
    await ev(page, `
      const app = window.vtt, THREE = await import('three');
      window.__fol = null;
      const g = new THREE.Group(); g.name = 'vitrine-voadores';
      const cam = app.engine.camera, fw = new THREE.Vector3(); cam.getWorldDirection(fw);
      const rt = new THREE.Vector3().crossVectors(fw, new THREE.Vector3(0, 1, 0)).normalize();
      for (let i = 0; i < 4; i++) { const m = app.trafficCyber.makeFlier(i, i * 3); m.position.copy(cam.position).addScaledVector(fw, 14).addScaledVector(rt, (i - 1.5) * 6); m.rotation.y = 0.5; g.add(m); }
      app.engine.scene.add(g); return 1;`, 30000);
    await sleep(2500);
    res.progDepoisVitrine = await ev(page, `
      const R = window.vtt.engine.renderer, g = R.info.programs.length, grp = window.vtt.engine.scene.getObjectByName('vitrine-voadores');
      const ids = new Set(); for (const m of grp.children) for (const mat of m.material) { const p = R.properties.get(mat).currentProgram; if (p) ids.add(mat.emissive.getHex() ? 'L' + p.id : 'M' + p.id); }
      window.__vitProg = [...ids]; return g;`);
    res.vitrineProgramas = await ev(page, `return window.__vitProg;`);
    // 2) print: câmera de frente para as 4 silhuetas
    await ev(page, `
      const app = window.vtt, grp = app.engine.scene.getObjectByName('vitrine-voadores');
      const c = grp.children; const mid = c[1].position.clone().add(c[2].position).multiplyScalar(0.5);
      app.cameras.setMode('orbit'); app.cameras.flight = null;
      app.engine.camera.position.set(mid.x, mid.y + 4, mid.z + 22); app.cameras.controls.target.copy(mid); app.cameras.controls.update();
      return 1;`, 30000);
    await sleep(1500);
    const r = await ev(page, `
      const app = window.vtt, cv = app.engine.renderer.domElement;
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 2) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
      return c.toDataURL('image/png');`, 60000);
    writeFileSync(`${dir}/vitrine.png`, Buffer.from(r.split(',')[1], 'base64'));
    res.vitrineDraws = await ev(page, `const g = window.vtt.engine.scene.getObjectByName('vitrine-voadores'); const o = g.children.map(m => [m.geometry.groups.length, m.geometry.attributes.position.count]); window.vtt.engine.scene.remove(g); return o;`);
  }
  res.pass = res.fly.n > 0 && (!has || res.progAntesVitrine === res.progDepoisVitrine);
  return res;
};
