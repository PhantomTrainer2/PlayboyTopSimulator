// V9 (2.2e) — flip que falha ou queda numa LADEIRA: o personagem rola morro abaixo e toma dano acumulado.
// Ladeira determinística: piso ('floor') de 6 × 14 m inclinado ~31° (sobe para +z). Ficha dnd5e com 300 PV.
//  A) flip que falha no meio da ladeira (atravessado, olhando +x): hoje = 2 de dano fixo e deita no lugar.
//  B) queda de 4 m sobre a ladeira (soltando no ar acima dela).
//  C) controle: a mesma queda de 4 m no chão PLANO — não rola.
//  D) controle: flip que falha no chão plano — não rola (continua 2 de dano).
// Aceite (novo): A e B deslocam ≥ 1,5 m ladeira abaixo (−z) e o dano de A passa de 2; C e D deslocam < 0,4 m.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, maybeOld, watch, takeWatch, placeFollow, hpOf, chatLen, chatSince, T } from './y9_f2b_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = { old: await maybeOld(page) };
  await joinAsGM(page, base);
  await useDnd(page);
  const C = await mkChar(page, { name: 'Rolante', pos: [0, 0, 30], hp: 300 });
  const id = C.id;
  out.slope = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const ang = 0.55;
    await st.createEntities([createEntity('prop', { name: 'Ladeira', primitive: 'floor', params: { w: 6, d: 14, thickness: 0.3, material: 'dirt' }, position: [0, 14 / 2 * Math.sin(ang), 0], rotation: [-ang, 0, 0], collider: 'none' })]);
    await new Promise(r => setTimeout(r, 2500));
    const ys = [-5, -2, 0, 2, 5].map(z => +app.scenes.surfaceHeightAt(0, z, 12).toFixed(3));
    return { ang, deg: +(ang * 180 / Math.PI).toFixed(1), ys };`);
  await ev(page, `
    const app = window.vtt; const real = app.rules.check.bind(app.rules);
    window.__flipOk = false;
    app.rules.check = async (i, k, o) => { if (o?.action === 'flip') { await new Promise(r => setTimeout(r, 200)); return { ok: window.__flipOk, skipped: false, total: 5, dc: 12 }; } return real(i, k, o); };
    return 1;`);
  await watch(page, id);
  const yAt = z => ev(page, `return window.vtt.scenes.surfaceHeightAt(${z.x ?? 0}, ${z.z}, 14);`);

  const measure = async act => {
    const hp0 = await hpOf(page, C.actorId), c0 = await chatLen(page);
    await takeWatch(page);
    const start = await act();
    await sleep(4500);
    const w = await takeWatch(page);
    const hp1 = await hpOf(page, C.actorId);
    const last = w[w.length - 1] || {};
    const pose = await ev(page, `return window.vtt.store.entity(${JSON.stringify(id)}).pose || null;`);
    const chat = (await chatSince(page, c0)).slice(-2);
    await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(id)}, { pose: null }); return 1;`);
    await sleep(1700);
    return { start, final: [last.x, last.y, last.z], downhill: start ? +(start[2] - last.z).toFixed(3) : null, moved: start ? +Math.hypot(last.x - start[0], last.z - start[2]).toFixed(3) : null, dmg: hp0 - hp1, pose, chat };
  };
  const flipAt = (x, z) => async () => {
    const y = await yAt({ x, z });
    await placeFollow(page, id, [x, y, z], 0);
    await page.keyboard.press('Space'); await sleep(160);
    await page.keyboard.down('Control'); await sleep(60); await page.keyboard.up('Control');
    await sleep(1200);
    // o ponto de pouso (o flip congela no ar e cai quase no mesmo lugar)
    return ev(page, `const w = window.__W; const i = w.findIndex((s, k) => k > 5 && s.j === 0 && w[k - 1].j > 0); const s = i >= 0 ? w[i] : w[w.length - 1]; return [s.x, s.y, s.z];`);
  };
  const dropAt = (x, z, h) => async () => {
    const y = await yAt({ x, z });
    await placeFollow(page, id, [x, y, z], 0);
    await ev(page, `const app = window.vtt, B = window.__B, v = app.scenes.view(${JSON.stringify(id)});
      v.displayPos.y = ${y} + ${h}; v.targetPos.copy(v.displayPos);
      B.jumps.set(${JSON.stringify(id)}, { vy: 0, vx: 0, vz: 0, y: v.displayPos.y, t: 0, top: v.displayPos.y, fall: true, hurt: false }); v.dragging = true; return 1;`);
    await sleep(1400);
    return ev(page, `const w = window.__W; const i = w.findIndex((s, k) => k > 3 && s.j === 0 && w[k - 1].j > 0); const s = i >= 0 ? w[i] : w[w.length - 1]; return [s.x, s.y, s.z];`);
  };

  out.A = await measure(flipAt(0, 1));
  await page.screenshot({ path: `${outDir}/f2b-roll-A.png` });
  out.B = await measure(dropAt(0.5, 2, 4));
  out.C = await measure(dropAt(12, 0, 4));
  out.D = await measure(flipAt(12, 6));
  out.checks = {
    A_rola: out.A.downhill >= 1.5 && out.A.dmg > 2,
    B_rola: out.B.downhill >= 1.5,
    C_plano_parado: out.C.moved < 0.4,
    D_plano_parado: out.D.moved < 0.4 && out.D.dmg === 2,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = Object.fromEntries(Object.entries(out.checks).map(([k, v]) => [k, T(v)]));
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
