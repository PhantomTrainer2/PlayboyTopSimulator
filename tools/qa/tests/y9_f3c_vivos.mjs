// V9 (3.3, pacote 1): os monstros humanoides do bestiário (art.doll) são bonecos vivos. Para CADA um, pelos PIXELS da textura do
// token: 4 vistas diferentes (frente ≠ costas), respira parado, anima ao andar, atacar e levar golpe. Extras: voadores pairam e
// descem mortos, mesa antiga ({type:'monster', id, v:1}), id desconhecido, fera sem boneco continua como era.
// OLD=1 serve mods/bestiary.js e characters/dollMedia.js do último commit (tem que FALHAR). ONLY=id,id limita a lista.
// Uso: GPU=1 node run.mjs http://localhost:3601 tests/y9_f3c_vivos.mjs out/y9_f3c_vivos
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

const HELPERS = `
  const app = window.vtt, st = app.store, sc = app.scenes;
  const { createEntity } = await import('/js/shared/entities.js');
  const { monsterById, MONSTERS } = await import('/js/dnd/monsters.js');
  const { monsterTokenFields } = await import('/js/dnd/build.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const Y = window.__y = { wait, raf };
  Y.cam = () => { app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 3.2, 8.5); app.cameras.controls.target.set(0, 1.4, 0); app.cameras.controls.update(); };
  const view = id => sc.view(id);
  Y.img = id => view(id)?.mesh?.material?.map?.image;
  Y.copy = id => { const s = Y.img(id); const c = document.createElement('canvas'); c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); c.unidade = (Y.ctl(id)?.spec?.u || 1) / s.height; return c; }; // unidade = corpo por pixel (o LOD e o quadro mudam)
  // pixels reduzidos a 128 px no lado maior (mesma escala para as duas imagens comparadas)
  Y.px = c => { const k = 128 / Math.max(c.width, c.height); const o = document.createElement('canvas'); o.width = 128; o.height = 128; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, (128 - c.width * k) / 2, 128 - c.height * k, c.width * k, c.height * k); return g.getImageData(0, 0, 128, 128).data; };
  Y.dif = (a, b) => { let u = 0, d = 0; for (let i = 0; i < a.length; i += 4) { const pa = a[i + 3] > 127, pb = b[i + 3] > 127; if (!pa && !pb) continue; u++; if (pa !== pb || Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) d++; } return u ? d / u : 0; };
  // hash da textura em resolução cheia (qualquer pixel que mude conta)
  Y.hash = id => { const c = Y.copy(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 127) n++; h = (Math.imul(h, 31) + d[i] + (d[i + 1] << 8) + (d[i + 2] << 16) + (d[i + 3] << 24)) | 0; } return { h, n }; };
  Y.ctl = id => view(id)?.custom?.controller || null;
  // desenho pronto: boneco = quadro certo na direção pedida; textura única = arte pintada
  Y.ready = async (id, mon, dir) => {
    const t0 = performance.now();
    while (performance.now() - t0 < 10000) {
      await raf();
      const v = view(id), c = Y.ctl(id);
      if (!v?.mesh || !v.custom) continue;
      // drawnKey descreve o que está NA textura (o quadro anterior fica lá enquanto o novo é pintado)
      if (c) { const k = c.drawnKey.split('|'), H = c._hf; if (c.drawnKey && H && +k[1] === H.dir && c.drawnKey.endsWith('|f') === H.flip && (dir == null || (H.flip ? 8 - H.dir : H.dir) === dir)) return true; }
      else { await app.bestiary.ready(mon); await raf(); return true; }
    }
    return false;
  };
  Y.sample = async (id, ms) => { const seen = new Set(), anims = new Set(); const t0 = performance.now(); while (performance.now() - t0 < ms) { await raf(); const c = Y.ctl(id); if (c) anims.add(c.curAnim); seen.add(Y.hash(id).h); } return { distintos: seen.size, anims: [...anims] }; };
  Y.make = async (mon, extra = {}) => {
    Y.cam();
    const f = monsterTokenFields(monsterById(mon) || MONSTERS[0], { position: [0, 0, 0] });
    Object.assign(f, extra);
    const r = await st.createEntities([createEntity('token', f)]);
    const id = r.ids[0];
    for (let i = 0; i < 300 && !view(id)?.mesh; i++) await raf();
    return id;
  };
  Y.del = async id => { await st.deleteEntities([id]); for (let i = 0; i < 100 && view(id); i++) await raf(); };
  Y.camAngle = () => Math.atan2(app.engine.camera.position.z, app.engine.camera.position.x);
  Y.sheets = {};
  return MONSTERS.filter(m => m.art?.doll).map(m => ({ id: m.id, name: m.name, float: !!m.float }));
`;

