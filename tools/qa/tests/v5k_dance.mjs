// V5-K (101): danças. Boneco pintado, personagem de PNG e imagem comum dançando (sincronizado para a jogadora);
// prints de frente e de lado; o token comum balança (medido); andar faz parar (cliente na hora + servidor limpa).
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, setup, look, anims, sleep } from './v5k_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await setup(page, { tokens: [
    { name: 'Boneca', kind: 'doll', at: [-2, 0, 0] }, { name: 'PNG', kind: 'png', at: [0, 0, 0] }, { name: 'Imagem', kind: 'image', at: [2, 0, 0] },
    { name: 'Boneco2', kind: 'doll', at: [-4, 0, 1] },
  ], tree: null });
  out.puppetOk = S.puppetOk;
  const ids = S.ids;
  await ev(page, `await window.vtt.social.dance(${JSON.stringify([ids.Boneca, ids.PNG, ids.Imagem])}, 'disco'); await window.vtt.social.dance([${JSON.stringify(ids.Boneco2)}], 'club'); return 1;`);
  await look(page, [-1, 0, 0], { yaw: 0, dist: 7.5, height: 0.6, wait: 2500 });
  out.during = await anims(page, ids);
  // o token comum balança: amplitude do giro e do pulo em 1,2 s
  out.imageFx = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(ids.Imagem)}); let r0 = 1, r1 = -1, y0 = 1, y1 = -1;
    for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 50)); const f = v.act.socFx || { roll: 0, dy: 0 }; r0 = Math.min(r0, f.roll); r1 = Math.max(r1, f.roll); y0 = Math.min(y0, f.dy); y1 = Math.max(y1, f.dy); }
    return { roll: +(r1 - r0).toFixed(3), dy: +(y1 - y0).toFixed(3) };`);
  await page.screenshot({ path: `${outDir}/dance-front.png` });
  await sleep(500);
  await page.screenshot({ path: `${outDir}/dance-front2.png` });
  await look(page, [-1, 0, 0], { yaw: 90, dist: 7.5, height: 0.6, wait: 2000 });
  await page.screenshot({ path: `${outDir}/dance-side.png` });
  // jogadora vê a mesma dança (estado no token)
  const pmsgs = [];
  const P = await joinAsPlayer(browser, base, room, 'Jogadora', pmsgs);
  await sleep(3000);
  out.playerSees = await anims(P.page, ids);
  out.playerSocial = await ev(P.page, `return window.vtt.store.entity(${JSON.stringify(ids.Boneca)})?.social || null;`);
  // andar: para na hora (anda → walk) e o servidor limpa o estado
  await ev(page, `await window.vtt.store.moveToken(${JSON.stringify(ids.Boneca)}, [-2, 0, 3.5], Math.PI / 2); await window.vtt.store.moveToken(${JSON.stringify(ids.Imagem)}, [2, 0, 3.5], Math.PI / 2); return 1;`);
  await sleep(250);
  out.walking = await anims(page, { Boneca: ids.Boneca });
  // espera parar (a máquina de teste roda a poucos quadros por segundo)
  for (let i = 0; i < 20; i++) { await sleep(400); out.after = await anims(page, ids); if (out.after.Boneca === 'idle') break; }
  out.fps = await ev(page, `const t0 = performance.now(); let n = 0; await new Promise(r => { const f = () => { n++; if (performance.now() - t0 > 1000) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }); return n;`);
  out.afterSocial = await ev(page, `const st = window.vtt.store; return { boneca: st.entity(${JSON.stringify(ids.Boneca)}).social || null, imagem: st.entity(${JSON.stringify(ids.Imagem)}).social || null, png: !!st.entity(${JSON.stringify(ids.PNG)}).social };`);
  for (let i = 0; i < 15; i++) { out.playerAfter = await anims(P.page, { Boneca: ids.Boneca, PNG: ids.PNG }); if (out.playerAfter.Boneca === 'idle') break; await sleep(400); }
  await look(page, [-1, 0, 1.5], { yaw: 0, dist: 8, height: 0.8, wait: 1500 });
  await page.screenshot({ path: `${outDir}/dance-after-walk.png` });
  await P.ctx.close();
  out.playerErrors = pmsgs.filter(m => /pageerror/.test(m));
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = out.during.Boneca === 'dance_disco' && (!S.puppetOk || out.during.PNG === 'dance_disco') && out.during.Boneco2 === 'dance_club'
    && out.imageFx.roll > 0.05 && out.imageFx.dy > 0.01
    && out.playerSees.Boneca === 'dance_disco' && out.playerSocial?.k === 'dance'
    && out.walking.Boneca !== 'dance_disco' && out.after.Boneca === 'idle' && !out.afterSocial.boneca && !out.afterSocial.imagem && out.afterSocial.png
    && out.playerAfter.Boneca === 'idle' && (!S.puppetOk || out.playerAfter.PNG === 'dance_disco')
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
