// V6 pacote E (item 25) — mapas temáticos × mapas básicos: gera cada tipo pelo mesmo caminho do diálogo (lotes de 80,
// NPCs vestidos), conta o que tem (construções, cômodos mobiliados, NPCs, luzes, letreiros, árvores, veículos…), tira
// prints de cima / meia altura / rua (altura dos olhos) e mede ms por quadro em "alta" nas 3 vistas.
// TYPES=city,village,japan-feudal,japan-modern,cyberpunk  SIZE=medium  SEED=4  Q=alta  TAG=antes|depois
// Informativo: pass = sem erro de página e números medidos para todos os tipos.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPES = (process.env.TYPES || 'city,village,japan-feudal,japan-modern,cyberpunk').split(',');
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'x';
  const out = { SIZE, SEED, Q, TAG, maps: {} };
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  for (const type of TYPES) {
    const res = (await mainEval(page, `
      const t = window.__t, st = t.app.store, app = t.app;
      // cena nova para cada mapa (apagar milhares de objetos da cena anterior estoura o tempo do servidor)
      const { createScene } = await import('/js/shared/entities.js');
      const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
      st.viewScene(sc.id); await t.sleep(1500);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
      const g = await t.gen('${type}', { size: '${SIZE}', seed: ${SEED}${process.env.NIGHT ? ', night: ' + (process.env.NIGHT === '1') : ''} });
      const m = g.map, E = m.entities;
      // ambiente do mapa (como "cena nova" do diálogo): céu, hora, neblina e clima
      const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
      flat['vision.fogOfWar'] = false;
      await st.updateScene(st.viewSceneId, flat);
      const toks = E.filter(e => e.kind === 'token');
      const groups = new Set(E.filter(e => e.groupId).map(e => e.groupId));
      const props = E.filter(e => e.kind === 'prop');
      const prim = re => props.filter(p => re.test(String(p.primitive || ''))).length;
      const roomsFurn = new Set(props.filter(p => p.groupId && /^pack:/.test(p.primitive || '')).map(p => p.groupId)).size;
      const floors = E.filter(e => e.kind === 'wall').reduce((a, w) => Math.max(a, w.level || 0), 0);
      const B0 = m.scene.bounds, mx = B0.minX + B0.size / 2, mz = B0.minZ + B0.size / 2;
      // rua de dentro (perto do centro, comprida) — a da borda mostra só o campo vazio
      const street = props.filter(p => p.primitive === 'floor' && /Rua|Avenida/.test(p.name || '') && Math.max(p.params.w, p.params.d) > 30).sort((a, b) => Math.hypot(a.position[0] - mx, a.position[2] - mz) - Math.hypot(b.position[0] - mx, b.position[2] - mz))[0];
      window.__t.bounds = m.scene.bounds; window.__t.street = street ? { x: street.position[0], z: street.position[2], w: street.params.w, d: street.params.d } : null;
      return {
        n: E.length, genMs: g.genMs, createMs: g.createMs, worstFrame: g.worstFrame, bounds: m.scene.bounds.size, kinds: t.count(E),
        buildings: groups.size, furnishedGroups: roomsFurn, maxLevel: floors,
        doors: E.filter(e => e.kind === 'door').length + prim(/^door:/), windows: E.filter(e => e.kind === 'window').length,
        npcs: toks.length, talking: toks.filter(e => e.social?.k === 'talk').length, seated: toks.filter(e => e.pose === 'sit').length,
        shops: props.filter(p => p.interact?.type === 'shop').length + toks.filter(e => e.shop).length,
        lights: E.filter(e => e.kind === 'light').length, trees: prim(/^tree$|sakura|bamboo|palm/), signs: prim(/sign|neon|chochin|hologram|billboard/),
        vehicles: E.filter(e => e.kind === 'vehicle' || /^veh:/.test(e.primitive || '')).length, water: E.filter(e => e.kind === 'water').length,
        streetFurniture: prim(/streetlight|utility-pole|vending|bench|crosswalk|trash|mailbox|bicycle|stone-lantern|power-wires/),
        city: m.city ? { placed: m.city.placed, buildings: (m.city.buildings || []).length } : null,
      };`, 600000));
    const row = res.r;
    if (!row) { out.maps[type] = { error: String(res.e || 'falhou').slice(0, 600) }; continue; }
    await page.waitForTimeout(+(process.env.WAIT || 25000)); // a cidade aparece aos poucos (gráficos preparados em fatias)
    const b = await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street };`);
    const B = b.r.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
    const st = b.r.s || { x: cx, z: cz, w: 8, d: 8 };
    const along = st.w >= st.d ? [1, 0] : [0, 1];
    const L = Math.min(Math.max(st.w, st.d) / 2 - 3, 25);
    const VIEWS = {
      top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz],
      mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6],
      street: [st.x - along[0] * L, 1.7, st.z - along[1] * L, st.x + along[0] * 10, 1.6, st.z + along[1] * 10],
    };
    row.views = {};
    for (const [k, c] of Object.entries(VIEWS)) {
      row.views[k] = (await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return await t.measure(120);`, 120000)).r;
      await page.screenshot({ path: `${outDir}/e_${TAG}_${type}_${k}.png` });
    }
    // V7 (U): diagnóstico do brilho aditivo (blending 2 = Additive): quantas malhas, quantas visíveis e amostra de posições
    row.additive = (await mainEval(page, `
      const sc = window.vtt.engine.scene; const cp = window.vtt.engine.camera.position; const s = { cam: [+cp.x.toFixed(1), +cp.y.toFixed(1), +cp.z.toFixed(1)], n: 0, visible: 0, inView: 0, samp: [], opacity: null, mats: 0 };
      sc.traverse(o => { if (!o.isMesh || !o.material || o.material.blending !== 2) return; s.n++;
        let vis = true; for (let p = o; p; p = p.parent) if (p.visible === false) { vis = false; break; }
        if (vis) s.visible++; const e = o.matrixWorld.elements; if (vis && s.samp.length < 6) s.samp.push([+e[12].toFixed(1), +e[13].toFixed(2), +e[14].toFixed(1), o.material.opacity, o.material.map ? 1 : 0]);
        s.opacity = o.material.opacity; s.mats++; const dx = e[12] - cp.x, dz = e[14] - cp.z; if (Math.hypot(dx, dz) < 15) { s.near = (s.near || 0) + 1; if (!s.nearS) s.nearS = []; if (s.nearS.length < 5) { let c = o, names = []; for (let q = o; q && names.length < 4; q = q.parent) names.push((q.name || q.type) + (q.visible === false ? "(H)" : "") + (q.userData?.entityId ? "#" + q.userData.entityId : "")); s.nearS.push([+e[12].toFixed(1), +e[13].toFixed(2), +e[14].toFixed(1), o.geometry?.type, o.visible ? 1 : 0, names.join(" < ")]); } } });
      const pf = window.vtt.engine.postfx, au = pf?.atmosphere?.uniforms; s.bloomT = pf?.bloomPass?.threshold ?? null; s.bloomS = pf?.bloomPass?.strength ?? null; s.fogLight = au?.fogLight?.value?.x ?? null; s.fogColor = au?.fogColor?.value ? [au.fogColor.value.r, au.fogColor.value.g, au.fogColor.value.b].map(v => +v.toFixed(3)) : null; s.fogDensity = au?.fogDensity?.value ?? null; const envS = window.vtt.engine.environment?.settings; s.envFog = envS?.fog ?? null; s.envBT = envS?.bloomThreshold ?? null; s.envKeys = envS ? Object.keys(envS).join("|") : null; return s;`, 60000)).r;
    out.maps[type] = row;
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && TYPES.every(t => out.maps[t]?.views?.top?.frame);
  return out;
};
