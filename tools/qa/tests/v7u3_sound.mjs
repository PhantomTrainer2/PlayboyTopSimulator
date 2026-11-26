// V7 (U-atmosfera2, blocos 3 e 4): sons ambientes do cyberpunk e intensidade por categoria.
// (1) sons ligados na cena cyberpunk: o grafo existe e o ganho sobe; (2) perto de um letreiro BAR, um bar toca;
// (3) síntese renderizada OFFLINE (sem alto-falante no headless): cada parte tem energia (RMS > 0) e nenhum NaN;
// (4) mestre grava intensidades pela sala: sound_int=0 apaga o som; holo_int=0.5 mostra ~metade dos hologramas;
// valor inválido ('abc') é descartado; valor fora da faixa (5) vira 1; (5) sound=false desliga e zera o bar;
// (6) a seção de Ajustes mostra 6 controles de intensidade (holo, air, steam, fog, sound e traffic; traffic entrou depois — ver cyberAtmos.js LEVEL). Ao fim, volta tudo ao padrão.
// SIZE=medium SEED=4 Q=alta. pass = todos os passos acima.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta';
  const out = { SIZE, SEED, Q };
  await joinAsGM(page, base);
  // máquina carregada: o timeout de 15 s do socket estoura; só no harness, 120 s por padrão
  await mainEval(page, `const s = window.vtt.socket; if (!s.__slow) { const o = s.request.bind(s); s.request = (t, p = {}, to = 120000) => o(t, p, to); s.__slow = true; } return 1;`, 30000);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const made = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const bars = m.entities.filter(e => e.primitive === 'pack:neon-anim' && e.params?.text === 'BAR');
    const holos = m.entities.filter(e => /^pack:(holo-big|led-wall|neon-span)$/.test(e.primitive || ''));
    // sem letreiro BAR nesta semente: clona um letreiro neon-anim do próprio mapa e troca o texto por BAR (teste)
    let b0 = bars[0], added = false;
    if (!b0) {
      const ref = m.entities.find(e => e.primitive === 'pack:neon-anim' && e.params);
      const ang = m.entities.find(e => e.primitive === 'floor' && /Rua|Avenida/.test(e.name || '') && Math.max(e.params.w, e.params.d) > 30);
      if (ref && ang) {
        const ent = structuredClone(ref); ent.params.text = 'BAR'; ent.position = [ang.position[0], ref.position[1], ang.position[2]];
        await st.createEntities([ent]); await t.sleep(1500); added = true; b0 = ent;
      }
    }
    if (b0) t.cam(b0.position[0] + 9, 3, b0.position[2] + 9, b0.position[0], 2, b0.position[2]);
    return { bars: bars.length, holos: holos.length, bar0: b0 ? b0.position : null, addedBar: added };`, 600000);
  out.made = made.r || { error: String(made.e || '').slice(0, 300) };
  if (!made.r) { out.pass = false; return out; }
  // (1) áudio liberado (sem gesto, o headless deixa) e o grafo ligado
  out.unlock = (await mainEval(page, `const ok = await window.vtt.audio.unlock(); await window.__t.sleep(3000); return { ok, state: window.vtt.audio.ctx?.state || null };`, 60000)).r;
  const snd = async () => (await mainEval(page, `await window.__t.sleep(1800); return window.vtt.cyberAtmos.sound();`, 30000)).r;
  out.onGain = await snd();
  // (2) bar perto: letreiro BAR a 9 m da câmera
  await page.waitForTimeout(2000);
  out.nearBar = await snd();
  // (3) renderização offline de cada parte
  out.offline = (await mainEval(page, `
    const mod = await import('/js/mods/cyberAtmos.js');
    const SR = 44100, DUR = 4;
    const rms = (buf) => { const d = buf.getChannelData(0); let s = 0, bad = 0; for (let i = 0; i < d.length; i++) { const v = d[i]; if (!Number.isFinite(v)) bad++; s += v * v; } return { rms: Math.sqrt(s / d.length), bad }; };
    const run = async (fn) => { const c = new OfflineAudioContext(2, SR * DUR, SR); fn(c); return rms(await c.startRendering()); };
    const bed = await run(c => { mod.buildBed(c, c.destination); });
    const siren = await run(c => { mod.playSiren(c, c.destination, 0.2); });
    const bar = await run(c => { mod.scheduleBar(c, c.destination, 0.1, 0, 2); });
    return { bed, siren, bar, ok: bed.rms > 0.002 && siren.rms > 0.002 && bar.rms > 0.002 && !bed.bad && !siren.bad && !bar.bad };`, 120000)).r;
  // (4) intensidade pela sala
  const setRoom = (changes) => mainEval(page, `await window.vtt.socket.request('room.settings', { changes: ${JSON.stringify(changes)} }, 30000); await window.__t.sleep(1800); return window.vtt.store.state.settings?.cyberAtmos ?? null;`, 60000);
  out.soundZero = (await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.sound_int': 0 } }, 30000); await window.__t.sleep(3500); return { room: window.vtt.store.state.settings.cyberAtmos.sound_int, gain: window.vtt.cyberAtmos.sound()?.gain ?? null, bars: window.vtt.cyberAtmos.sound()?.bars ?? null };`, 60000)).r;
  out.soundJunk = (await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.sound_int': 'abc' } }, 30000); await window.__t.sleep(1000); return window.vtt.store.state.settings.cyberAtmos.sound_int ?? 'ausente';`, 60000)).r;
  out.soundClamp = (await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.sound_int': 5 } }, 30000); await window.__t.sleep(1000); return window.vtt.store.state.settings.cyberAtmos.sound_int;`, 60000)).r;
  await setRoom({ 'cyberAtmos.sound_int': 1 });
  // holo_int 0,5: fração dos hologramas visíveis (cena já gerada)
  const holoFrac = async (lv) => (await mainEval(page, `
    await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.holo_int': ${lv} } }, 30000);
    await window.__t.sleep(2200);
    const vs = [...window.vtt.scenes.views.values()].filter(v => /^pack:(holo-big|led-wall|neon-span)$/.test(v.e?.primitive || '') && v.content);
    const shown = vs.filter(v => v.content.visible).length;
    return { total: vs.length, shown, frac: vs.length ? +(shown / vs.length).toFixed(2) : null };`, 90000)).r;
  out.holo05 = await holoFrac(0.5);
  out.holo0 = await holoFrac(0);
  out.holo1 = await holoFrac(1);
  // (5) mestre desliga o som
  await setRoom({ 'cyberAtmos.sound': false });
  out.soundOff = (await mainEval(page, `await window.__t.sleep(2500); const s = window.vtt.cyberAtmos.sound(); return { gain: s ? s.gain : null, bars: s ? s.bars : 0, disposed: s === null, spots: window.vtt.cyberAtmos.spots.size };`, 60000)).r;
  await setRoom({ 'cyberAtmos.sound': true });
  // (6) seção de Ajustes: controles de intensidade
  out.settingsUi = (await mainEval(page, `
    const sec = window.vtt.settingsSections.find(s => /Atmosfera cyberpunk/.test(s.title));
    if (!sec) return { none: true };
    const div = document.createElement('div'); sec.render(div);
    return { ranges: div.querySelectorAll('input[type=range]').length, checks: div.querySelectorAll('input[type=checkbox]').length };`, 30000)).r;
  // volta ao padrão
  await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.sound_int': 1, 'cyberAtmos.holo_int': 1, 'cyberAtmos.holo': true, 'cyberAtmos.sound': true, 'cyberAtmos.air_int': 1, 'cyberAtmos.steam_int': 1, 'cyberAtmos.fog_int': 1 } }, 30000); await window.__t.sleep(1500); return 1;`, 60000);
  const errs = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.errors = errs;
  out.pass = !!out.onGain && out.onGain.gain > 0.3 && out.nearBar?.bars >= 1 && out.offline?.ok === true
    && out.soundZero?.room === 0 && (out.soundZero.gain === null || out.soundZero.gain < 0.05) && !(out.soundZero.bars > 0)
    && out.soundJunk === 0 && out.soundClamp === 1
    && out.holo0?.shown === 0 && out.holo1?.frac === 1 && out.holo05?.total > 0 && out.holo05.frac >= 0.25 && out.holo05.frac <= 0.75
    && (out.soundOff === null || (out.soundOff.gain ?? 0) < 0.05) && !(out.soundOff?.bars > 0)
    && out.settingsUi?.ranges === 7 && errs.length === 0;
  return out;
};
