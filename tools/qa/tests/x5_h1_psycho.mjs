// V8 (H1, 8.2.1) — layout 'psycho' do tipo 'horror' no navegador: gera o mapa na cena (como o diálogo, com a cena do gerador), confere erros
// de console, tira as capturas pedidas (corredor em L, enfermaria, porão alagado, sala de espelhos, janela tapada com luar, TV de estática),
// anda com um token por TODOS os cômodos (do andar da enfermaria até o porão, descendo e subindo a escada andando), espiha pelo olho mágico
// de uma porta marcada, confere o menu de batidas do mestre, a lanterna, o determinismo e o desempenho (contra 'horror' + 'linear' médio).
// Um navegador por vez (trava do run.mjs). Env: SIZE=medium SEED=1 Q=alta|ultra STEPS=gen,shots,walk,peep,flash,det,perf  ALL=1 (3 tamanhos x 2 sementes, só geração)
import { writeFileSync } from 'node:fs';
import { setup, ev, cam, whiteFrac, errs } from './x5_jc_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1), Q = process.env.Q || 'alta';
  const STEPS = (process.env.STEPS || 'gen,shots,walk,peep,flash,det,perf').split(','), ALL = process.env.ALL === '1';
  const out = { SIZE, SEED, Q, steps: STEPS, shots: {}, combos: [], checks: {} };
  const ck = (n, ok, d) => { out.checks[n] = { ok: !!ok, d }; };
  await setup(page, base, Q);
  // caminho real de carga: o servidor lista public/js/mods/*.js e o main.js importa antes do app subir — NADA importado à mão aqui
  out.boot = await ev(page, `
    const G = await import('/js/engine/generators.js'), Pm = await import('/js/engine/primitives.js');
    const hs = G.MAP_TYPES.filter(t => t.id === 'horror');
    return { horrorTypes: hs.length, layouts: hs[0]?.layouts.map(l => l[0]), tv: !!Pm.getPrimitive('pack:psy-tv'), all: ['psy-tv','psy-mirror','psy-boarded','psy-bulb','psy-puddle','psy-wheelchair','psy-stretcher','psy-frame','psy-scratches','psy-peel','psy-crack'].filter(id => !Pm.getPrimitive('pack:' + id)), mod: (window.vtt.extraModules || []).length };`, 60000);
  ck('carga real (autoload dos mods): 1 tipo horror, layout psycho listado, todas as peças registradas', out.boot.horrorTypes === 1 && out.boot.layouts.includes('psycho') && out.boot.tv && out.boot.all.length === 0, out.boot);

  /** Cena nova com a cena do gerador (como o diálogo) e o mapa criado nela. */
  const gen = async (type, opts, fog = false) => ev(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const mk = (await t.make(${JSON.stringify(type)}, ${JSON.stringify(opts)})).map;
    const sc = await app.socket.request('scene.create', { scene: createScene({ ...mk.scene, name: 'H1 ' + ${JSON.stringify(type + (opts.layout || ''))} }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'vision.fogOfWar': ${fog} });
    const g = await t.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)});
    window.__t.map = g.map; window.__t.sid = sc.id;
    return { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, kinds: t.count(g.map.entities), env: g.map.scene.environment };`, 900000);

  if (ALL) {
    for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2]) {
      const e0 = msgs.length;
      const g = await gen('horror', { size, seed, layout: 'psycho' });
      await ev(page, `await window.__t.sleep(2500); return 1;`);
      out.combos.push({ size, seed, n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, errors: errs(msgs.slice(e0)) });
    }
    ck('0 erros de console em todas as combinações', out.combos.every(c => !c.errors.length), out.combos.map(c => c.errors.length));
    out.errors = errs(msgs); out.pass = Object.values(out.checks).every(c => c.ok);
    return out;
  }

  const g = await gen('horror', { size: SIZE, seed: SEED, layout: 'psycho' });
  out.gen = { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, kinds: g.kinds, env: g.env };
  await ev(page, `await window.__t.sleep(3500); return 1;`);
  const M = await ev(page, `const m = window.__t.map; return { P: m.psycho, ents: m.entities.map(e => ({ id: e.id, k: e.kind, p: e.primitive || null, n: e.name, pos: e.position || null, rot: e.rotation || null, a: e.a || null, b: e.b || null, lv: e.level ?? 0, st: e.state || null, dt: e.doorType || null, gm: e.gmNote || null, disp: e.disposition || null, bottom: e.bottom ?? null })) };`);
  const P = M.P, E = M.ents;
  const rect = (L, name) => (L === 1 ? P.upper : P.base).find(r => r.name === name);
  const cxz = r => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
  const UY = 3, SY = 0.02;
  const guard = async (name, fn) => { try { await fn(); } catch (e) { out.checks['passo ' + name] = { ok: false, d: String(e.message).slice(0, 400) }; } };
  // o overlay 'Preparando gráficos…' (compilação de shaders) cobre a tela: espera sumir antes de capturar/medir
  const warm = () => ev(page, `for (let i = 0; i < 240 && /Preparando gráficos/.test(document.body.innerText); i++) await new Promise(r => setTimeout(r, 500)); return 1;`, 200000);
  const cut = L => ev(page, `const lm = window.vtt.levels; lm.manual = ${L}; lm._t = 1; return 1;`);
  const shot = async (name, p, t, level, settle = 2600) => {
    await cut(level);
    await cam(page, p, t, settle);
    await warm();
    const buf = await page.screenshot({ timeout: 150000 });
    writeFileSync(`${outDir}/psy_${SIZE}_s${SEED}_${Q}_${name}.png`, buf);
    out.shots[name] = await whiteFrac(page, buf, [0, 0, 1, 1], 235);
    return buf;
  };
  // ---------------------------------------------------------------- capturas
  if (STEPS.includes('shots')) await guard('shots', async () => {
    // corredor em L (andar da enfermaria): da ponta do corredor leste para a curva cega
    const CH = rect(1, 'CH'), CV = rect(1, 'CV');
    const [chx, chz] = cxz(CH), [cvx, cvz] = cxz(CV);
    const sx = chx > cvx ? 1 : -1;
    await shot('corredor_L', [cvx + sx * Math.min(8, Math.abs(chx - cvx) + 6), UY + 1.6, chz], [cvx, UY + 1.3, chz], 1);
    await shot('corredor_L_curva', [cvx, UY + 1.6, chz + (cvz > chz ? 1 : -1) * 0.2], [cvx, UY + 1.3, cvz + (cvz > chz ? 1 : -1) * 4], 1);
    // enfermaria
    const W = P.upper.find(r => r.type === 'ward'); const wc = cxz(W);
    await shot('enfermaria', [W.x0 + 0.5, UY + 1.7, W.z0 + 0.5], [wc[0] + (wc[0] - W.x0) * 0.2, UY + 0.9, wc[1] + (wc[1] - W.z0) * 0.2], 1);
    // sala de espelhos: olha para um espelho
    const mir = E.filter(e => e.p === 'pack:psy-mirror');
    const MR = P.upper.find(r => r.type === 'mirror'), mc = cxz(MR);
    if (mir.length) {
      const m0 = mir[0], r = m0.rot[1], nx = Math.sin(r), nz = Math.cos(r);
      await shot('espelhos', [m0.pos[0] + nx * 3.2, UY + 1.55, m0.pos[2] + nz * 3.2], [m0.pos[0], UY + 1.15, m0.pos[2]], 1);
    } else await shot('espelhos', [MR.x0 + 0.5, UY + 1.6, MR.z0 + 0.5], [mc[0], UY + 1.2, mc[1]], 1);
    // janela tapada com luar (uma janela externa com luz)
    const bd = E.filter(e => e.p === 'pack:psy-boarded');
    if (bd.length) {
      const b0 = bd[0], r = b0.rot[1], nx = Math.sin(r), nz = Math.cos(r);
      await shot('janela_tapada', [b0.pos[0] + nx * 2.4 + Math.cos(r) * 0.8, UY + 1.55, b0.pos[2] + nz * 2.4 - Math.sin(r) * 0.8], [b0.pos[0], UY + 1.4, b0.pos[2]], 1);
    }
    // TV de estática
    const tv = E.filter(e => e.p === 'pack:psy-tv' && e.lv === 1);
    if (tv.length) {
      const t0 = tv[0], r = t0.rot[1], nx = Math.sin(r), nz = Math.cos(r);
      await shot('tv_estatica', [t0.pos[0] + nx * 2.3, UY + 1.5, t0.pos[2] + nz * 2.3], [t0.pos[0], UY + 1.0, t0.pos[2]], 1);
    }
    // porão alagado: cisterna (olha para a ilha de velas) e o anel de corredor
    const CI = P.base.find(r => r.type === 'cistern'), cc = cxz(CI);
    await shot('porao_cisterna', [CI.x0 + 0.6, SY + 1.6, CI.z0 + 0.6], [cc[0], SY + 0.5, cc[1]], 0);
    const BV = rect(0, 'CBv'), [bvx, bvz] = cxz(BV);
    await shot('porao_corredor', [bvx, SY + 1.6, BV.z0 + 1], [bvx, SY + 1.0, BV.z1 - 1], 0);
    // vista alta do porão e do andar (planta)
    const B0 = { x: 0, z: 0 };
    await shot('planta_alta', [B0.x + 0.1, 34, B0.z + 0.1], [B0.x, 0, B0.z], 1, 3500);
  });

  // ---------------------------------------------------------------- token andando por todos os cômodos
  if (STEPS.includes('walk')) await guard('walk', async () => {
    out.walk = await ev(page, `
      const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
      const m = window.__t.map, P = m.psycho, ward = P.upper.find(r => r.type === 'ward');
      const tok = createEntity('token', { name: 'Vítima', position: [(ward.x0 + ward.x1) / 2, ${UY} + 0.02, (ward.z0 + ward.z1) / 2], level: 1, vision: { enabled: true, range: 14, mode: 'normal' } });
      await st.createEntities([tok]); await window.__t.sleep(1500);
      const id = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Vítima').id;
      const v = () => app.scenes.view(id);
      const tp1 = async (x, y, z) => { const p = [x, app.scenes.surfaceHeightAt(x, z, y + 1), z]; await st.updateEntity(id, { position: p }); v().displayPos.set(...p); v().targetPos.set(...p); await window.__t.sleep(300); return { want: y, got: +v().displayPos.y.toFixed(2), at: [+x.toFixed(2), +z.toFixed(2)] }; };
      // centro do cômodo, ou (se tem móvel/ilha ali) o primeiro ponto livre numa grade em volta
      const tp = async (r, y) => {
        const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2; let res = null;
        for (const [dx, dz] of [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1], [1.1, 1.1], [-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.6, 0.4], [-1.6, -0.4], [2.4, 0], [-2.4, 0], [2.4, 1.6], [-2.4, -1.6], [2.4, -1.6], [-2.4, 1.6], [0, 2.3], [0, -2.3]]) {
          const x = cx + dx, z = cz + dz; if (x < r.x0 + 0.5 || x > r.x1 - 0.5 || z < r.z0 + 0.5 || z > r.z1 - 0.5) continue;
          res = await tp1(x, y, z); if (Math.abs(res.got - y) < 0.12) break;
        }
        return res;
      };
      const rows = [];
      for (const [L, rs] of [[1, P.upper], [0, P.base]]) for (const r of rs) {
        if (r.kind === 'stairs') continue;
        const y = L === 1 ? ${UY} : ${SY};
        const res = await tp(r, y);
        rows.push({ L, name: r.name, type: r.type, ...res, ok: !!res && Math.abs(res.got - y) < 0.4 });
      }
      app.cameras.setMode('follow', { view: v() });
      return { id, rows, st: P.stairs };`, 300000);
    await page.waitForTimeout(1500);
    const progs0 = await ev(page, `window.__pg0 = new Set(window.vtt.engine.renderer.info.programs.map(p => p.id)); return window.__pg0.size;`); // depois de criar a ficha e visitar todos os cômodos: só a escada andando é medida
    const bad = out.walk.rows.filter(r => !r.ok);
    ck('token pisa em todos os cômodos na altura certa (andar da enfermaria e porão)', bad.length === 0, bad.slice(0, 6));
    // descer a escada ANDANDO (W) e subir de volta
    const S = out.walk.st, f = Math.atan2(S.top[2] - S.bottom[2], S.top[0] - S.bottom[0]);
    const sample = `(() => { const app = window.vtt, v = app.scenes.view('${out.walk.id}'), p = v.displayPos; return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) }; })()`;
    const walkDir = async (yaw, ms, stop) => {
      await ev(page, `const { yawBehind } = await import('/js/engine/cameras.js'); window.vtt.cameras.followYaw = yawBehind(${yaw}); return 1;`);
      await page.waitForTimeout(300);
      const pts = []; await page.keyboard.down('KeyW'); const t0 = Date.now();
      while (Date.now() - t0 < ms) { await page.waitForTimeout(50); const s = await ev(page, `return ${sample};`); pts.push(s); if (stop(s)) break; }
      await page.keyboard.up('KeyW'); await page.waitForTimeout(500);
      return pts;
    };
    // começa no topo da escada (no andar da enfermaria), virado para baixo
    const st0 = [S.top[0] + Math.cos(f) * 0.5, S.top[1], S.top[2] + Math.sin(f) * 0.5];
    await ev(page, `const app = window.vtt, st = app.store, id = '${out.walk.id}'; const p = [${st0[0]}, app.scenes.surfaceHeightAt(${st0[0]}, ${st0[2]}, ${st0[1] + 1}), ${st0[2]}]; await st.updateEntity(id, { position: p, facing: ${f + Math.PI} }); const v = app.scenes.view(id); v.displayPos.set(...p); v.targetPos.set(...p); await new Promise(r => setTimeout(r, 900)); return 1;`);
    await cut(1);
    const down = await walkDir(f + Math.PI, 9000, s => s.y < 0.25);
    await page.screenshot({ path: `${outDir}/psy_${SIZE}_s${SEED}_${Q}_escada_descendo.png` });
    out.down = { n: down.length, first: down[0], last: down[down.length - 1] };
    ck('desce a escada ANDANDO até o porão', down.length && down[down.length - 1].y < 0.3, out.down);
    await cut(0);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${outDir}/psy_${SIZE}_s${SEED}_${Q}_porao_token.png` });
    const up = await walkDir(f, 9000, s => s.y > 2.85);
    out.up = { n: up.length, first: up[0], last: up[up.length - 1] };
    ck('sobe a escada ANDANDO até o andar da enfermaria', up.length && up[up.length - 1].y > 2.85, out.up);
    const progs1 = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
    out.newPrograms = await ev(page, `return window.vtt.engine.renderer.info.programs.filter(p => !window.__pg0.has(p.id)).map(p => p.name + ' | ' + String(p.cacheKey).slice(0, 160));`);
    out.programs = { antes: progs0, depois: progs1 };
    // tolerância 4: materiais do motor vistos pela 1ª vez (porta/ficha/monstro, variantes physical) podem compilar; o que não pode é troca de variante por luz/andar
    ck('poucos programas de shader novos (<= 4, materiais vistos pela 1ª vez) ao descer e subir a escada andando (CONTRACTS_V4 §4)', progs1 - progs0 <= 4, out.programs);
  });

  // ---------------------------------------------------------------- olho mágico e batidas (porta marcada)
  if (STEPS.includes('peep')) await guard('peep', async () => {
    const marked = E.filter(e => e.k === 'door' && e.gm);
    out.marked = marked.map(d => ({ id: d.id, lv: d.lv, dt: d.dt, st: d.st }));
    ck('1 a 3 portas marcadas, fechadas, de tipo com olho mágico', marked.length >= 1 && marked.length <= 3 && marked.every(d => d.st === 'closed' && ['old', 'metal', 'wood'].includes(d.dt)), out.marked);
    const d0 = marked.find(d => d.lv === 1) || marked[0];
    const mid = [(d0.a[0] + d0.b[0]) / 2, (d0.a[1] + d0.b[1]) / 2];
    // os ids da cena criada são outros (o servidor refaz): acha a porta pela geometria
    const sid = await ev(page, `const st = window.vtt.store; const e = Object.values(st.scene.entities).find(x => x.kind === 'door' && Math.abs(x.a[0] - ${d0.a[0]}) < 0.02 && Math.abs(x.a[1] - ${d0.a[1]}) < 0.02 && Math.abs(x.b[0] - ${d0.b[0]}) < 0.02 && Math.abs(x.b[1] - ${d0.b[1]}) < 0.02); return e ? e.id : null;`);
    out.doorSceneId = sid;
    // o mestre espia do lado de onde a câmera está: põe a câmera no lado do CORREDOR (oposto ao monstro) antes de abrir
    const mon0 = E.filter(e => e.k === 'token' && e.disp === 'hostile').sort((a, b) => Math.hypot(a.pos[0] - mid[0], a.pos[2] - mid[1]) - Math.hypot(b.pos[0] - mid[0], b.pos[2] - mid[1]))[0];
    const vx = mid[0] - mon0.pos[0], vz = mid[1] - mon0.pos[2], vl = Math.hypot(vx, vz) || 1;
    const baseY = d0.lv === 1 ? UY : SY;
    await cut(d0.lv);
    await cam(page, [mid[0] + vx / vl * 2.2, baseY + 1.6, mid[1] + vz / vl * 2.2], [mid[0], baseY + 1.5, mid[1]], 1800);
    await warm();
    out.peep = await ev(page, `
      const app = window.vtt, st = app.store, e = st.entity('${sid}');
      const items = app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }).filter(x => x.label).map(x => x.label);
      const mon = Object.values(st.scene.entities).filter(t => t.kind === 'token' && t.disposition === 'hostile').sort((a, b) => Math.hypot(a.position[0] - ${mid[0]}, a.position[2] - ${mid[1]}) - Math.hypot(b.position[0] - ${mid[0]}, b.position[2] - ${mid[1]}))[0];
      const ok = app.peephole.start(e);
      await window.__t.sleep(2200);
      const cam = app.engine.camera, THREE = await import('three');
      const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
      const to = new THREE.Vector3(mon.position[0] - cam.position.x, mon.position[1] + 1.0 - cam.position.y, mon.position[2] - cam.position.z);
      const ang = Math.acos(Math.max(-1, Math.min(1, dir.dot(to.clone().normalize())))) * 180 / Math.PI;
      const mons = Object.values(st.scene.entities).filter(t => t.kind === 'token' && t.disposition === 'hostile').map(t => ({ n: t.name, d: +Math.hypot(t.position[0] - ${mid[0]}, t.position[2] - ${mid[1]}).toFixed(2), vis: app.scenes.view(t.id)?.root.visible }));
      return { items, started: ok, active: app.peephole.active, fov: cam.fov, mons, monId: mon.id, angToMonster: +ang.toFixed(1), monVisible: app.scenes.view(mon.id)?.root.visible };`, 60000);
    await page.screenshot({ path: `${outDir}/psy_${SIZE}_s${SEED}_${Q}_olho_magico.png` });
    await ev(page, `window.vtt.peephole.stop(); await window.__t.sleep(500); return 1;`);
    out.knock = await ev(page, `const app = window.vtt, st = app.store; try { await app.socket.request('door.knock', { sceneId: st.viewSceneId, id: '${sid}', tokenId: '${out.peep.monId}' }); return 'ok'; } catch (err) { return 'erro: ' + (err.message || err); }`, 30000);
    ck('batida real do monstro na porta marcada (door.knock) sem erro', out.knock === 'ok', out.knock);
    ck('menu da porta marcada oferece olho mágico e o monstro bate (<= 2 m)', out.peep.items.some(l => /olho m/i.test(l)) && out.peep.items.some(l => /bate forte na porta/i.test(l)) && out.peep.items.some(l => /Bater forte$/.test(l)), out.peep.items);
    ck('olho mágico abre (lente larga) e há monstro a <= 2 m da porta', out.peep.started === true && out.peep.fov > 90 && out.peep.mons.some(m => m.d <= 2.0), out.peep);
    ck('o monstro fica dentro do campo de visão do olho mágico (<= 45 graus do eixo) e visível', out.peep.angToMonster <= 45 && out.peep.monVisible === true, { ang: out.peep.angToMonster, vis: out.peep.monVisible });
  });

  // ---------------------------------------------------------------- lanterna (cone volumétrico) no porão alagado
  if (STEPS.includes('flash')) await guard('flash', async () => {
    out.flash = await ev(page, `
      const app = window.vtt, st = app.store;
      let id = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Vítima')?.id;
      if (!id) {
        const { createEntity } = await import('/js/shared/entities.js');
        const ci0 = window.__t.map.psycho.base.find(r => r.type === 'cistern');
        await st.createEntities([createEntity('token', { name: 'Vítima', position: [(ci0.x0 + ci0.x1) / 2, 0.02, ci0.z0 + 0.9], level: 0, vision: { enabled: true, range: 14, mode: 'normal' } })]);
        await window.__t.sleep(1500);
        id = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Vítima').id;
      }
      const P = window.__t.map.psycho, ci = P.base.find(r => r.type === 'cistern');
      const cx = (ci.x0 + ci.x1) / 2, cz = ci.z0 + 0.9, f = Math.PI / 2;
      const p = [cx, app.scenes.surfaceHeightAt(cx, cz, 1), cz];
      await st.updateEntity(id, { position: p, facing: f }); const v = app.scenes.view(id); v.displayPos.set(...p); v.targetPos.set(...p);
      let ans;
      try {
        ans = await app.socket.request('gear.set', { sceneId: st.viewSceneId, tokenId: id, slot: 'flashlight', changes: { on: true } });
      } catch (err) { ans = 'gear.set: ' + err.message; }
      if (typeof ans === 'string') {
        await st.updateEntity(id, { 'gear.flashlight': { on: true, onAt: Date.now(), mount: 'right', color: '#cfe6ff', range: 14, durability: 4, battery: 1, life: 45, angle: 0.5 } });
      }
      await window.__t.sleep(1500);
      app.levels.manual = 0; app.levels._t = 1;
      app.cameras.setMode('follow', { view: v });
      await window.__t.sleep(1800);
      return { ans: typeof ans === 'string' ? ans : 'ok', gear: st.entity(id).gear?.flashlight || null, pos: p };`, 60000);
    const buf = await page.screenshot({ timeout: 150000 });
    writeFileSync(`${outDir}/psy_${SIZE}_s${SEED}_${Q}_lanterna.png`, buf);
    out.shots.lanterna = await whiteFrac(page, buf, [0, 0, 1, 1], 235);
  });

  // ---------------------------------------------------------------- determinismo (mesma semente) e demais formatos intactos
  if (STEPS.includes('det')) out.det = await ev(page, `
    const G = await import('/js/engine/generators.js');
    const sig = m => { let h = 7; const L = m.entities.map(e => [e.kind, e.primitive || '', ...(e.position || []).map(v => Math.round(v * 100)), Math.round((e.rotation?.[1] || 0) * 100)].join(',')).sort(); for (const s of L.join('|')) h = (h * 31 + s.charCodeAt(0)) | 0; return { n: L.length, h }; };
    const q = (layout, seed) => sig(G.generateMap('horror', { size: ${JSON.stringify(SIZE)}, seed, ...(layout ? { layout } : {}) }));
    const a = q('psycho', ${SEED}), b = q('psycho', ${SEED}), c = q('psycho', ${SEED + 1});
    const meta = G.MAP_TYPES.find(t => t.id === 'horror').layouts.map(l => l[0]);
    return { same: a.h === b.h && a.n === b.n, otherSeedDiffers: a.h !== c.h, a, meta, mansion: q('mansion', ${SEED}).n, house: q('house', ${SEED}).n, linear: q('linear', ${SEED}).n };`, 600000);
  if (out.det) ck('determinismo: mesma semente, mesmo mapa; sementes diferentes diferem', out.det.same && out.det.otherSeedDiffers, out.det);

  // ---------------------------------------------------------------- desempenho: 'horror' linear médio x psycho médio (câmeras dentro)
  if (STEPS.includes('perf')) await guard('perf', async () => {
    out.perf = {};
    const meas = async (label, p, t, L) => { await cut(L); await cam(page, p, t, 3000); await warm(); out.perf[label] = await ev(page, `return await window.__t.measure(120);`, 300000); };
    const gp = await gen('horror', { size: 'medium', seed: SEED, layout: 'psycho' });
    await ev(page, `await window.__t.sleep(3000); return 1;`);
    const Pm = await ev(page, `return window.__t.map.psycho;`);
    const CI = Pm.base.find(r => r.type === 'cistern'), CH = Pm.upper.find(r => r.name === 'CH');
    await meas('psycho_porao', [CI.x0 + 0.6, SY + 1.6, CI.z0 + 0.6], [(CI.x0 + CI.x1) / 2, SY + 0.6, (CI.z0 + CI.z1) / 2], 0);
    await meas('psycho_corredor', [(CH.x0 + CH.x1) / 2, UY + 1.6, (CH.z0 + CH.z1) / 2], [CH.x1, UY + 1.4, (CH.z0 + CH.z1) / 2], 1);
    out.perf.psycho_gen = { n: gp.n, genMs: gp.genMs, createMs: gp.createMs, viewsMs: gp.viewsMs, worstFrame: gp.worstFrame };
    const gl = await gen('horror', { size: 'medium', seed: SEED, layout: 'linear' });
    await ev(page, `await window.__t.sleep(3000); return 1;`);
    const B = await ev(page, `return window.__t.map.scene.bounds;`);
    await meas('linear_vista', [B.minX + B.size / 2 + 6, 1.7, B.minZ + B.size / 2 + 6], [B.minX + B.size / 2, 1.2, B.minZ + B.size / 2 - 6], null);
    out.perf.linear_gen = { n: gl.n, genMs: gl.genMs, createMs: gl.createMs, viewsMs: gl.viewsMs, worstFrame: gl.worstFrame };
  });

  out.errors = errs(msgs);
  ck('0 erros de console', out.errors.length === 0, out.errors);
  out.pass = Object.values(out.checks).every(c => c.ok);
  return out;
};
