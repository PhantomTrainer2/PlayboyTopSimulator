// V9 (bloco 2.1) — sentar/encostar LOGO DEPOIS de virar uma esquina, como JOGADORA (teclado real, 3ª pessoa): o servidor só recebe a
// posição 250 ms depois de parar, então o posGuard não pode confundir a posição velha (do outro lado da esquina) com atravessar parede.
// Também: recusa de verdade (sentar/encostar através de parede) não deixa o boneco sentado nem no cliente nem no servidor, e levantar
// nunca fica preso. Uso (em tools/qa): node run.mjs http://localhost:3460 tests/y9_f2a_sitcorner.mjs out/y9_f2a
import { joinAsGM, mainEval } from '../lib.mjs';
import { joinPlayer } from './y9_lib.mjs';

export default async ({ page, browser, base, msgs }) => {
  const ev = async (pg, code, t = 120000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = { checks: [] };
  const ck = (n, ok, d) => out.checks.push({ n, ok: !!ok, d });
  const roomId = await joinAsGM(page, base);
  const P = await joinPlayer(browser, base, roomId, 'Jogadora Esquina', msgs);
  const puid = await ev(P.page, `return window.vtt.store.user.id;`);

  // esquina em L: parede A ao longo de x (z = 0) e parede B descendo para −z a partir da ponta leste
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const R = C.DEFAULT_RECIPE;
    const r = await st.createEntities([
      createEntity('wall', { a: [-3, 0], b: [3, 0], height: 3, thickness: 0.2, name: 'Parede A' }),
      createEntity('wall', { a: [3, 0], b: [3, -3], height: 3, thickness: 0.2, name: 'Parede B' }),
      createEntity('prop', { name: 'Cadeira', primitive: 'pack:chair-wood', position: [1.2, 0, 1.7], rotation: [0, Math.PI, 0] }),
      createEntity('token', { name: 'Andarilha', position: [4.4, 0, -1.6], ownerIds: ['${puid}'], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }),
    ]);
    await new Promise(r => setTimeout(r, 3000));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    return { chair: by('Cadeira'), tok: by('Andarilha') };`);

  await ev(P.page, `
    const app = window.vtt, id = '${ids.tok}';
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const key = (t, code, k) => window.dispatchEvent(new KeyboardEvent(t, { code, key: k, bubbles: true }));
    const toasts = [], orig = app.toast.bind(app);
    app.toast = (m, ...a) => { toasts.push(String(m)); return orig(m, ...a); };
    window.__sc = {
      toasts, wait,
      /** (o mestre já gravou p no servidor) liga a 3ª pessoa */
      async place(p) {
        app.cameras.setMode('orbit');
        await wait(600);
        const v = app.scenes.view(id); v.dragging = false; v.displayPos.set(...p); v.targetPos.copy(v.displayPos);
        await wait(900);
        app.cameras.setMode('follow', { view: v });
        await wait(600);
        toasts.length = 0;
      },
      /** anda com W (teclado) passando pelos pontos, sem parar entre eles; solta no fim */
      async walk(points) {
        const v = app.scenes.view(id);
        const aim = ([x, z]) => { app.cameras.followYaw = Math.atan2(-(x - v.displayPos.x), -(z - v.displayPos.z)); };
        aim(points[0]); key('keydown', 'KeyW', 'w');
        for (const pt of points) {
          const t0 = performance.now();
          while (performance.now() - t0 < 20000 && Math.hypot(pt[0] - v.displayPos.x, pt[1] - v.displayPos.z) > 0.35) { aim(pt); await wait(16); }
        }
        key('keyup', 'KeyW', 'w');
      },
      snap() { const e = app.store.entity(id), v = app.scenes.view(id); return { pose: e.pose || null, furniture: e.furniture?.id || null, social: e.social?.k || null, store: e.position.map(n => +n.toFixed(2)), view: v.displayPos.toArray().map(n => +n.toFixed(2)) }; },
    };
    return 1;`);
  const srv = () => ev(page, `const e = window.vtt.store.entity('${ids.tok}'); return { pose: e.pose || null, furniture: e.furniture?.id || null, social: e.social?.k || null, pos: e.position.map(n => +n.toFixed(2)) };`);
  const near = (a, x, z, d) => Math.hypot(a[0] - x, a[2] - z) <= d;

  // o mestre põe o token no ponto de partida (a jogadora não pode: o próprio posGuard recusaria atravessar parede)
  const put = async p => { await ev(page, `await window.vtt.store.updateEntity('${ids.tok}', { position: ${JSON.stringify(p)}, facing: 0, pose: null, furniture: null, social: null }); return 1;`); await sleep(600); };
  const run = async (start, points, act, delay = 100) => {
    await put(start);
    const r = await ev(P.page, `
      const app = window.vtt, S = window.__sc, id = '${ids.tok}';
      await S.place(${JSON.stringify(start)});
      await S.walk(${JSON.stringify(points)});
      const t0 = performance.now();
      await S.wait(${delay});
      const before = S.snap(), dt = Math.round(performance.now() - t0);
      const ret = ${act};
      await S.wait(2000);
      return { before, dt, ret: ret ?? null, after: S.snap(), toasts: S.toasts.slice() };`);
    r.server = await srv();
    return r;
  };

  out.S1 = await run([4.4, 0, -1.6], [[4.4, 1.0], [1.2, 0.9]], `await app.actions.sit(id, '${ids.chair}')`);
  ck('S1 virou a esquina e sentou na cadeira (< 0,4 s): servidor e cliente sentados no assento', out.S1.dt < 400 && out.S1.after.pose === 'sit' && out.S1.server.pose === 'sit' && near(out.S1.server.pos, 1.2, 1.7, 0.35) && near(out.S1.after.view, 1.2, 1.7, 0.35), out.S1);

  out.S2 = await run([4.4, 0, -1.6], [[4.4, 1.0], [-1.0, 0.8]], `await app.social.lean(id, 'wall')`);
  ck('S2 virou a esquina e encostou na parede (< 0,4 s): encostada do lado de cá, servidor igual', out.S2.dt < 400 && out.S2.after.social === 'lean' && out.S2.server.social === 'lean' && out.S2.server.pos[2] > 0.1 && out.S2.server.pos[2] < 0.8 && Math.abs(out.S2.server.pos[0] + 1) < 0.6, out.S2);

  out.S3 = await run([-1.5, 0, 2.5], [[-1.5, 0.6]], `await app.social.lean(id, 'wall')`);
  ck('S3 sem esquina: andar até a parede e encostar', out.S3.after.social === 'lean' && out.S3.server.social === 'lean' && out.S3.server.pos[2] > 0.1, out.S3);

  // agachado (passo próprio de actions/movement.js, mesma gravação atrasada) virando a esquina e encostando
  await put([4.4, 0, -1.6]);
  out.S5pose = await ev(P.page, `const app = window.vtt; await window.__sc.place([4.4, 0, -1.6]); await app.actions.crouch('${ids.tok}'); await window.__sc.wait(700); return window.__sc.snap();`);
  out.S5 = await ev(P.page, `const app = window.vtt, S = window.__sc, id = '${ids.tok}'; await S.walk([[4.4, 1.0], [-1.0, 0.8]]); await S.wait(100); const before = S.snap(); const ret = await app.social.lean(id, 'wall'); await S.wait(2000); return { before, ret, after: S.snap(), toasts: S.toasts.slice() };`);
  out.S5.server = await srv();
  ck('S5 agachado, virou a esquina e encostou', out.S5pose.pose === 'crouch' && out.S5.after.social === 'lean' && out.S5.server.social === 'lean' && out.S5.server.pos[2] > 0.1 && out.S5.server.pos[2] < 0.8, { pose: out.S5pose.pose, ...out.S5 });

  // levantar da cadeira logo em seguida (não fica preso)
  await run([4.4, 0, -1.6], [[4.4, 1.0], [1.2, 0.9]], `await app.actions.sit(id, '${ids.chair}')`);
  out.S4 = await ev(P.page, `const app = window.vtt, S = window.__sc; await app.actions.standUp('${ids.tok}'); await S.wait(1500); return S.snap();`);
  out.S4server = await srv();
  ck('S4 levantar da cadeira funciona', !out.S4.pose && !out.S4server.pose && !out.S4server.furniture, { c: out.S4, s: out.S4server });

  // recusa de verdade: parada do lado norte, pede para sentar/encostar do outro lado da parede (mensagem direta, como um cliente adulterado)
  const refuse = async changes => {
    await put([0, 0, -1.5]);
    const r = await ev(P.page, `
      const app = window.vtt, S = window.__sc, id = '${ids.tok}';
      await S.place([0, 0, -1.5]);
      await app.store.updateEntity(id, ${JSON.stringify(changes)}).catch(() => 0);
      await S.wait(1500);
      return S.snap();`);
    return { c: r, s: await srv() };
  };
  out.R1 = await refuse({ position: [0, 0, 1.5], pose: 'sit', furniture: { id: ids.chair, mode: 'sit', stand: [0, 0, 1.5] }, anim: { name: 'sit', t: 1 } });
  ck('R1 sentar através da parede: recusado — nem posição nem postura (cliente e servidor)', [out.R1.c, out.R1.s].every(x => !x.pose && !x.furniture) && near(out.R1.s.pos, 0, -1.5, 0.2) && near(out.R1.c.view, 0, -1.5, 0.2), out.R1);
  out.R2 = await refuse({ position: [0, 0, 0.4], social: { k: 'lean', s: 'wall', t: 1, p: [0, 0, 0.4] } });
  ck('R2 encostar do outro lado da parede: recusado — sem social (cliente e servidor)', !out.R2.c.social && !out.R2.s.social && near(out.R2.s.pos, 0, -1.5, 0.2), out.R2);

  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.checks.every(c => c.ok) && !out.errors.length;
  out.summary = out.checks.map(c => `${c.ok ? 'PASS' : 'FAIL'} ${c.n}`);
  return out;
};
