// V5 (pacote N) — interface das necessidades e estados: HUD compacta (dono do token e mestre), janela do mestre por
// token (barras, cansaço imediato, descanso agora, estados com animação), seção na janela "Condições…", ajustes da
// mesa (Ajustes → Necessidades), editor dos estados da mesa, menus do botão direito, nutrição no editor de item.
import { h, clear, openWindow, closeWindow, isWindowOpen, contextMenu } from '../ui/dom.js';
import { needList, needsCfg, needOn, needValue, activeThresholds, topThreshold, tracked } from './registry.js';
import { allStates, stateDef, STATE_DEFS, MOD_OPTIONS, bodyMods } from './states.js';
import { itemNutrition, propNutrition, nutritionText } from './nutrition.js';
import { LAYOUT_PARTS } from '../ui/layout.js';
import { myFocus } from './client.js';

const pct = v => Math.round(Math.max(0, Math.min(100, Number(v) || 0)));
const hoursTxt = n => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).toString().replace('.', ',');

export function installNeedsUI(app, client) {
  const st = app.store;
  const cfg = () => needsCfg(st.state?.settings);
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const req = (t, payload) => app.socket.request(t, { sceneId: st.viewSceneId, ...payload });
  const ownerPlayers = e => [...new Set([...(e.ownerIds || []), ...(st.actor(e.actorId)?.ownerIds || [])])].filter(u => st.state.users?.[u]?.role === 'player');
  const isTracked = e => tracked(cfg(), e, ownerPlayers(e).length > 0);
  const restLabel = e => (e.rest?.k === 'long' ? '💤 Dormindo' : e.rest?.k === 'short' ? '☕ Descansando' : '');
  injectStyle();

  // ================================================================ HUD compacta
  const S = () => (app.settings.needsHud ||= {});
  const hud = h('div.needs-hud');
  hud.style.display = 'none';
  (app.hudBox?.parentElement || document.body).append(hud);
  if (!LAYOUT_PARTS.some(p => p.id === 'needs')) LAYOUT_PARTS.push({ id: 'needs', sel: '.needs-hud', label: 'Necessidades (fome, sede, cansaço)', origin: '100% 0' });
  let sig = '';
  function drawHud() {
    const c = cfg();
    const tok = app.isStream || S().hidden ? null : myFocus(app);
    const mods = tok ? app.scenes.view(tok.id)?._nd?.mods || bodyMods(c, tok) : null;
    const show = tok && ((c.on && isTracked(tok)) || mods || tok.rest);
    if (!show) { if (sig !== '') { sig = ''; hud.style.display = 'none'; clear(hud); } return; }
    const vals = c.on && isTracked(tok) ? needList().filter(d => needOn(c, d.id) && (d.hud !== 'gm' || st.isGM)).map(d => [d, needValue(tok, d.id)]) : [];
    const restTxt = tok.rest ? `${tok.rest.k}|${tok.rest.done || ''}` : '';
    // V5 (pacote O): linhas extras de outros módulos (temperatura sentida, resistências): { sig(tok), el(tok) }
    const extras = app.needsHudExtras || [];
    const xs = extras.map(x => { try { return x.sig(tok) || ''; } catch { return ''; } }).join('~');
    const s = [tok.id, tok.name, S().mini ? 1 : 0, ...vals.map(([d, v]) => d.id + Math.round(v)), JSON.stringify(tok.states || {}), restTxt, (mods?.list || []).map(x => x.icon).join(''), xs].join('|');
    if (s === sig) return;
    sig = s;
    clear(hud);
    hud.style.display = '';
    const own = app.interaction.canControl(tok);
    const head = h('div.nh-head', { title: 'Clique para encolher/expandir · ✕ esconde (Ajustes → Necessidades mostra de novo)' },
      h('span.nh-name', tok.name || 'Token'),
      st.isGM ? h('button.nh-btn', { title: 'Necessidades e estados deste token (mestre)', onclick: ev => { ev.stopPropagation(); needsDialog([tok.id]); } }, '⚙') : null,
      h('button.nh-btn', { title: 'Esconder', onclick: ev => { ev.stopPropagation(); S().hidden = true; app.saveSettings(); sig = '*'; drawHud(); } }, '✕'));
    head.addEventListener('click', () => { S().mini = !S().mini; app.saveSettings(); sig = '*'; drawHud(); });
    hud.append(head);
    if (!S().mini) {
      for (const [d, v] of vals) {
        const top = topThreshold(d, v);
        if (d.hud === 'warn' && !top) continue;
        const bar = h('div.nh-bar' + (top ? '.warn' : ''), { title: `${d.label}: ${pct(v)}%${top ? ' — ' + top.label : ''}${d.desc ? '\n' + d.desc : ''}` },
          h('span.nh-ic', d.icon), h('div.nh-track', h('i', { style: { width: pct(v) + '%' } })), h('span.nh-v', pct(v) + (top ? ' ' + top.icon : '')));
        bar.style.setProperty('--c', d.color);
        hud.append(bar);
      }
    }
    const states = Object.keys(tok.states || {}).map(id => stateDef(c, id)).filter(Boolean);
    const line = h('div.nh-states');
    for (const sd of states) line.append(h('span', { title: `${sd.label} (${pct((tok.states[sd.id]?.s ?? 1) * 100)}%)${sd.desc ? ' — ' + sd.desc : ''}` }, sd.icon));
    if (tok.rest) {
      const H = tok.rest.k === 'long' ? c.longH : c.shortH;
      const clk = gameHours();
      const el = clk != null ? Math.max(0, clk - tok.rest.h0) : 0;
      line.append(h('span.nh-rest', { title: tok.rest.done ? 'Descanso concluído' : `Faltam ${hoursTxt(Math.max(0, H - el))} h de jogo` }, `${restLabel(tok)} ${tok.rest.done ? '✔' : `${hoursTxt(Math.min(el, H))}/${hoursTxt(H)} h`}`));
    }
    if (line.childNodes.length) hud.append(line);
    for (const x of extras) { try { const el = x.el(tok, { mini: !!S().mini }); if (el) hud.append(el); } catch (err) { console.warn('[necessidades] HUD extra', err); } }
    if (own && !app.scenes.isDead?.(tok) && !S().mini) {
      const acts = h('div.nh-acts');
      if (tok.rest) acts.append(h('button.mini', { onclick: () => rest(tok.id, 'stop') }, '⏰ Levantar'));
      else acts.append(h('button.mini', { title: 'Deita e dorme: o cansaço baixa; com as horas de sono, descanso longo (PV, magias…)', onclick: () => rest(tok.id, 'long') }, '💤 Dormir'),
        h('button.mini', { title: 'Senta e descansa: o cansaço baixa devagar; com o tempo, descanso curto', onclick: () => rest(tok.id, 'short') }, '☕ Descansar'));
      hud.append(acts);
    }
  }
  function gameHours() {
    const sc = st.state?.scenes?.[st.state.activeSceneId];
    const tod = Number(sc?.environment?.timeOfDay);
    if (!Number.isFinite(tod)) return null;
    const day = Number(app.calendar?.today ?? st.state?.calendar?.today ?? 0) || 0;
    return day * 24 + tod;
  }
  setInterval(() => { try { drawHud(); } catch (err) { console.warn('[necessidades] HUD', err); } }, 500);
  st.on('entity.updated', (sid, e) => { if (e?.kind === 'token' && sig.startsWith(e.id + '|')) { sig = '*' + sig; drawHud(); } });

  const rest = (tokenId, kind, now = false) => req('needs.rest', { tokenId, kind, now }).then(r => { sig = '*'; drawHud(); return r; }).catch(toastErr);

  // ================================================================ janela do mestre (por token ou seleção)
  function needsDialog(ids) {
    ids = [].concat(ids).filter(id => st.entity(id)?.kind === 'token');
    if (!ids.length || !st.isGM) return;
    const wid = 'needs-' + ids[0];
    const body = h('div.needs-dlg');
    const draw = () => {
      const c = cfg();
      const toks = ids.map(id => st.entity(id)).filter(Boolean);
      const t0 = toks[0];
      if (!t0) return closeWindow(wid);
      clear(body);
      if (!c.on) body.append(h('div.hint', '⚠️ As necessidades estão desligadas nesta mesa (Ajustes → 🍖 Necessidades). Os estados continuam valendo.'));
      // barras
      for (const d of needList()) {
        if (!needOn(c, d.id)) continue;
        const v = needValue(t0, d.id);
        const out = h('span.hint.nd-out', `${pct(v)}%`);
        let timer = null, last = 0;
        const send = val => { clearTimeout(timer); timer = null; last = performance.now(); req('needs.set', { tokenIds: ids, values: { [d.id]: val }, quiet: true }).catch(toastErr); };
        const slider = h('input', { type: 'range', min: d.min, max: d.max, step: 1, value: v, style: { flex: 1 }, oninput: ev => {
          const val = +ev.target.value;
          const top = topThreshold(d, val);
          out.textContent = `${val}%${top ? ' · ' + top.label : ''}`;
          if (performance.now() - last > 150) send(val); else { clearTimeout(timer); timer = setTimeout(() => send(val), 160); }
        } });
        const top = topThreshold(d, v);
        if (top) out.textContent += ' · ' + top.label;
        body.append(h('div.nd-row', h('span.nd-lbl', { title: d.desc }, `${d.icon} ${d.label}`), slider, out));
      }
      if (c.on && needOn(c, 'fatigue')) {
        body.append(h('div.nd-quick',
          h('button.mini', { title: 'Cansaço imediato (90%): o personagem precisa dormir', onclick: () => req('needs.set', { tokenIds: ids, values: { fatigue: 90 } }).then(draw).catch(toastErr) }, '🥴 Exausto agora'),
          h('button.mini', { onclick: () => req('needs.set', { tokenIds: ids, add: { fatigue: 25 } }).then(draw).catch(toastErr) }, '😩 +25 cansaço'),
          needOn(c, 'hunger') ? h('button.mini', { onclick: () => req('needs.set', { tokenIds: ids, add: { hunger: 25, thirst: 25 } }).then(draw).catch(toastErr) }, '🍽️ +25 fome e sede') : null,
          h('button.mini', { title: 'Tudo zerado (estômago pela metade)', onclick: () => req('needs.set', { tokenIds: ids, values: Object.fromEntries(needList().map(d => [d.id, d.id === 'stomach' ? 50 : d.min])) }).then(draw).catch(toastErr) }, '✨ Zerar')));
      }
      // rastreio por token
      const mode = t0.needsOff ? 'off' : t0.needsOn ? 'on' : '';
      body.append(h('label.form-row', h('span', 'Neste token'), h('select', { onchange: ev => req('needs.set', { tokenIds: ids, on: ev.target.value === '' ? null : ev.target.value === 'on' }).then(draw).catch(toastErr) },
        h('option', { value: '', selected: mode === '' }, `Padrão da mesa (${isTracked({ ...t0, needsOn: false, needsOff: false }) ? 'ligado' : 'desligado'})`),
        h('option', { value: 'on', selected: mode === 'on' }, 'Sempre ligado'),
        h('option', { value: 'off', selected: mode === 'off' }, 'Desligado (sem fome/sede/cansaço)'))));
      // descanso
      body.append(h('div.nd-sec', '🛌 Descanso'),
        h('div.nd-quick',
          h('button.mini', { title: 'Aplica já as regras do descanso curto do sistema (sem esperar o tempo)', onclick: () => Promise.all(ids.map(id => rest(id, 'short', true))).then(draw) }, '☕ Descanso curto agora'),
          h('button.mini', { title: 'Aplica já as regras do descanso longo do sistema (PV, magias/PM/PE, cansaço zerado)', onclick: () => Promise.all(ids.map(id => rest(id, 'long', true))).then(draw) }, '🌙 Descanso longo agora'),
          h('button.mini', { onclick: () => Promise.all(ids.map(id => rest(id, 'long'))).then(draw) }, '💤 Mandar dormir'),
          h('button.mini', { onclick: () => Promise.all(ids.map(id => rest(id, 'stop'))).then(draw) }, '⏰ Acordar')),
        h('div.hint', `Dormindo ${hoursTxt(c.longH)} h de jogo = descanso longo; sentado/deitado ${hoursTxt(c.shortH)} h = curto. Passe o tempo em Ajustes → 🍖 Necessidades ou pela hora da cena.`));
      // estados
      body.append(statesSection(ids, draw));
    };
    draw();
    const t0 = st.entity(ids[0]);
    openWindow(wid, { title: `🍖 Necessidades e estados — ${ids.length > 1 ? ids.length + ' tokens' : t0?.name || 'token'}`, content: body, width: 470 });
    const off = st.on('entity.updated', (sid, e) => { if (ids.includes(e?.id) && isWindowOpen(wid) && !body.contains(document.activeElement)) draw(); else if (!isWindowOpen(wid)) off?.(); });
  }

  // ================================================================ estados com animação (mestre aplica; dono vê)
  function statesSection(ids, redraw) {
    const c = cfg();
    const toks = ids.map(id => st.entity(id)).filter(Boolean);
    const t0 = toks[0];
    const box = h('div.nd-states');
    box.append(h('div.nd-sec', '🤒 Estados com animação', st.isGM ? h('button.mini', { style: { marginLeft: 'auto' }, title: 'Ajustar os estados da mesa (efeitos, animação, quentes/gelados…) e criar novos', onclick: () => statesEditor() }, '⚙️ Estados da mesa…') : null));
    if (!st.isGM) {
      const on = Object.keys(t0?.states || {}).map(id => stateDef(c, id)).filter(Boolean);
      box.append(h('div.hint', on.length ? on.map(s => `${s.icon} ${s.label}`).join(' · ') : 'Nenhum (só o mestre aplica).'));
      return box;
    }
    const grid = h('div.nd-grid');
    for (const sd of allStates(c)) {
      const inst = t0?.states?.[sd.id];
      const set = (patch) => req('needs.state', { tokenIds: ids, id: sd.id, ...patch }).then(() => redraw?.()).catch(toastErr);
      const btn = h('button.nd-state' + (inst ? '.on' : ''), { title: `${sd.desc || ''}${sd.speed < 1 ? `\nVelocidade ×${sd.speed}` : ''}${sd.hpPerHour ? `\nPerde ${sd.hpPerHour} PV/h de jogo` : ''}${sd.cureHot ? '\n🔥 Quentes aliviam' : ''}${sd.cureCold ? '\n🧊 Gelados aliviam' : ''}`, onclick: () => (inst ? set({ s: null }) : set({ s: 1 })) }, h('span', sd.icon), h('small', sd.label));
      const row = h('div.nd-srow' + (inst ? '.on' : ''), btn);
      if (inst) {
        const sev = h('input', { type: 'range', min: 5, max: 100, step: 5, value: pct((inst.s ?? 1) * 100), title: 'Intensidade', onchange: ev => set({ s: +ev.target.value / 100 }) });
        const hot = inst.hot != null ? inst.hot > 0 : (sd.cureHot || 0) > 0, cold = inst.cold != null ? inst.cold > 0 : (sd.cureCold || 0) > 0;
        row.append(sev,
          h('label.check-row', { title: 'Comida/bebida QUENTE diminui este estado neste token' }, h('input', { type: 'checkbox', checked: hot, onchange: ev => set({ hot: ev.target.checked ? (sd.cureHot || 0.25) : 0 }) }), '🔥'),
          h('label.check-row', { title: 'Comida/bebida GELADA diminui este estado neste token' }, h('input', { type: 'checkbox', checked: cold, onchange: ev => set({ cold: ev.target.checked ? (sd.cureCold || 0.25) : 0 }) }), '🧊'));
      }
      grid.append(row);
    }
    box.append(grid);
    if (Object.keys(t0?.states || {}).length) box.append(h('div.nd-quick', h('button.mini.danger', { onclick: () => req('needs.state', { tokenIds: ids, clear: true }).then(() => redraw?.()).catch(toastErr) }, '🧹 Tirar todos os estados')));
    return box;
  }

  // integra na janela "Condições…" do núcleo (V4): o mestre aplica os estados ali também
  (app.conditionsExtras ||= []).push((ref, { token }) => {
    if (!token) return null;
    const box = h('div.nd-cond');
    const redraw = () => { clear(box); box.append(statesSection([token.id], redraw)); if (st.isGM) box.append(h('div.nd-quick', h('button.mini', { onclick: () => needsDialog([token.id]) }, '🍖 Fome, sede e cansaço…'), app.items?.drunkDialog ? h('button.mini', { onclick: () => app.items.drunkDialog([token.id]) }, '🍺 Embriaguez…') : null)); };
    redraw();
    return box;
  });

  // ================================================================ estados da mesa (mestre): ajustes e estados novos
  function statesEditor() {
    if (!st.isGM) return;
    const wid = 'needs-states';
    const body = h('div.needs-ed');
    const sysId = st.state.settings?.defaultSystem || 'generic';
    const sys = st.system(sysId);
    const save = changes => app.socket.request('needs.cfg', { changes }).catch(toastErr);
    const draw = () => {
      clear(body);
      const c = cfg();
      body.append(h('div.hint', 'Cada estado tem a sua animação e efeitos. Ajuste para a mesa inteira; "🔥/🧊" = quanto um consumível quente/gelado baixa a intensidade (0 = não baixa). Por token, a janela do token liga/desliga o alívio.'));
      for (const sd of allStates(c)) {
        const custom = !STATE_DEFS.some(x => x.id === sd.id);
        const put = (k, v) => save(custom ? { custom: { [sd.id]: { ...sd, [k]: v } } } : { states: { [sd.id]: { [k]: v } } }).then(draw);
        const putMod = (k, v) => put('mods', { ...(sd.mods || {}), [k]: v });
        const num = (k, min, max, step, title) => h('input.nd-num', { type: 'number', min, max, step, value: sd[k] ?? '', title, onchange: ev => put(k, ev.target.value === '' ? 0 : +ev.target.value) });
        const sel = (opts, cur, fn, title) => h('select', { title, onchange: ev => fn(ev.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: (cur || '') === v }, l)));
        const condSel = sys?.conditions?.length ? h('select', { title: `Condição do sistema (${sys.name || sysId}) aplicada junto`, onchange: ev => put('cond', { ...(sd.cond || {}), [sysId]: ev.target.value }) },
          h('option', { value: '' }, '— condição do sistema —'), sys.conditions.map(x => h('option', { value: x.id, selected: sd.cond?.[sysId] === x.id }, `${x.icon || ''} ${x.label}`))) : null;
        const shots = h('select', { title: 'Animação de vez em quando', onchange: ev => put('shots', ev.target.value ? [ev.target.value] : []) }, h('option', { value: '' }, '— de vez em quando —'), MOD_OPTIONS.shots.map(([v, l]) => h('option', { value: v, selected: (sd.shots || [])[0] === v }, l)));
        body.append(h('details.nd-sd',
          h('summary', `${sd.icon} ${sd.label}${custom ? ' (criado)' : c.states?.[sd.id] ? ' (ajustado)' : ''}`),
          h('div.nd-sdgrid',
            h('label', 'Nome', h('input', { value: sd.label, onchange: ev => put('label', ev.target.value) })),
            h('label', 'Ícone', h('input', { value: sd.icon, maxlength: 8, style: { width: '60px' }, onchange: ev => put('icon', ev.target.value) })),
            h('label', 'Perna', sel(MOD_OPTIONS.leg, sd.mods?.leg, v => putMod('leg', v))),
            h('label', 'Braços', sel(MOD_OPTIONS.arms, sd.mods?.arms, v => putMod('arms', v))),
            h('label', 'Curvado', h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: sd.mods?.weak || 0, onchange: ev => putMod('weak', +ev.target.value) })),
            h('label', 'Tremendo', h('input', { type: 'range', min: 0, max: 1, step: 0.1, value: sd.mods?.shiver || 0, onchange: ev => putMod('shiver', +ev.target.value) })),
            h('label', 'Rosto', sel(MOD_OPTIONS.expr, sd.expr, v => put('expr', v))),
            h('label', 'De vez em quando', shots, num('every', 4, 300, 1, 'a cada N segundos')),
            h('label', 'Velocidade ×', num('speed', 0.1, 1.5, 0.05)),
            h('label', '🔥 Quentes baixam', num('cureHot', 0, 1, 0.05)),
            h('label', '🧊 Gelados baixam', num('cureCold', 0, 1, 0.05)),
            h('label', 'Descanso longo baixa', num('rest', 0, 1, 0.05)),
            h('label', 'Passa sozinho (/h)', num('decay', 0, 5, 0.01)),
            h('label', 'Perde PV (/h)', num('hpPerHour', 0, 100, 1)),
            h('label', 'Gotas de sangue', h('input', { type: 'checkbox', checked: !!sd.drip, onchange: ev => put('drip', ev.target.checked) })),
            condSel ? h('label', 'Condição', condSel) : null),
          h('div.nd-quick', custom
            ? h('button.mini.danger', { onclick: () => save({ custom: { [sd.id]: null } }).then(draw) }, '🗑 Apagar estado')
            : (c.states?.[sd.id] ? h('button.mini', { onclick: () => save({ states: { [sd.id]: null } }).then(draw) }, '↺ Padrão') : null))));
      }
      body.append(h('div.nd-quick', h('button.mini.primary', { onclick: async () => {
        const id = 'custom_' + Date.now().toString(36);
        await save({ custom: { [id]: { label: 'Novo estado', icon: '❗', mods: { weak: 0.5 }, expr: 'pain', speed: 0.9 } } });
        draw();
      } }, '➕ Novo estado')));
    };
    draw();
    openWindow(wid, { title: '🤒 Estados da mesa (mestre)', content: body, width: 560 });
  }

  // ================================================================ Ajustes → Necessidades (mestre)
  app.settingsSections.push({
    title: '🍖 Necessidades e cansaço',
    render(outer) {
      const box = h('div'); // o <summary> fica no <details> de fora
      outer.append(box);
      const draw = () => {
        clear(box);
        const c = cfg();
        if (S().hidden) box.append(h('div.nd-quick', h('button.mini', { onclick: () => { S().hidden = false; app.saveSettings(); sig = '*'; drawHud(); draw(); } }, '👁 Mostrar a HUD de necessidades')));
        if (!st.isGM) { box.append(h('div.hint', 'Fome, sede e cansaço dos personagens andam com o tempo de jogo. O mestre configura a mesa.')); return; }
        const save = changes => app.socket.request('needs.cfg', { changes }).then(draw).catch(toastErr);
        const chk = (k, label, title) => h('label.check-row', { title }, h('input', { type: 'checkbox', checked: !!c[k], onchange: ev => save({ [k]: ev.target.checked }) }), label);
        const numIn = (k, label, min, max, step) => h('label.form-row', h('span', label), h('input', { type: 'number', min, max, step, value: c[k], onchange: ev => save({ [k]: +ev.target.value }) }));
        box.append(
          chk('on', 'Usar necessidades nesta mesa (fome, sede, cansaço, estômago)'),
          chk('npcs', 'NPCs também (tokens sem jogador dono)', 'Desligado: só os personagens dos jogadores sentem fome/sede/cansaço'),
          chk('warn', 'Avisar o dono quando passar de um limiar'),
          chk('conds', 'Aplicar as condições do sistema nos limiares (fatigado, exausto, fraco…)'),
          h('div.nd-sec', 'Barras (taxa por hora de JOGO × multiplicador)'));
        for (const d of needList()) {
          const n = c.needs[d.id];
          box.append(h('div.nd-row',
            h('label.check-row', { style: { flex: '1' }, title: d.desc }, h('input', { type: 'checkbox', checked: n.on, onchange: ev => save({ needs: { [d.id]: { on: ev.target.checked } } }) }), `${d.icon} ${d.label} (${d.rate > 0 ? '+' : ''}${d.rate}/h)`),
            h('span.hint', '×'), h('input.nd-num', { type: 'number', min: -10, max: 20, step: 0.1, value: n.rate, title: 'Multiplicador da taxa (0 = parada)', onchange: ev => save({ needs: { [d.id]: { rate: +ev.target.value } } }) })));
        }
        box.append(
          numIn('speed', 'Velocidade geral ×', 0, 20, 0.1),
          numIn('longH', 'Horas de sono (descanso longo)', 0.5, 24, 0.5),
          numIn('shortH', 'Horas de descanso curto', 0.1, 12, 0.1),
          numIn('maxJump', 'Pulo máx. do relógio (h)', 1, 240, 1),
          h('label.form-row', h('span', 'Recuperação no descanso ×'), h('input', { type: 'number', min: 0.1, max: 5, step: 0.1, value: c.rest?.mult ?? 1, onchange: ev => save({ rest: { mult: +ev.target.value } }) })),
          h('div.nd-sec', '⏩ Passar o tempo (adianta a hora da cena ativa)'),
          h('div.nd-quick', [1, 4, 8, 24].map(n => h('button.mini', { onclick: () => app.socket.request('needs.advance', { hours: n }).then(() => app.toast(`⏩ +${n} h de jogo`, 'info', 1500)).catch(toastErr) }, `+${n} h`))),
          h('div.nd-quick', h('button.mini', { onclick: () => statesEditor() }, '🤒 Estados da mesa…')),
          h('div.hint', 'Clique com o botão direito num token → "🍖 Necessidades e estados…" para mudar valores, dar cansaço imediato, aplicar descanso e estados. Itens: ✏️ Editar mostra quanto cada comida/bebida sacia e ocupa do estômago.'));
      };
      draw();
      const off = st.on('room', () => { if (box.isConnected) draw(); else off(); });
    },
  });

  // ================================================================ menus do botão direito
  let lastXY = [200, 200];
  window.addEventListener('contextmenu', ev => { lastXY = [ev.clientX, ev.clientY]; }, true);
  const sub = (icon, label, items) => ({ icon, label: label + ' ▸', action: () => setTimeout(() => contextMenu(lastXY[0], lastXY[1], items), 0) });
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const out = [];
    if (e.kind === 'token') {
      const c = cfg();
      const sel = app.interaction.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
      const ids = sel.includes(e.id) ? sel : [e.id];
      const own = app.interaction.canControl(e) && !app.scenes.isDead?.(e);
      if (own && (c.on || st.isGM) && !e.vehicleId && !e.mountId) {
        if (e.rest || e.pose === 'sleep') out.push({ icon: '⏰', label: e.pose === 'sleep' ? 'Acordar' : 'Parar de descansar', action: () => rest(e.id, 'stop') });
        else out.push({ icon: '💤', label: `Dormir (descanso longo: ${hoursTxt(c.longH)} h)`, action: () => rest(e.id, 'long') }, { icon: '☕', label: `Descansar (descanso curto: ${hoursTxt(c.shortH)} h)`, action: () => rest(e.id, 'short') });
      }
      if (st.isGM) {
        const vals = c.on ? needList().filter(d => needOn(c, d.id) && d.id !== 'stomach').map(d => `${d.icon}${pct(needValue(e, d.id))}`).join(' ') : '';
        out.push({ icon: '🍖', label: `Necessidades e estados…${vals ? ' (' + vals + ')' : ''}${ids.length > 1 ? ` · ${ids.length} tokens` : ''}`, action: () => needsDialog(ids) });
        const items = [{ header: '🤒 Estado (só o mestre)' }];
        for (const sd of allStates(c)) {
          const on = !!e.states?.[sd.id];
          items.push({ icon: on ? '✔️' : sd.icon, label: `${sd.label}${on ? ' (tirar)' : ''}`, action: () => req('needs.state', { tokenIds: ids, id: sd.id, s: on ? null : 1 }).catch(toastErr) });
        }
        if (c.on && needOn(c, 'fatigue')) items.push('-', { icon: '🥴', label: 'Cansaço imediato (exausto)', action: () => req('needs.set', { tokenIds: ids, values: { fatigue: 90 } }).catch(toastErr) });
        out.push(sub('🤒', 'Aplicar estado', items));
      }
    } else if (e.kind === 'prop' && st.isGM && (e.food || app.food?.isFood?.(e))) {
      out.push({ icon: '🍖', label: 'Nutrição deste prato…', action: () => foodDialog(e.id) });
    }
    return out;
  });

  /** Mestre: quanto o prato do mapa sacia por porção (prop.food.nutri). */
  function foodDialog(id) {
    const e = st.entity(id);
    if (!e) return;
    const base = propNutrition({ ...e, food: { ...(e.food || {}), nutri: null } }, app.food?.TYPES?.[String(e.primitive || '').replace(/^pack:/, '')]);
    const v = { ...(e.food?.nutri || {}) };
    const body = h('div.needs-ed', h('div.hint', `Por porção. Padrão: ${nutritionText(base)}`), nutriFields(v, base));
    openWindow('needs-food-' + id, { title: `🍖 Nutrição — ${e.name || 'prato'}`, width: 420, content: h('div', body, h('div.nd-quick', h('button.mini.primary', { onclick: () => { const clean = cleanNutri(v); st.updateEntity(id, e.food ? { 'food.nutri': clean } : { food: { ...(app.food?.info?.(e) || {}), nutri: clean } }).then(() => closeWindow('needs-food-' + id)).catch(toastErr); } }, 'Salvar'))) });
  }
  const cleanNutri = v => { const o = {}; for (const k of ['hunger', 'thirst', 'stomach', 'fatigue', 'bladder', 'bowel']) if (v[k] !== undefined && v[k] !== '' && Number.isFinite(+v[k])) o[k] = +v[k]; if (v.temp) o.temp = v.temp; return Object.keys(o).length ? o : null; };
  function nutriFields(v, base) {
    const row = (k, label) => h('label.form-row', h('span', label), h('input', { type: 'number', min: -100, max: 100, step: 1, value: v[k] ?? '', placeholder: `padrão ${Math.round(base[k] || 0)}`, oninput: ev => { if (ev.target.value === '') delete v[k]; else v[k] = +ev.target.value; } }));
    // V5 (pacote Q1, item 70): slider de quanto a comida/bebida enche a bexiga/o intestino (vazio = padrão pelo que sacia)
    const fillRow = (k, label) => {
      const out = h('span.hint', v[k] != null ? String(v[k]) : `padrão ${Math.round(base[k] || 0)}`);
      const rng = h('input', { type: 'range', min: 0, max: 100, step: 1, value: v[k] ?? Math.round(base[k] || 0), style: { flex: 1 }, oninput: ev => { v[k] = +ev.target.value; out.textContent = String(v[k]); ev.target.dispatchEvent(new Event('change', { bubbles: true })); } });
      return h('label.form-row', { title: 'Quanto este consumível enche a barra (o mestre ajusta; ↺ volta ao padrão)' }, h('span', label), rng, out,
        h('button.mini', { type: 'button', title: 'Voltar ao padrão', onclick: ev => { ev.preventDefault(); delete v[k]; rng.value = Math.round(base[k] || 0); out.textContent = `padrão ${Math.round(base[k] || 0)}`; rng.dispatchEvent(new Event('change', { bubbles: true })); } }, '↺'));
    };
    return h('div',
      row('hunger', '🍖 Sacia a fome'), row('thirst', '💧 Sacia a sede'), row('stomach', '🫃 Ocupa do estômago (%)'), row('fatigue', '😴 Tira cansaço'),
      fillRow('bladder', '💦 Enche a bexiga'), fillRow('bowel', '💩 Enche o intestino'), // V5 (Q1)
      h('label.form-row', h('span', '🌡️ Temperatura'), h('select', { onchange: ev => { if (ev.target.value === 'auto') delete v.temp; else v.temp = ev.target.value; } },
        h('option', { value: 'auto', selected: v.temp == null }, `Padrão (${base.temp === 'hot' ? 'quente' : base.temp === 'cold' ? 'gelado' : 'normal'})`),
        h('option', { value: 'hot', selected: v.temp === 'hot' }, '🔥 Quente'), h('option', { value: 'cold', selected: v.temp === 'cold' }, '🧊 Gelado'), h('option', { value: '', selected: v.temp === '' }, 'Normal'))));
  }

  // ================================================================ inventário: nutrição dos itens (editor e detalhes)
  const inv = app.inventory;
  const FOODISH = new Set(['food', 'drink', 'fruit', 'ingredient', 'potion']);
  if (inv) {
    inv.editorExtras ||= []; inv.detailExtras ||= [];
    inv.editorExtras.push(v => {
      if (!FOODISH.has(v.kind)) return null;
      v.data ||= {};
      const base = itemNutrition({ ...v, data: { ...v.data, nutri: null } });
      const n = (v.data.nutri ||= {});
      const fields = nutriFields(n, base);
      // remove o objeto vazio ao salvar (o editor manda v.data inteiro)
      fields.addEventListener('input', () => { if (!Object.keys(n).length) delete v.data.nutri; else v.data.nutri = n; });
      fields.addEventListener('change', () => { if (!Object.keys(n).length) delete v.data.nutri; else v.data.nutri = n; });
      if (!Object.keys(n).length) delete v.data.nutri;
      return [h('div.nd-sec', `🍖 Nutrição (padrão: ${nutritionText(base)})`), fields];
    });
    inv.detailExtras.push(kctx => {
      const it = kctx.item;
      if (!FOODISH.has(it?.kind)) return null;
      return h('div.inv-stat', h('span', '🍖 Nutrição'), h('span.hint', nutritionText(itemNutrition(it)) + (it.data?.nutri ? ' (mestre)' : '')));
    });
  }

  // ================================================================ ficha: botão do mestre
  app.sheetToolbar?.push((actor, { gm }) => {
    if (!gm) return null;
    return h('button.mini', { title: 'Estados com animação, fome, sede e cansaço do token desta ficha (mestre)', onclick: () => {
      const tok = Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === actor.id);
      if (!tok) return app.toast('Nenhum token desta ficha na cena.', 'info');
      needsDialog([tok.id]);
    } }, '🤒 Estados');
  });

  const api = { needsDialog, statesEditor, statesSection, drawHud: () => { sig = '*'; drawHud(); }, rest, cfg };
  return api;
}

