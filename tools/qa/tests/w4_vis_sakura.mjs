// W4 validação visual — item 7 (sakura): japan-feudal médio, semente 1, dia. Prints de perto das 3 formas e geral.
// SEED=1 SIZE=medium TAG=a
import { look, shot, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', TAG = process.env.TAG || 'a';
  const res = { SEED, SIZE, shots: {} };
  res.setup = await setup(page, base, 'japan-feudal', { size: SIZE, seed: SEED, day: true, extra: { season: 'spring' } });
  res.info = await ev(page, `
    const E = globalThis.__w4.entities, S = E.filter(e => /sakura$/.test(e.primitive || ''));
    const forms = ['jovem', 'velha', 'chorao'];
    const byForm = {}; for (const e of S) { const k = e.params?.kind || forms[(e.params?.seed | 0) % 3]; (byForm[k] ||= []).push([e.position[0], e.position[1], e.position[2], e.params?.seed]); }
    const em = E.filter(e => e.kind === 'emitter');
    const terr = E.find(e => e.kind === 'terrain');
    const hasFall = !!terr?.grass?.fall;
    // cerejeiras mais agrupadas: para cada uma, quantas outras a menos de 15 m
    const near = S.map(e => S.filter(o => o !== e && Math.hypot(o.position[0] - e.position[0], o.position[2] - e.position[2]) < 15).length);
    const best = near.indexOf(Math.max(...near, 0));
    return { total: S.length, counts: Object.fromEntries(Object.entries(byForm).map(([k, v]) => [k, v.length])), byForm, emitters: em.map(e => ({ effect: e.effect, name: e.name, pos: e.position })), terrainFall: hasFall, cluster: best >= 0 ? S[best].position : null, clusterN: Math.max(...near, 0) };`, 60000);
  const I = res.info || {};
  // dá tempo para pré-compilar shaders / pétalas nascerem
  await sleep(8000);
  const put = async (name, T, o) => { await look(page, T, o); res.shots[name] = await shot(page, `${outDir}/w4_vis_sakura_${TAG}_${name}.png`); };
  // melhor (árvore, ângulo) por forma: a câmera e o raio até a copa livres de outras entidades (centros)
  const picks = (await ev(page, `
    const E = globalThis.__w4.entities, S = E.filter(e => /sakura$/.test(e.primitive || ''));
    const forms = ['jovem', 'velha', 'chorao'];
    const others = E.filter(e => e.kind !== 'terrain' && e.kind !== 'emitter' && e.kind !== 'light' && e.kind !== 'note' && !/sakura$/.test(e.primitive || '') || (/sakura$/.test(e.primitive || '')));
    const out = [];
    for (const k of forms) {
      let best = null;
      for (const e of S) {
        if ((e.params?.kind || forms[(e.params?.seed | 0) % 3]) !== k) continue;
        const [x, , z] = e.position;
        for (let yaw = 0; yaw < 360; yaw += 30) {
          const a = yaw * Math.PI / 180; let sc = 99;
          for (let d = 2; d <= 16; d += 1) { const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; for (const o of others) { if (o === e) continue; const dd = Math.hypot(o.position[0] - px, o.position[2] - pz); if (dd < sc) sc = dd; } }
          if (!best || sc > best.sc) best = { k, x, y: e.position[1], z, yaw, sc: +sc.toFixed(1), seed: e.params?.seed };
        }
      }
      if (best) out.push(best);
    }
    return out;`, 60000));
  res.picks = picks;
  for (const p of picks) {
    await put('perto_' + p.k, [p.x, p.y, p.z], { yaw: p.yaw, dist: 8, height: 2.8, aim: 3.2, wait: 2500 });
    await put('rua_' + p.k, [p.x, p.y, p.z], { yaw: p.yaw, dist: 14, height: 1.7, aim: 3, wait: 1500 });
  }
  if (I.cluster) await put('grupo', [I.cluster[0], I.cluster[1], I.cluster[2]], { yaw: 40, dist: 20, height: 5, aim: 2, wait: 2500 });
  await put('geral_alto', [0, 0, 0], { yaw: 20, dist: 70, height: 60, aim: 0, wait: 3000 });
  await put('geral_obliquo', [0, 0, 0], { yaw: 160, dist: 55, height: 20, aim: 2, wait: 2500 });
  res.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  res.pass = !res.errors.length && Object.keys(res.shots).length > 0;
  return res;
};
