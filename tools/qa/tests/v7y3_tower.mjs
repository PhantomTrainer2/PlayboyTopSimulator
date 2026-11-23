// V7-Y3 (item 17) — torres entráveis com conteúdo (build/towers.js). Gera as três variantes (vigia, mago, prisão)
// lado a lado na mesa e confere: porta, escada entre andares, um cômodo por andar com móveis, baús, prisioneiro/guarda
// com ficha, telhado. Prints: y3_out_<kind>.png (de fora), y3_in_<kind>_<andar>.png (por dentro).
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep } from './v5l_lib.mjs';

const KINDS = [['vigia', -40], ['mago', 0], ['prisao', 40]];
export default async ({ page, outDir, base }) => {
  const out = { kinds: {} };
  await joinAsGM(page, base);
  const built = await ev(page, `
    const app = window.vtt, st = app.store;
    const { buildTower } = await import('/js/build/towers.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const { FLOOR_H } = await import('/js/engine/generators.js');
    const res = {};
    const ids = Object.keys(st.scene?.entities || {});
    if (ids.length) await st.deleteEntities(ids);
    let seed = 0;
    for (const [kind, X] of ${JSON.stringify(KINDS)}) {
      const extra = [];
      const people = (x, y, z, o = {}) => { const e = createEntity('token', { name: o.name || 'Ocupante', position: [x, y + 0.02, z], facing: o.facing ?? 0, disposition: 'neutral', level: o.level ?? 0, npc: { role: o.role || 'citizen', seed: 11 + (seed++), era: 'medieval', base: 'masc' }, vision: { enabled: false, range: 10, mode: 'normal' } }); extra.push(e); return e; };
      const t = buildTower({ kind, size: 'medium', seed: 'y3-' + kind, origin: [X, 0], facing: 0, locked: kind === 'prisao', banner: '#7a1420', people });
      const ents = [...t.ents, ...extra];
      for (let i = 0; i < ents.length; i += 300) await st.createEntities(ents.slice(i, i + 300));
      const byKind = {}; for (const e of ents) byKind[e.kind] = (byKind[e.kind] || 0) + 1;
      const propsPer = [0, 1, 2, 3].map(L => ents.filter(e => e.kind === 'prop' && (e.level ?? 0) === L).length);
      // W2: a mobília vem fundida em 'pack:tower-decor' (um item por móvel). Conta-se o conteúdo real: itens de mobília
      // (sem os pisos) + props soltos (baús, armários interativos, etc.) por andar. Pisos ('floor') ficam de fora.
      const furnPer = [0, 1, 2, 3].map(L => ents.filter(e => e.kind === 'prop' && (e.level ?? 0) === L).reduce((a, e) => {
        if (e.primitive === 'pack:tower-decor') return a + (e.params?.items || []).filter(i => i.id !== 'floor').length;
        if (e.name === 'Pisos da torre' || e.primitive === 'floor') return a;
        return a + 1;
      }, 0));
      const stairs = ents.filter(e => e.stairs).map(e => ({ from: e.stairs.fromLevel, to: e.stairs.toLevel, bottom: e.stairs.bottom, top: e.stairs.top }));
      const chests = ents.filter(e => e.interact?.type === 'chest').map(e => ({ name: e.name, n: e.interact.items.length, level: e.level ?? 0 }));
      // W2: contagem "expandida" = o mesmo jeito de contar que o teste antigo (cada piso/móvel era uma entidade) — cada
      // item de 'pack:tower-decor' conta como 1 entidade. Assim o n > 60 antigo vira n expandido > 20 por andar.
      const expN = ents.reduce((a, e) => a + (e.primitive === 'pack:tower-decor' ? (e.params?.items?.length || 0) : 1), 0);
      const npcs = ents.filter(e => e.kind === 'token').map(e => ({ name: e.name, role: e.npc?.role, level: e.level ?? 0, pos: e.position }));
      res[kind] = { X, W: t.W, floors: t.floors, H: t.H, n: ents.length, expN, byKind, propsPer, furnPer, stairs, chests, npcs, door: t.door ? { state: t.door.state, a: t.door.a, b: t.door.b, level: t.door.level } : null, FLOOR_H };
    }
    await new Promise(r => setTimeout(r, 2500));
    return res;
  `, 240000);
  for (const [kind, X] of KINDS) {
    const b = built[kind];
    const furn = b.furnPer.slice(0, b.floors).reduce((a, v) => a + v, 0);
    out.kinds[kind] = { kind, n: b.n, expN: b.expN, floors: b.floors, H: b.H, door: b.door, stairs: b.stairs.length, chests: b.chests.length, npcs: b.npcs.length, propsPer: b.propsPer, byKind: b.byKind, furnPer: b.furnPer.slice(0, b.floors), furn };
  }
  // vista de fora (frente = +Z, a porta)
  await look(page, [0, 6, 0], { yaw: 0, dist: 30, height: 9, aim: 0, wait: 2500 });
  await page.screenshot({ path: `${outDir}/y3_out_all.png` });
  await look(page, [0, 12, 0], { yaw: 30, dist: 26, height: 22, aim: 2, wait: 2500 });
  await page.screenshot({ path: `${outDir}/y3_top_all.png` });
  for (const [kind, X] of KINDS) {
    await look(page, [X, 5, 0], { yaw: 25, dist: 17, height: 3, aim: 3, wait: 2000 });
    await page.screenshot({ path: `${outDir}/y3_out_${kind}.png` });
  }
  // por dentro: cada andar, câmera num canto olhando para o centro da sala
  for (const [kind, X] of KINDS) {
    const b = built[kind];
    for (let L = 0; L < b.floors; L++) {
      const y = L * (b.FLOOR_H || 3) + 1.6; // W2: altura do andar vem da engine (FLOOR_H), não fixa em 3 m
      await look(page, [X + 0.6, y, 0.6], { yaw: 200, dist: 3.2, height: 0.2, aim: 0.2, wait: 1800 });
      await page.screenshot({ path: `${outDir}/y3_in_${kind}_${L}.png` });
    }
  }
  await sleep(500);
  // W2 (teto de 2 andares, TOWER_MAX_FLOORS = 2 em towers.js, decisão do dono; escada alta era instável):
  // critério de conteúdo por andar em vez de 3 andares e > 60 entidades isoladas (a mobília agora é fundida).
  // Passa se: 2 andares, porta, escada entre andares, baú, cada andar com mobília/conteúdo (>= 1 item) e, no total,
  // mais de 20 itens de conteúdo por andar (a mesma régua que os 60 de 3 andares antes).
  // Prisão: com 2 andares o piso de depósito (tower-store, onde fica o baú) sai da torre; o que a prisão mantém é a
  // cela + mirante, com prisioneiro e guarda. Por isso, para a prisão, vale ter 2 ocupantes no lugar do baú.
  out.criteria = 'floors===2; porta; stairs>=floors-1; baú>=1 (prisão: 2 ocupantes no lugar); furn[L]>=1 em todo andar; expN>20*floors';
  out.pass = Object.values(out.kinds).every(k => k.floors === 2 && k.door && k.stairs >= k.floors - 1
    && (k.chests >= 1 || (k.kind === 'prisao' && k.npcs >= 2))
    && k.furnPer.every(v => v >= 1) && k.expN > 20 * k.floors);
  return out;
};
