// V7-Z (item 44): INTERRUPTOR GERAL 'Gore' (gore.master) e botão "Executar" no menu do alvo.
//  - master desligado: finalização recusada (off), membro arrancado recusado pelo servidor, sangue zerado no cliente;
//  - master ligado de novo: finalização volta;
//  - "Executar" aparece no menu de botão direito de um alvo quando há um token selecionado que a jogadora controla.
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': false, 'gore.gloryCooldown': 0, 'gore.master': true } });
  const S = await arena(page, { tokens: [
    { name: 'Heroi', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 30 },
    { name: 'Alvo', kind: 'doll', at: [1.2, 0, 0], facing: Math.PI, hp: 4, hostile: true },
  ] });
  const I = S.ids, sid = S.sceneId;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Heroi)}, 'tpl:espada'); return 1;`);
  const start = () => ev(page, `return await window.vtt.socket.request('gore.glory.start', { sceneId: ${JSON.stringify(sid)}, attackerId: ${JSON.stringify(I.Heroi)}, targetId: ${JSON.stringify(I.Alvo)}, dmg: 99, range: 2.8 }).catch(e => ({ e: e.message }));`);
  const limb = () => ev(page, `return await window.vtt.socket.request('gore.limb', { sceneId: ${JSON.stringify(sid)}, tokenId: ${JSON.stringify(I.Alvo)}, limbs: ['armR'], force: true }).catch(e => ({ e: e.message }));`);
  await req(page, 'room.settings', { changes: { 'gore.master': false } });
  out.offStart = await start();
  out.offLimb = await limb();
  out.offSpurt = await ev(page, `return window.vtt.store.state?.settings?.gore?.master;`);
  await req(page, 'room.settings', { changes: { 'gore.master': true } });
  await sleep(600);
  // menu de botão direito: Executar com o Heroi selecionado (o alvo é o token clicado)
  await ev(page, `const app = window.vtt; app.interaction.select([${JSON.stringify(I.Heroi)}]); return 1;`);
  await sleep(300);
  out.menu = await ev(page, `const app = window.vtt, e = app.store.entity(${JSON.stringify(I.Alvo)}); const items = []; for (const fn of app.contextMenuProviders) { try { items.push(...(fn({ entity: e, point: null }) || [])); } catch (err) { items.push({ err: err.message }); } } return items.map(i => i.label || i.header || i.err || '?');`);
  out.onStart = await start(); // depois do menu (a finalização marca o alvo e some o Executar)
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks = {
    offStart: !!out.offStart?.off,
    offLimb: /desligou o gore/i.test(out.offLimb?.e || ''),
    onStart: !!out.onStart?.ok,
    executar: (out.menu || []).some(l => /^Executar/.test(String(l))),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
