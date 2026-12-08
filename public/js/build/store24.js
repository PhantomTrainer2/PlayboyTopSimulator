// V8 (U-C, 6.2 item 8) — LOJA 24H (conveniência): fachada toda envidraçada (vitrines corridas de piso quase ao teto, montantes de
// alumínio), faixa LED contínua, placa "24H" brilhante (emissiva HDR) e placa lateral, interior REAL visível de fora (geladeiras de
// vidro iluminadas com latas, gôndolas de produtos, balcão com caixa, painéis de LED no forro, luz de 5000 K), ATM ao lado da
// entrada e lixeira interativa na calçada. Registro: 🏠 'store24' (mapa/ferramenta de estabelecimentos) e EXTRA_BUILDINGS.store24
// (lote da cidade: 10,5 × 9 m, o mesmo da cafeteria — U-A usa exatamente este id). Peças: places/assetsUC.js; fachada: places/ucDecor.js.
// Só dados (sem THREE). Nenhum interior falso nas vitrines: o cartão olha para fora e taparia as prateleiras de verdade.
import { registerRoomType, registerFootprints, makeRng, bySize, Builder, buildFromPlan, EXTRA_BUILDINGS } from '../engine/generators.js';
import { assemble, registerEstablishment } from './establishments.js';
import { applyFacade } from './facades.js';
import { SHOPS } from './catalog.js';
import { counterAt, npc, warm, NAMES } from '../places/gen.js';
import { KEL } from '../places/assetsUC.js';
import { decorStore24 } from '../places/ucDecor.js';

registerFootprints({ 'gondola-24h': [1.2, 0.8, 0, 'Gôndola da loja 24h', 'box'] });

const TITLES = ['Mercado 24h Estrela', 'Conveni 24h', 'Loja 24h Meia-Noite', 'Quik 24 Horas', 'Parada 24h'];
const shopItems = () => { const seen = new Set(), out = []; for (const x of [...SHOPS.market.modern, ...SHOPS.snacks.modern]) if (!seen.has(x.id)) { seen.add(x.id); out.push(x); } return out; };

/** Salão da loja 24h: caixa perto da porta, geladeiras de vidro no fundo e laterais, gôndolas ao centro, frente livre (vidro). */
function furnishStore24(ctx) {
  const { F, R } = ctx;
  const i = F.inner, w = i.x1 - i.x0, d = i.z1 - i.z0;
  const name = ctx.plan?.shopName || ctx.plan?.title || 'Loja 24h';
  const shop = { kind: 'market', name, style: 'modern', items: shopItems() };
  F.reserve({ x0: i.x0, x1: i.x1, z0: i.z1 - 0.55, z1: i.z1 }); // a frente de vidro fica livre: nada tapa a vista de fora
  const p = counterAt(ctx, 'shop-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Caixa da loja 24h', gap: 1.3 }, ['left', 'right']);
  if (p) npc(ctx, p.nx, p.nz, p.rot, `Atendente ${R.pick(NAMES)}`, 'cashier', shop);
  // geladeiras iluminadas: parede do fundo primeiro, depois as laterais (altura 2,2 m: não tapam janelas porque o fundo não tem)
  let nc = 0;
  for (const sides of [['back'], ['back'], ['back'], ['back'], ['left', 'right'], ['left', 'right']]) { if (nc >= (ctx.area > 45 ? 6 : 4)) break; if (F.wallItem('uc-cooler', { sides })) nc++; }
  F.wallItem('vending-machine', { sides: ['left', 'right'] });
  // gôndolas back-to-back (duas faces) no centro: produtos dos dois lados
  const gz = (i.z0 + i.z1) / 2 + 0.3;
  const groups = ['snacks', 'pantry', 'hygiene', 'japan'];
  for (let a = 0, x = i.x0 + 1.9; x <= i.x1 - 1.6 && a < (w > 11 ? 4 : 2); x += 1.9, a++) {
    const box = { x0: x - 0.7, x1: x + 0.7, z0: gz - 0.55, z1: gz + 0.55 };
    if (!F.fits(box)) continue;
    F.reserve(box);
    F.deco('product-shelf', x, gz + 0.2, 0, { params: { group: groups[(a * 2) % groups.length], color: '#e9edf1' }, collider: 'box' });
    F.deco('product-shelf', x, gz - 0.2, Math.PI, { params: { group: groups[(a * 2 + 1) % groups.length], color: '#e9edf1' }, collider: 'box' });
  }
  F.wallItem('trash-can', { sides: ['left', 'right'] });
  // painéis de LED no forro (emissivo) e 1–2 clientes olhando as prateleiras
  F.deco('uc-ceiling-leds', (i.x0 + i.x1) / 2, (i.z0 + i.z1) / 2, 0, { y: 2.96, params: { w: r2(Math.max(2, w - 1.4)), d: r2(Math.max(2, d - 1.4)), rows: Math.max(2, Math.round(d / 2.2)), color: KEL.k5000, i: 2.8 } });
  if (ctx.o?.npcs !== false) for (let k = 0; k < (ctx.area > 45 ? 2 : 1); k++) { const nm = `Cliente ${R.pick(NAMES)}`; npc(ctx, i.x0 + 1.3 + k * 3.2, gz + 1.3, Math.PI, nm, 'customer'); }
}
const r2 = v => Math.round(v * 100) / 100;
registerRoomType('store24-floor', { label: 'Loja 24h', hub: true, vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish: furnishStore24, lights: ctx => warm(ctx, ctx.area > 45 ? 2 : 1, { kelvin: 5000, intensity: 4.5, distance: 9, name: 'Luz da loja 24h' }) });

