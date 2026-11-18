// V8 (passo 4) — sonda do critério "live" do v5t_city (cidade média, semente 404, radial, criada na cena como o diálogo).
// Não muda nada: só devolve os números que o critério lê (conversas reconhecidas, assentos, bonecos e receitas).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const live = (await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const g = await t.gen('city', { size: 'medium', seed: 404, night: false, layout: 'radial' });
    window.__t.bounds = g.map.scene.bounds;
    await t.sleep(4000);
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const talkers = toks.filter(e => e.social?.k === 'talk' && (!e.pose || e.pose === 'stand'));
    let recognized = 0; const names = {};
    for (const e of talkers.slice(0, 40)) { const v = app.scenes.view(e.id); const a = v && app.social?.animFor?.(v, e); if (a) names[a.anim] = (names[a.anim] || 0) + 1; if (a && /talk|nod|laugh|listen|think|cross|shrug|scratch|hands|point|shake|tap|face/.test(a.anim)) recognized++; }
    const dolls = toks.filter(e => e.media?.type === 'doll').length;
    const recipes = new Set(toks.filter(e => e.media?.type === 'doll').map(e => JSON.stringify(e.media.recipe))).size;
    const seated = toks.filter(e => e.pose === 'sit');
    const seatsExist = seated.filter(e => st.scene.entities[e.furniture?.id]).length;
    return { talkers: talkers.length, recognized, names, dolls, recipes, seated: seated.length, seatsExist, socialOn: !!app.social, sample: talkers.slice(0, 2).map(e => ({ k: e.social, pose: e.pose })) };`, 900000));
  return { live: live.r || String(live.e || '').slice(0, 300) };
};
