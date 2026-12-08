// V8 (U-A) — interação com o mobiliário urbano gerado: lixeira de rua guarda item (servidor), sacola de lixo vai para a mão (pickUp real)
// e continua com os itens; hidrante é fonte de água (firewater o reconhece); placas/semáforos renderizam sem erro; 0 erros no console.
import { boot, genCity, ev } from './x5_ua_lib.mjs';
export default async ({ page, base, msgs }) => {
  await boot(page, base, 'high');
  const r = await genCity(page, { size: 'medium', seed: 1 }, { settle: 2000 });
  const out = { gen: { n: r.n, pending: r.pending, urban: r.city.urban } };
  out.inter = await ev(page, `
    const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    const { createEntity } = await import('/js/shared/entities.js');
    const inB = (e, rs) => rs.some(b => b.rect && e.position[0] > b.rect.x0 && e.position[0] < b.rect.x1 && e.position[2] > b.rect.z0 && e.position[2] < b.rect.z1);
    const rs = ${JSON.stringify(r.city.buildings)};
    const L = Object.values(st.scene.entities);
    const bin = L.find(e => e.primitive === 'pack:trash-can' && e.interact?.type === 'storage' && !inB(e, rs));
    const bag = L.find(e => e.primitive === 'pack:trash-bag' && !inB(e, rs));
    const res = { bin: !!bin, bag: !!bag, binInv: bin?.inventory && { slots: bin.inventory.slots, n: bin.inventory.items.length }, bagInv: bag?.inventory && { slots: bag.inventory.slots, n: bag.inventory.items.length, reach: bag.inventory.reach } };
    if (!bin || !bag) return res;
    // lixeira: o mestre põe um item (inv.add no servidor) e ele fica no inventário da lixeira
    await app.inventory.add(bin.id, { kind: 'generic', name: 'Chave de teste', icon: '🔑', weight: 0.1 });
    await wait(500);
    res.binAfter = (st.entity(bin.id).inventory.items || []).some(i => i.name === 'Chave de teste');
    // sacola: um token ao lado a pega (pickUp real: anda, manda actions.pickUp, entra na mão)
    const t = await st.createEntities([createEntity('token', { name: 'Catador', position: [bag.position[0] + 1.2, 0.06, bag.position[2] + 0.4], disposition: 'friendly' })]);
    await wait(700);
    const tokId = t.ids[0];
    const { pickUp } = await import('/js/actions/items.js');
    const ok = await pickUp(app, tokId, bag.id);
    await wait(1200);
    const tok = st.entity(tokId);
    res.pick = { ok, held: tok?.held ? { name: tok.held.name } : null, bagGone: !st.entity(bag.id) };
    // hidrante: reconhecido pelo firewater
    const hyd = L.find(e => e.primitive === 'pack:fire-hydrant');
    const FW = await import('/js/firewater/model.js');
    res.hydrant = !!hyd && FW.isHydrant(hyd);
    res.counts = { corner: L.filter(e => e.primitive === 'pack:street-corner').length, crosswalk: L.filter(e => e.primitive === 'pack:crosswalk').length, flower: L.filter(e => e.primitive === 'flowerfield').length, lots: L.filter(e => e.primitive === 'pack:road-paint').length, rim: L.filter(e => e.primitive === 'pack:planter-rim').length };
    // as primitivas do cruzamento viraram objetos 3D de verdade (sem erro de construção)
    const built = L.filter(e => e.primitive === 'pack:street-corner' || e.primitive === 'pack:road-paint' || e.primitive === 'pack:planter-rim').filter(e => app.scenes.view(e.id)?.content).length;
    res.viewsBuilt = built;
    return res;`, 180000);
  const errs = msgs.filter(m => /pageerror|\[error\]/.test(m) && !/favicon|ResizeObserver/.test(m));
  out.errors = errs.slice(0, 8);
  const i = out.inter;
  out.pass = !!(i.bin && i.bag && i.binAfter && i.pick?.ok && i.pick.held && i.hydrant && i.viewsBuilt > 0 && !errs.length);
  return out;
};
