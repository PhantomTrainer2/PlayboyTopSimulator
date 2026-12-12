// V8 (P3 / CLAUDE V5 1.6d) — z-fighting e geometria fina. Confere que:
//  - os materiais de piso (primitiva 'floor') têm polygonOffset (grosso -1, fino -2, tapete/decalque -3);
//  - o plano fino (prop 'plane') é DoubleSide + polygonOffset;
//  - a parede fina vista por trás continua visível (caixa fechada) e a cortina/vidro já são DoubleSide;
//  - NENHUM programa novo nasce no quadro (PD: via RENDER) depois do aquecimento, e polygonOffset não muda o cacheKey.
// Fotos em tools/qa/out/x6_zfight/: piso com tapete (perto e longe) e parede fina vista por trás.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = { checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
  await ev(page, PD);
  const ents = await ev(page, `
    const st = window.vtt.store, { createEntity } = await import('/js/shared/entities.js');
    const mk = (name, primitive, pos, params, extra = {}) => createEntity('prop', { name, primitive, position: pos, params, collider: 'none', ...extra });
    const list = [
      mk('Piso base', 'floor', [0, 0.02, 0], { w: 8, d: 8, thickness: 0.1, material: 'planks' }),
      mk('Tapete', 'floor', [0, 0.021, 0], { w: 3, d: 2, thickness: 0.01, material: 'carpet', color: '#7a1f2a' }),
      mk('Rua fina', 'floor', [-5.2, 0.006, 0], { w: 2, d: 8, thickness: 0.05, material: 'asphalt' }),
      mk('Tapete 2', 'floor', [2.8, 0.0215, 1.6], { w: 1.6, d: 1.2, thickness: 0.02, material: 'carpet', color: '#1f3a7a' }),
      mk('Plano fino', 'plane', [-3, 0.04, -2.6], {}, { scale: [1.6, 1, 1.6], material: { preset: 'standard', color: '#c8a050' } }),
    ];
    await st.createEntities(list);
    // parede fina (2 cm) para a foto "vista por trás"
    await st.createEntity(createEntity('wall', { a: [-6, -5], b: [6, -5], height: 2.4, thickness: 0.02, color: '#9a8f80' }));
    await __d2.settle(2500);
    return list.length;`, 120000);
  out.created = ents;

  // materiais: piso/decal escolhidos têm polygonOffset; plano fino é DoubleSide
  out.mats = await ev(page, `
    const sc = window.vtt.engine.scene, r = [];
    sc.traverse(o => { if (!o.isMesh) return; const m = [].concat(o.material)[0]; if (!m) return;
      let n = null; for (let a = o; a && !n; a = a.parent) if (a.userData?.entityId) n = a.userData.entityId;
      const e = n && window.vtt.store.scene.entities[n]; if (!e || e.kind !== 'prop') return;
      if (!/Piso base|Tapete|Rua fina|Plano fino/.test(e.name || '')) return;
      r.push({ name: e.name, po: m.polygonOffset, f: m.polygonOffsetFactor, u: m.polygonOffsetUnits, side: m.side }); });
    return r;`);
  const by = n => out.mats.filter(x => x.name === n);
  // laje grossa (> 8 cm): sem offset; rua/calçada fina: -0,5 (mais fraco que os decalques de -2); tapete: -1 (idem)
  out.checks.floorNoPO = by('Piso base').length > 0 && by('Piso base').every(x => !x.po);
  out.checks.streetPO = by('Rua fina').length > 0 && by('Rua fina').every(x => x.po && x.f === -0.5 && x.u === -0.5);
  out.checks.rugPO = by('Tapete').length > 0 && by('Tapete 2').length > 0 && [...by('Tapete'), ...by('Tapete 2')].every(x => x.po && x.f === -1 && x.u === -1);
  out.checks.weakerThanDecals = [...by('Tapete'), ...by('Rua fina')].every(x => x.f > -2);
  out.checks.planeDoubleSidedPO = by('Plano fino').length > 0 && by('Plano fino').every(x => x.side === 2 && x.po);

  // fotos
  const shot = async (name, p, t) => { await ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await __t2.frames(30); await new Promise(r => setTimeout(r, 1500)); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  const t0 = await ev(page, `return performance.now();`);
  await shot('piso_tapete_perto', [0, 5, 5], [0, 0, 0]);
  await shot('piso_tapete_longe', [0, 40, 60], [0, 0, 0]);
  await shot('piso_tapete_rasante', [9, 0.35, 9], [0, 0, 0]);
  await shot('parede_fina_frente', [0, 1.6, -9], [0, 1.2, -5]);
  await shot('parede_fina_por_tras', [0, 1.6, -1], [0, 1.2, -5]);
  // plano fino criado EM JOGO (depois do aquecimento): não pode compilar programa no quadro (padrão e polido)
  await ev(page, `
    const st = window.vtt.store, { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([
      createEntity('prop', { name: 'Plano jogo A', primitive: 'plane', position: [3, 0.04, -3], scale: [1.2, 1, 1.2], collider: 'none', material: { preset: 'standard', color: '#40a060' } }),
      createEntity('prop', { name: 'Plano jogo B', primitive: 'plane', position: [-3, 0.04, 3], scale: [1.2, 1, 1.2], collider: 'none', material: { preset: 'polished', color: '#a0a0c0' } }),
    ]);
    await __d2.settle(2000); return 1;`, 120000);
  await shot('plano_em_jogo', [0, 8, 8], [0, 0, 0]);
  out.renderProgs = await ev(page, `return window.__pdLog.filter(x => x.via === 'RENDER' && x.t > ${t0}).map(x => ({ id: x.id, obj: x.obj, mat: x.mat }));`);
  out.checks.zeroRenderPrograms = out.renderProgs.length === 0;
  out.programs = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  out.errors = (msgs || []).filter(m => /error/i.test(m.type || m) && !/favicon|ERR_|net::/.test(m.text || String(m))).slice(0, 5);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
