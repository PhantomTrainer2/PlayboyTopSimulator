// V7-P3: estado dos lotes de paredes numa cena gerada (quantas paredes entraram, quantas quadras, se há erro).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  return (await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    window.vtt.engine.settings.staticLots = true; await t.sleep(1500);
    const sc = window.vtt.scenes; const L = sc._lots; const walls = sc.viewsOf('wall');
    const info = { paredes: walls.length, comMalha: walls.filter(v => v.mesh).length, lotadas: walls.filter(v => v.mesh?.userData.lotHidden).length,
      quadras: L ? L.batches.size : 0, ligado: L ? L.on : null };
    const why = {};
    for (const v of walls) { const m = v.mesh; if (!m || m.userData.lotHidden) continue; const r = [];
      if (!v.root.visible) r.push('root'); if (v._shadowOnly) r.push('sombra'); if (v._state !== 'intact') r.push('estado:' + v._state);
      if (v.openings?.length) r.push('aberturas'); if (v.cracks || v.dents) r.push('dano'); if (v._shake) r.push('tremor');
      const mt = m.material; if (mt.transparent) r.push('transp'); if (Object.prototype.hasOwnProperty.call(mt, 'onBeforeCompile')) r.push('onBefore'); if (mt.userData?.reflective) r.push('refl');
      if (m.position.x || m.position.y || m.position.z) r.push('pos');
      const k = r.join('+') || 'elegivel-sem-quadra'; why[k] = (why[k] || 0) + 1; }
    const sigs = {}; for (const v of walls) { const k = L ? (L._compute(v)[0] || {}).key : null; if (!k) continue; const s = k.replace(/@.*/, ''); sigs[s] = (sigs[s] || 0) + 1; }
    const pr = sc.viewsOf('prop').filter(v => v.e && v.e.kind === 'prop' && (v.e.primitive === 'floor' || v.e.primitive === 'roof'));
    let pm = 0, pl = 0; for (const v of pr) { v.content?.traverse(o => { if (o.isMesh) { pm++; if (o.userData.lotHidden) pl++; } }); }
    const why3 = {}; for (const v of pr) { const r = []; if (!v.content) r.push('semConteudo'); if (v._lotOff) r.push('lotOff'); if (v._shake) r.push('shake'); if (v.e.render === false) r.push('render0'); if (v._shadowOnly) r.push('shadowOnly'); if (!v.root.visible) r.push('rootHidden'); const k = r.join('+') || 'none'; why3[k] = (why3[k] || 0) + 1; } info.pisoPorQue = why3;
    const why2 = {}; for (const v of pr) { const r = []; if (!L._viewOk(v)) r.push('viewNaoOk'); if (!v.root.visible) r.push('root'); if (v._shadowOnly) r.push('sombra'); if (v._primTick) r.push('tick'); if (v.mixer) r.push('mixer'); v.content?.traverse(o => { if (!o.isMesh) return; const m = o.material; if (!o.visible) r.push('meshHidden'); if (o.userData.noAO) r.push('noAO'); if (o.userData.noPick) r.push('noPick'); if (o.userData.glass) r.push('glass'); if (o.userData.helper) r.push('helper'); if (m && (m.transparent)) r.push('transp'); if (m && Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) r.push('onBefore'); }); const k = r.join('+') || 'ok'; why2[k] = (why2[k] || 0) + 1; }
    info.pisoMotivos = why2;
    info.pisoTelhadoViews = pr.length; info.pisoTelhadoMalhas = pm; info.pisoTelhadoLotadas = pl;
    return { ...info, motivosNaoLotadas: why, assinaturas: Object.entries(sigs).sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => [x[1], x[0].slice(0, 220)]) };`, 900000)).r;
};
