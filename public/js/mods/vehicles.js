// Pacote C — Veículos e montarias: entrar/sair (com animação), dirigir/voar/navegar/cavalgar/levitar,
// faróis (com falhas de interferência), setas, buzinas (escolher/importar), sirene, chaves e ignição,
// perícia ao volante, combustível (posto, bomba, galão), vidros quebráveis, porta-malas/caçamba com a
// carga visível, caminhões (baú, caçamba basculante, carroceria) com bip de ré, moto que empina e faz
// cavalo de pau, skate, elefante psíquico de guerra (lasers), perseguição. Detalhes em public/js/vehicles/*.
//
// API: app.vehicles = { enter(tokenId, vehicleId, seat?), exit(tokenId), list(), seatOf(tokenId),
//   riders(vehicleId), lights(vehicleId), horn(vehicleId, on?), refuel(vehicleId), damage(vehicleId, amount, at?),
//   giveKey(vehicleId, tokenId, {copy}), requireKey(vehicleId, on), setHorn(vehicleId, horn | {url}),
//   skill(tokenId, 'driving'|'piloting'), breakGlass(vehicleId, index, level), fireLaser(),
//   chase: { start, stop, set, state, centerOnCamera }, manager, fuelRate, runOverDamage, HORNS, ENGINES }
import { registerAll } from '../vehicles/catalog.js';
import { VehicleManager } from '../vehicles/manager.js';
import { installControls } from '../vehicles/controls.js';
import { installChase } from '../vehicles/chase.js';
import { installLasers } from '../vehicles/psychic.js';
import { installVehiclePanel } from '../vehicles/panel.js';
import { skillOf } from '../vehicles/handling.js';
import { HORNS, ENGINES } from '../vehicles/sound.js';
import { installEngineView } from '../vehicles/engineView.js'; // V7 (X2)
import { installDoom } from '../vehicles/doom.js'; // V8 (2.3c): veículo prestes a explodir (aviso + contagem)

