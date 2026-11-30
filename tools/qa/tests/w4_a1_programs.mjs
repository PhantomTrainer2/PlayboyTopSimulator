// W4 A1 (item 44): (1) programas de shader — nenhum NOVO depois de golpes com todos os estilos/armas (delta de renderer.info.programs
// numa mesma sessão, depois de aquecer); (2) caminho handLocal() com o IK da lâmina: ANIMS.atk_sword remendado com bladeAz/bladeEl
// → o eixo da empunhadura (grip) coincide com a direção pedida (< 0,5°).
//   node run.mjs http://localhost:3881 tests/w4_a1_programs.mjs out/w4_a1/programs > out/w4_a1/programs.json
import { mkdirSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await joinAsGM(page, base);
  const S = await arena(page, { tokens: [{ name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 }, { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 900 }] });
  const atk = S.ids.Espadachim, tgt = S.ids.Alvo;
  await look(page, [-1.4, 0, 0], { yaw: 0, dist: 3.4, height: 1.0, ty: 0.9, wait: 1500 });
  const snap = `const rd = window.vtt.engine.renderer; const snap = () => new Set(rd.info.programs.map(p => String(p.cacheKey)));`;
  const swing = async (w, st) => ev(page, `window.vtt.arms.attackTarget(${JSON.stringify(atk)}, ${JSON.stringify(tgt)}, { style: ${JSON.stringify(st)}, noDamage: true, approach: false, visibleRoll: false }); return 1;`);
  const combos = [['tpl:espada', ['slash', 'thrust', 'overhead']], ['tpl:machado', ['overhead', 'slash']], ['tpl:lanca', ['thrust']], ['tpl:adaga', ['thrust', 'slash']]];
  // aquecimento: uma passada completa
  for (const [w, styles] of combos) { await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, ${JSON.stringify(w)}); return 1;`); await sleep(3500); for (const st of styles) { await swing(w, st); await sleep(1600); } }
  await sleep(2000);
  const before = await ev(page, `${snap} window.__progBefore = snap(); return window.__progBefore.size;`);
  for (const [w, styles] of combos) { await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, ${JSON.stringify(w)}); return 1;`); await sleep(3500); for (const st of styles) { await swing(w, st); await sleep(1600); } }
  await sleep(2000);
  const prog = await ev(page, `${snap} const a = window.__progBefore, b = snap(); return { before: a.size, after: b.size, novos: [...b].filter(k => !a.has(k)).length };`);
  // IK da lâmina via handLocal (arma 3D acompanha o eixo pedido)
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(atk)}, 'tpl:espada'); return 1;`); await sleep(3500);
  const ik = await ev(page, `
    const app = window.vtt; const { ANIMS } = await import('/js/characters/anims.js');
    const ctl = app.scenes.view(${JSON.stringify(atk)}).custom.controller, def = ANIMS.atk_sword, orig = def.pose;
    const cases = [[0, 0.1], [0.6, 0.3], [-0.5, -0.4], [0.2, 1.2], [0.1, 2.3]];
    const out = [];
    for (const [az, el] of cases) {
      def.pose = (t, c) => { const p = orig(t, c); p.armR = { ...p.armR, bladeAz: az, bladeEl: el }; return p; };
      ctl._handCache?.clear();
      const f = ctl._hf; const keep = { anim: f.anim, frame: f.frame, dir: f.dir, flip: f.flip };
      f.anim = 'atk_sword'; f.frame = 5; f.dir = 0; f.flip = false;
      const L = ctl.handLocal('R'); const g = L.grip.slice();
      Object.assign(f, keep);
      const b = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      const n = Math.hypot(...g) || 1; const dot = (g[0] * b[0] + g[1] * b[1] + g[2] * b[2]) / n;
      out.push({ az, el, grip: g.map(v => +v.toFixed(3)), errDeg: +(Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI).toFixed(2) });
    }
    def.pose = orig; ctl._handCache?.clear();
    return out;`);
  return { pass: prog.novos === 0, prog, before, ik };
};
