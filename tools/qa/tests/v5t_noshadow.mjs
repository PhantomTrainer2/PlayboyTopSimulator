// V5 pacote T1 — diagnóstico: programas de material iluminado compilados SEM sombra (bit shadowMapEnabled=0) depois
// de criar a cidade — de que objetos eles são e se algum material da cena está usando um deles agora.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = (await mainEval(page, `const t = window.__t, app = t.app, st = app.store, R = app.engine.renderer;
    const shadowBit = pr => { const k = String(pr.cacheKey).split(',').map(Number).filter(x => x > 1e6); return k.length >= 2 ? (k[k.length - 1] >> 10) & 1 : -1; };
    const lit = pr => /physical|standard|lambert|phong|toon|VTT_/i.test(String(pr.cacheKey).slice(0, 80)) || /^\d+,/.test(String(pr.cacheKey));
    const before = new Set(R.info.programs);
    // espiona quem cria programa sem sombra
    const origGet = R.properties.get.bind(R.properties);
    const g = await t.gen('city', { size: 'small', seed: 404, night: false });
    const b = g.map.scene.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    t.cam(cx, b.size * 0.9, cz + 1, cx, 0, cz); await t.sleep(8000);
    const neu = R.info.programs.filter(p => !before.has(p));
    const off = neu.filter(p => shadowBit(p) === 0 && lit(p));
    const owner = new Map();
    app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) { const pr = m && R.properties.get(m)?.currentProgram; if (pr && !owner.has(pr)) { let id = null; for (let x = o; x && !id; x = x.parent) id = x.userData?.entityId; const e = id && st.entity(id); owner.set(pr, (e ? (e.kind === 'prop' ? e.primitive : e.kind) : (o.name || o.type)) + '/' + m.type); } } });
    return { neu: neu.length, off: off.length, offUsed: off.filter(p => owner.has(p)).map(p => owner.get(p)).slice(0, 20), offKeys: off.slice(0, 6).map(p => String(p.cacheKey).slice(0, 70)), sunCast: app.scenes.environment?.sun?.castShadow };`, 900000)).r;
  return { r, pass: true };
};
