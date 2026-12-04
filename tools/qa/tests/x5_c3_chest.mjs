// V8 C3 — baú LEGADO (primitiva 'chest', mapas salvos) usa a mesma vista do 'pack:chest' (oco, tampa de cúpula, mostra o conteúdo 3D).
import { joinAsGM } from '../lib.mjs';
import { ev, cam, sleep } from './x5_c3_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v; if (info !== undefined) out.checks[k + '_info'] = info; };
  const ids = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const items = [{ id: 'i1', name: 'Moedas de ouro', icon: '🪙', qty: 120, description: '' }, { id: 'i2', name: 'Poção', icon: '🧪', qty: 2, description: '' }, { id: 'i3', name: 'Espada curta', icon: '🗡️', qty: 1, description: '' }];
    const mk = (name, pos, state, its) => createEntity('prop', { name, primitive: 'chest', position: pos, rotation: [0, 0, 0], collider: 'box', interact: { type: 'chest', state, items: its } });
    const a = await st.createEntities([mk('Baú legado cheio', [0, 0.02, 0], 'open', items), mk('Baú legado fechado', [2.2, 0.02, 0], 'closed', items), mk('Baú legado vazio', [-2.2, 0.02, 0], 'open', [])]);
    const p = await st.createEntities([createEntity('prop', { name: 'Baú novo', primitive: 'pack:chest', position: [4.4, 0.02, 0], rotation: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 3500));
    return { open: a.ids[0], closed: a.ids[1], empty: a.ids[2], pack: p.ids[0] };`);
  const info = async id => ev(page, `
    const v = window.vtt.scenes.viewsOf('prop').find(x => x.e.id === ${JSON.stringify(id)}); if (!v) return { view: false };
    let contents = null, meshes = 0, domes = 0;
    v.root.traverse(o => { if (o.name === 'contents') contents = o; if (o.isMesh) meshes++; });
    return { view: true, meshes, hasContents: !!contents, contentChildren: contents ? contents.children.length : 0, anim: !!v._primTick };`);
  await cam(page, [0, 2.6, 4.5], [0, 0.3, 0]);
  await ev(page, `await new Promise(r => setTimeout(r, 2500)); return 1;`);
  out.full = await info(ids.open);
  out.closed = await info(ids.closed);
  out.empty = await info(ids.empty);
  out.pack = await info(ids.pack);
  ok('baú legado aberto com itens: vista animada do pack:chest com conteúdo 3D', out.full.view && out.full.hasContents && out.full.contentChildren > 0 && out.full.anim, out.full);
  ok('baú legado fechado: sem conteúdo à mostra', out.closed.view && out.closed.contentChildren === 0, out.closed);
  ok('baú legado vazio aberto carrega sem conteúdo', out.empty.view && out.empty.contentChildren === 0, out.empty);
  ok('baú legado e baú novo têm a mesma geometria base (mesmo nº de malhas ±(conteúdo))', out.pack.view && out.closed.meshes === out.pack.meshes, { closed: out.closed.meshes, pack: out.pack.meshes });
  out.meta = await ev(page, `const st = window.vtt.store; const e = st.entity(${JSON.stringify(ids.open)}); return { primitive: e.primitive, type: e.interact?.type, items: e.interact?.items?.length };`);
  ok('dados do baú legado intocados (primitive chest, interact.items)', out.meta.primitive === 'chest' && out.meta.type === 'chest' && out.meta.items === 3, out.meta);
  await page.screenshot({ path: `${outDir}/chest_legacy.png` });
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU stall/i.test(m)).slice(0, 8);
  out.pass = Object.entries(out.checks).filter(([k]) => !k.endsWith('_info')).every(([, v]) => v === true) && out.errors.length === 0;
  return out;
};
