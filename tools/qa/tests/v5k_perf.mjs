// V5-K: custo por quadro das animações sociais com muitos tokens (24 bonecos + 24 imagens dançando/conversando/
// andando com estilo): tempo de app.social.animFor e da camada procedural por token, programas de shader antes/depois
// (nada recompila: só transformações e quadros pintados no worker) e quadros por segundo.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, look, sleep } from './v5k_lib.mjs';

export default async ({ page, base, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const tokens = [];
  for (let i = 0; i < 24; i++) tokens.push({ name: 'D' + i, kind: 'doll', at: [(i % 8) * 1.4 - 5, 0, Math.floor(i / 8) * 1.6 - 2] });
  for (let i = 0; i < 24; i++) tokens.push({ name: 'I' + i, kind: 'image', at: [(i % 8) * 1.4 - 5, 0, Math.floor(i / 8) * 1.6 + 3] });
  const S = await setup(page, { tree: null, wallZ: -9, tokens });
  const ids = Object.values(S.ids);
  await look(page, [0, 0, 1], { yaw: 0, dist: 16, height: 6, wait: 2500 });
  const base0 = await ev(page, `const app = window.vtt; await new Promise(r => setTimeout(r, 1500)); return { programs: app.engine.renderer.info.programs?.length || 0 };`);
  const fps = () => ev(page, `const t0 = performance.now(); let n = 0; await new Promise(r => { const f = () => { n++; if (performance.now() - t0 > 2000) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }); return Math.round(n / 2);`);
  out.fpsBefore = await fps();
  // metade dança, um terço conversa em grupos de 3, o resto com estilo de andar
  await ev(page, `const so = window.vtt.social, I = ${JSON.stringify(ids)};
    await so.dance(I.filter((_, i) => i % 3 === 0), 'samba');
    for (let i = 1; i + 3 < I.length; i += 9) await so.talk([I[i], I[i + 1] , I[i + 3]].filter(Boolean), ['pleasant', 'tense', 'unpleasant'][i % 3]);
    await so.setWalkStyle(I.filter((_, i) => i % 3 === 2), 'swagger');
    return 1;`, 120000);
  await sleep(4000);
  out.fpsAfter = await fps();
  out.cost = await ev(page, `const app = window.vtt, S = await import('/js/actions/social.js');
    const views = app.scenes.tokens(), cam = app.engine.camera;
    const N = 300; let t0 = performance.now();
    for (let k = 0; k < N; k++) for (const v of views) app.social.animFor(v, v.e);
    const anim = (performance.now() - t0) / N / views.length * 1000;
    t0 = performance.now();
    for (let k = 0; k < N; k++) for (const v of views) S.tickBillboard(app, v, 0.016, cam);
    const bill = (performance.now() - t0) / N / views.length * 1000;
    return { tokens: views.length, animForUs: +anim.toFixed(2), billboardUs: +bill.toFixed(2), programs: app.engine.renderer.info.programs?.length || 0 };`);
  out.programsBefore = base0.programs;
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  // menos de 5 µs por token por quadro nas duas camadas e nenhum programa novo
  out.pass = out.cost.animForUs < 5 && out.cost.billboardUs < 5 && out.cost.programs <= base0.programs && !out.pageErrors.length;
  return out;
};
