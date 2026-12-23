// V9 (3.3, pacote 5): prova sem navegador dos pintores da aranha, do morcego e do esqueleto. Um ctx de mentira mede a caixa do que
// é pintado em TODAS as animações × 8 direções × quadros × membros perdidos: nada fora do quadro, nenhum NaN/exceção, topo e pés em
// repouso, golpes e dano partindo/voltando ao repouso. Uso: node tools/qa/tests/y9_f3c_aranhas_node.mjs
const root = new URL('../../../public/js/characters/creatures/', import.meta.url);
const imp = p => import(new URL(p, root));
const { Pen, TAU } = await imp('core.js');
const { CREATURE_ANIMS } = await imp('spec.js');
const { spider, bat } = await imp('arthro.js');
const { skeleton } = await imp('skeleton.js');
const data = { spider: (await imp('data/spider.js')).default, bat: (await imp('data/bat.js')).default, skeleton: (await imp('data/skeleton.js')).default };
const list = [['aranha-gigante', 'spider', spider, {}], ['morcego-gigante', 'bat', bat, {}], ['esqueleto', 'skeleton', skeleton, { color: '#e8e0c8' }]];

function stubCtx() {
  const box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, nan: 0, sig: 0, n: 0 };
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) { box.nan++; return; }
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
    box.sig = (box.sig * 31 + Math.round(x * 4000) * 7 + Math.round(y * 4000)) % 2147483647; box.n++;
  };
  const noop = () => { };
  const ctx = {
    save: noop, restore: noop, setTransform: noop, beginPath: noop, closePath: noop, fill: noop, stroke: noop, clip: noop, fillRect: noop,
    moveTo: add, lineTo: add,
    quadraticCurveTo: (cx, cy, x, y) => { add((cx + x) / 2, (cy + y) / 2); add(x, y); },
    ellipse: (x, y, rx, ry) => { add(x - rx, y - ry); add(x + rx, y + ry); },
    arc: (x, y, r) => { add(x - r, y - r); add(x + r, y + r); },
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  return { ctx, box };
}
const lost = v => { const s = new Set(v ? v.split(',') : []); return { armL: s.has('aL'), armR: s.has('aR'), legL: s.has('lL'), legR: s.has('lR'), head: s.has('h'), handL: s.has('nL'), handR: s.has('nR') }; };

const fails = [], out = {};
for (const [id, fam, painter, extra] of list) {
  const sp = data[fam].spec, own = data[fam].ids[id];
  const r = { creature: fam, id, ...extra, ...own.colors };
  const H = 448, W = Math.round(H * sp.w / sp.u), k = Math.min(H / sp.u, W / sp.w), lw = Math.max(1.15 / k, 0.0062);
  const paint = (theta, anim, frame, limbs = '') => {
    const def = CREATURE_ANIMS[anim], n = def.frames, t = def.loop ? frame / n : n <= 1 ? 1 : frame / (n - 1);
    const { ctx, box } = stubCtx();
    const pen = new Pen(ctx, { theta, W, H, spec: sp });
    painter.paint(pen, r, { t, ph: t * TAU, frame, anim, det: 1, asym: own.asym, limbs: lost(limbs), data: data[fam] });
    pen.flush();
    return { ...box, top: -box.y0 + lw * 0.5, bottom: -box.y1 - lw * 0.5 };
  };
  const q = out[id] = { quadros: 0, maxX: 0, maxTop: 0, minBottom: 0 };
  const worst = {};
  for (const limbs of ['', 'aL,lL,h', 'aR,lR', 'nL,nR']) for (const [anim, def] of Object.entries(CREATURE_ANIMS)) {
    for (let d = 0; d < 8; d++) for (let f = 0; f < def.frames; f++) {
      if (limbs && (d % 2 || f % 3)) continue;
      let b;
      try { b = paint(d * TAU / 8, anim, f, limbs); } catch (e) { fails.push(`${id} ${anim} d${d} f${f} ${limbs}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); break; }
      q.quadros++;
      if (b.nan) fails.push(`${id} ${anim} d${d} f${f}: NaN`);
      const mx = Math.max(-b.x0, b.x1) + lw, top = b.top + lw, bot = b.bottom - lw;
      q.maxX = Math.max(q.maxX, +mx.toFixed(3)); q.maxTop = Math.max(q.maxTop, +top.toFixed(3)); q.minBottom = Math.min(q.minBottom, +bot.toFixed(3));
      const over = Math.max(mx - sp.w / 2, top - (sp.u - sp.g), -sp.g - bot);
      if (over > 0 && over > (worst[anim]?.over ?? -9)) worst[anim] = { over: +over.toFixed(3), d, f, limbs, x: +mx.toFixed(3), top: +top.toFixed(3), bot: +bot.toFixed(3) };
    }
  }
  if (Object.keys(worst).length) fails.push(`${id} fora do quadro (w/2=${sp.w / 2}, topo=${(sp.u - sp.g).toFixed(3)}, chão=${-sp.g}): ${JSON.stringify(worst)}`);
  const tops = [], feet = [];
  for (let d = 0; d < 8; d++) { const b = paint(d * TAU / 8, 'cr_idle', 0); tops.push(b.top); feet.push(b.bottom); }
  q.topo = [+Math.min(...tops).toFixed(3), +Math.max(...tops).toFixed(3)];
  q.pes = [+Math.min(...feet).toFixed(3), +Math.max(...feet).toFixed(3)];
  if (q.topo[0] < 1.05 || q.topo[1] > 1.25) fails.push(`${id}: topo em repouso ${q.topo}`);
  if (q.pes[0] < -0.02 || q.pes[1] > 0.02) fails.push(`${id}: pés ${q.pes}`);
  // determinismo, ciclos vivos e golpes a partir do repouso
  if (paint(1, 'cr_idle', 0).sig !== paint(1, 'cr_idle', 0).sig) fails.push(`${id}: quadro não determinista`);
  for (const anim of ['cr_idle', 'cr_walk', 'cr_run', 'cr_attack', 'cr_attack2', 'cr_hurt', 'cr_death']) {
    const n = CREATURE_ANIMS[anim].frames, sigs = new Set();
    for (let f = 0; f < n; f++) sigs.add(paint(0.8, anim, f).sig);
    q[anim] = sigs.size;
    if (sigs.size < Math.min(6, n)) fails.push(`${id}: ${anim} quase parado (${sigs.size} quadros distintos)`);
  }
  if (paint(0.8, 'cr_death', 11).sig !== paint(0.8, 'cr_dead', 0).sig) fails.push(`${id}: cr_dead difere do fim da morte`);
}
console.log(JSON.stringify(out));
console.log(fails.length ? `FALHOU ${fails.length}\n  ` + fails.join('\n  ') : 'PASS');
process.exit(fails.length ? 1 : 0);
