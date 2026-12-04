// V8 (3.2) — Editor unificado de Névoa de Guerra (só o mestre). Reúne o que antes ficava espalhado (liga/desliga, luz global,
// modo de pré-visualização, área, alcance por token) e acrescenta estilo, cor, densidade, brilho da área explorada, raio global e borda.
// Os campos novos moram em scene.vision (style, color, density, exploredBrightness, globalRange, edge). Cada controle muda a névoa na
// hora (prévia local, o vision.js lê a cena a cada quadro) e só vai ao servidor ao SOLTAR o slider / confirmar o número (scene.update é
// requireGM no servidor). Raio por token: entity.update de vision.range, no máx. ~8×/s enquanto arrasta.
import { h, openWindow, closeWindow, isWindowOpen } from '../dom.js';
import { setPath } from '../../core/util.js';
import { FOW_DEFAULTS } from '../../engine/vision.js';

const WID = 'fow-editor';
const STYLES = [
  ['tactical', '🎲 Tático clássico', 'Escurece o que não se vê (cor e densidade ajustáveis).'],
  ['volumetric', '🌫️ Névoa volumétrica', 'Neblina densa e animada, com borda fofa, em vez de corte escuro.'],
  ['blur', '🔍 Desfoque (DoF)', 'O que está fora do alcance fica borrado e levemente escurecido.'],
];
const PRESETS = [['Preto', '#000000'], ['Azul-noite', '#0a1230'], ['Sépia', '#3b2a14'], ['Verde-pântano', '#16261a']];
const r2 = n => Math.round(n * 100) / 100;

