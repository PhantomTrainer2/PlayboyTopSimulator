// V5-R (82): mortes por cenário — sentado na cadeira (boneco e imagem), motorista e carona no carro, golpe pelas costas
// (de bruços) e pela frente (de costas). Confere pose/móvel/cenário gravados, a animação do boneco e prints de lado.
// Prints: r-death-chair-side.png, r-death-chair-front.png, r-death-car-side.png, r-death-car-front.png, r-death-floor.png
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, look, anims, sleep } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await arena(page, {
    walls: false, chair: [-3, 0, 0], chair2: [-1.6, 0, 0], car: [3, 0, 0],
    tokens: [
      { name: 'Sentado', kind: 'doll', at: [-3, 0, 1.2], hp: 10 }, { name: 'SentadoImg', kind: 'image', at: [-1.6, 0, 1.2], hp: 10 },
      { name: 'Motorista', kind: 'doll', at: [5, 0, 1.5], hp: 10 }, { name: 'Carona', kind: 'doll', at: [5, 0, 2.5], hp: 10 },
      { name: 'Bruços', kind: 'doll', at: [-2, 0, 3.4], facing: 0, hp: 10 }, { name: 'Costas', kind: 'doll', at: [0.5, 0, 3.4], facing: 0, hp: 10 },
    ],
  });
  const I = S.ids;
  // sentar e entrar no carro
  await ev(page, `const a = window.vtt.actions, I = ${JSON.stringify(I)};
    await a.sit(I.Sentado, ${JSON.stringify(S.chair)}); await a.sit(I.SentadoImg, ${JSON.stringify(S.chair2)});
    const V = window.vtt.vehicles; for (let i = 0; i < 40 && !V.manager.metaOf(${JSON.stringify(S.car)}); i++) await new Promise(r => setTimeout(r, 250));
    await V.enter(I.Motorista, ${JSON.stringify(S.car)}, 0); await V.enter(I.Carona, ${JSON.stringify(S.car)}, 1); return 1;`, 90000);
  await sleep(3500);
  out.before = await anims(page, { Sentado: I.Sentado, Motorista: I.Motorista });
  // golpe pelas costas (atacante atrás) e pela frente, e morte de todos (mestre)
  await ev(page, `const app = window.vtt, I = ${JSON.stringify(I)};
    app.gore.noteHit(I['Bruços'], [-2 - 1.2, 0, 3.4], false);   // atacante atrás (o token olha para +x)
    app.gore.noteHit(I.Costas, [0.5 + 1.2, 0, 3.4], false);    // atacante na frente
    for (const id of Object.values(I)) await app.actions.kill(id, { ask: false });
    return 1;`);
  await sleep(4500);
  out.state = await ev(page, `const st = window.vtt.store, I = ${JSON.stringify(I)}, o = {};
    for (const [k, id] of Object.entries(I)) { const e = st.entity(id); o[k] = { pose: e.pose, fur: e.furniture?.id ? 1 : 0, veh: e.vehicleId ? 1 : 0, style: e.deathStyle?.k || null, dead: window.vtt.scenes.isDead(e) }; }
    return o;`);
  out.anims = await anims(page, I);
  // imagem comum sentada: grupo de poses sem deitar (lie ~ 0), na altura do assento
  out.imgPose = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(I.SentadoImg)}); return { lie: +(v.act?.lie || 0).toFixed(2), y: +(v.act?.group?.position?.y || 0).toFixed(2) };`);
  await look(page, [-2.3, 0, 0.6], { yaw: 90, dist: 4.2, height: 0.6, ty: 0.6, wait: 2500 });
  await page.screenshot({ path: `${outDir}/r-death-chair-side.png` });
  await look(page, [-2.3, 0, 0.6], { yaw: 0, dist: 4.2, height: 0.8, ty: 0.6, wait: 2000 });
  await page.screenshot({ path: `${outDir}/r-death-chair-front.png` });
  await look(page, [3, 0, 0], { yaw: 90, dist: 5, height: 0.8, ty: 0.7, wait: 2500 });
  await page.screenshot({ path: `${outDir}/r-death-car-side.png` });
  await look(page, [3, 0, 0], { yaw: 0, dist: 5.5, height: 1.4, ty: 0.7, wait: 2000 });
  await page.screenshot({ path: `${outDir}/r-death-car-front.png` });
  await look(page, [-0.7, 0, 3.4], { yaw: 0, dist: 4.5, height: 3.2, ty: 0, wait: 2500 });
  await page.screenshot({ path: `${outDir}/r-death-floor.png` });
  // a jogadora entra e vê o mesmo (estado gravado)
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  await sleep(4000);
  out.playerAnims = await anims(J.page, { Sentado: I.Sentado, Motorista: I.Motorista, Carona: I.Carona, 'Bruços': I['Bruços'] });
  await J.ctx.close();
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  const s = out.state, a = out.anims;
  out.pass = s.Sentado.pose === 'dead' && s.Sentado.fur === 1 && s.Sentado.style === 'sit' && /^dead_sit/.test(a.Sentado)
    && s.SentadoImg.fur === 1 && out.imgPose.lie < 0.2
    && s.Motorista.veh === 1 && s.Motorista.style === 'drive' && a.Motorista === 'dead_drive'
    && s.Carona.style === 'seat' && a.Carona === 'dead_seat'
    && s['Bruços'].style === 'prone' && a['Bruços'] === 'dead_prone' && s.Costas.style === 'back' && /^dead/.test(a.Costas)
    && /^dead_sit/.test(out.playerAnims.Sentado) && out.playerAnims.Motorista === 'dead_drive'
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