const one = mon => `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y;
  const mon = ${JSON.stringify(mon)}, out = { id: mon.id };
  // nasce pelo caminho real (bestiário): de frente para a câmera
  Y.cam();
  const [id] = await app.bestiary.spawn(mon.id, { position: [0, 0, 0], select: false });
  for (let i = 0; i < 300 && !app.scenes.view(id)?.mesh; i++) await raf();
  const v = app.scenes.view(id);
  const front = Y.camAngle();
  out.facingSpawn = +Math.abs(Math.atan2(Math.sin(v.e.facing - front), Math.cos(v.e.facing - front))).toFixed(2);
  out.boneco = !!Y.ctl(id);
  // 4 direções
  const views = [];
  for (let k = 0; k < 4; k++) {
    await st.updateEntity(id, { facing: front + k * Math.PI / 2 });
    if (!await Y.ready(id, mon.id, k * 2)) out.timeout = k;
    await wait(120);
    views.push(Y.copy(id));
  }
  const p = views.map(Y.px);
  const pares = { frenteCostas: [0, 2], frenteDir: [0, 1], frenteEsq: [0, 3], costasDir: [2, 1], costasEsq: [2, 3], dirEsq: [1, 3] };
  out.dif = {}; for (const [n, [a, b]] of Object.entries(pares)) out.dif[n] = +Y.dif(p[a], p[b]).toFixed(3);
  // parado, de frente: respiração
  await st.updateEntity(id, { facing: front });
  await Y.ready(id, mon.id, 0); await wait(200);
  const idle = [], quadros = [];
  for (let i = 0; i < 8; i++) { idle.push(Y.px(Y.img(id))); quadros.push(Y.ctl(id)?._hf?.frame); await wait(260); }
  let soma = 0, n = 0, max = 0;
  for (let i = 0; i < idle.length; i++) for (let j = i + 1; j < idle.length; j++) { const d = Y.dif(idle[i], idle[j]); soma += d; n++; if (d > max) max = d; }
  out.idle = { media: +(soma / n).toFixed(3), max: +max.toFixed(3), distintos: (await Y.sample(id, 1500)).distintos, quadros };
  out.pairaY = +v.mesh.position.y.toFixed(3);
  const cells = { walk: null, attack: null, hurt: null, dead: null };
  // golpe e dano (animador de combate, o mesmo do jogo)
  // 1ª vez (cache frio): conta os desenhos; 2ª vez (já pintado): foto no meio do golpe para a folha
  const shot = async (track, key) => {
    app.arms.animator.play(id, track);
    const seen = new Set(), anims = new Set(); let t0 = performance.now();
    while (performance.now() - t0 < 900) { await raf(); const c = Y.ctl(id); if (c) anims.add(c.curAnim); seen.add(Y.hash(id).h); }
    await wait(700);
    app.arms.animator.play(id, track);
    t0 = performance.now(); while (performance.now() - t0 < 240) await raf();
    cells[key] = Y.copy(id);
    await wait(900);
    return { distintos: seen.size, anims: [...anims] };
  };
  out.atacar = await shot('attack-thrust', 'attack');
  out.dano = await shot('hit', 'hurt');
  // andar: 4 s em passo de gente (~1,3 m/s), só neste cliente; conta a textura no último trecho (os quadros já pintados)
  await st.updateEntity(id, { facing: front + Math.PI / 2 });
  await Y.ready(id, mon.id, 2);
  {
    const seen = new Set(), anims = new Set(); const t0 = performance.now(); let last = t0;
    while (performance.now() - t0 < 4000) {
      await raf();
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      v.targetPos.x += 1.3 * dt * (now - t0 < 2000 ? 1 : -1);
      const c = Y.ctl(id); if (c) anims.add(c.curAnim);
      if (now - t0 > 1500) { seen.add(Y.hash(id).h); if (!cells.walk && now - t0 > 2600) cells.walk = Y.copy(id); }
    }
    out.andar = { distintos: seen.size, anims: [...anims] };
    v.targetPos.x = 0; await wait(600);
  }
  // morto
  await st.updateEntity(id, { position: [0, 0, 0], facing: front, pose: 'dead' });
  await wait(2600);
  const a0 = Y.hash(id).h; await wait(900);
  out.morto = { parado: Y.hash(id).h === a0, anim: Y.ctl(id)?.curAnim || null, y: +v.mesh.position.y.toFixed(3) };
  cells.dead = Y.copy(id);
  // folhas
  Y.sheets[mon.id] = { name: mon.name, dirs: views, acts: [cells.walk, cells.attack, cells.hurt, cells.dead] };
  await Y.del(id);
  return out;
`;

