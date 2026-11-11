// V7-Z (item 44): REGRAS da finalização, decididas no SERVIDOR (o cliente pode ser burlado pelo console):
//  - Ajustes "Glory kills" desligado → recusado (off);
//  - jogadora sem permissão sobre o atacante NPC → recusada ("Você não controla este token");
//  - alcance: alvo longe (arma de perto, 2,8 m) → far;
//  - execução manual: jogadora só com PV ≤ 25% (notLow com PV cheio); mestre executa com PV cheio;
//  - cooldown por atacante (gloryCooldown) → cool no 2º início;
//  - parede entre atacante e alvo → wall, com o motivo (criada no teste, depois de todos os outros passos).
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  const uid = await ev(J.page, `return window.vtt.store.user.id;`);
  // Heroi (da jogadora) em (0,0); Alvo em (1,4; 0); Longe a 8 m; Cheio em (-1,4; 0) com PV cheio; Npc (NPC) perto de Heroi e Cheio
  const S = await arena(page, {
    tokens: [
      { name: 'Heroi', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 40, owner: uid },
      { name: 'Alvo', kind: 'doll', at: [1.4, 0, 0], facing: Math.PI, hp: 4, hostile: true },
      { name: 'Longe', kind: 'doll', at: [0, 0, 8], facing: Math.PI, hp: 4, hostile: true },
      { name: 'Cheio', kind: 'doll', at: [-1.4, 0, 0], facing: Math.PI, hp: 40, hostile: true },
      { name: 'Npc', kind: 'doll', at: [-2.2, 0, 1.6], facing: 0, hp: 40, hostile: true },
    ],
  });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Heroi)}, 'tpl:espada'); await app.arms.equip(${JSON.stringify(I.Npc)}, 'tpl:espada');`);
  const start = (who, body) => ev(who, `return await window.vtt.socket.request('gore.glory.start', ${JSON.stringify(body)}).catch(e => ({ e: e.message }));`);
  const sid = S.sceneId;
  const at = (attackerId, targetId, extra = {}) => ({ sceneId: sid, attackerId, targetId, dmg: 99, ...extra });
  // 1) ajustes desligados
  await req(page, 'room.settings', { changes: { 'gore.glory': false, 'gore.gloryWho': 'all', 'gore.gloryCooldown': 0 } });
  out.off = await start(page, at(I.Heroi, I.Alvo));
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': false } });
  // 2) jogadora tenta executar com um NPC (sem dono) como atacante
  out.noPerm = await start(J.page, at(I.Npc, I.Heroi));
  // 3) alvo longe demais para arma de perto
  out.far = await start(page, at(I.Heroi, I.Longe));
  // 4) execução manual com PV cheio: jogadora recusada
  out.manualFullPlayer = await start(J.page, at(I.Heroi, I.Cheio, { manual: true, range: 2.8 }));
  // 5) cooldown: o 1º início (NPC bate no Heroi, que cai) é aceito; o 2º do mesmo atacante logo depois é recusado
  await req(page, 'room.settings', { changes: { 'gore.gloryCooldown': 30 } });
  out.first = await start(page, at(I.Npc, I.Heroi));
  await sleep(300);
  out.second = await start(page, at(I.Npc, I.Cheio, { manual: true, range: 2.8 }));
  await req(page, 'room.settings', { changes: { 'gore.gloryCooldown': 0 } });
  // 6) execução manual pelo MESTRE com PV cheio: aceita (o mestre pode quando quiser)
  out.manualFullGM = await start(page, at(I.Heroi, I.Cheio, { manual: true, range: 2.8 }));
  // 7) parede entre Heroi (0,0) e Alvo (1,4): criada agora (último passo que usa Heroi → Alvo)
  await ev(page, `const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('wall', { name: 'Parede QA', a: [0.7, -1.2], b: [0.7, 1.2], height: 3, thickness: 0.2 })]);
    await new Promise(r => setTimeout(r, 1500)); return 1;`);
  out.wall = await start(page, at(I.Heroi, I.Alvo));
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks = {
    off: !!out.off?.off,
    noPerm: /não controla/i.test(out.noPerm?.e || ''),
    far: !!out.far?.far,
    manualFullPlayerRefused: !!out.manualFullPlayer?.notLow,
    cooldown: !!out.first?.ok && !!out.second?.cool,
    manualFullGMOk: !!out.manualFullGM?.ok,
    wall: !!out.wall?.wall && /parede|porta|janela/i.test(out.wall.why || ''),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
