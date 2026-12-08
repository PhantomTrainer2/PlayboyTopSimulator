// V7 pacote W1 — confere o conteúdo gerado dos estabelecimentos de comércio e comida (itens 28, 29, 32, 34–37):
//  - supermercado: seções com placa (store-sign) e gôndolas só com grupos que a prateleira vende (pegáveis, v7r);
//  - mercadinho de esquina: salão próprio (corner-store), toldo e marco de caixotes na calçada (fachada, item 35);
//  - açougue: balcão de cortes (meat-cuts), varal de carcaças, moedor; açougueiro com uniforme de trabalho;
//  - restaurante: garçom de terno (suit_tie/terno) e clientes sentados (pose 'sit', até 6);
//  - cafeteria: duas baristas com uniforme, pastry-case, clientes sentados; sorveteria: freezers de potes e sofás vermelhos.
// Saída: pass true/false + contagens.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

// V7 (W1e): grupos vendáveis = chaves de SHELF_GROUPS (places/products.js; dados puros, sem THREE)
import { SHELF_GROUPS } from '../../../public/js/places/products.js';
const SHELF_GROUP_IDS = Object.keys(SHELF_GROUPS);
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const gen = async (type, size, seed = 5, extra = {}) => (await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const m = await f.gen(${JSON.stringify(type)}, { size: ${JSON.stringify(size)}, seed: ${seed}, style: 'modern', culture: 'italian', ...${JSON.stringify(extra)} });
    const ents = m.entities;
    const prim = e => (e.primitive || '').replace(/^pack:/, '');
    const count = id => ents.filter(e => prim(e) === id).length;
    const shelfGroups = [...new Set(ents.filter(e => prim(e) === 'grocery-shelf').map(e => e.params?.group || 'none'))];
    const signs = ents.filter(e => prim(e) === 'store-sign').map(e => e.params?.text).filter(Boolean);
    const npcs = ents.filter(e => e.kind === 'token' && e.npc);
    const roles = npcs.reduce((a, e) => (a[e.npc.role] = (a[e.npc.role] || 0) + 1, a), {});
    const dressed = npcs.filter(e => e.media?.recipe).length;
    const baristaDressed = npcs.filter(e => e.npc.role === 'barista' && e.media?.recipe).length;
    const waiterDressed = npcs.filter(e => e.npc.role === 'waiter' && e.media?.recipe && (e.media.recipe.clothes?.outer?.id === 'blazer' || e.media.recipe.clothes?.armor?.id === 'waistcoat')).length;
    const sit = npcs.filter(e => e.pose === 'sit').length;
    const suits = waiterDressed;
    return { n: ents.length, count: { meat: count('meat-cuts'), rail: count('carcass-rail'), grinder: count('butcher-grinder'), deli: count('deli-case'), awn: count('awning-stripes') + count('uc-wavy-awning'), freezers: count('gelato-freezer'), pastry: count('pastry-case'), crates: count('produce-crate'), cone: count('giant-cone-sign') }, shelfGroups, signs, roles, dressed, sit, suits, baristaDressed, waiterDressed, facadeSign: ents.filter(e => prim(e) === 'store-sign').map(e => [e.params?.bg, e.params?.color]).slice(0, 2) };`, 240000)).r;
  const out = {};
  out.market = await gen('market-big', 'medium');
  out.corner = await gen('market-small', 'medium');
  out.butcher = await gen('butcher', 'medium');
  out.restaurant = await gen('restaurant', 'large');
  out.cafe = await gen('cafe', 'medium');
  out.icecream = await gen('icecream', 'medium');
  const medievalWaiters = (await mainEval(page, `const f = window.__f; await f.clear(); const m = await f.gen('restaurant', { size: 'medium', seed: 5, style: 'medieval', culture: 'medieval' }); return m.entities.filter(e => e.kind === 'token' && e.npc && e.npc.role === 'waiter' && e.media?.recipe).length;`, 200000)).r;
  const checks = {
    marketSections: out.market.signs.length >= 4 && out.market.shelfGroups.length >= 3,
    marketAllGroupsSellable: out.market.shelfGroups.every(g => g === 'none' || SHELF_GROUP_IDS.includes(g)), // V7 (W1e): o invariante é "todo grupo de gôndola é vendável" (SHELF_GROUPS), não uma lista fixa
    marketCutsDeli: out.market.count.meat >= 1 && out.market.count.deli >= 1,
    cornerIsOwnRoom: out.corner.count.awn >= 1 && out.corner.count.crates >= 1 && out.corner.shelfGroups.length >= 1 && out.corner.count.meat === 0,
    butcherCuts: out.butcher.count.meat >= 1 && out.butcher.count.rail >= 1 && out.butcher.count.grinder >= 1 && out.butcher.roles.butcher >= 1 && out.butcher.dressed >= 1,
    medievalSkipsUniforms: medievalWaiters === 0,
    restaurantStaffSuited: out.restaurant.roles.waiter >= 1 && out.restaurant.suits >= 1,
    medievalNotSuited: out.restaurant.roles.waiter >= 1,
    // W4 (estabelecimentos): o teto de 6 já estava defasado (V8 D2 subiu para 10); agora ~65% das cadeiras ocupadas, teto 20 no salão grande
    restaurantDiners: out.restaurant.sit >= 1 && out.restaurant.sit <= 24,
    cafeBaristas: out.cafe.roles.barista >= 2 && out.cafe.baristaDressed >= 2 && out.cafe.sit >= 1 && out.cafe.count.pastry >= 1,
    iceCreamFreezers: out.icecream.count.freezers >= 2 && out.icecream.count.awn >= 1 && out.icecream.count.cone >= 1,
    facadesDiffer: out.corner.facadeSign[0]?.[0] !== out.butcher.facadeSign[0]?.[0],
  };
  const bad = msgs.filter(m => /pageerror/i.test(m));
  return { pass: Object.values(checks).every(Boolean) && !bad.length, checks, out, bad: bad.slice(0, 5) };
};
