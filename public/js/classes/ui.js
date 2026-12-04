// Pacote J — interface: escolha de classe (ao criar a ficha e pelo botão "🎭 Classe" da ficha), janela da
// classe (recursos, efeitos ativos, habilidades, descansos), barra de ações, aba "🎭 Classes" (jogadores e
// mestre), menu do botão direito no token, atalhos 1–9 e o painel de ajustes do MESTRE (sliders por magia:
// tamanho, área, cor, nº de alvos, nº de projéteis, partículas, duração, CD) com pré-visualização.
import { h, clear, openWindow, closeWindow, isWindowOpen, getWindow } from '../ui/dom.js';
import { STYLES, CLASSES, classById, styleById, abilityKey, abilityByKey, resourcesFor, resourceInfo, abilitiesFor, ANIM_LABELS } from './catalog.js';

const CSS = `
.cls-bar{position:fixed;right:calc(var(--side-w) + 46px);top:50%;transform:translateY(-50%);z-index:46;display:flex;flex-direction:column;align-items:flex-end;gap:4px;max-height:78vh;pointer-events:none}
body.side-collapsed .cls-bar{right:46px}
body.ui-hidden .cls-bar,body.stream .cls-bar{display:none!important}
.cls-bar>*{pointer-events:auto}
.cls-bar-head{display:flex;gap:4px 6px;align-items:center;flex-wrap:wrap;justify-content:flex-end;max-width:250px;background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:4px 8px;font-size:12px}
.cls-bar-head b{font-size:13px}
.cls-res{display:inline-flex;gap:3px;align-items:center;background:var(--panel-3);border-radius:999px;padding:1px 7px;font-size:11px;border:1px solid var(--border)}
.cls-res.low{opacity:.55}
.cls-eff{display:inline-flex;gap:3px;align-items:center;background:color-mix(in srgb,var(--c,#7c5cff) 30%,transparent);border:1px solid var(--c,#7c5cff);border-radius:999px;padding:1px 4px 1px 7px;font-size:11px}
.cls-eff button{padding:0 5px;border-radius:999px;font-size:10px;line-height:16px}
.cls-bar-abs{display:grid;grid-auto-flow:column;grid-template-rows:repeat(6,auto);gap:4px;direction:rtl;background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:5px}
.cls-bar-abs>*{direction:ltr}
.cls-ab{position:relative;width:58px;height:58px;padding:2px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border-radius:10px;border-color:color-mix(in srgb,var(--c,#7c5cff) 60%,var(--border));background:linear-gradient(180deg,color-mix(in srgb,var(--c,#7c5cff) 22%,var(--panel-3)),var(--panel-2))}
.cls-ab span{font-size:22px;line-height:24px}
.cls-ab small{font-size:9px;line-height:10px;max-width:54px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cls-ab i{position:absolute;top:1px;right:3px;font-style:normal;font-size:9px;color:var(--text-dim)}
.cls-ab em{position:absolute;top:1px;left:4px;font-style:normal;font-size:9px;color:#ffd166}
.cls-ab:disabled{opacity:.38;filter:grayscale(.7)}
.cls-ab:not(:disabled):hover{transform:translateY(-2px);box-shadow:0 0 14px color-mix(in srgb,var(--c,#7c5cff) 60%,transparent)}
.cls-target-banner{position:fixed;top:64px;left:50%;transform:translateX(calc(-50% - var(--side-w)/2));z-index:9000;background:var(--panel-solid);border:1px solid var(--accent);border-radius:14px;padding:8px 14px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:4px;align-items:center;font-size:13px;max-width:560px;text-align:center}
.cls-tgt-hint{font-size:11px;color:var(--text-dim)}
.cls-tgt-list{font-size:12px;color:var(--accent-2)}
.cls-tgt-actions{display:flex;gap:6px}
.cls-pick{display:flex;flex-direction:column;gap:8px}
.cls-styles{display:flex;flex-wrap:wrap;gap:4px}
.cls-styles button.active{background:var(--accent);border-color:var(--accent);color:#fff}
.cls-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px}
.cls-card{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:7px 9px;border-radius:12px;border:1px solid var(--border);background:var(--panel-2);cursor:pointer}
.cls-card.active{border-color:var(--c);box-shadow:0 0 0 2px color-mix(in srgb,var(--c) 55%,transparent);background:color-mix(in srgb,var(--c) 14%,var(--panel-2))}
.cls-card b{font-size:13px}
.cls-card small{font-size:11px;color:var(--text-dim)}
.cls-card .ic{font-size:24px}
.cls-detail{background:var(--panel-2);border:1px solid var(--border);border-radius:12px;padding:8px 10px;max-height:300px;overflow:auto}
.cls-ablist{display:flex;flex-direction:column;gap:4px;margin-top:6px}
.cls-abrow{display:grid;grid-template-columns:28px 1fr auto;gap:6px;align-items:start;padding:5px 6px;border-radius:9px;background:var(--panel-3);border:1px solid var(--border)}
.cls-abrow.locked{opacity:.5}
.cls-abrow .ic{font-size:20px;text-align:center}
.cls-abrow .nm{font-weight:600}
.cls-abrow .meta{font-size:11px;color:var(--text-dim)}
.cls-abrow .ds{font-size:12px;color:var(--text);opacity:.9;margin-top:2px}
.cls-abrow .act{display:flex;flex-direction:column;gap:3px}
.cls-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.cls-foot label{display:flex;gap:6px;align-items:center;font-size:12px}
.cls-win .cls-head{display:flex;gap:10px;align-items:center;padding:4px 2px 8px}
.cls-win .cls-head .ic{font-size:34px}
.cls-win .cls-head .sub{font-size:12px;color:var(--text-dim)}
.cls-resgrid{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}
.cls-resbox{display:flex;align-items:center;gap:4px;background:var(--panel-2);border:1px solid var(--border);border-radius:10px;padding:3px 6px;font-size:12px}
.cls-resbox .pips{display:flex;gap:2px;flex-wrap:wrap;max-width:150px}
.cls-resbox .pip{width:9px;height:9px;border-radius:50%;border:1px solid var(--c);background:transparent}
.cls-resbox .pip.on{background:var(--c);box-shadow:0 0 6px var(--c)}
.cls-section{font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--accent-2);margin:10px 0 4px;border-bottom:1px solid var(--border);padding-bottom:3px}
.cls-fx-row{display:grid;grid-template-columns:150px 1fr 56px;gap:8px;align-items:center;margin:3px 0;font-size:12px}
.cls-fx-row input[type=color]{width:56px;height:24px;padding:0;border-radius:6px}
.cls-fx-row output{font-variant-numeric:tabular-nums;text-align:right}
.cls-tree details{margin:2px 0}
.cls-tree summary{cursor:pointer;padding:3px 4px;border-radius:6px}
.cls-tree summary:hover{background:var(--panel-3)}
.cls-tree .cls-abline{display:flex;gap:4px;align-items:center;padding:2px 4px 2px 18px;font-size:12px}
.cls-tree .cls-abline span{flex:1}
.cls-tree .cls-abline .mod{color:#ffd166;font-size:10px}
.cls-mini{display:flex;flex-direction:column;gap:4px;padding:6px 8px;border-radius:10px;background:var(--panel-2);border:1px solid var(--border);margin:4px 0}
.cls-mini .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
`;

