// W4 (cyber, item 2): torres 'cyber-tower' flutuam? Para cada torre: y da entidade, minY da malha e y do chão logo abaixo (raycast).
import { sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base }) => {
  const res = {};
  res.setup = await setup(page, base, 'cyberpunk', { size: 'medium', seed: 1 });
  await sleep(4000);
  res.probe = await ev(page, `
    const THREE = await import('three');
    const app = window.vtt, E = globalThis.__w4.entities.filter(e => e.primitive === 'pack:cyber-tower');
    const ground = []; app.engine.scene.traverse(o => { if (o.isMesh && o.userData.ground) ground.push(o); });
    const out = [];
    for (const e of E) {
      const v = app.scenes.view(e.id); let minY = null, maxY = null;
      const root = v && (v.root || v.object);
      if (root) { const b = new THREE.Box3().setFromObject(root); minY = +b.min.y.toFixed(2); maxY = +b.max.y.toFixed(1); }
      const rc = new THREE.Raycaster(new THREE.Vector3(e.position[0], 400, e.position[2]), new THREE.Vector3(0, -1, 0), 0, 800);
      const hit = rc.intersectObjects(ground, false)[0];
      out.push({ sky: e.name !== 'Arranha-céu', x: Math.round(e.position[0]), z: Math.round(e.position[2]), y: e.position[1], minY, maxY, groundY: hit ? +hit.point.y.toFixed(3) : null, nGround: ground.length, r: Math.round(Math.hypot(e.position[0], e.position[2])) });
    }
    return { n: out.length, sky: out.filter(o => o.sky), city: out.filter(o => !o.sky).slice(0, 4), groundInfo: ground.map(g => ({ name: g.name, y: g.position.y, sx: g.scale.x, vis: g.visible })) };`, 60000);
  res.pass = true; return res;
};