function injectStyle() {
  if (document.getElementById('needs-style')) return;
  const s = document.createElement('style');
  s.id = 'needs-style';
  s.textContent = `
.needs-hud { position: fixed; right: calc(var(--side-w) + 14px); top: 56px; z-index: 44; width: 178px; padding: 6px 8px 7px; border-radius: 12px; font-size: 11px;
  background: linear-gradient(135deg, rgba(22, 24, 32, .84), rgba(12, 13, 18, .76)); border: 1px solid rgba(255, 255, 255, .09);
  -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); box-shadow: 0 6px 20px rgba(0, 0, 0, .4); pointer-events: auto; scale: var(--hud-scale, 1); transform-origin: 100% 0; }
body.side-collapsed .needs-hud { right: 54px; }
.nh-head { display: flex; align-items: center; gap: 4px; cursor: pointer; margin-bottom: 3px; }
.nh-name { flex: 1; font-weight: 700; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nh-btn { padding: 0 5px; height: 18px; font-size: 11px; line-height: 16px; border-radius: 6px; background: transparent; border-color: transparent; opacity: .55; }
.nh-btn:hover { opacity: 1; }
.nh-bar { display: flex; align-items: center; gap: 5px; height: 15px; }
.nh-ic { width: 16px; text-align: center; font-size: 12px; }
.nh-track { flex: 1; height: 6px; border-radius: 4px; background: rgba(255, 255, 255, .09); overflow: hidden; }
.nh-track i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, color-mix(in srgb, var(--c) 65%, #000), var(--c)); transition: width .4s ease; }
.nh-bar.warn .nh-track i { animation: nh-pulse 1.2s ease-in-out infinite alternate; }
@keyframes nh-pulse { to { filter: brightness(1.6); } }
.nh-v { min-width: 34px; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
.nh-states { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; font-size: 13px; align-items: center; }
.nh-rest { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; background: rgba(124, 92, 255, .25); }
.nh-acts { display: flex; gap: 4px; margin-top: 5px; }
.nh-acts button { flex: 1; padding: 2px 4px; font-size: 11px; }
.needs-dlg, .needs-ed { display: flex; flex-direction: column; gap: 6px; }
.nd-row { display: flex; align-items: center; gap: 8px; }
.nd-lbl { flex: 0 0 104px; }
.nd-out { min-width: 120px; }
.nd-quick { display: flex; flex-wrap: wrap; gap: 4px; }
.nd-sec { font-weight: 700; margin-top: 6px; display: flex; align-items: center; gap: 6px; }
.nd-grid { display: flex; flex-direction: column; gap: 3px; }
.nd-srow { display: flex; align-items: center; gap: 6px; }
.nd-srow input[type=range] { flex: 1; }
.nd-srow .check-row { margin: 0; gap: 2px; }
.nd-state { display: flex; align-items: center; gap: 6px; min-width: 150px; padding: 3px 8px; border-radius: 8px; text-align: left; }
.nd-state span { font-size: 15px; }
.nd-state.on { background: var(--accent, #7c5cff); color: #fff; border-color: transparent; }
.nd-num { width: 64px !important; flex: 0 0 64px !important; }
.nd-row .check-row { white-space: nowrap; min-width: 0; }
.nd-sd summary { cursor: pointer; padding: 3px 0; }
.nd-sdgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; padding: 4px 0 6px 14px; }
.nd-sdgrid label { display: flex; align-items: center; gap: 6px; justify-content: space-between; font-size: 12px; }
.nd-sdgrid select, .nd-sdgrid input:not([type=checkbox]) { max-width: 150px; }
.nd-cond { margin-top: 10px; border-top: 1px solid var(--border); padding-top: 6px; }
body.ui-hidden .needs-hud, body.stream .needs-hud { display: none !important; }
`;
  document.head.append(s);
}
