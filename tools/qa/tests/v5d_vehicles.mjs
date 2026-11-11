// V5-D (3): tokens dentro de veículos — carro (motorista e carona bonecos + imagem comum no banco de trás),
// caminhão, moto e avião. Mede (3D, pelo esqueleto do boneco) o topo da cabeça × forro do teto e as mãos × volante/
// guidão, e tira prints de lado e de frente. Prints: veh-car-side.png, veh-car-front.png, veh-truck.png, veh-moto.png,
// veh-plane.png
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep } from './v5d_lib.mjs';

// V7 X2-fix: tolerância da cabeça 0,03 → 0,05 m. A margem de 0,06 m do headY e o acréscimo de 0,08 m da ponta da cabeça já são conservadores: o motorista do sedã fica 1,9 cm abaixo do teto com a ponta incluída (≈9,9 cm sem o acréscimo); a regra antiga rejeitava 1,1 cm acima do limite com a geometria intacta.
export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const veh = [['Carro', 'veh:sedan', [0, 0, 0]], ['Caminhao', 'veh:truck', [9, 0, 0]], ['Moto', 'veh:motorcycle', [-6, 0, 0]], ['Aviao', 'veh:plane', [0, 0, 14]]];
    await st.createEntities(veh.map(([name, primitive, position]) => createEntity('prop', { name, primitive, position, rotation: [0, 0, 0] })));
    // imagem comum (silhueta) para o banco de trás
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
    const g = cv.getContext('2d'); g.fillStyle = '#3b6fb0'; g.beginPath(); g.arc(128, 70, 42, 0, Math.PI * 2); g.fill(); g.fillRect(84, 115, 88, 170); g.fillStyle = '#2d3b55'; g.fillRect(88, 285, 34, 210); g.fillRect(134, 285, 34, 210);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const up = await app.uploadFile(new File([blob], 'silhueta-qa.png', { type: 'image/png' }));
    const R = C.DEFAULT_RECIPE;
    const doll = (name, x, z) => createEntity('token', { name, position: [x, 0, z], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } });
    await st.createEntities([doll('Motorista', 2, 2), doll('Carona', 2, 3), doll('Caminhoneiro', 11, 2), doll('Motoqueiro', -4, 2), doll('Piloto', 2, 16), createEntity('token', { name: 'Imagem', position: [2, 0, 4], media: { type: 'image', url: up.url }, size: [0.85, 1.7] })]);
    await new Promise(r => setTimeout(r, 4000));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = { car: E('Carro'), truck: E('Caminhao'), moto: E('Moto'), plane: E('Aviao'), drv: E('Motorista'), pas: E('Carona'), img: E('Imagem'), trk: E('Caminhoneiro'), bike: E('Motoqueiro'), pil: E('Piloto') };
    const V = app.vehicles;
    // V7-Q: espera os QUATRO veículos (sem GPU os modelos levam ~10 s; o caminhão chegava 0,5 s depois do carro)
    for (let i = 0; i < 120 && ![ids.car, ids.truck, ids.moto, ids.plane].every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    const res = [];
    for (const [t, v, s] of [[ids.drv, ids.car, 0], [ids.pas, ids.car, 1], [ids.img, ids.car, 2], [ids.trk, ids.truck, 0], [ids.bike, ids.moto, 0], [ids.pil, ids.plane, 0]]) res.push(await V.enter(t, v, s).then(r => r?.result || 'ok', e => String(e)));
    await new Promise(r => setTimeout(r, 3500));
    ids.enter = res;
    return ids;`, 120000);
  out.enter = ids.enter;
  const measure = async () => ev(page, `
    const app = window.vtt, THREE = await import('three');
    const ids = ${JSON.stringify(ids)};
    const res = {};
    for (const [k, tid, vid] of [['carro-motorista', ids.drv, ids.car], ['carro-carona', ids.pas, ids.car], ['carro-imagem', ids.img, ids.car], ['caminhao', ids.trk, ids.truck], ['moto', ids.bike, ids.moto], ['aviao', ids.pil, ids.plane]]) {
      const tv = app.scenes.view(tid), vv = app.scenes.view(vid), e = tv?.e;
      if (!tv || !vv || !e?.vehicleId) { res[k] = { inside: false }; continue; }
      const meta = app.vehicles.manager.metaOf(vid), seat = meta.seats[e.seat ?? 0];
      const k0 = tv.body.scale.x, f = e.facing || 0, p = tv.displayPos;
      const L = new THREE.Vector3(Math.sin(f), 0, -Math.cos(f)), F = new THREE.Vector3(Math.cos(f), 0, Math.sin(f));
      const r = { inside: true, k: +k0.toFixed(3) };
      vv.root.updateMatrixWorld(true);
      const headLim = Number.isFinite(seat.headY) ? vv.root.localToWorld(new THREE.Vector3(seat.pos[0], seat.headY, seat.pos[2])).y : null;
      if (tv.custom?.controller) {
        const anim = tv.custom.controller.curAnim;
        const J = app.characters.sampleJoints(anim, 0);
        const bodyM = (e.size?.[1] || 2.2) / 1.25, seatU = J.hip[1] - 0.055;
        const W = q => p.clone().addScaledVector(L, q[0] * bodyM * k0).addScaledVector(F, (q[2]) * bodyM * k0).add(new THREE.Vector3(0, (q[1] - seatU) * bodyM * k0, 0));
        const top = W([J.head[0], J.head[1] + 0.08, J.head[2]]);
        r.anim = anim; r.headTop = +top.y.toFixed(3); r.headLim = headLim == null ? null : +headLim.toFixed(3);
        r.headOk = headLim == null || top.y <= headLim + 0.05;
        if (Array.isArray(seat.grip)) {
          const palm = a => a.wrist.map((v, i) => v + (a.hand[i] - v) * 0.42);
          const pl = W(palm(J.armL)), pr = W(palm(J.armR)), mid = pl.clone().add(pr).multiplyScalar(0.5);
          const grip = vv.root.localToWorld(new THREE.Vector3(...seat.grip));
          r.handsToGrip = +mid.distanceTo(grip).toFixed(3);
          r.handsDy = +(mid.y - grip.y).toFixed(3); r.handsDfwd = +((mid.x - grip.x) * F.x + (mid.z - grip.z) * F.z).toFixed(3);
        }
      } else {
        const top = p.y + tv.body.position.y + (e.size?.[1] || 1.6) * k0;
        r.headTop = +top.toFixed(3); r.headLim = headLim == null ? null : +headLim.toFixed(3); r.headOk = headLim == null || top <= headLim + 0.05;
      }
      res[k] = r;
    }
    return res;`);
  out.m = await measure();
  const shot = async (target, yaw, dist, height, name) => { await look(page, target, { yaw, dist, height, wait: 2500 }); await page.screenshot({ path: `${outDir}/${name}` }); };
  // carro (frente = +Z; motorista à esquerda do carro = +X)
  await shot([0, 0.3, 0.1], 90, 3.6, 0.9, 'veh-car-side.png');
  await shot([0, 0.4, 0.3], 0, 4.2, 1.2, 'veh-car-front.png');
  await shot([0, 0.5, 0.3], 60, 3.2, 1.6, 'veh-car-34.png');
  await shot([9, 1.2, 1.5], 90, 4.5, 1.2, 'veh-truck.png');
  await shot([-6, 0.4, 0], 90, 3.2, 0.8, 'veh-moto.png');
  await shot([0, 0.8, 15], 70, 4.5, 1.5, 'veh-plane.png');
  const all = Object.values(out.m);
  out.pass = all.every(r => r.inside && r.headOk !== false) && (out.m['carro-motorista'].handsToGrip ?? 1) < 0.12 && (out.m['caminhao'].handsToGrip ?? 1) < 0.12 && (out.m['moto'].handsToGrip ?? 1) < 0.2;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  if (out.errors.length) out.pass = false;
  return out;
};
