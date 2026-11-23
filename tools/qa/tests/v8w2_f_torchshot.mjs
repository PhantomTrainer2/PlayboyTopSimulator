// V8-W2 F (6): tiro com a lanterna acesa. Pistoleiro com lanterna na mão direita atira na pistola (ataque à distância):
// a animação de tiro toca, a mão da arma continua ancorada (handLocal), a lanterna continua acesa e no mesmo nó,
// o alvo reage e não há erro de página. Print: f-torchshot-*.png (quadros da sequência).
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';
import { filmstrip } from './v5l_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [
    { name: 'Pistoleira', kind: 'doll', at: [-3, 0, 0], facing: 0, hp: 30 },
    { name: 'Alvo', kind: 'doll', at: [2.5, 0, 0], facing: Math.PI, hp: 300 },
  ] });
  const I = S.ids;
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22.5, 'environment.timeSpeed': 0 });
    const g = { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' };
    await st.updateEntity(${JSON.stringify(I.Pistoleira)}, { gear: { flashlight: g } });
    await app.arms.equip(${JSON.stringify(I.Pistoleira)}, 'tpl:pistola');
    await new Promise(r => setTimeout(r, 3500)); return 1;`, 90000);
  await look(page, [-0.2, 0, 0], { yaw: 0, dist: 8, height: 1.4, wait: 1500 });
  const probe = `const app = window.vtt, v = app.scenes.view(${JSON.stringify(I.Pistoleira)}), c = v?.custom?.controller;
    let L = null; app.engine.scene.traverse(o => { if (o.isSpotLight && o.name === 'lanterna:' + ${JSON.stringify(I.Pistoleira)}) L = o; });
    return { anim: c?._hf?.anim || c?.curAnim || '', frame: c?._hf?.frame ?? -1, flash: c?.flash || '', hand: !!(c?.handLocal && c.handLocal('R')), lamp: !!L && L.visible !== false && L.intensity > 0, hurt: v?.e?.hp ?? null };`;
  const out = {};
  out.before = await ev(page, probe);
  // tira de quadros do tiro (relógio em passo fixo), com a lanterna acesa
  await filmstrip(page, `${outDir}/f-torchshot-seq.png`, { trigger: `window.vtt.arms.attackTarget(${JSON.stringify(I.Pistoleira)}, ${JSON.stringify(I.Alvo)}, { noDamage: true });`, n: 8, every: 2, skip: 0, crop: [0.15, 0.1, 0.7, 0.8], cols: 4, tw: 360 });
  // amostragem durante o tiro (rAF): anim, quadro, mão ancorada e lanterna
  out.during = await ev(page, `
    const app = window.vtt; const seen = []; const t0 = performance.now();
    const p = app.arms.attackTarget(${JSON.stringify(I.Pistoleira)}, ${JSON.stringify(I.Alvo)}, { noDamage: true });
    await new Promise(res => { const f = () => { const v = app.scenes.view(${JSON.stringify(I.Pistoleira)}), c = v?.custom?.controller;
      let L = null; app.engine.scene.traverse(o => { if (o.isSpotLight && o.name === 'lanterna:' + ${JSON.stringify(I.Pistoleira)}) L = o; });
      seen.push({ a: c?._hf?.anim || '', fr: c?._hf?.frame ?? -1, hand: !!(c?.handLocal && c.handLocal('R')), lamp: !!L && L.intensity > 0 });
      if (performance.now() - t0 < 1400) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    await p;
    const anims = [...new Set(seen.map(x => x.a))];
    return { anims, frames: seen.length, handFrames: seen.filter(x => x.hand).length, lampFrames: seen.filter(x => x.lamp).length, lampAll: seen.every(x => x.lamp) };`, 60000);
  await sleep(2000);
  out.after = await ev(page, probe);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks = {
    shootAnim: out.during.anims.some(a => /shoot|attack|atk_/.test(a)),
    handAnchored: out.during.frames > 0 && out.during.handFrames === out.during.frames,
    lampStaysOn: out.during.lampAll && out.after.lamp,
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
