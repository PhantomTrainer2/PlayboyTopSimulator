// V9 (2.2d/2.2e) — rolamento que termina numa BORDA e cai: o dano do rolamento e o da queda da borda somam (antes o anti-repetição de
// 1,5 s do servidor engolia a queda). Ladeira de 31° cuja ponta de baixo fica 4 m acima do chão; a jogada começa com uma queda em cima dela.
// Uso (em tools/qa): node run.mjs http://localhost:3460 tests/y9_f2b_rolledge.mjs out/y9f2b
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, watch, takeWatch, placeFollow, hpOf, chatLen, chatSince } from './y9_f2b_lib.mjs';

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await useDnd(page);
  const C = await mkChar(page, { name: 'Rolante', pos: [0, 0, 30], hp: 300 });
  const id = C.id;
  const out = {};
  out.slope = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const ang = 0.55, lift = 4;
    await st.createEntities([createEntity('prop', { name: 'Ladeira alta', primitive: 'floor', params: { w: 6, d: 12, thickness: 0.3, material: 'dirt' }, position: [0, 6 * Math.sin(ang) + lift, 0], rotation: [-ang, 0, 0], collider: 'none' })]);
    for (let i = 0; i < 120 && app.scenes.surfaceHeightAt(0, -1, 20) < 3; i++) await new Promise(r => setTimeout(r, 250)); // espera a ladeira carregar
    await new Promise(r => setTimeout(r, 1500));
    return { ys: [-4.9, -2, 0, 2].map(z => +app.scenes.surfaceHeightAt(0, z, 20).toFixed(3)), ground: app.scenes.surfaceHeightAt(0, -7, 20) };`);
  await watch(page, id);
  const y = await ev(page, `return window.vtt.scenes.surfaceHeightAt(0, -1, 20);`);
  await placeFollow(page, id, [0, y, -1], 0);
  const hp0 = await hpOf(page, C.actorId), c0 = await chatLen(page);
  await takeWatch(page);
  await ev(page, `const app = window.vtt, B = window.__B, v = app.scenes.view(${JSON.stringify(id)});
    v.displayPos.y = ${y} + 4; v.targetPos.copy(v.displayPos);
    B.jumps.set(${JSON.stringify(id)}, { vy: 0, vx: 0, vz: 0, y: v.displayPos.y, t: 0, top: v.displayPos.y, fall: true, hurt: false }); v.dragging = true; return 1;`);
  await sleep(7000);
  const w = await takeWatch(page);
  const last = w[w.length - 1] || {};
  out.rolled = w.some(s => s.s);
  out.final = [last.x, last.y, last.z];
  out.lost = hp0 - (await hpOf(page, C.actorId));
  out.chat = await chatSince(page, c0);
  const dmg = re => out.chat.filter(t => re.test(t)).map(t => Number(/sofreu \*\*(\d+)\*\*/.exec(t)?.[1]) || 0);
  out.roll = dmg(/ladeira abaixo/);
  out.fall = dmg(/caiu de [\d,]+ m/);
  out.checks = [
    { n: 'rolou a ladeira e terminou no chão lá embaixo', ok: out.rolled && last.y < 0.3, d: out.final },
    { n: 'um relatório de rolamento (a queda em cima da ladeira + o rolado)', ok: out.roll.length === 1 && out.roll[0] > 0, d: out.roll },
    { n: 'um relatório da queda da borda', ok: out.fall.length === 1 && out.fall[0] > 0, d: out.fall },
    { n: 'PV perdido = soma das duas causas', ok: out.lost === out.roll.reduce((a, b) => a + b, 0) + out.fall.reduce((a, b) => a + b, 0) && out.lost > 0, d: out.lost },
  ];
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.checks.every(c => c.ok) && !out.errors.length;
  return out;
};