const sheet = (ids, key, labels) => `
  const Y = window.__y, ids = ${JSON.stringify(ids)}, key = ${JSON.stringify(key)}, labels = ${JSON.stringify(labels)};
  const W = 300, H = 330, c = document.createElement('canvas'); c.width = W * labels.length; c.height = 24 + H * ids.length;
  const g = c.getContext('2d'); g.fillStyle = '#7d828c'; g.fillRect(0, 0, c.width, c.height);
  g.font = 'bold 18px sans-serif'; g.fillStyle = '#000';
  labels.forEach((l, i) => g.fillText(l, i * W + 10, 18));
  ids.forEach((id, r) => {
    const s = Y.sheets[id], y = 24 + r * H;
    g.strokeStyle = '#444'; g.strokeRect(0, y, c.width, H);
    // recorta a sobra transparente e usa UMA escala por monstro (o corpo não muda de tamanho entre as colunas)
    const box = im => { if (!im) return null; const d = im.getContext('2d').getImageData(0, 0, im.width, im.height).data; let x0 = im.width, x1 = -1, y0 = im.height, y1 = -1; for (let p = 3, n = 0; p < d.length; p += 4, n++) if (d[p] > 127) { const x = n % im.width, yy = (n / im.width) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; } return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
    const bs = s[key].map(box), todas = s.dirs.concat(s.acts);
    const k = Math.min(...todas.map(im => { const b = box(im); return b ? Math.min((W - 10) / (b.w * im.unidade), (H - 34) / (b.h * im.unidade)) : Infinity; }));
    s[key].forEach((im, i) => { const b = bs[i]; if (!b) return; const f = k * im.unidade; g.drawImage(im, b.x, b.y, b.w, b.h, i * W + (W - b.w * f) / 2, y + H - 4 - b.h * f, b.w * f, b.h * f); });
    g.fillStyle = '#000'; g.fillText(s.name, 8, y + 20);
  });
  return c.toDataURL('image/png');
`;

const extras = `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y, out = {};
  const front = () => Y.camAngle();
  // mesa antiga: mídia salva {type:'monster', id, v:1} com o tamanho gravado na época; sem facing
  for (const [nome, mon, extra] of [
    ['salvoOrc', 'orc', { media: { type: 'monster', id: 'orc', v: 1 }, size: [1.4, 1.95] }],
    ['idDesconhecido', 'nao-existe', { media: { type: 'monster', id: 'nao-existe', v: 1 }, size: [1.08, 1.5] }],
    ['lobo', 'lobo', {}],
  ]) {
    const id = await Y.make(mon, extra);
    const ok = await Y.ready(id, mon, null); await wait(300);
    const v = app.scenes.view(id), g = v.mesh.geometry.parameters, img = Y.img(id), h = Y.hash(id);
    out[nome] = { ok, boneco: !!Y.ctl(id), criatura: !!Y.ctl(id)?.base?.creature, media: v.e.media, size: v.e.size, pixels: h.n, planoAspecto: +((g.width * v.mesh.scale.x) / (g.height * v.mesh.scale.y)).toFixed(3), texturaAspecto: +(img.width / img.height).toFixed(3), texturaDoTipo: v.mesh.material.map === app.bestiary.texture(mon) };
    await Y.del(id);
  }
  return out;
`;

const scene = `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y;
  const ids = [];
  app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 4.5, 12); app.cameras.controls.target.set(0, 1.2, 0); app.cameras.controls.update();
  const list = ['goblin', 'orc', 'troll', 'gigante-colina', 'espectro', 'gargula', 'cavaleiro', 'lobo', 'harpia', 'kobold'];
  for (let i = 0; i < list.length; i++) ids.push(...await app.bestiary.spawn(list[i], { position: [(i % 5) * 2.6 - 5.2, 0, i < 5 ? -2.5 : 1.5], select: false }));
  await wait(6000);
  return { n: ids.length };
`;

