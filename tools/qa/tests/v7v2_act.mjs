// V7 pacote V2 (bloco 3) — atividades de NPC (feudal): confere no app que um monge parado recebe act_pray, um
// samurai act_sword e um morador act_sweep (sem NPC andando sozinho: só a animação do lugar muda). pass = os três
// recebem a atividade certa e nenhum erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { genMap } from './v5l_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); return 1;`, 120000);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    ${genMap('japan-feudal', 4, 'small')}
    return 1;`, 300000);
  await new Promise(r => setTimeout(r, 6000));
  const r = await mainEval(page, `
    const app = window.vtt, soc = app.social, out = {};
    const ents = (globalThis.__qaMap?.entities || []).filter(e => e.kind === 'token' && e.npc);
    const roles = {};
    for (const role of ['monk', 'samurai', 'resident', 'faithful']) {
      // NPC ocioso fictício (sem atividade social): o mod só olha o papel
      // o morador só varre em 1 de cada 3 (sorteio fixo por id): tenta alguns ids até achar um
      let a = null;
      for (let k = 0; k < 9 && !a; k++) { const e = { id: 'qa-' + role + k, kind: 'token', npc: { role } }; a = soc.animFor({ e, id: e.id }, e); }
      out[role] = a?.anim || null;
    }
    return out;`, 120000);
  const o = r.r || {};
  const pass = o.monk === 'act_pray' && o.samurai === 'act_sword' && o.resident === 'act_sweep' && !msgs.some(m => /pageerror/i.test(m));
  return { o, pass, errors: msgs.filter(m => /pageerror/i.test(m)).slice(0, 4) };
};
