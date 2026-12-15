// V8 (P5, tipos A/B do x8_p5_mount_pd em ultra) — aquecimento depois de uma troca de qualidade com a cena já carregada.
// B: os programas das árvores (cor, profundidade e distância de leaf/leafe/bark/conee) existem com a contagem de luzes ATUAL
//    (antes só eram aquecidos no 'loaded'; a troca alta→ultra deixava as variantes de sombra com 17/5/2 e elas nasciam em RENDER).
// A: com o SSR ligado, o "metal desligado com alfa" (postfx.js _alphaOffFor) de um token billboard não compila no quadro.
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x9_p5_warm_epoch.mjs out/x9p5we  (SEM Q: começa em alta)
// Começa em alta (rodar SEM Q) e troca para ultra depois de assentar. CTRL=1 serve os 3 arquivos de cefecb2 (antes da correção): tem que falhar.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export default async ({ page, base, msgs }) => {
  if (process.env.CTRL === '1') {
    for (const rel of ['engine/sceneManager.js', 'engine/progressiveWarm.js', 'mods/nature.js']) {
      const body = execFileSync('git', ['show', 'cefecb2:public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
      await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
    }
  }
  const out = { ctrl: process.env.CTRL === '1' };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  out.w0 = await settleWarm(page, 120000);
  out.ml0 = await ev(page, `return window.vtt.engine.settings.maxLights;`);
  await ev(page, PD, 60000);
  await ev(page, `await __t2.quality('ultra'); return 1;`);
  out.w1 = await settleWarm(page, 180000);
  // B: programa de cada chave das árvores com a contagem atual de luzes (a mesma que o three usaria no próximo quadro)
  out.B = await ev(page, `
    const R = window.vtt.engine.renderer, P = R.info.programs, L = window.__pd.state().lights;
    const want = { numPointLights: String(L.point || 0), numSpotLights: String(L.spot || 0), numPointLightShadows: String(L.pointSh || 0), numSpotLightShadows: String(L.spotSh || 0) };
    const idx = n => { const PARAMS = ['precision','outputColorSpace','envMapMode','envMapCubeUVHeight','mapUv','alphaMapUv','lightMapUv','aoMapUv','bumpMapUv','normalMapUv','displacementMapUv','emissiveMapUv','metalnessMapUv','roughnessMapUv','anisotropyMapUv','clearcoatMapUv','clearcoatNormalMapUv','clearcoatRoughnessMapUv','iridescenceMapUv','iridescenceThicknessMapUv','sheenColorMapUv','sheenRoughnessMapUv','specularMapUv','specularColorMapUv','specularIntensityMapUv','transmissionMapUv','thicknessMapUv','combine','fogExp2','sizeAttenuation','morphTargetsCount','morphAttributeCount','numSunLights','numDirLights','numPointLights','numSpotLights','numSpotLightMaps','numHemiLights','numRectAreaLights','numSunLightShadows','numDirLightShadows','numPointLightShadows','numSpotLightShadows']; return PARAMS.indexOf(n); };
    const counts = key => { const A = key.split(','); const p = A.findIndex(x => x === 'highp' || x === 'mediump' || x === 'lowp'); const o = {}; for (const n of Object.keys(want)) o[n] = A[p + idx(n)]; return o; };
    const CK = ['vtt-tree3-dist-leaf', 'vtt-tree3-dist-leafe', 'vtt-tree3-dist-bark', 'vtt-tree3-dist-conee', 'vtt-tree3-depth-leaf', 'vtt-tree3-depth-leafe', 'vtt-tree3-depth-bark', 'vtt-tree3-depth-conee', 'vtt-tree4-leaf', 'vtt-tree4-leafe', 'vtt-tree4-bark', 'vtt-tree4-conee'];
    const rows = CK.map(ck => { const ps = P.filter(p => p.cacheKey.endsWith(',' + ck)); const ok = ps.some(p => { const c = counts(p.cacheKey); return Object.keys(want).every(n => c[n] === want[n]); }); return { ck, ok, have: ps.map(p => Object.values(counts(p.cacheKey)).join('/')) }; });
    return { want: Object.values(want).join('/'), ok: rows.every(r => r.ok), missing: rows.filter(r => !r.ok) };`, 60000);
  // A: token billboard (disco padrão: mapa + alphaTest 0.5) com o passe de metal do SSR forçado
  out.A = await ev(page, `
    const app = window.vtt, st = app.store, P = app.engine.postfx;
    if (!P.ssrPass) return { skipped: 'sem SSR' };
    __t2.cam(3, 2.2, 3, 0, 1, 0);
    // os programas genéricos do passe de metal do SSR (cena sem token) nascem aqui — fora do que se mede
    P._ssrVisible = () => true;
    await __t2.frames(40); await new Promise(res => setTimeout(res, 1500)); await __t2.frames(10);
    window.__pd.mark('a');
    // token novo (como na mesa: tokens aparecem na hora, cobertos pelo token-modelo aquecido); o recorte por alfa entra no passe de metal
    const r = await st.createEntities([{ kind: 'token', name: 'Alfa', position: [0, 0.02, 0] }]);
    const id = r?.ids?.[0];
    for (let i = 0; i < 100 && !app.scenes.views.get(id)?.mesh; i++) await new Promise(res => setTimeout(res, 50));
    const v = app.scenes.views.get(id);
    await __t2.frames(60);
    const cls = P.ssrPass._spec?.get?.(v?.mesh);
    const rep = window.__pd.report('a', { full: true });
    delete P._ssrVisible;
    const log = (window.__pdLog || []).slice(window.__pdMarks.a.logLen).filter(x => x.via === 'RENDER').map(x => ({ obj: x.obj, mat: x.mat, diff: x.closestDiff }));
    return { token: !!v?.mesh, cls, render: rep.byVia?.RENDER || 0, log };`, 120000);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.ml0 === 12 && out.B.ok && !out.A.skipped && out.A.render === 0 && out.errors.length === 0;
  return out;
};
