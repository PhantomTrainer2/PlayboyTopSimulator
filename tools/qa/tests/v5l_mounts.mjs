// V5-L (30): montarias novas — fileira de todas (3/4 e de lado), closes, andadura (passo/trote/galope) quadro a quadro,
// montaria morta deitada (regra do pacote J), mamute intacto (LOD do pacote J), triângulos/desenhos por montaria e malha
// de longe. ORIG=1 serve o vehicles/mounts.js antigo (tools/qa/v5/l_orig) para o print "antes".
// Prints: mounts-<antes|agora>-fileira.png, -lado.png, -closes.png, mounts-andadura-*.png, mounts-morta.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, filmstrip, RETRY } from './v5l_lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG = path.resolve(here, '..', 'v5', 'l_orig');
const LIST = [['horse', 'mount:horse'], ['warhorse', 'mount:warhorse'], ['modern', 'mount:horse-modern'], ['pinto', 'mount:pinto'], ['donkey', 'mount:donkey'], ['camel', 'mount:camel'], ['wolf', 'mount:wolf'], ['bear', 'mount:bear'], ['elephant', 'mount:elephant']];

export default async ({ page, base, outDir, msgs }) => {
  const orig = !!process.env.ORIG;
  const tag = orig ? 'antes' : 'agora';
  if (orig) await page.route('**/js/vehicles/mounts.js', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: fs.readFileSync(path.join(ORIG, 'mounts.js'), 'utf8') }));
  await joinAsGM(page, base);
  const out = { tag };
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store;
    ${RETRY}
    const { createEntity } = await import('/js/shared/entities.js');
    await retry(() => st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 10.5, 'environment.timeSpeed': 0 }));
    const L = ${JSON.stringify(LIST)}; let x = 0; const ents = [];
    for (const [n, p] of L) { const w = n === 'elephant' ? 6 : n === 'bear' || n === 'camel' ? 4.4 : 3.8; x += w / 2; ents.push(createEntity('prop', { name: 'M-' + n, primitive: p, position: [x, 0, 0], rotation: [0, 0, 0] })); x += w / 2; }
    await retry(() => st.createEntities(ents));
    await new Promise(r => setTimeout(r, 6000));
    const ids = {}; for (const [n] of L) ids[n] = Object.values(st.scene.entities).find(e => e.name === 'M-' + n)?.id;
    return { ids, span: x };`, 90000);
  const { ids, span } = out.ids;
  // sem pastar nos prints (o cavalo parado abaixa a cabeça para pastar depois de ~9 s — comportamento normal)
  const noGraze = `for (const id of Object.values(${JSON.stringify(ids)})) { const rig = window.vtt.scenes.view(id)?.content?.userData?.veh?.parts?.rig; if (rig) { rig.idle = 0; rig.graze = 0; rig.g2 = 0; } }`;
  const cam = (pos, tgt, wait = 1200) => ev(page, `${noGraze} const app = window.vtt; app.cameras.setMode('orbit'); app.cameras.flight = null;
    app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
  const grab = async (file, crop = [0, 0, 1, 1]) => {
    const url = await ev(page, `const app = window.vtt, cv = app.engine.renderer.domElement, C = ${JSON.stringify(crop)};
      const c = document.createElement('canvas'); c.width = Math.round(cv.width * C[2]); c.height = Math.round(cv.height * C[3]);
      await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 2) { c.getContext('2d').drawImage(cv, cv.width * C[0], cv.height * C[1], c.width, c.height, 0, 0, c.width, c.height); off(); res(); } }); });
      return c.toDataURL('image/jpeg', 0.9);`);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  };
  // fileira em 3/4 e de lado
  await cam([span / 2 - 6, 7, 17], [span / 2, 1, 0], 2500);
  await grab(`${outDir}/mounts-${tag}-fileira.jpg`);
  await cam([span / 2, 2.2, 21], [span / 2, 1.3, 0], 1500);
  await grab(`${outDir}/mounts-${tag}-lado.jpg`);
  // closes: cavalo, cavalo de guerra, camelo, lobo, urso, elefante (de lado, um pouco de frente)
  out.closes = [];
  for (const n of ['horse', 'warhorse', 'donkey', 'camel', 'wolf', 'bear', 'elephant']) {
    const p = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(ids[n])}); return v ? v.root.position.toArray() : null;`);
    if (!p) continue;
    const big = n === 'elephant' ? 1.8 : n === 'camel' ? 1.3 : 1;
    await cam([p[0] + 4.2 * big, 1.7 * big, p[2] + 2.4 * big], [p[0], 1.05 * big, p[2] + 0.1], 900);
    await grab(`${outDir}/mounts-${tag}-close-${n}.jpg`, [0.2, 0.05, 0.6, 0.9]);
    out.closes.push(n);
  }
  // números: triângulos e desenhos com a fileira na tela; malha de longe
  out.render = await ev(page, `const app = window.vtt, r = app.engine.renderer; app.engine.camera.position.set(${span / 2 - 4}, 6, 15); app.cameras.controls.target.set(${span / 2}, 1, 0); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 800));
    r.info.autoReset = false; r.info.reset(); await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 10) { off(); res(); } }); });
    const o = { calls: Math.round(r.info.render.calls / 10), tris: Math.round(r.info.render.triangles / 10) }; r.info.autoReset = true;
    const per = {}; for (const [n, id] of Object.entries(${JSON.stringify(ids)})) { const v = app.scenes.view(id); let t = 0, far = 0; v?.content?.traverse(m => { if (m.isMesh && m.geometry) { const c = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; if (m.visible) t += c; else far += c; } }); per[n] = { tris: Math.round(t), far: Math.round(far) }; }
    o.per = per; return o;`);
  if (!orig) {
    // andadura: força a velocidade do cavalo e do lobo e filma de lado
    for (const [n, sp] of [['horse', 1.6], ['horse', 4.2], ['horse', 9], ['wolf', 8], ['camel', 3.5], ['bear', 4]]) {
      // leva para um lugar vazio (os vizinhos da fileira tapariam a vista de lado)
      await ev(page, `const app = window.vtt; ${RETRY} const e = app.store.entity(${JSON.stringify(ids[n])}); await retry(() => app.store.updateEntity(e.id, { position: [e.position[0], 0, -14] })); await new Promise(r => setTimeout(r, 1500)); return 1;`);
      const p = await ev(page, `const app = window.vtt, v = app.scenes.view(${JSON.stringify(ids[n])}); const h = v.content.userData.veh;
        if (!h.parts._origAnim) h.parts._origAnim = h.parts.animate;
        h.parts.animate = S => { S.speed = ${sp}; S.near = true; S.dist = 5; return h.parts._origAnim(S); };
        return v.root.position.toArray();`);
      const big = n === 'camel' ? 1.25 : 1;
      await cam([p[0] + 5.2 * big, 1.3 * big, p[2] + 0.4], [p[0], 1.0 * big, p[2]], 600);
      await filmstrip(page, `${outDir}/mounts-andadura-${n}-${sp}.png`, { trigger: '1;', n: 8, every: sp > 6 ? 2 : 4, crop: [0.3, 0.2, 0.4, 0.65], cols: 8, tw: 260 });
      await ev(page, `const app = window.vtt; ${RETRY} const h = app.scenes.view(${JSON.stringify(ids[n])}).content.userData.veh; h.parts.animate = h.parts._origAnim; const e = app.store.entity(${JSON.stringify(ids[n])}); await retry(() => app.store.updateEntity(e.id, { position: [e.position[0], 0, 0] })); return 1;`);
    }
    // morta deitada (regra do pacote J) — cavalo e urso
    out.dead = await ev(page, `const app = window.vtt, st = app.store; ${RETRY}
      for (const n of ['horse', 'bear']) { const id = ${JSON.stringify(ids)}[n]; await retry(() => st.updateEntity(id, { 'vehicle.dead': true })); }
      await new Promise(r => setTimeout(r, 3000));
      const r = {}; for (const n of ['horse', 'bear']) { const v = app.scenes.view(${JSON.stringify(ids)}[n]); const rig = v.content.userData.veh.parts.rig; r[n] = { roll: +rig.root.rotation.z.toFixed(2), y: +rig.root.position.y.toFixed(2), dk: rig.dk }; }
      return r;`);
    const hp = await ev(page, `return window.vtt.scenes.view(${JSON.stringify(ids.horse)}).root.position.toArray();`);
    await cam([hp[0] + 4, 3, hp[2] + 4], [hp[0] + 2, 0.4, hp[2]], 800);
    await grab(`${outDir}/mounts-morta.jpg`);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.closes.length >= 6 && !out.errors.length && (orig || (out.dead?.horse?.dk === 1 && Math.abs(out.dead.horse.roll) > 1.2));
  return out;
};