export function openFowPanel(app) {
  const st = app.store;
  if (!st.isGM) return;
  const V = app.vision;
  if (isWindowOpen(WID)) closeWindow(WID);
  const sc = () => st.scene;
  const vision = () => (sc().vision ||= {});
  const val = k => vision()[k] ?? FOW_DEFAULTS[k];
  const ctl = {}; // chave → { set(valor) } — para "restaurar padrão" e mudanças vindas de outro lugar
  const commit = changes => st.updateScene(st.viewSceneId, changes).catch(err => app.toast(err?.message || String(err), 'error'));

  /** Linha com slider + número espelhados. `get`/`local`/`send` ligam a linha ao dado (cena, área ou token). */
  const row = (label, { min, max, step, get, local, send, unit = '', hint }) => {
    const rng = h('input', { type: 'range', min, max, step, style: { flex: 1 } });
    const num = h('input', { type: 'number', min, max, step, style: { width: '74px' } });
    const clamp = v => Math.min(max, Math.max(min, isFinite(v) ? v : min));
    const set = v => { rng.value = v; num.value = r2(v); };
    rng.addEventListener('input', () => { const v = +rng.value; num.value = r2(v); local(v); });
    rng.addEventListener('change', () => send(+rng.value));
    num.addEventListener('change', () => { const v = clamp(+num.value); set(v); local(v); send(v); });
    set(get());
    return { el: h('label', { title: hint || '', style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '5px 0' } }, h('span', { style: { flex: '0 0 138px' } }, label), rng, num, unit ? h('span.hint', unit) : null), set };
  };
  const visRow = (key, label, min, max, step, opts = {}) => {
    const r = row(label, { min, max, step, unit: opts.unit, hint: opts.hint, get: () => val(key), local: v => { vision()[key] = v; }, send: v => commit({ ['vision.' + key]: v }) });
    ctl[key] = r;
    return r.el;
  };
  const areaRow = (key, label, min, max, step) => {
    const g = () => (sc().bounds ||= { minX: -50, minZ: -50, size: 100 })[key];
    const r = row(label, { min, max, step, unit: 'm', get: () => g() ?? 0, local: v => { (sc().bounds ||= {})[key] = v; }, send: v => commit({ ['bounds.' + key]: v }) });
    ctl['bounds.' + key] = r;
    return r.el;
  };
  const check = (label, path, key, dflt) => {
    const c = h('input', { type: 'checkbox', checked: vision()[key] !== false && dflt !== false, onchange: ev => { vision()[key] = ev.target.checked; commit({ [path]: ev.target.checked }); } });
    ctl[key] = { set: v => { c.checked = v !== false; } };
    return h('label.check-row', c, label);
  };

  // ---- modo de pré-visualização do mestre (o mesmo seletor do topo)
  const modeSel = h('select', { onchange: ev => setMode(ev.target.value) },
    h('option', { value: 'off' }, '👁 Mestre (tudo)'), h('option', { value: 'party' }, '🌫️ Visão do grupo'), h('option', { value: 'selected' }, '🎯 Visão do selecionado'));
  const setMode = m => {
    if (!V) return;
    V.mode = m; V.dirty = true;
    try { V._loadExplored?.(); } catch { }
    modeSel.value = m;
    const top = document.querySelector('.fow-mode'); if (top) top.value = m;
  };
  if (V) modeSel.value = V.mode === 'auto' ? 'off' : V.mode;

  // ---- estilo
  const styleBtns = STYLES.map(([id, label, desc]) => h('button', { type: 'button', title: desc, style: { flex: 1, padding: '6px 4px' }, dataset: { style: id },
    onclick: () => { vision().style = id; paintStyle(); commit({ 'vision.style': id }); } }, label));
  const styleDesc = h('div.hint', { style: { margin: '4px 0 8px' } });
  const paintStyle = () => {
    const cur = val('style');
    for (const b of styleBtns) b.classList.toggle('primary', b.dataset.style === cur);
    styleDesc.textContent = STYLES.find(s => s[0] === cur)?.[2] || '';
  };
  ctl.style = { set: paintStyle };

  // ---- cor
  const colorIn = h('input', { type: 'color', value: val('color'), title: 'Cor da névoa' });
  colorIn.addEventListener('input', () => { vision().color = colorIn.value; });
  colorIn.addEventListener('change', () => commit({ 'vision.color': colorIn.value }));
  ctl.color = { set: v => { colorIn.value = v; } };
  const presets = PRESETS.map(([n, c]) => h('button', { type: 'button', title: n, style: { padding: '3px 8px', borderLeft: `14px solid ${c}` }, onclick: () => { colorIn.value = c; vision().color = c; commit({ 'vision.color': c }); } }, n));

  // ---- raio por token
  const toks = () => Object.values(sc()?.entities || {}).filter(e => e.kind === 'token');
  const pend = {}; let lastSend = 0, timer = null;
  const flush = () => {
    clearTimeout(timer); timer = null; lastSend = performance.now();
    const ups = Object.entries(pend).map(([id, range]) => ({ id, changes: { 'vision.range': range } }));
    for (const k of Object.keys(pend)) delete pend[k];
    if (ups.length) app.socket.request('entity.update', { sceneId: st.viewSceneId, updates: ups }).catch(err => app.toast(err?.message || String(err), 'error'));
  };
  const queue = () => { if (performance.now() - lastSend > 120) flush(); else if (!timer) timer = setTimeout(flush, 130); };
  const setTokenRange = (e, v) => { const live = st.entity(e.id) || e; live.vision ||= {}; setPath(live, 'vision.range', v); pend[e.id] = v; queue(); };
  const tokBox = h('div', { style: { maxHeight: '190px', overflowY: 'auto', border: '1px solid var(--border, #444)', borderRadius: '6px', padding: '4px 8px' } });
  const tokSetters = [];
  const drawTokens = () => {
    tokBox.replaceChildren(); tokSetters.length = 0;
    const list = toks();
    if (!list.length) tokBox.append(h('div.hint', 'Nenhum token nesta cena.'));
    for (const e of list) {
      const r = row(e.name || 'token', { min: 0.5, max: 120, step: 0.5, unit: 'm', hint: 'Alcance de visão deste token (sem raio global)', get: () => e.vision?.range ?? 40, local: v => setTokenRange(e, v), send: v => { setTokenRange(e, v); flush(); } });
      r.el.dataset.tokenId = e.id;
      tokBox.append(r.el); tokSetters.push([e, r.set]);
    }
  };
  const allIn = h('input', { type: 'number', min: 0.5, max: 120, step: 0.5, value: 40, style: { width: '74px' } });
  const applyAll = h('button', { type: 'button', title: 'Grava este alcance em todos os tokens da cena', onclick: () => {
    const v = Math.min(120, Math.max(0.5, +allIn.value || 40));
    const list = toks();
    for (const e of list) { const live = st.entity(e.id) || e; live.vision ||= {}; live.vision.range = v; pend[e.id] = v; }
    flush(); for (const [, set] of tokSetters) set(v);
    app.toast(`Alcance ${v} m aplicado a ${list.length} token(s).`, 'ok');
  } }, 'Aplicar a todos');

  const refresh = () => {
    for (const k of Object.keys(FOW_DEFAULTS)) ctl[k]?.set(val(k));
    for (const k of ['minX', 'minZ', 'size']) ctl['bounds.' + k]?.set(sc().bounds?.[k] ?? 0);
    ctl.fogOfWar?.set(vision().fogOfWar); ctl.globalLight?.set(vision().globalLight);
    drawTokens();
  };
  const onUpd = (id) => { if (id === st.viewSceneId) refresh(); };
  const onView = () => { refresh(); };

  const body = h('div',
    h('div.hint', 'Tudo aqui muda a névoa na hora; o valor só é gravado para os jogadores ao soltar o slider.'),
    h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', margin: '6px 0' } }, check('Névoa de guerra ligada', 'vision.fogOfWar', 'fogOfWar'), check('Luz do dia ilumina tudo', 'vision.globalLight', 'globalLight')),
    h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '5px 0' } }, h('span', { style: { flex: '0 0 138px' } }, 'Modo (sua tela)'), modeSel),
    h('div.form-section', 'Estilo'),
    h('div', { style: { display: 'flex', gap: '6px' } }, ...styleBtns), styleDesc,
    h('div.form-section', 'Aparência'),
    visRow('density', 'Densidade / escuridão', 0, 1, 0.01, { hint: 'Quanto a névoa cobre (e, no estilo desfoque, quanto borra)' }),
    visRow('exploredBrightness', 'Brilho do explorado', 0, 1, 0.01, { hint: 'Quanto da área já explorada continua visível' }),
    visRow('edge', 'Suavidade da borda', 0.05, 8, 0.05, { unit: 'm' }),
    h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '5px 0' } }, h('span', { style: { flex: '0 0 138px' } }, 'Cor da névoa'), colorIn, ...presets),
    h('div.form-section', 'Alcance'),
    visRow('globalRange', 'Raio de visão global', 0, 120, 0.5, { unit: 'm', hint: '0 = cada token usa o seu alcance; maior que 0 vale para todos os tokens' }),
    h('div.form-section', 'Alcance por token'),
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '4px 0' } }, h('span', 'Todos:'), allIn, h('span.hint', 'm'), applyAll),
    tokBox,
    h('div.form-section', 'Área da cena'),
    areaRow('minX', 'Área: X mínimo', -500, 500, 1), areaRow('minZ', 'Área: Z mínimo', -500, 500, 1), areaRow('size', 'Área: tamanho', 10, 1000, 1),
    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' } },
      h('button', { type: 'button', title: 'Esquece a área explorada de todos os jogadores nesta cena', onclick: () => app.socket.request('fog.reset', { sceneId: st.viewSceneId }).then(() => app.toast('Área explorada limpa.', 'ok')).catch(err => app.toast(err?.message || String(err), 'error')) }, '🧹 Limpar explorado'),
      h('button', { type: 'button', title: 'Alterna entre ver tudo (mestre) e ver como o grupo de jogadores', onclick: () => setMode(V?.mode === 'party' ? 'off' : 'party') }, '👁 Ver como jogador'),
      h('button', { type: 'button', title: 'Volta estilo, cor, densidade, brilho, raio global e borda ao padrão', onclick: () => {
        const ch = {}; for (const [k, v] of Object.entries(FOW_DEFAULTS)) { vision()[k] = v; ch['vision.' + k] = v; }
        refresh(); commit(ch);
      } }, '↩ Restaurar padrão'),
      h('div.grow'), h('button', { type: 'button', onclick: () => closeWindow(WID) }, 'Fechar')),
  );
  st.on('scene.updated', onUpd); st.on('view.scene', onView);
  openWindow(WID, { title: '🌫️ Editor de névoa de guerra', width: 460, content: body, onClose: () => { flush(); st.off?.('scene.updated', onUpd); st.off?.('view.scene', onView); } });
  paintStyle(); drawTokens();
}