export function installUI(app, C) {
  if (!document.getElementById('cls-style')) document.head.appendChild(h('style#cls-style', CSS));
  const st = app.store;
  const fmtCost = c => (c ? c.label : 'livre');
  const tokenName = id => st.entity(id)?.name || 'Token';
  const canCtl = e => !!e && (st.isGM || app.perms?.canControl?.(e) || st.ownsEntity(e));

  // ------------------------------------------------------------------ escolha de classe
  function openPicker({ actorId = null, tokenId = null, fromCreate = false } = {}) {
    const actor = actorId ? st.actor(actorId) : null;
    const tokCur = tokenId ? st.entity(tokenId) : null;
    const pre = tokCur?.class || actor?.vttClass || null;
    let style = pre?.style || STYLES[0].id;
    let clsId = pre?.id || CLASSES.find(c => c.style === style)?.id;
    const level = h('input', { type: 'number', min: 1, max: 20, value: pre?.level || actor?.data?.nivel || 1, style: { width: '64px' }, oninput: () => drawDetail() });
    // tokens que podem receber a classe
    const toks = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && (e.id === tokenId || (actorId && e.actorId === actorId) || (st.isGM ? !actorId : st.ownsEntity(e))));
    toks.sort((a, b) => (b.actorId === actorId) - (a.actorId === actorId));
    const sel = st.isGM ? app.interaction.selectedEntities().find(e => e.kind === 'token') : null;
    const defTok = tokenId || toks.find(e => actorId && e.actorId === actorId)?.id || sel?.id || (!actorId ? toks[0]?.id : '') || '';
    const tokSel = h('select', h('option', { value: '' }, actorId ? '— nenhum agora (o token da ficha herda ao ser criado) —' : '— escolha um token —'),
      toks.map(e => h('option', { value: e.id, selected: e.id === defTok }, `♟️ ${e.name || 'Token'}${e.actorId === actorId && actorId ? ' (desta ficha)' : ''}${e.class ? ` · ${classById(e.class.id)?.name || ''}` : ''}`)));
    const sheetChk = h('input', { type: 'checkbox', checked: !!actor && typeof actor.data?.classe === 'string' && /dnd5e|tormenta20/.test(actor.systemId || '') });
    const styleBar = h('div.cls-styles');
    const grid = h('div.cls-grid');
    const detail = h('div.cls-detail');
    const drawStyles = () => { clear(styleBar); for (const s of STYLES) styleBar.append(h('button.mini' + (s.id === style ? '.active' : ''), { title: s.desc, onclick: () => { style = s.id; clsId = CLASSES.find(c => c.style === style)?.id; drawStyles(); drawGrid(); drawDetail(); } }, `${s.icon} ${s.label}`)); };
    const drawGrid = () => {
      clear(grid);
      for (const c of CLASSES.filter(x => x.style === style)) {
        grid.append(h('div.cls-card' + (c.id === clsId ? '.active' : ''), { style: { '--c': c.color }, onclick: () => { clsId = c.id; drawGrid(); drawDetail(); } },
          h('span.ic', c.icon), h('b', c.name), h('small', c.role)));
      }
    };
    const drawDetail = () => {
      clear(detail);
      const c = classById(clsId);
      if (!c) return;
      const L = Math.max(1, Math.min(20, +level.value || 1));
      const res = resourcesFor(c, L);
      detail.append(
        h('div', h('b', `${c.icon} ${c.name}`), ' — ', h('span', c.role)),
        h('div', { style: { fontSize: '12px', color: 'var(--text-dim)', margin: '3px 0 6px' } }, c.desc),
        h('div.cls-resgrid', Object.entries(res).map(([k, m]) => { const i = resourceInfo(c, k); return h('span.cls-res', `${i.icon} ${i.label}: ${m}`); }), c.slots ? h('span.cls-res', '🔮 conjurador ' + (c.slots === 'full' ? 'completo' : 'parcial')) : null),
        h('div.cls-ablist', c.abilities.map(a => h('div.cls-abrow' + ((a.lvl || 1) > L ? '.locked' : ''),
          h('div.ic', a.icon),
          h('div', h('div.nm', a.name, ' ', h('span.meta', `nv ${a.lvl || 1} · ${a.kind}${a.slot ? ` · ${a.slot}º círculo` : a.slot === 0 ? ' · truque' : ''}${a.cost?.n ? ` · ${a.cost.n} ${resourceInfo(c, a.cost.r).label}` : ''} · ${ANIM_LABELS[a.fx?.anim] || ''}`)), h('div.ds', a.desc)),
          h('div'),
        ))),
      );
    };
    drawStyles(); drawGrid(); drawDetail();
    const apply = async () => {
      const c = classById(clsId);
      const tid = tokSel.value || null;
      if (!tid && !actorId) return app.toast('Escolha um token para receber a classe.', 'error');
      try {
        await C.applyClass(tid, c.id, +level.value || 1, { actorId, sheetField: sheetChk.checked });
        app.toast(`${c.icon} ${c.name} nv ${+level.value || 1} ${tid ? `ligado a ${tokenName(tid)}` : 'guardado na ficha (o token herda ao ser criado)'}.`, 'ok');
        closeWindow('cls-pick');
        if (tid) openClassWindow(tid);
      } catch (err) { app.toast(err.message, 'error'); }
    };
    openWindow('cls-pick', {
      title: fromCreate ? '🎭 Classe do personagem (nova ficha)' : '🎭 Escolher classe', width: Math.min(760, innerWidth - 40), className: 'cls-win',
      content: h('div.cls-pick',
        h('div', { style: { fontSize: '12px', color: 'var(--text-dim)' } }, 'Escolha o estilo de jogo e a classe. A classe fica ligada ao token (habilidades, recursos e efeitos animados) e convive com qualquer sistema de ficha.'),
        styleBar, grid, detail,
        h('div.cls-foot',
          h('label', 'Nível', level),
          h('label', 'Token', tokSel),
          actor && typeof actor.data?.classe === 'string' ? h('label', sheetChk, 'Escrever na ficha (campo Classe)') : null,
          h('div', { style: { display: 'flex', gap: '6px' } },
            h('button', { onclick: () => closeWindow('cls-pick') }, fromCreate ? 'Pular' : 'Cancelar'),
            h('button.primary', { onclick: apply }, '✔ Aplicar classe'))),
      ),
    });
  }

  // ------------------------------------------------------------------ janela da classe
  function resBox(tok, def, k, r, editable) {
    const i = resourceInfo(def, k);
    const pips = r.max <= 12 ? h('div.pips', Array.from({ length: r.max }, (_, n) => h('span.pip' + (n < r.value ? '.on' : ''), { style: { '--c': i.color } }))) : h('b', `${r.value}/${r.max}`);
    return h('div.cls-resbox', { title: `${i.label} — recupera no descanso ${i.reset}` }, h('span', i.icon), h('span', i.label), pips,
      editable ? h('button.mini', { onclick: () => C.adjustResource(tok.id, k, -1) }, '−') : null,
      editable ? h('button.mini', { onclick: () => C.adjustResource(tok.id, k, +1) }, '+') : null);
  }
  function effectChips(tok, small = false) {
    const out = [];
    const nowT = app.socket?.serverNow ? app.socket.serverNow() : Date.now();
    for (const [k, rec] of Object.entries(tok?.class?.active || {})) {
      if (!rec || (rec.until && rec.until < nowT)) continue;
      const left = rec.until ? Math.max(0, Math.round((rec.until - nowT) / 1000)) : null;
      out.push(h('span.cls-eff', { style: { '--c': rec.color || '#7c5cff' }, title: rec.label }, `${rec.icon || '✨'} ${small ? '' : rec.label}${left !== null ? ` ${left}s` : ''}`,
        canCtl(tok) || st.isGM ? h('button', { title: 'Encerrar', onclick: () => C.endEffect(tok.id, k) }, '✕') : null));
    }
    return out;
  }
  function abilityRow(tok, def, a, { compact = false } = {}) {
    const can = C.canUse(tok, a);
    const cost = C.costOf(tok, a);
    const locked = (a.lvl || 1) > (tok.class.level || 1);
    const P = C.params(a);
    return h('div.cls-abrow' + (locked ? '.locked' : ''),
      h('div.ic', a.icon),
      h('div',
        h('div.nm', a.name, ' ', h('span.meta', `${a.act || 'Ação'} · ${a.range ? a.range + ' m' : 'pessoal'}${a.area ? ` · área ${P.area} m` : ''} · ${fmtCost(cost)}${locked ? ` · requer nv ${a.lvl}` : ''}`)),
        compact ? null : h('div.ds', a.desc),
        compact ? null : h('div.meta', [a.dmg ? `Dano: ${a.dmg}${a.dt ? ' ' + a.dt : ''}${a.perShot ? ' por projétil' : ''}` : null, a.heal ? `Cura: ${a.heal}` : null, a.save ? `Resistência: ${{ reflex: 'Reflexos', fort: 'Fortitude', will: 'Vontade' }[a.save]}${a.half ? ' (metade)' : ''}` : null, a.atk ? `Ataque: ${a.atk}` : null].filter(Boolean).join(' · '))),
      h('div.act',
        canCtl(tok) && !locked ? h('button.mini.primary', { disabled: !can.ok, title: can.ok ? 'Usar' : can.why, onclick: () => C.cast(tok.id, a) }, '▶ Usar') : null,
        st.isGM ? h('button.mini', { title: 'Ajustar efeito (mestre)', onclick: () => openFxEditor(abilityKey(a)) }, '🎚️') : null,
        st.isGM && app.sfx ? h('button.mini', { title: 'Som desta habilidade (mestre): importar, trocar, volume, tom', onclick: () => app.sfx.openAbility(abilityKey(a)) }, '🔊') : null));
  }
  function openClassWindow(tokenId) {
    const id = 'cls-win-' + tokenId;
    const draw = () => {
      const tok = st.entity(tokenId);
      if (!tok) return h('div.empty', 'Token não está nesta cena.');
      if (!tok.class?.id) return h('div', h('p', 'Este token ainda não tem classe.'), canCtl(tok) ? h('button.primary', { onclick: () => openPicker({ tokenId, actorId: tok.actorId }) }, '🎭 Escolher classe') : null);
      const def = classById(tok.class.id), sty = styleById(def.style);
      const ed = canCtl(tok);
      return h('div',
        h('div.cls-head', h('span.ic', def.icon),
          h('div', h('b', `${def.name}`), h('div.sub', `${sty?.icon || ''} ${sty?.label || ''} · ${def.role}`)),
          h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '4px', alignItems: 'center' } },
            'Nível', ed ? h('button.mini', { onclick: () => C.setLevel(tokenId, (tok.class.level || 1) - 1) }, '−') : null, h('b', ` ${tok.class.level || 1} `), ed ? h('button.mini', { onclick: () => C.setLevel(tokenId, (tok.class.level || 1) + 1) }, '+') : null)),
        h('div.cls-resgrid', Object.entries(tok.class.resources || {}).map(([k, r]) => resBox(tok, def, k, r, ed))),
        effectChips(tok).length ? h('div.cls-resgrid', effectChips(tok)) : null,
        h('div.cls-section', 'Habilidades e magias'),
        h('div.cls-ablist', def.abilities.map(a => abilityRow(tok, def, a))),
        h('div.cls-section', 'Ações'),
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          ed ? h('button.mini', { onclick: () => C.rest(tokenId, 'curto') }, '☕ Descanso curto') : null,
          ed ? h('button.mini', { onclick: () => C.rest(tokenId, 'longo') }, '🌙 Descanso longo') : null,
          ed ? h('button.mini', { onclick: () => openPicker({ tokenId, actorId: tok.actorId }) }, '🎭 Trocar classe') : null,
          (tok.class.zones || []).length && ed ? h('button.mini', { onclick: () => app.socket.request('entity.update', { sceneId: st.viewSceneId, id: tokenId, changes: { 'class.zones': [] } }) }, '🧹 Remover áreas') : null,
          (tok.class.summons || []).length && ed ? h('button.mini', { onclick: () => app.socket.request('entity.update', { sceneId: st.viewSceneId, id: tokenId, changes: { 'class.summons': [] } }) }, '🌫️ Dispensar invocações') : null,
          (tok.class.marks || []).length && ed ? h('button.mini', { onclick: () => app.socket.request('entity.update', { sceneId: st.viewSceneId, id: tokenId, changes: { 'class.marks': [] } }) }, '🧿 Remover marcas') : null,
          st.isGM ? h('button.mini.danger', { onclick: () => C.removeClass(tokenId) }, '🗑 Remover classe') : null),
      );
    };
    const tok = st.entity(tokenId);
    openWindow(id, { title: `🎭 Classe — ${tok?.name || 'Token'}`, content: draw(), width: 560, height: Math.min(720, innerHeight - 120), className: 'cls-win', onClose: () => { off1?.(); off2?.(); } });
    const redraw = () => { if (isWindowOpen(id)) openWindow(id, { content: draw() }); };
    const off1 = app.scenes.on?.('entity.changed', e => { if (e.id === tokenId) schedule(redraw); });
    const off2 = C.onChange(() => schedule(redraw));
  }
  const timers = new WeakMap();
  const schedule = fn => { if (timers.get(fn)) return; timers.set(fn, setTimeout(() => { timers.delete(fn); fn(); }, 120)); };

  // ------------------------------------------------------------------ ajustes do mestre
  function slider(label, value, { min, max, step = 1, def, onChange, fmt = v => v }) {
    const out = h('output', fmt(value ?? def));
    const inp = h('input', { type: 'range', min, max, step, value: value ?? def, oninput: () => { out.textContent = fmt(+inp.value); onChange(+inp.value); } });
    return h('div.cls-fx-row', h('span', label, value !== undefined && value !== null ? h('span', { style: { color: '#ffd166' } }, ' •') : null), inp, out);
  }
  const debounced = new Map();
  const setLater = (path, v) => { clearTimeout(debounced.get(path)); debounced.set(path, setTimeout(() => C.setCfg({ [path]: v }).catch(err => app.toast(err.message, 'error')), 220)); };

  function openFxEditor(key) {
    const ab = abilityByKey(key);
    if (!ab || !st.isGM) return;
    const def = classById(ab.classId);
    const id = 'cls-fx-' + key;
    const draw = () => {
      const o = C.cfg.ab[key] || {};
      const P = C.params(ab);
      const base = ab.fx || {};
      const path = f => `ab.${key}.${f}`;
      const color = (label, f, fallback) => h('div.cls-fx-row', h('span', label, o[f] ? h('span', { style: { color: '#ffd166' } }, ' •') : null),
        h('input', { type: 'color', value: (o[f] || fallback || '#ffffff').slice(0, 7), oninput: ev => setLater(path(f), ev.target.value) }),
        h('button.mini', { title: 'Cor padrão', onclick: () => C.setCfg({ [path(f)]: null }) }, '↺'));
      const persistent = !!(ab.eff || ab.zone || ab.summon || ab.mark);
      return h('div',
        h('div', { style: { fontSize: '12px', color: 'var(--text-dim)', marginBottom: '6px' } }, `${def.icon} ${def.name} · animação: ${ANIM_LABELS[base.anim] || base.anim}. Só o mestre ajusta; muda na hora para todos.`),
        slider('Tamanho da magia', o.size, { min: 0.25, max: 4, step: 0.05, def: base.size ?? 1, onChange: v => setLater(path('size'), v), fmt: v => v.toFixed(2) + '×' }),
        slider('Área de efeito (m)', o.area, { min: 0.5, max: 30, step: 0.5, def: ab.area ?? 3, onChange: v => setLater(path('area'), v), fmt: v => v + ' m' }),
        slider('Nº de alvos', o.targets, { min: 1, max: 20, step: 1, def: ab.n ?? 1, onChange: v => setLater(path('targets'), v) }),
        slider(base.anim === 'gunfire' ? 'Nº de tiros' : base.anim === 'slash' ? 'Nº de golpes' : ab.summon ? 'Nº de invocações' : 'Nº de projéteis/raios', o.count, { min: 1, max: 50, step: 1, def: base.count ?? ab.summon?.n ?? 1, onChange: v => setLater(path('count'), v) }),
        slider('Partículas', o.particles, { min: 0.1, max: 3, step: 0.05, def: 1, onChange: v => setLater(path('particles'), v), fmt: v => Math.round(v * 100) + '%' }),
        slider('Duração da animação (s)', o.duration, { min: 0.1, max: 10, step: 0.1, def: P.duration ?? 1, onChange: v => setLater(path('duration'), v), fmt: v => v.toFixed(1) + ' s' }),
        persistent ? slider('Duração do efeito (s, 0 = até encerrar)', o.effDur, { min: 0, max: 3600, step: 5, def: ab.eff?.dur ?? ab.zone?.dur ?? ab.summon?.dur ?? ab.mark?.dur ?? 60, onChange: v => setLater(path('effDur'), v), fmt: v => (v ? v + ' s' : '∞') }) : null,
        ab.save ? slider('CD (0 = automática)', o.dc, { min: 0, max: 30, step: 1, def: 0, onChange: v => setLater(path('dc'), v || null), fmt: v => (v ? v : 'auto') }) : null,
        color('Cor', 'color', base.color || def.color),
        color('Cor secundária', 'color2', base.color2 || base.color || def.color),
        ab.summon || ab.eff?.emoji ? h('div.cls-fx-row', h('span', 'Emoji (criatura)'), h('input', { type: 'text', value: o.emoji || ab.summon?.emoji || ab.eff?.emoji || '', maxlength: 8, onchange: ev => C.setCfg({ [path('emoji')]: ev.target.value || null }) }), h('span')) : null,
        h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' } },
          h('button.mini', { onclick: () => C.preview(key) }, '▶ Pré-visualizar (só eu)'),
          h('button.mini', { onclick: () => { const c = app.cameras.target.toArray(); const P2 = C.params(ab); app.playFx({ type: 'class.fx', anim: P2.anim, shape: P2.shape, ab: key, caster: null, from: c, h: 1.7, targets: [{ id: null, pos: [c[0] + 4, c[1], c[2] + 1], h: 1.7 }], assign: Array(Math.max(1, P2.count)).fill(0), point: [c[0] + 4, c[1], c[2]], dir: [1, 0], dest: [c[0] + 3, c[1], c[2]], points: [[c[0] + 3, c[1], c[2]]], seed: 3, P: P2 }); } }, '📡 Mostrar a todos'),
          h('button.mini.danger', { onclick: () => C.setCfg({ [`ab.${key}`]: null }) }, '↺ Padrão')),
        // V5: som da habilidade (registro de sons do mestre)
        app.sfx ? h('div.cls-section', '🔊 Som desta habilidade') : null,
        app.sfx ? app.sfx.editor(app.sfx.abilityId(key), { compact: true }) : null,
      );
    };
    openWindow(id, { title: `🎚️ ${ab.icon} ${ab.name}`, content: draw(), width: 470, className: 'cls-win', onClose: () => off() });
    // não redesenha enquanto o mestre arrasta um slider desta janela (perderia o foco)
    const redrawFx = () => { const w = getWindow(id); if (w && !(w.el.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT')) openWindow(id, { content: draw() }); };
    const off = C.onChange(() => schedule(redrawFx));
  }

  function gmTree(el) {
    const g = C.cfg.global || {};
    el.append(
      h('div.cls-section', '🎚️ Efeitos de classe (mestre)'),
      slider('Tamanho geral', g.size, { min: 0.25, max: 3, step: 0.05, def: 1, onChange: v => setLater('global.size', v), fmt: v => v.toFixed(2) + '×' }),
      slider('Partículas geral', g.particles, { min: 0.1, max: 3, step: 0.05, def: 1, onChange: v => setLater('global.particles', v), fmt: v => Math.round(v * 100) + '%' }),
      h('label.check-row', h('input', { type: 'checkbox', checked: g.autoApply !== false, onchange: ev => C.setCfg({ 'global.autoApply': ev.target.checked }) }), 'Aplicar dano/cura automaticamente'),
      h('label.check-row', h('input', { type: 'checkbox', checked: g.rollAttacks !== false, onchange: ev => C.setCfg({ 'global.rollAttacks': ev.target.checked }) }), 'Rolar ataque contra a Defesa do alvo'),
    );
    const tree = h('div.cls-tree');
    for (const s of STYLES) {
      const ds = h('details', h('summary', `${s.icon} ${s.label}`));
      for (const c of CLASSES.filter(x => x.style === s.id)) {
        const co = C.cfg.cls[c.id] || {};
        const dc = h('details', { style: { marginLeft: '10px' } }, h('summary', `${c.icon} ${c.name}${Object.keys(co).length ? ' •' : ''}`),
          h('div.cls-abline', h('span', 'Cor da classe'), h('input', { type: 'color', value: (co.color || c.color).slice(0, 7), oninput: ev => setLater(`cls.${c.id}.color`, ev.target.value) }), h('button.mini', { onclick: () => C.setCfg({ [`cls.${c.id}.color`]: null }) }, '↺')),
          h('div.cls-abline', h('span', 'Tamanho da classe'), h('input', { type: 'range', min: 0.25, max: 3, step: 0.05, value: co.size ?? 1, oninput: ev => setLater(`cls.${c.id}.size`, +ev.target.value) })),
          app.sfx ? h('div.cls-abline', h('span', '🔊 Sons das habilidades desta classe'), h('button.mini', { title: 'Importar, trocar, abaixar, aumentar e customizar os sons de todas as habilidades da classe', onclick: () => app.sfx.openClass(c.id, `🔊 Sons — ${c.icon} ${c.name}`) }, '🔊 Editar')) : null,
          c.abilities.map(a => h('div.cls-abline', h('span', `${a.icon} ${a.name}`, C.cfg.ab[abilityKey(a)] ? h('span.mod', ' ajustado') : null, app.sfx?.get(app.sfx.abilityId(abilityKey(a))) ? h('span.mod', ' 🔊') : null),
            h('button.mini', { title: 'Pré-visualizar (só você)', onclick: () => C.preview(abilityKey(a)) }, '▶'),
            h('button.mini', { title: 'Ajustar', onclick: () => openFxEditor(abilityKey(a)) }, '🎚️'),
            app.sfx ? h('button.mini', { title: 'Som desta habilidade: importar, trocar, volume, tom, silenciar', onclick: () => app.sfx.openAbility(abilityKey(a)) }, '🔊') : null)));
        ds.append(dc);
      }
      tree.append(ds);
    }
    el.append(tree, h('button.mini.danger', { style: { marginTop: '8px' }, onclick: () => C.setCfg({}, true) }, '↺ Restaurar todos os efeitos'));
  }

  // ------------------------------------------------------------------ aba lateral (jogadores e mestre)
  app.extraPanels.push({
    icon: '🎭', label: 'Classes', player: true,
    render(el) {
      const draw = () => {
        clear(el);
        const mine = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && (st.isGM ? e.class : st.ownsEntityStrict?.(e) || st.ownsEntity(e)));
        el.append(h('div.panel-toolbar',
          h('button.primary', { onclick: () => { const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && canCtl(e)) || st.myTokens()[0]; openPicker({ tokenId: sel?.id || null, actorId: sel?.actorId || st.myActor()?.id || null }); } }, '🎭 Escolher classe'),
        ));
        if (!mine.length) el.append(h('div.empty', st.isGM ? 'Nenhum token com classe nesta cena.' : 'Você ainda não tem token nesta cena.'));
        for (const t of mine) {
          const def = classById(t.class?.id);
          el.append(h('div.cls-mini',
            h('div.row', h('b', `♟️ ${t.name || 'Token'}`), def ? h('span', `${def.icon} ${def.name} nv ${t.class.level || 1}`) : h('span', { style: { color: 'var(--text-dim)' } }, 'sem classe'),
              h('span', { style: { marginLeft: 'auto', display: 'flex', gap: '4px' } },
                def ? h('button.mini', { onclick: () => openClassWindow(t.id) }, '📖 Abrir') : null,
                canCtl(t) ? h('button.mini', { onclick: () => openPicker({ tokenId: t.id, actorId: t.actorId }) }, def ? '🔁' : '🎭') : null)),
            def ? h('div.row', resChips(def, t.class.resources || {}), effectChips(t, true)) : null));
        }
        if (st.isGM) gmTree(el);
      };
      draw();
      const redraw = () => schedule(draw);
      app.scenes.on?.('entity.changed', (e, ch) => { if (e.kind === 'token' && ch && Object.keys(ch).some(k => k.startsWith('class'))) redraw(); });
      app.scenes.on?.('entity.added', e => { if (e.kind === 'token') redraw(); });
      st.on?.('view.scene', redraw);
      C.onChange(() => { if (!el.contains(document.activeElement)) redraw(); });
    },
  });

  // ------------------------------------------------------------------ barra de ações
  const bar = h('div.cls-bar');
  document.body.appendChild(bar);
  const barToken = () => {
    const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && e.class?.id && canCtl(e));
    if (sel) return sel;
    if (st.isGM) return null;
    return st.myTokens().find(e => e.class?.id) || null;
  };
  let barTok = null, barAbs = [];
  // espaços de magia viram UMA pílula ("🔮 2·3·2…"); os outros recursos, uma cada
  const resChips = (def, res) => {
    const slots = Object.keys(res).filter(k => /^s\d$/.test(k)).sort();
    const out = Object.entries(res).filter(([k]) => !/^s\d$/.test(k)).map(([k, r]) => { const i = resourceInfo(def, k); return h('span.cls-res' + (r.value <= 0 ? '.low' : ''), { title: i.label }, `${i.icon} ${r.value}/${r.max}`); });
    if (slots.length) out.unshift(h('span.cls-res', { title: 'Espaços de magia livres por círculo (1º, 2º, …)' }, '🔮 ' + slots.map(k => res[k].value).join('·')));
    return out;
  };
  const drawBar = () => {
    clear(bar);
    const tok = app.settings.classBar === false || app.isStream ? null : barToken();
    barTok = tok; barAbs = [];
    if (!tok) return;
    const def = classById(tok.class.id);
    if (!def) return;
    const collapsed = !!app.settings.classBarCollapsed;
    bar.append(h('div.cls-bar-head',
      h('b', `${def.icon} ${tok.name || def.name}`), h('span', { style: { color: 'var(--text-dim)' } }, `${def.name} nv ${tok.class.level || 1}`),
      resChips(def, tok.class.resources || {}),
      effectChips(tok, true),
      h('button.mini', { title: 'Ficha da classe', onclick: () => openClassWindow(tok.id) }, '📖'),
      h('button.mini', { title: collapsed ? 'Mostrar habilidades' : 'Esconder habilidades', onclick: () => { app.settings.classBarCollapsed = !collapsed; app.saveSettings(); drawBar(); } }, collapsed ? '▴' : '▾')));
    if (collapsed) return;
    const abs = abilitiesFor(def, tok.class.level || 1);
    barAbs = abs;
    bar.append(h('div.cls-bar-abs', abs.map((a, i) => {
      const can = C.canUse(tok, a);
      const cost = C.costOf(tok, a);
      const k = app.keys?.label?.('class.slot' + (i + 1));
      return h('button.cls-ab', { style: { '--c': C.params(a).color }, disabled: !can.ok, title: `${a.name}${k && k !== '—' ? ` [${k}]` : ''}\n${a.act || 'Ação'} · ${a.range ? a.range + ' m' : 'pessoal'} · ${fmtCost(cost)}\n${a.desc}${can.ok ? '' : '\n⛔ ' + can.why}`, onclick: () => C.cast(tok.id, a) },
        h('span', a.icon), h('small', a.name), cost ? h('i', cost.n > 1 ? cost.n + '' : cost.key.startsWith('s') && cost.key.length === 2 ? cost.key.slice(1) + 'º' : '•') : null, k && k !== '—' && i < 9 ? h('em', k) : null);
    })));
  };
  const redrawBar = () => schedule(drawBar);
  app.interaction.on?.('selection', redrawBar);
  app.scenes.on?.('entity.changed', (e, ch) => { if (e.kind === 'token' && (!ch || Object.keys(ch).some(k => k.startsWith('class'))) && (e.id === barTok?.id || e.class)) redrawBar(); });
  app.scenes.on?.('entity.added', e => { if (e.kind === 'token') redrawBar(); });
  app.scenes.on?.('entity.removed', () => redrawBar());
  st.on?.('load', redrawBar);
  st.on?.('view.scene', redrawBar);
  C.onChange(redrawBar);
  setInterval(() => { if (barTok && Object.values(barTok.class?.active || {}).some(r => r?.until)) drawBar(); }, 1000);

  // atalhos 1–9 (configuráveis em ⚙️ Ajustes)
  for (let i = 1; i <= 9; i++) {
    // V8 (1.4a): padrão Q E Z X C V (slots 1–6; 7–9 sem tecla até o jogador escolher) — os dígitos 1–4 são câmeras (engine/keys.js)
    app.keys.register('class.slot' + i, { label: `Habilidade de classe ${i}`, group: 'Classes e magias' });
    app.keys.on('class.slot' + i, () => {
      if (/input|textarea|select/i.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return false;
      const tok = barToken();
      const a = tok && barAbs[i - 1];
      if (tok && a) { C.cast(tok.id, a); return true; }
      return false;
    });
  }

  // ------------------------------------------------------------------ menu do botão direito
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || e.kind !== 'token') return null;
    if (!canCtl(e)) return e.class?.id ? [{ header: `🎭 ${classById(e.class.id)?.name || 'Classe'} nv ${e.class.level || 1}` }] : null;
    if (!e.class?.id) return [{ icon: '🎭', label: 'Escolher classe…', action: () => openPicker({ tokenId: e.id, actorId: e.actorId }) }];
    const def = classById(e.class.id);
    const items = [{ header: `🎭 ${def.icon} ${def.name} nv ${e.class.level || 1}` }];
    for (const a of abilitiesFor(def, e.class.level || 1)) {
      const can = C.canUse(e, a);
      const cost = C.costOf(e, a);
      items.push({ icon: a.icon, label: `${a.name}${cost ? ` (${cost.label})` : ''}${can.ok ? '' : ' — ' + can.why}`, disabled: !can.ok, action: () => C.cast(e.id, a) });
    }
    for (const [k, rec] of Object.entries(e.class.active || {})) if (rec) items.push({ icon: '⏹', label: `Encerrar ${rec.label || k}`, action: () => C.endEffect(e.id, k) });
    items.push({ icon: '📖', label: 'Ficha da classe…', action: () => openClassWindow(e.id) });
    return items;
  });

  // ------------------------------------------------------------------ ficha: botão e criação
  app.sheetToolbar.push((actor, { gm, owner }) => {
    if (!owner && !gm) return null;
    // tudo é resolvido no clique: a barra da ficha é montada uma vez só (a ficha pode ganhar classe/token depois)
    const find = () => {
      const toks = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && e.actorId === actor.id);
      return { withClass: toks.find(e => e.class?.id) || null, any: toks[0] || null };
    };
    const label = () => { const { withClass } = find(); const a = st.actor(actor.id); const c = withClass ? classById(withClass.class.id) : a?.vttClass ? classById(a.vttClass.id) : null; return `🎭 ${c ? c.name : 'Classe'}`; };
    const btn = h('button.mini', { title: 'Classe, habilidades e magias', onclick: () => { const { withClass, any } = find(); btn.textContent = label(); if (withClass) openClassWindow(withClass.id); else openPicker({ actorId: actor.id, tokenId: any?.id || null }); } }, label());
    return btn;
  });
  app.actorCreatedHooks.push(async (actorId, { fromDialog } = {}) => { if (fromDialog) openPicker({ actorId, fromCreate: true }); });

  // ------------------------------------------------------------------ ajustes do jogador
  app.settingsSections.push({
    title: '🎭 Classes e magias',
    render(el) {
      el.append(
        h('label.check-row', h('input', { type: 'checkbox', checked: app.settings.classBar !== false, onchange: ev => { app.settings.classBar = ev.target.checked; app.saveSettings(); drawBar(); } }), 'Mostrar a barra de habilidades de classe'),
        h('label.check-row', h('input', { type: 'checkbox', checked: app.settings.classUseMarked !== false, onchange: ev => { app.settings.classUseMarked = ev.target.checked; app.saveSettings(); } }), 'Usar os alvos marcados (T) direto, sem escolher no mapa'),
        h('div.hint', 'Atalhos 1–9 usam as habilidades da barra (troque em Atalhos). Botão direito no token também lista as habilidades.'),
      );
    },
  });

  return { openPicker, openClassWindow, openFxEditor, drawBar };
}
