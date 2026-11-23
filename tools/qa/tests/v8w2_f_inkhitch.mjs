// V8-W2 F: A/B do 1º golpe com tinta (katana). Separa o custo da tinta do custo de pintar o quadro da animação de golpe:
// A) golpe com a tinta DESLIGADA (1º golpe deste boneco: pinta os quadros do ataque);
// B) golpe com a tinta LIGADA em outro boneco da mesma receita (quadros já pintados).
// Mede o pior quadro e os programas novos em cada janela.
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep } from './v5r_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [
    { name: 'Katana A', kind: 'doll', at: [-4, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo A', kind: 'doll', at: [-2.4, 0, 0], facing: Math.PI, hp: 300 },
    { name: 'Katana B', kind: 'doll', at: [2, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo B', kind: 'doll', at: [3.6, 0, 0], facing: Math.PI, hp: 300 },
  ] });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I['Katana A'])}, 'tpl:katana'); await app.arms.equip(${JSON.stringify(I['Katana B'])}, 'tpl:katana'); await new Promise(r => setTimeout(r, 4000)); return 1;`, 90000);
  const run = async (label, ink, who, tgt) => { out['settle_' + label] = await settleWarm(page); return ev(page, `
    const app = window.vtt; app.applyGraphics({ inkTrails: ${ink} });
    await new Promise(r => setTimeout(r, 1200));
    const p0 = app.engine.renderer.info.programs.length, ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 800));
    const before = ts.length;
    await app.arms.attackTarget(${JSON.stringify(who)}, ${JSON.stringify(tgt)}, { noDamage: true });
    await new Promise(r => setTimeout(r, 2000)); stop = true;
    const post = ts.slice(before), pre = ts.slice(2, before);
    return { label: ${JSON.stringify(label)}, ink: ${ink}, preMax: Math.round(Math.max(...pre)), postMax: Math.round(Math.max(...post)), postAvg: +(post.reduce((a, b) => a + b, 0) / post.length).toFixed(1), newPrograms: app.engine.renderer.info.programs.length - p0 };`, 60000); };
  const out = {};
  out.A = await run('golpe sem tinta, 1º deste boneco', false, I['Katana A'], I['Alvo A']);
  out.B = await run('golpe com tinta, 1º com tinta', true, I['Katana B'], I['Alvo B']);
  out.pass = out.B.postMax < 100 && out.B.newPrograms <= 3;
  return out;
};
