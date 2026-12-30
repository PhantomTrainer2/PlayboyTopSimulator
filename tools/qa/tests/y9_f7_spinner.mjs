// V9 (F7) — spinner no navegador: uma JOGADORA entra, sobe a 40 m, bate numa torre, volta, pousa num telhado e sai; nenhum
// programa compilado depois do aquecimento, contagem de luzes constante e nenhum movimento dela recusado pelo servidor.
// Uso (de tools/qa, com um servidor do código ATUAL): GPU=1 node run.mjs http://localhost:<porta> tests/y9_f7_spinner.mjs out/y9_f7_spinner
// Saída: no_ar.png, torre.png, telhado.png, longe.png na pasta pedida.
import path from 'node:path';
import { mainEval, joinAsPlayer } from '../lib.mjs';
import { connect, sleep } from './y9_f3b_p1_lib.mjs';

export default async ({ browser, base, outDir, msgs }) => {
  const checks = [], num = {};
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const port = +new URL(base).port;
  const { id: roomId } = await (await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F7', gmPassword: 'gm123', system: 'ordem-paranormal' }) })).json();
  const G = await connect(port, roomId, { gm: true });
  const sid = G.welcome.state.activeSceneId;
  const { page } = await joinAsPlayer(browser, base, roomId, 'Piloto', msgs);
  const q = async (code, t = 30000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const server = async () => { const c = await connect(port, roomId, { gm: true, name: 'Leitor' }); const s = c.welcome.state.scenes[sid].entities; await c.close(); return s; };
  try {
    const uid = await q('return window.vtt.store.user.id;');
    const made = await G.req('entity.create', { sceneId: sid, entities: [
      { kind: 'prop', id: 'av1', name: 'AV', primitive: 'veh:spinner', position: [0, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 130, maxHp: 130 }, vehicle: {} },
      { kind: 'token', id: 'pil', name: 'Piloto', position: [1.8, 0, 0.3], ownerIds: [uid] },
      { kind: 'prop', id: 'torre', name: 'Torre', primitive: 'box', position: [0, 0, 36], scale: [6, 60, 6], collider: 'box' },
      { kind: 'prop', id: 'av2', name: 'AV parado', primitive: 'veh:spinner-police', position: [-16, 0, 8], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 150, maxHp: 150 }, vehicle: {} },
      { kind: 'prop', id: 'predio', name: 'Prédio', primitive: 'box', position: [0, 0, -22], scale: [10, 8, 10], collider: 'box' },
    ] });
    ck('cena montada', made.ok, made.error);
    await sleep(6000);
    await q(`window.__fix = 0; window.vtt.socket.on('veh.fix', () => window.__fix++); window.__toasts = []; const t0 = window.vtt.toast.bind(window.vtt); window.vtt.toast = (m, ...a) => { window.__toasts.push(String(m)); return t0(m, ...a); }; return 1;`);
    const S = () => q(`const app = window.vtt, rt = app.vehicles.rt.get('av1'), s = rt?.sim; const t = app.store.entity('pil'); return { sim: s ? { x: s.x, y: s.y, z: s.z, alt: s.alt, speed: s.speed, air: s.air } : null, veh: t.vehicleId || null, pos: t.position, fix: window.__fix };`);
    const until = async (fn, ms = 20000) => { const t0 = Date.now(); let s; do { s = await S(); if (fn(s)) return s; await sleep(100); } while (Date.now() - t0 < ms); return s; };
    const census = () => q(`const app = window.vtt; let lights = 0; app.engine.scene.traverseVisible(o => { if (o.isLight) lights++; }); return { programs: app.engine.renderer.info.programs.length, lights };`);
    const shot = name => page.screenshot({ path: path.join(outDir, name + '.png') });

    await page.locator('.scene-canvas').click({ position: { x: 30, y: 400 } }).catch(() => { });
    await q(`const app = window.vtt, v = app.scenes.view('pil'); app.cameras.setMode('follow', { view: v }); app.interaction.select?.(['pil']); return 1;`);
    await sleep(800);
    const before = await census(); // cena montada e aquecida, antes de embarcar
    num.censo = { antes: before };
    await page.keyboard.press('KeyF');
    let s = await until(x => x.veh === 'av1' && x.sim);
    ck('entrou e assumiu o volante', s.veh === 'av1' && !!s.sim, s);
    await sleep(3500); // embarque, faróis, modelo aceso
    num.censo.embarcado = await census();
    const model = await q(`const app = window.vtt, v = app.scenes.view('av1'); let meshes = 0, tris = 0; v.content.traverseVisible(o => { if (!o.isMesh) return; meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); }); const far = v.content.userData.veh.parts.far.geometry; return { meshes, tris: Math.round(tris), farTris: far.attributes.position.count / 3 };`);
    num.modelo = model;
    ck('perto: ≤ 16 malhas e ≤ 12 mil triângulos; longe ≤ 1,5 mil', model.meshes <= 16 && model.tris <= 12000 && model.farTris <= 1500, model);

    // sobe a 40 m
    let t0 = Date.now();
    await page.keyboard.down('Space');
    s = await until(x => x.sim?.y >= 39.5);
    await page.keyboard.up('Space');
    num.subidaS = +((Date.now() - t0) / 1000).toFixed(1);
    await sleep(1500);
    const h0 = (await S()).sim.y; await sleep(2000);
    s = await S();
    num.alturaM = +s.sim.y.toFixed(2); num.variacaoM = +Math.abs(s.sim.y - h0).toFixed(3);
    ck('subiu a ~40 m e ficou parado no ar (≤ 0,05 m)', s.sim.y > 38 && Math.abs(s.sim.y - h0) <= 0.05, num);
    await shot('no_ar');
    num.censo.no_ar = await census();
    await page.keyboard.press('KeyF');
    await sleep(900);
    s = await S();
    ck('sair no ar é recusado, com aviso', s.veh === 'av1' && (await q('return window.__toasts;')).some(m => /Pouse antes/.test(m)), s.veh);

    // bate na torre (face em z = 33)
    await page.keyboard.down('KeyW');
    s = await until(x => x.sim?.z > 29, 12000);
    await sleep(2000);
    s = await S();
    await shot('torre');
    await page.keyboard.up('KeyW');
    num.censo.depois_da_torre = await census();
    num.torreZ = +s.sim.z.toFixed(2);
    ck('parou na torre sem atravessar', s.sim.z > 24 && s.sim.z < 31, num.torreZ);

    // volta de ré até o telhado (topo a 8 m) e desce
    await page.keyboard.down('KeyS');
    await until(x => x.sim?.z < -18.5, 20000);
    await page.keyboard.up('KeyS');
    await sleep(2500);
    s = await S();
    num.sobreTelhado = [+s.sim.x.toFixed(2), +s.sim.z.toFixed(2)];
    await page.keyboard.down('ShiftLeft');
    s = await until(x => x.sim && !x.sim.air, 20000);
    await sleep(1200);
    await page.keyboard.up('ShiftLeft');
    s = await S();
    num.pousoY = +s.sim.y.toFixed(2);
    ck('pousou em cima do prédio (y ≈ 8)', Math.abs(s.sim.y - 8) < 0.15, { y: s.sim.y, z: s.sim.z });
    await sleep(1200);
    await shot('telhado');
    const srv = (await server()).av1.position;
    ck('servidor acompanhou (posição igual à do piloto)', Math.hypot(srv[0] - s.sim.x, srv[1] - s.sim.y, srv[2] - s.sim.z) < 0.2, { srv, sim: s.sim });
    ck('nenhum movimento recusado (veh.fix = 0)', s.fix === 0, s.fix);
    await page.keyboard.press('KeyF');
    s = await until(x => !x.veh, 8000);
    await sleep(1500);
    s = await S();
    num.saida = s.pos.map(n => +n.toFixed(2));
    ck('saiu em cima do telhado', !s.veh && Math.abs(s.pos[1] - 8) < 0.2, num.saida);

    // malha de longe, num spinner intacto (vidro trincado ou amassado mantém o modelo de perto)
    const far = await q(`const app = window.vtt, v = app.scenes.view('av2'), h = v.content.userData.veh; app.cameras.setMode('orbit'); const c = app.engine.camera; const t = app.cameras.controls?.target; if (t) t.copy(v.root.position); c.position.set(v.root.position.x + 34, v.root.position.y + 24, v.root.position.z + 34); app.cameras.controls?.update?.(); await new Promise(r => setTimeout(r, 1500)); let n = 0; v.content.traverseVisible(o => { if (o.isMesh) n++; }); return { d: c.position.distanceTo(v.root.position), far: h.parts.far.visible, meshes: n };`);
    num.longe = far;
    ck('a mais de 35 m vira uma malha só', far.d > 35 && far.far && far.meshes === 1, far);
    await shot('longe');

    // o mestre tira a piloto no ar: ela cai até o chão (e o AV, sem piloto, desce)
    await G.req('entity.update', { sceneId: sid, id: 'pil', changes: { position: [-14.2, 0, 8.3] } });
    await sleep(2000);
    await q(`const app = window.vtt, v = app.scenes.view('pil'); app.cameras.setMode('follow', { view: v }); app.interaction.select?.(['pil']); return 1;`);
    await sleep(800);
    await page.keyboard.press('KeyF');
    const S2 = () => q(`const app = window.vtt, s = app.vehicles.rt.get('av2')?.sim, t = app.store.entity('pil'), v = app.scenes.view('pil'), a = app.scenes.view('av2'); return { veh: t.vehicleId || null, tokenY: v.displayPos.y, avY: a.root.position.y, y: s?.y ?? null };`);
    let s2; for (let i = 0; i < 80; i++) { s2 = await S2(); if (s2.veh === 'av2' && s2.y !== null) break; await sleep(100); }
    await sleep(2500);
    await page.keyboard.down('Space');
    for (let i = 0; i < 100; i++) { s2 = await S2(); if (s2.y >= 14) break; await sleep(100); }
    await page.keyboard.up('Space');
    await sleep(500);
    num.tirar = { antes: await S2() };
    await G.req('interact', { sceneId: sid, entityId: 'av2', action: 'exit', value: { tokenId: 'pil', position: [0, 0, 0] } });
    await sleep(5000);
    num.tirar.depois = await S2();
    ck('tirada no ar pelo mestre, a piloto cai até o chão', num.tirar.antes.y > 12 && !num.tirar.depois.veh && num.tirar.depois.tokenY < 0.5, num.tirar);
    await sleep(3000);
    ck('o AV sem piloto desce até o chão', (await server()).av2.position[1] === 0, (await server()).av2.position);

    const after = num.censo.fim = await census();
    ck('0 programas compilados depois do aquecimento', after.programs === before.programs, num.censo);
    ck('contagem de luzes constante', after.lights === before.lights, num.censo);
    const errs = msgs.filter(m => /pageerror|shader|WebGL/i.test(m));
    ck('sem erros na página', !errs.length, errs.slice(0, 5));
  } catch (err) {
    ck('o teste rodou até o fim', false, String(err.stack || err));
  } finally {
    await G.close();
  }
  return { pass: checks.every(c => c.ok), total: checks.length, failed: checks.filter(c => !c.ok), num };
};
