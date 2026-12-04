// V8 S2 (1.4a): teclas do veículo no mapa novo — F entra/sai (alias de Interagir), setas 9/0, pisca-alerta -, motor =,
// buzina H, e R numa montaria emite o gancho de ataque de animal (Fase 2). Uso:
// cd tools/qa && node run.mjs http://localhost:3902 tests/x5_s2_vehkeys.mjs out/x5s2veh
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  await joinAsGM(page, base);
  const out = { checks: {} };
  const ck = (n, v) => { out.checks[n] = !!v; };
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([
      createEntity('prop', { name: 'Carro', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Cavalo', primitive: 'mount:horse', position: [8, 0, 0], rotation: [0, 0, 0] }),
      createEntity('token', { name: 'Piloto', position: [2, 0, 2] })]);
    const [car, horse, tok] = r.ids;
    for (let i = 0; i < 120 && !(app.vehicles.manager.metaOf(car) && app.vehicles.manager.metaOf(horse)); i++) await new Promise(r => setTimeout(r, 250));
    document.querySelectorAll('.warm-overlay').forEach(e => e.remove());
    app.interaction.select([tok]); app.setCameraMode('follow');
    window.__acts = []; const o = st.interact.bind(st); st.interact = (id, action, value, ...a) => { window.__acts.push([id === car ? 'car' : 'x', action, typeof value === 'object' ? JSON.stringify(value).slice(0, 40) : value]); return o(id, action, value, ...a); };
    window.__ev = []; app.events.on('animal.attack', d => window.__ev.push(d));
    return { car, horse, tok, meta: !!app.vehicles.manager.metaOf(car), mode: app.cameras.mode };`, 90000)).r;
  const { car, horse, tok } = out.setup;
  const e = code => mainEval(page, `return ${code}`);
  await page.mouse.click(600, 400);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(2500);
  out.entered = (await e(`{ v: window.vtt.store.entity('${tok}').vehicleId || null, seat: window.vtt.store.entity('${tok}').seat }`)).r;
  ck('F_entra_no_veiculo', out.entered.v === car);
  // teclas do veículo (motorista)
  const acts = async () => (await e(`window.__acts.splice(0).map(a => a[1] + ':' + a[2])`)).r;
  await acts();
  const sent = {};
  for (const [k, n] of [['Digit9', 'setaE'], ['Digit0', 'setaD'], ['Minus', 'alerta'], ['Equal', 'motor'], ['KeyL', 'farois'], ['KeyJ', 'sirene']]) { await page.keyboard.press(k); await page.waitForTimeout(250); sent[n] = await acts(); }
  await page.keyboard.down('KeyH'); await page.waitForTimeout(150); await page.keyboard.up('KeyH'); await page.waitForTimeout(200); sent.buzina = await acts();
  out.sent = sent;
  ck('setas_alerta_pelas_novas_teclas', sent.setaE.some(a => /signal:L/.test(a)) && sent.setaD.some(a => /signal:R/.test(a)) && sent.alerta.some(a => /signal:H/.test(a)));
  ck('motor_farois_buzina', sent.motor.some(a => /^engine/.test(a)) && sent.farois.some(a => /^lights/.test(a)) && sent.buzina.some(a => /^horn/.test(a)));
  // Z/X/V antigos NÃO mexem mais no veículo (são habilidades de classe)
  await page.keyboard.press('KeyZ'); await page.keyboard.press('KeyX'); await page.keyboard.press('KeyV'); await page.waitForTimeout(250);
  out.oldKeys = await acts();
  ck('Z_X_V_nao_sao_mais_setas', !out.oldKeys.some(a => /signal/.test(a)));
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(2500);
  out.exited = (await e(`{ v: window.vtt.store.entity('${tok}').vehicleId || null }`)).r;
  ck('F_sai_do_veiculo', !out.exited.v);
  // montaria: F monta, R emite o ataque de animal (gancho da Fase 2)
  await mainEval(page, `const app = window.vtt; const v = app.scenes.view('${tok}'); const e = app.store.entity('${tok}'); await app.store.moveToken('${tok}', [7, 0, 1], 0); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(2500);
  out.mounted = (await e(`{ v: window.vtt.store.entity('${tok}').vehicleId || null }`)).r;
  await e(`window.__ev.length = 0`);
  await page.keyboard.press('KeyR'); await page.waitForTimeout(300);
  out.animalEv = (await e(`window.__ev`)).r;
  ck('R_montado_emite_ataque_de_animal', out.mounted.v === horse && out.animalEv.length === 1 && out.animalEv[0].mountId === horse);
  await page.screenshot({ path: `${outDir}/x5s2-veh.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
