// V8 C1 (2.4a) — recipientes ocos com conteúdo 3D: baú, caixão, sarcófago, lixeira, caçamba e sacola de lixo.
// Cria os objetos, abre cada um (interact open), enche com itens e tira prints de perto. Verifica que o conteúdo foi montado
// (grupo 'contents' com malhas) só com a tampa aberta, e que fechar descarta.
// Prints: x5c1-chest.png, x5c1-coffin.png, x5c1-sarco.png, x5c1-bins.png
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  await joinAsGM(page, base);
  const out = {};
  const ev = async (code, t) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  out.setup = await ev(`
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const mk = (id, pos, rot = 0) => primitiveEntities(id, pos, { rotY: rot })[0];
    const lt = createEntity('light', { name: 'Luz QA', type: 'point', position: [0, 6, 4], intensity: 40, distance: 60, decay: 1.2, color: '#ffffff' });
    const ents = [lt, mk('pack:chest', [-6, 0, 0], 0), mk('pack:coffin', [-2, 0, 0], 0), mk('pack:sarcophagus', [2.5, 0, 0], 0), mk('pack:trash-can', [6, 0, 0], 0), mk('pack:dumpster', [8.5, 0, 0], 0), mk('pack:trash-bag', [6, 0, 1.4], 0)];
    const r = await st.createEntities(ents);
    await new Promise(res => setTimeout(res, 1500));
    const ids = r.ids.slice(1);
    return { ids, bagInv: st.entity(ids[5]).inventory };`);
  const [chest, coffin, sarco, can, dump, bag] = out.setup.ids;
  const items = {
    [chest]: [
      { kind: 'money', name: 'Peças de ouro', icon: '🪙', qty: 40, weight: 0.009, data: { coin: 'po' } },
      { kind: 'generic', name: 'Rubi', icon: '💎', qty: 1, weight: 0.05 }, { kind: 'generic', name: 'Cálice de ouro', icon: '🏆', qty: 1, weight: 0.8 },
      { kind: 'generic', name: 'Barra de ouro', icon: '🥇', qty: 1, weight: 1 }, { kind: 'weapon', name: 'Adaga', icon: '🗡️', qty: 1, weight: 0.5, data: { weaponId: 'tpl:adaga' } },
      { kind: 'generic', name: 'Coroa antiga', icon: '👑', qty: 1, weight: 1 }, { kind: 'potion', name: 'Poção de cura', icon: '🧪', qty: 2, weight: 0.3 },
    ],
    [coffin]: [{ kind: 'generic', name: 'Anel de ouro', icon: '💍', qty: 1, weight: 0.01 }, { kind: 'generic', name: 'Rosário', icon: '📿', qty: 1, weight: 0.05 }],
    [sarco]: [{ kind: 'generic', name: 'Crânio', icon: '💀', qty: 1 }, { kind: 'generic', name: 'Ossos', icon: '🦴', qty: 4, weight: 2 }, { kind: 'generic', name: 'Amuleto antigo', icon: '📿', qty: 1 }],
    [can]: [{ kind: 'generic', name: 'Lixo', icon: '🗑️', qty: 2, weight: 0.5 }, { kind: 'generic', name: 'Lata vazia', icon: '🥫', qty: 3, weight: 0.05 }, { kind: 'drink', name: 'Garrafa d’água', icon: '💧', qty: 1, weight: 0.5 }],
    [dump]: [{ kind: 'generic', name: 'Lixo', icon: '🗑️', qty: 5, weight: 0.5 }, { kind: 'food', name: 'Resto de comida', icon: '🍗', qty: 1, weight: 0.2 }, { kind: 'generic', name: 'Jornal velho', icon: '📰', qty: 1 }],
    [bag]: [{ kind: 'generic', name: 'Lata vazia', icon: '🥫', qty: 2, weight: 0.05 }, { kind: 'generic', name: 'Bilhete', icon: '📃', qty: 1 }],
  };
  out.fill = await ev(`
    const app = window.vtt, st = app.store, inv = app.inventory;
    const items = ${JSON.stringify(items)};
    const res = {};
    for (const [id, list] of Object.entries(items)) { for (const it of list) { try { await inv.add(id, it); } catch (e) { res[id] = e.message; } } }
    await new Promise(r => setTimeout(r, 600));
    for (const id of Object.keys(items)) res[id + ':n'] = (st.entity(id).inventory?.items || []).length;
    return res;`);
  const probe = id => ev(`
    const app = window.vtt, v = app.scenes.view('${id}');
    const g = []; v.root.traverse(o => { if (o.name === 'contents') g.push(o); });
    const meshes = g[0] ? (() => { let n = 0; g[0].traverse(o => { if (o.isMesh) n++; }); return n; })() : -1;
    return { state: app.store.entity('${id}').interact?.state, hasContents: !!g[0], meshes, tickable: !!v._primTick };`);
  const open = (id, want = 'open') => ev(`
    const app = window.vtt; await app.store.interact('${id}', '${want}');
    // espera o conteúdo montar (o módulo carrega sob demanda; sem GPU o navegador de teste é lento) e fecha a janela do inventário
    for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 250)); const v = app.scenes.view('${id}'); let ok = false; v.root.traverse(o => { if (o.name === 'contents') ok = true; }); if (ok || '${want}' === 'close') break; }
    await new Promise(r => setTimeout(r, 1500));
    const D = await import('/js/ui/dom.js'); for (const w of document.querySelectorAll('.window')) { const b = w.querySelector('button[title="Fechar"], .win-close, .close'); } 
    D.closeWindow('inv-${id}');
    return 1;`);
  const shot = async (name, pos, dist = 3.2) => {
    await ev(`
      const app = window.vtt; const p = ${JSON.stringify(pos)};
      app.cameras.flyTo([p[0] + 0.3, p[1] + ${dist} * 0.95, p[2] + ${dist} * 0.5], [p[0], p[1] + 0.3, p[2]], 0.05);
      return 1;`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  };
  out.closed = { chest: await probe(chest) };
  await open(chest); out.chest = await probe(chest);
  await shot('x5c1-chest', [-6, 0, 0], 2.6);
  await open(coffin); out.coffin = await probe(coffin);
  await shot('x5c1-coffin', [-2, 0, 0], 3.2);
  await open(sarco); out.sarco = await probe(sarco);
  await shot('x5c1-sarco', [2.5, 0, 0], 3.6);
  await open(can); await open(dump); out.can = await probe(can); out.dump = await probe(dump);
  await shot('x5c1-bins', [7.2, 0, 0.5], 4.2);
  // fecha o baú: o conteúdo é descartado depois da animação
  await open(chest, 'close'); await page.waitForTimeout(1200); out.chestClosed = await probe(chest);
  out.pass = out.chest.hasContents && out.chest.meshes > 3 && out.coffin.hasContents && out.coffin.meshes > 0 && out.sarco.hasContents && out.sarco.meshes > 0
    && out.can.hasContents && out.dump.hasContents && out.chestClosed.meshes <= 0 && out.closed.chest.meshes <= 0 && (out.setup.bagInv?.slots === 6);
  out.errors = msgs.filter(m => /error|pageerror/i.test(m)).slice(0, 8);
  return out;
};