/** Frente (salão) + fundos (depósito e banheiro). zb = divisória; o salão ocupa de zb até a rua. */
const rooms = (W, D, backD, front) => { const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + backD; return [{ x0, x1, z0: zb, z1, type: front, storefront: true }, { x0, x1: 0, z0, z1: zb, type: 'stockroom' }, { x0: 0, x1, z0, z1: zb, type: 'restroom' }]; };

function genStore24(o, R) {
  const W = bySize(o, [11, 13.5, 16]), D = bySize(o, [12, 14, 17]);
  const title = R.pick(TITLES);
  return assemble({ ...o, style: 'modern' }, R, { W, D, floors: [{ rooms: rooms(W, D, 3, 'store24-floor') }], entrance: { x: W / 2, width: 1.6 }, title, shopName: title, facade: 'store24', signColor: '#ffffff', decorate: decorStore24(title) }, { title, night: !!o.night });
}
/** Lote da cidade (10,5 × 9 m como a cafeteria de rua; a cidade usa EXTRA_DIMS ou o padrão 10,5 × 10,5). */
export function buildStore24(o = {}) {
  const R = makeRng(`store24-${o.seed ?? 1}`);
  const W = 10.5, D = 9, title = R.pick(TITLES);
  const res = buildFromPlan({ style: 'modern', material: 'concrete', seed: `${o.seed ?? 1}-store24`, furnish: o.furnish !== false, roof: 'flat', origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, power: true },
    { W, D, prefix: 'loja-', floors: [{ rooms: rooms(W, D, 2.6, 'store24-floor') }], entrance: { x: W / 2, width: 1.4, name: 'Entrada — ' + title }, title, shopName: title });
  const B = new Builder({ groupId: res.groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0 });
  B.ents = res.entities;
  applyFacade(B, 'store24', { W, D, text: title });
  decorStore24(title)(B, { W, D, o: { place: true }, R });
  const [fx, fz] = B.P(0, D / 2 + 3);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title, front: [fx, fz], building: res };
}
EXTRA_BUILDINGS.store24 = buildStore24;

registerEstablishment({ id: 'store24', label: 'Loja 24h', icon: '🏪', desc: 'Conveniência toda de vidro com faixa LED e placa 24H, geladeiras iluminadas, gôndolas, caixa, ATM e lixeira', fn: genStore24, modernOnly: true });
