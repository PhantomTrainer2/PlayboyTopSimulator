// V7 pacote V4 (bloco 1) — olhar a Tóquio viva: becos entre prédios (letreiros verticais, chōchin, fios cruzando),
// santuário escondido, faixas, semáforo e poça. Cria o mapa japan-modern numa cena nova e tira prints por alvo.
// TYPE=japan-modern SIZE=medium SEED=4 TAG=a  DAY=1 (senão noite)
// pass = sem erro de página, pelo menos um beco achado e todos os prints com luz.
// W2 (atualização): becos contam também os fios FUNDIDOS em 'pack:jp-set' (mergeTokyoProps, V8-B); counts separa
// alleysLoose / alleysFused para mostrar de onde vêm. A intenção (há becos com fios/postes) não mudou.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { look, shot, genMap } from './v5l_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'japan-modern', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), TAG = process.env.TAG || 'v';
  const DAY = process.env.DAY === '1';
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js');`, 120000);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    ${genMap(TYPE, SEED, SIZE)}
    const m = globalThis.__qaMap; const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    ${DAY ? "flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon';" : ''}
    await st.updateScene(st.viewSceneId, flat);
    return 1;`, 300000);
  await new Promise(r => setTimeout(r, 20000));
  const spots = await mainEval(page, `
    const E = (globalThis.__qaMap?.entities || []), P = E.filter(e => e.kind === 'prop');
    const pk = id => P.filter(p => p.primitive === 'pack:' + id);
    const B = globalThis.__qaMap.scene.bounds;
    // V8-B (mergeTokyoProps, tokyoAlleys.js): os fios sem colisor viram itens de 'pack:jp-set' (um conjunto por célula de
    // 40 m). Item = [id, dx, y, dz, rotY, params] com posição relativa ao centro da célula (= position da entidade).
    // Aqui os fios fundidos são reconstituídos como se fossem entidades soltas, para contar becos igual antes.
    const wiresLoose = pk('power-wires');
    const wiresFused = pk('jp-set').flatMap(j => (j.params?.items || []).filter(it => it[0] === 'power-wires').map(it => ({
      position: [j.position[0] + it[1], it[2], j.position[2] + it[3]], rotation: [0, it[4] || 0, 0], params: it[5] || {}, fused: true })));
    const wires = [...wiresLoose, ...wiresFused];
    // becos: fios curtos (≤ 6 m) entre duas paredes; o centro fica no meio do vão
    const alleys = wires.filter(w => (w.params?.l || 99) <= 6).map(w => {
      const l = w.params.l, r = w.rotation?.[1] || 0, along = Math.abs(Math.sin(r)) > 0.5;
      return { c: along ? [w.position[0] + l / 2, w.position[2]] : [w.position[0], w.position[2] + l / 2], axisX: along, l };
    });
    const torii = pk('torii').filter(t => (t.params?.w || 9) <= 2.2).map(t => [t.position[0], t.position[2]]);
    const signs = pk('jp-sign').length;
    const cw = pk('crosswalk').map(p => [p.position[0], p.position[2]]);
    // V9 (3.2e): os semáforos de Tóquio agora são os dos cruzamentos (pack:street-corner com sig)
    const tl = pk('street-corner').filter(p => p.params?.sig?.length).map(p => [p.position[0] + p.params.sig[0][0], p.position[2] + p.params.sig[0][1]]);
    const pud = pk('puddle').map(p => [p.position[0], p.position[2]]);
    const cats = P.filter(p => /cat-jp|tanuki-stone|kitsune-stone/.test(p.primitive || '')).length;
    const chochin = pk('chochin').length;
    const alleysLoose = wiresLoose.filter(w => (w.params?.l || 99) <= 6).length, alleysFused = alleys.length - alleysLoose;
    return { c: [B.minX + B.size / 2, B.minZ + B.size / 2], size: B.size, alleys: alleys.slice(0, 6), alleyN: alleys.length,
      torii, cw: cw.slice(0, 3), tl: tl.slice(0, 2), pud: pud.slice(0, 2),
      counts: { alleys: alleys.length, alleysLoose, alleysFused, torii: torii.length, jpSigns: signs, chochin, wires: wires.length, wiresLoose: wiresLoose.length, wiresFused: wiresFused.length, jpSets: pk('jp-set').length, cats, crosswalks: cw.length, trafficLights: tl.length, puddles: pud.length } };`, 120000);
  const r0 = spots.r || {};
  const res = { TYPE, SIZE, SEED, DAY, counts: r0.counts, spots: r0, shots: {} };
  const put = async (name, T, o) => {
    await look(page, T, o);
    res.shots[name] = await shot(page, `${outDir}/v7v4_${TAG}_${TYPE}_${SIZE}_${DAY ? 'dia' : 'noite'}_${name}.png`);
  };
  const at = p => [p[0], 0, p[1]];
  const A = (r0.alleys || []);
  for (let i = 0; i < Math.min(2, A.length); i++) {
    // vão em X (fios com rot 90°) => o beco corre em Z: olha de uma ponta, ao longo dele
    const a = A[i], yaw = a.axisX ? 0 : 90, T = [a.c[0], 0, a.c[1]];
    await put(`beco${i}_rua`, T, { yaw, dist: 9, height: 1.7, aim: 1.6, wait: 2000 });
    await put(`beco${i}_perto`, T, { yaw, dist: 4, height: 1.6, aim: 1.5, wait: 1500 });
  }
  if (A.length) await put('beco_topo', [A[0].c[0], 0, A[0].c[1]], { yaw: 20, dist: 16, height: 12, aim: 3, wait: 2000 });
  if (r0.torii && r0.torii.length) await put('santuario', at(r0.torii[0]), { yaw: 0, dist: 6, height: 1.7, aim: 1.4, wait: 1500 });
  if (r0.cw && r0.cw.length) await put('cruzamento', at(r0.cw[0]), { yaw: 20, dist: 15, height: 2.2, aim: 1.2, wait: 2000 });
  if (r0.tl && r0.tl.length) await put('semaforo', at(r0.tl[0]), { yaw: 40, dist: 7, height: 1.7, aim: 2.2, wait: 1500 });
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && (r0.counts?.alleys || 0) > 0 && Object.keys(res.shots).length > 0 && Object.values(res.shots).every(v => v > 0);
  return res;
};