export function install(app) {
  registerAll();
  const mgr = new VehicleManager(app);
  const ui = installControls(app, mgr);
  const lasers = installLasers(app, mgr);
  installVehiclePanel(app, mgr);
  const st = app.store;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('vtt:vehicles') || '{}'); } catch { }
  app.vehicles = {
    manager: mgr, HORNS, ENGINES,
    fuelRate: saved.fuelRate ?? 1,
    // V8 (2.3b): atropelar causa dano e o multiplicador de arremesso agora moram nos ajustes da mesa (room.settings.vehicles.*,
    // só o mestre grava; o servidor confere a velocidade). Compatível: sem valor da mesa, vale o antigo do localStorage.
    get runOverDamage() { const v = st.state?.settings?.vehicles?.runOver; return v === undefined ? (saved.runOverDamage ?? true) : v !== false; },
    set runOverDamage(v) { saved.runOverDamage = !!v; if (st.isGM) app.socket?.request('room.settings', { changes: { 'vehicles.runOver': !!v } }).catch(() => { }); },
    get throwMul() { const v = Number(st.state?.settings?.vehicles?.throwMul); return Number.isFinite(v) ? Math.max(0, Math.min(5, v)) : 1; },
    set throwMul(v) { if (st.isGM) app.socket?.request('room.settings', { changes: { 'vehicles.throwMul': Math.max(0, Math.min(5, Number(v) || 0)) } }).catch(err => app.toast(err.message, 'error')); },
    enter: (tokenId, vehicleId, seat = null) => ui.enter(tokenId, vehicleId, seat),
    exit: tokenId => ui.exit(tokenId),
    list: () => mgr.list(),
    seatOf: tokenId => mgr.seatOf(tokenId),
    riders: vehicleId => mgr.ridersOf(vehicleId),
    lights: vehicleId => st.interact(vehicleId, 'lights'),
    horn: (vehicleId, on) => (on === undefined ? st.interact(vehicleId, 'horn', { on: true }).then(r => { setTimeout(() => st.interact(vehicleId, 'horn', { on: false }).catch(() => { }), 450); return r; }) : st.interact(vehicleId, 'horn', { on })),
    refuel: vehicleId => st.interact(vehicleId, 'refuel'),
    damage: (vehicleId, amount, at = null) => st.interact(vehicleId, 'damage', { amount, at }),
    giveKey: (vehicleId, tokenId, { copy = false } = {}) => st.interact(vehicleId, 'key.give', { tokenId, copy }),
    requireKey: (vehicleId, on = true) => st.interact(vehicleId, 'key.ignition', { on: !on }),
    setHorn: (vehicleId, horn) => st.interact(vehicleId, 'hornset', typeof horn === 'object' ? horn : { horn }),
    skill: (tokenId, kind = 'driving') => skillOf(app, st.entity(tokenId), { type: kind === 'piloting' ? 'plane' : 'car' }),
    breakGlass: (vehicleId, i, level = 2) => st.interact(vehicleId, 'glass', { i, level }),
    fireLaser: () => lasers.fire(),
    laser: lasers, // V5 (16): { fire, aimPoint() — ponto sob o cursor de quem monta, lastShot() }
    hornDialog: id => ui.hornDialog(id),
    // V7 (X2): visão do motor (capô aberto): openEngine(vid), inspectEngine(vid) abre o capô e entra, partAction(vid, partId, action)
    openEngine: id => engineView.open(id),
    inspectEngine: (id, tokenId) => engineView.inspect(id, tokenId),
    partAction: (id, partId, action) => engineView.partAction(id, partId, action),
  };
  app.vehicles.chase = installChase(app, mgr);
  app.vehicles.doom = installDoom(app, mgr); // V8 (2.3c)
  const engineView = installEngineView(app, mgr); // V7 (X2)
  app.vehicles.engineView = engineView;
  app.frameHooks.push(() => mgr.keepHulks());
  const save = () => { try { localStorage.setItem('vtt:vehicles', JSON.stringify({ fuelRate: app.vehicles.fuelRate, runOverDamage: app.vehicles.runOverDamage })); } catch { } };
  app.settingsSections.push({
    title: '🚗 Veículos',
    render(el) {
      const row = (label, input) => { const r = document.createElement('label'); r.className = 'form-row'; const s = document.createElement('span'); s.className = 'form-label'; s.textContent = label; r.append(s, input); el.append(r); };
      const sel = document.createElement('select');
      for (const [v, l] of [[0, 'Desligado'], [0.5, 'Baixo'], [1, 'Normal'], [2, 'Alto']]) { const o = document.createElement('option'); o.value = v; o.textContent = l; if (+v === app.vehicles.fuelRate) o.selected = true; sel.append(o); }
      sel.onchange = () => { app.vehicles.fuelRate = +sel.value; save(); };
      row('Consumo de combustível (quando eu dirijo)', sel);
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = app.vehicles.runOverDamage;
      cb.onchange = () => { app.vehicles.runOverDamage = cb.checked; save(); };
      if (st.isGM) {
        row('Atropelar causa dano (vale para a mesa toda)', cb);
        // V8 (2.3b): multiplicador de arremesso do atropelamento (0 = só passa por cima; 1 = realista; até 5 = cômico)
        const lab = document.createElement('span'); lab.style.cssText = 'min-width:46px;display:inline-block;text-align:right'; lab.textContent = '×' + app.vehicles.throwMul.toFixed(1).replace('.', ',');
        const sl = document.createElement('input'); sl.type = 'range'; sl.min = 0; sl.max = 5; sl.step = 0.1; sl.value = app.vehicles.throwMul; sl.style.flex = '1';
        sl.oninput = () => { lab.textContent = '×' + (+sl.value).toFixed(1).replace('.', ','); };
        sl.onchange = () => { app.vehicles.throwMul = +sl.value; };
        const box = document.createElement('span'); box.style.cssText = 'display:flex;gap:6px;align-items:center;flex:1'; box.append(sl, lab);
        row('Arremesso no atropelamento (0 = só passa por cima)', box);
      }
    },
  });
}
