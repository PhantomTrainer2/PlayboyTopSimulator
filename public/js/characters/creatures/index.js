// V9 (3.3): pintor das criaturas — escolhe a família e desenha um quadro. Mesma entrada do boneco (painter.js chama daqui).
import { Pen, TAU } from './core.js';
import { CREATURE_ANIMS, CREATURE_DATA } from './spec.js';
import { dragon, hydra } from './dragon.js';
import { brute } from './brute.js';
import { quadruped } from './quadruped.js';
import { spider, bat } from './arthro.js';
import { eye, mimic, cube, elemental } from './amorph.js';
import { skeleton } from './skeleton.js';

export const PAINTERS = { dragon, hydra, quadruped, brute, spider, bat, eye, mimic, cube, elemental, skeleton };

/** Membros perdidos ('aL,aR,lL,lR,h,nL,nR', a mesma chave do boneco). */
function lostLimbs(v) {
  const s = new Set(typeof v === 'string' && v ? v.split(',') : []);
  return { armL: s.has('aL'), armR: s.has('aR'), legL: s.has('lL'), legR: s.has('lR'), head: s.has('h'), handL: s.has('nL'), handR: s.has('nR') };
}

/**
 * Pinta um quadro da criatura em ctx (limpo). opts: { theta, anim, frame, W, H, limbs, plain (apaga os detalhes assimétricos: teste) }.
 * Devolve os metadados da animação.
 */
export function paintCreature(ctx, r, opts = {}) {
  const data = CREATURE_DATA[r.creature] || CREATURE_DATA.brute;
  const W = opts.W || ctx.canvas.width, H = opts.H || ctx.canvas.height;
  const anim = CREATURE_ANIMS[opts.anim] ? opts.anim : 'cr_idle', def = CREATURE_ANIMS[anim], n = def.frames;
  const frame = def.loop ? (((opts.frame || 0) % n) + n) % n : Math.max(0, Math.min(n - 1, opts.frame || 0));
  const t = def.loop ? frame / n : n <= 1 ? 1 : frame / (n - 1);
  const pen = new Pen(ctx, { theta: opts.theta || 0, W, H, spec: data.spec });
  const asym = opts.plain ? {} : data.ids[r.id]?.asym || {};
  PAINTERS[data.family].paint(pen, r, { t, ph: t * TAU, frame, anim, det: H >= 560 ? 2 : H >= 300 ? 1 : 0, asym, limbs: lostLimbs(opts.limbs), data });
  pen.flush();
  return { name: anim, seat: false, lying: !!def.lying, anchorY: 0 };
}