export default async ({ page, base, outDir }) => {
  const OLD = process.env.OLD === '1';
  if (OLD) await routeSwap(page, {}, ['mods/bestiary.js', 'characters/dollMedia.js']);
  await joinAsGM(page, base);
  const L = await mainEval(page, HELPERS, 60000);
  if (!L.ok) return { pass: false, erro: L.e };
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const list = L.r.filter(m => !only.length || only.includes(m.id));
  const progs = async () => (await mainEval(page, 'return window.vtt.engine.renderer.info.programs.length;')).r;
  const out = { old: OLD, total: L.r.length, monstros: {}, falhas: {} };
  let p0 = null;
  for (const mon of list) {
    const r = await mainEval(page, one(mon), 90000);
    if (!r.ok) { out.falhas[mon.id] = ['erro: ' + r.e.slice(0, 500)]; continue; }
    const x = r.r, d = x.dif, f = [];
    // vistas diferentes: frente×costas, frente×lados, costas×lados (limiar 0,20 do plano, seção 7.1)
    const fracas = ['frenteCostas', 'frenteDir', 'frenteEsq', 'costasDir', 'costasEsq', 'dirEsq'].filter(k => d[k] < 0.2);
    if (fracas.length) f.push('vistas<0.20: ' + fracas.map(k => k + '=' + d[k]).join(' '));
    if (x.idle.distintos < 3 || x.idle.max <= 0) f.push('não respira');
    if (x.andar.distintos < 4) f.push('andar sem animação');
    if (x.atacar.distintos < 4) f.push('atacar sem animação');
    if (x.dano.distintos < 3) f.push('dano sem animação');
    if (x.facingSpawn > 0.05) f.push('não nasce de frente');
    if (mon.float && !(x.pairaY - x.morto.y > 0.28)) f.push('voador não paira (ou não desce morto)');
    if (!x.morto.parado) f.push('morto se mexe');
    if (x.timeout !== undefined) f.push('tempo esgotado na vista ' + x.timeout);
    // critérios do plano 7.2 (medidos para criaturas; aqui só registrados, à parte)
    x.plano72 = x.idle.media >= 0.05 && x.idle.max >= 0.10;
    out.monstros[mon.id] = x;
    if (f.length) out.falhas[mon.id] = f;
    if (p0 === null) p0 = await progs();
  }
  out.programas = { depoisDoPrimeiro: p0, fim: await progs() };
  const done = list.map(m => m.id).filter(id => out.monstros[id]);
  for (let i = 0; i < done.length; i += 5) {
    const ids = done.slice(i, i + 5), n = String(i / 5 + 1).padStart(2, '0');
    for (const [key, labels, nome] of [['dirs', ['frente (0)', 'lado (90)', 'costas (180)', 'lado (270)'], 'direcoes'], ['acts', ['andar', 'atacar', 'dano', 'morto'], 'acoes']]) {
      const s = await mainEval(page, sheet(ids, key, labels), 60000);
      if (s.ok) writeFileSync(path.join(outDir, `folha_${nome}_${OLD ? 'antes_' : ''}${n}.png`), Buffer.from(s.r.split(',')[1], 'base64'));
      else out.falhas['folha' + n] = [s.e.slice(0, 300)];
    }
  }
  if (!only.length) {
    const e = await mainEval(page, extras, 90000);
    out.extras = e.ok ? e.r : { erro: e.e.slice(0, 500) };
    const x = out.extras, f = [];
    if (!x.salvoOrc?.boneco || !(x.salvoOrc.pixels > 500)) f.push('mesa antiga sem o visual vivo');
    // o servidor completa a mídia com os campos padrão; o que foi salvo (tipo, id, v) não muda
    if (x.salvoOrc && !(x.salvoOrc.media.type === 'monster' && x.salvoOrc.media.id === 'orc' && x.salvoOrc.media.v === 1 && !x.salvoOrc.media.recipe)) f.push('mídia salva foi alterada');
    if (x.salvoOrc && Math.abs(x.salvoOrc.planoAspecto - x.salvoOrc.texturaAspecto) > 0.04 * x.salvoOrc.texturaAspecto) f.push('desenho deformado na mesa antiga');
    if (!(x.idDesconhecido?.pixels > 500)) f.push('id desconhecido não desenha');
    // V9 (3.3, pacote 4): o lobo deixou de ser arte única — é criatura desenhada (nunca boneco de gente), sem deformar
    if (!x.lobo?.criatura || !(x.lobo.pixels > 500) || Math.abs(x.lobo.planoAspecto - x.lobo.texturaAspecto) > 0.04 * x.lobo.texturaAspecto) f.push('fera (lobo) não é criatura desenhada');
    if (f.length) out.falhas.extras = f;
    const s = await mainEval(page, scene, 90000);
    await page.screenshot({ path: path.join(outDir, `cena_${OLD ? 'antes' : 'depois'}.png`) });
    out.cena = s.ok ? s.r : s.e.slice(0, 300);
  }
  out.pass = !Object.keys(out.falhas).length && (only.length > 0 || out.total === 29);
  return out;
};
