// V5-L (41): rastro de tinta sumi-e nas armas japonesas.
// Bonecos pintados com katana, naginata e nodachi, imagem comum com wakizashi, boneco com espada (controle: sem tinta).
// Cada um golpeia um alvo (attackTarget noDamage = só animação/efeitos, pelo caminho real do efeito sincronizado).
// Confere: a fita nasce da lâmina NA MÃO (ponta da fita × ponta da lâmina no mesmo quadro), tem amostras suficientes,
// solta respingos, some depois; a espada comum continua com o arco branco; jogadora vê a tinta do golpe do mestre;
// desligado nos ajustes → arco branco. Prints: ink-seq-*.png (sequência do golpe), ink-all.png, ink-player.png.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, look, sleep, filmstrip } from './v5l_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const roomId = await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra';
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    await app.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' });
    const { createEntity } = await import('/js/shared/entities.js');
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
    const g = cv.getContext('2d'); g.fillStyle = '#7a2b2b';
    g.beginPath(); g.arc(128, 70, 42, 0, Math.PI * 2); g.fill();
    g.fillRect(84, 115, 88, 170); g.fillStyle = '#e0b48a'; g.fillRect(56, 120, 26, 150); g.fillRect(174, 120, 26, 150);
    g.fillStyle = '#2d3b55'; g.fillRect(88, 285, 34, 210); g.fillRect(134, 285, 34, 210);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const up = await app.uploadFile(new File([blob], 'ronin-qa.png', { type: 'image/png' }));
    const R = C.DEFAULT_RECIPE, f = Math.PI / 2;
    const doll = (name, x) => createEntity('token', { name, position: [x, 0, 0], facing: f, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } });
    const list = [doll('Katana', -4.5), doll('Naginata', -1.5), doll('Nodachi', 1.5), doll('Espada', 4.5),
      createEntity('token', { name: 'Wakizashi', position: [7.5, 0, 0], facing: f, media: { type: 'image', url: up.url }, size: [0.85, 1.7] })];
    for (const [i, x] of [-4.5, -1.5, 1.5, 4.5, 7.5].entries()) list.push(createEntity('token', { name: 'Alvo' + i, position: [x, 0, 1.6], facing: -f }));
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 1500));
    const by = n => Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === n)?.id || null;
    const ids = {}; for (const n of ['Katana', 'Naginata', 'Nodachi', 'Espada', 'Wakizashi', 'Alvo0', 'Alvo1', 'Alvo2', 'Alvo3', 'Alvo4']) ids[n] = by(n);
    await app.arms.equip(ids.Katana, 'tpl:katana');
    await app.arms.equip(ids.Naginata, 'tpl:naginata');
    await app.arms.equip(ids.Nodachi, 'tpl:nodachi');
    await app.arms.equip(ids.Espada, 'tpl:espada');
    await app.arms.equip(ids.Wakizashi, 'tpl:wakizashi');
    await new Promise(r => setTimeout(r, 3000));
    return ids;
  `, 120000);
  const ids = out.ids;
  await look(page, [1.5, 0, 0.6], { yaw: 0, dist: 11, height: 2.4, wait: 3000 });

  // golpe da katana: sequência de quadros + conferência fita × lâmina a cada quadro de captura
  const strike = async (who, tgt, style = 'slash') => ev(page, `
    const app = window.vtt, THREE = await import('three');
    const I = app.inkTrails; const s0 = { ...I.stats };
    const p = app.arms.attackTarget(${JSON.stringify(ids[who])}, ${JSON.stringify(ids[tgt])}, { noDamage: true, style: '${style}' });
    const errs = []; let frames = 0, maxN = 0;
    await new Promise(res => {
      const t0 = performance.now();
      const f = () => {
        const s = I.active.find(a => a.tokenId === ${JSON.stringify(ids[who])});
        if (s && s.r.n >= 2) {
          const it = app.arms.attachments.get(${JSON.stringify(ids[who])});
          const B = new THREE.Vector3(), T = new THREE.Vector3();
          if (I._bladeAt(s, B, T)) { const r = s.r, j = r.n - 1; errs.push(+r.T[j].distanceTo(T).toFixed(3)); }
          maxN = Math.max(maxN, s.r.n); frames++;
        }
        if (performance.now() - t0 < 900) requestAnimationFrame(f); else res();
      };
      requestAnimationFrame(f);
    });
    await p;
    const d = {}; for (const k in I.stats) d[k] = I.stats[k] - s0[k];
    return { d, frames, maxN, err: errs.length ? Math.max(...errs) : null, synth: I.active.some(a => a.synth) };`, 30000);

  // sequência do golpe (relógio em passo fixo; quadro a quadro): katana de lado/frente e naginata de cima
  const film = async (name, who, tgt, style, cam) => {
    await look(page, cam.T, { yaw: cam.yaw, dist: cam.dist, height: cam.h, wait: 1500 });
    await filmstrip(page, `${outDir}/${name}.png`, { trigger: `window.vtt.arms.attackTarget(${JSON.stringify(ids[who])}, ${JSON.stringify(ids[tgt])}, { noDamage: true, style: '${style}' });`, n: 12, every: 3, skip: 12, crop: cam.crop || [0.12, 0.05, 0.62, 0.85] });
    await sleep(2500);
  };
  await film('ink-seq-katana', 'Katana', 'Alvo0', 'slash', { T: [-4.5, 0, 0.8], yaw: -40, dist: 4.6, h: 2.4 });
  await film('ink-seq-katana-top', 'Katana', 'Alvo0', 'slash', { T: [-4.5, 0, 0.6], yaw: -20, dist: 4.5, h: 5.5 });
  await film('ink-seq-naginata', 'Naginata', 'Alvo1', 'overhead', { T: [-1.5, 0, 0.8], yaw: 75, dist: 5, h: 1.6 });
  await film('ink-seq-wakizashi', 'Wakizashi', 'Alvo4', 'slash', { T: [7.5, 0, 0.8], yaw: -40, dist: 4.6, h: 2.6 });
  if (process.env.FILM_ONLY) return out;
  await look(page, [1.5, 0, 0.6], { yaw: 0, dist: 11, height: 2.4, wait: 800 });
  out.katana = await strike('Katana', 'Alvo0', 'slash');
  out.naginata = await strike('Naginata', 'Alvo1', 'overhead');
  out.nodachi = await strike('Nodachi', 'Alvo2', 'slash');
  out.wakizashi = await strike('Wakizashi', 'Alvo4', 'thrust');
  out.espada = await strike('Espada', 'Alvo3', 'slash');
  // todos juntos para o print
  await ev(page, `const app = window.vtt; const I = ${JSON.stringify(ids)};
    app.arms.attackTarget(I.Katana, I.Alvo0, { noDamage: true }); app.arms.attackTarget(I.Naginata, I.Alvo1, { noDamage: true, style: 'overhead' });
    app.arms.attackTarget(I.Nodachi, I.Alvo2, { noDamage: true }); app.arms.attackTarget(I.Wakizashi, I.Alvo4, { noDamage: true }); app.arms.attackTarget(I.Espada, I.Alvo3, { noDamage: true }); return 1;`);
  await look(page, [1.5, 0, 0.6], { yaw: -25, dist: 12, height: 3, wait: 0 });
  await sleep(430);
  await page.screenshot({ path: `${outDir}/ink-all.png` });
  await sleep(2500);
  out.after = await ev(page, `const I = window.vtt.inkTrails; return { busy: I.ribbons.filter(r => r.busy).length, active: I.active.length, dropsVisible: I.drops.visible };`);
  // jogadora vê
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await ev(P.page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(-4.5, 2.2, 5); app.cameras.controls.target.set(-4.5, 1, 0.6); app.cameras.controls.update(); return 1;`);
  await sleep(2500);
  const s0 = await ev(P.page, `return { ...window.vtt.inkTrails.stats };`);
  await ev(page, `window.vtt.arms.attackTarget(${JSON.stringify(ids.Katana)}, ${JSON.stringify(ids.Alvo0)}, { noDamage: true }); return 1;`);
  await sleep(380);
  await P.page.screenshot({ path: `${outDir}/ink-player.png` });
  await sleep(1200);
  const s1 = await ev(P.page, `return { ...window.vtt.inkTrails.stats };`);
  out.player = { strokes: s1.strokes - s0.strokes, samples: s1.samples - s0.samples };
  await P.ctx.close();
  // desligado nos ajustes → arco branco (nenhuma pincelada nova)
  out.off = await ev(page, `const app = window.vtt; const I = app.inkTrails; app.applyGraphics({ inkTrails: false }); const n0 = I.stats.strokes;
    await app.arms.attackTarget(${JSON.stringify(ids.Katana)}, ${JSON.stringify(ids.Alvo0)}, { noDamage: true }); await new Promise(r => setTimeout(r, 500));
    const n1 = I.stats.strokes; app.applyGraphics({ inkTrails: true }); return { strokes: n1 - n0 };`);
  out.programs = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const okJp = k => out[k].d.strokes === 2 && out[k].maxN >= 4 && out[k].d.drops > 5;
  out.pass = okJp('katana') && okJp('naginata') && okJp('nodachi') && okJp('wakizashi') && out.katana.err !== null && out.katana.err < 0.05 && out.naginata.err < 0.05
    && out.espada.d.strokes === 1 && out.espada.d.drops === 0 /* W4 (44): espada de boneco = rastro de aço (sem gotas), não mais arco branco */ && out.after.busy === 0 && out.player.strokes === 2 && out.player.samples >= 4 && out.off.strokes === 0 && !out.errors.length;
  return out;
};
