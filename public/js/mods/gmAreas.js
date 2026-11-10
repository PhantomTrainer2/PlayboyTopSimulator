// V6 (27/28) — áreas do mestre (cliente). Entidade `gmarea` (public/js/shared/gmAreas.js); o servidor decide tudo
// (server/mods/gmAreas.js). Aqui:
//   - ferramenta 🚧 do mestre: desenhar área travada ("paredes invisíveis one way") ou área de teleporte (ATP), em
//     retângulo (arrastar) ou polígono (cliques; duplo clique/Enter fecha, Backspace desfaz ponto, Esc cancela);
//   - só o mestre vê as áreas (contorno + nome; ATP mostra o destino); janela de propriedades (nome, ligada, destino
//     entre TODAS as ATPs de todas as cenas, quem usa, o que acontece em outra cena, tokens liberados) e lista geral;
//   - jogador preso numa área travada desliza na borda (colisão no cliente) e não manda posição para fora;
//   - teleporte: o token chega sem "deslizar" pelo mapa e a câmera de quem o controla vai junto (inclusive em outra cena).
import * as THREE from 'three';
import { h, openWindow, closeWindow, isWindowOpen, confirm } from '../ui/dom.js';
import { createEntity } from '../shared/entities.js';
import { registerViewClass } from '../engine/sceneManager.js';
import { makeLabel, setLabel } from '../engine/interaction.js';
import { worldPts, areaContains, areaEdges, atpLabel, areaTitle, isPlayerToken, lockingArea } from '../shared/gmAreas.js';

const COLORS = { lock: 0xff8a3d, teleport: 0xb879ff, off: 0x8a90a0 };
const LOCK_MSG = '🚧 Área travada pelo mestre — não dá para sair daqui.';
const r3 = n => Math.round(n * 1000) / 1000;

// ------------------------------------------------------------------ view (só o mestre vê)
const matCache = new Map();
function mats(color) {
  let m = matCache.get(color);
  if (!m) {
    m = {
      fill: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      line: new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, toneMapped: false }),
      post: new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45, toneMapped: false }),
    };
    for (const x of Object.values(m)) x.userData.shared = true;
    matCache.set(color, m);
  }
  return m;
}

class GmAreaView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.helper = new THREE.Group();
    this.helper.userData.helper = true;
    this.helper.userData.noAO = true;
    this.root.add(this.helper);
    this.e = e;
    this.update(e);
  }
  get pickables() { return this.helper.visible && this.fill ? [this.fill] : []; }
  update(e) {
    this.e = e;
    this.root.position.set(...(e.position || [0, 0, 0]));
    this.root.rotation.set(0, e.rotation?.[1] || 0, 0);
    this.root.scale.set(e.scale?.[0] || 1, 1, e.scale?.[2] || 1);
    if (!this.root.matrixAutoUpdate) this.root.updateMatrix();
    const key = JSON.stringify([e.pts, e.height, e.mode, e.on]);
    if (key !== this._key) { this._key = key; this._build(e); }
    const txt = this._text(e);
    if (txt !== this._txt) { this._txt = txt; setLabel(this.label, txt); }
  }
  _text(e) {
    if (e.mode === 'teleport') {
      const d = e.dest ? findAreaAny(this.ctx.store, e.dest) : null;
      return `🌀 ${atpLabel(e)}${e.on === false ? ' (desligada)' : d ? ' → ' + atpLabel(d.e) : ' (sem destino)'}`;
    }
    return `🚧 ${e.name || 'Área travada'}${e.on === false ? ' (desligada)' : ''}`;
  }
  _build(e) {
    for (const c of [...this.helper.children]) { if (c !== this.label) { c.geometry?.dispose(); this.helper.remove(c); } }
    const pts = (e.pts || []).filter(q => Array.isArray(q));
    const m = mats(e.on === false ? COLORS.off : COLORS[e.mode] || COLORS.lock);
    if (pts.length >= 3) {
      const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      this.fill = new THREE.Mesh(g, m.fill);
      this.fill.position.y = 0.04;
      this.fill.renderOrder = 2;
      this.fill.userData.entityId = e.id;
      const H = Math.max(0.5, Number(e.height) || 4);
      const ring = [], posts = [];
      for (let i = 0; i < pts.length; i++) {
        const [x, z] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
        ring.push(x, 0.06, z, x2, 0.06, z2);
        if (e.mode === 'lock') ring.push(x, Math.min(H, 2.2), z, x2, Math.min(H, 2.2), z2);
        posts.push(x, 0.06, z, x, Math.min(H, 2.2), z);
      }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3));
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(posts, 3));
      this.lines = new THREE.LineSegments(lg, m.line);
      this.posts = new THREE.LineSegments(pg, m.post);
      this.helper.add(this.fill, this.lines, this.posts);
      let cx = 0, cz = 0;
      for (const [x, z] of pts) { cx += x; cz += z; }
      this._center = [cx / pts.length, cz / pts.length];
    } else this.fill = null;
    if (!this.label) {
      this.label = makeLabel('', e.mode === 'teleport' ? '#d9b8ff' : '#ffc08a');
      this.label.userData.entityId = e.id;
      this.label.scale.set(3.2, 0.8, 1); // legível de longe (visão do mestre)
      this.helper.add(this.label);
    }
    this.label.material.color.set(1, 1, 1);
    const c = this._center || [0, 0];
    this.label.position.set(c[0], 2.6, c[1]);
    this._txt = null;
  }
  dispose() {
    for (const c of this.helper.children) { if (c.isSprite) { c.material.map?.dispose(); c.material.dispose(); } else c.geometry?.dispose(); }
    this.root.removeFromParent();
  }
}
registerViewClass('gmarea', GmAreaView);

/** ATP pelo id em qualquer cena (o mestre tem todas) → { sceneId, scene, e } */
function findAreaAny(st, id) {
  for (const [sid, sc] of Object.entries(st.state?.scenes || {})) { const e = sc.entities?.[id]; if (e?.kind === 'gmarea') return { sceneId: sid, scene: sc, e }; }
  return null;
}
/** Todas as ATPs da mesa (todas as cenas), ordenadas pelo número. */
function allAtps(st) {
  const out = [];
  for (const [sid, sc] of Object.entries(st.state?.scenes || {})) for (const e of Object.values(sc.entities || {})) if (e.kind === 'gmarea' && e.mode === 'teleport') out.push({ sceneId: sid, scene: sc, e });
  return out.sort((a, b) => (a.e.num || 0) - (b.e.num || 0));
}

export function install(app) {
  const st = app.store, sc = app.scenes, it = app.interaction;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  injectStyle();

  // ================================================================ ferramenta do mestre
  const opts = { mode: 'lock', shape: 'rect' };
  let drag = null, poly = null, preview = null;
  const ground = ndc => sc.groundPoint(ndc)?.point?.clone() || null;
  const snap = p => (it.snapPoint && !app.keys?.isDown?.('move.run') ? it.snapPoint(p, 'vertex') : p);
  const clearPreview = () => { if (preview) { preview.removeFromParent(); preview.geometry.dispose(); preview.material.dispose(); preview = null; } };
  const showPreview = (pts, y, closed) => {
    clearPreview();
    if (!pts.length) return;
    const arr = [];
    for (const p of pts) arr.push(p[0], y + 0.08, p[1]);
    if (closed && pts.length > 2) arr.push(pts[0][0], y + 0.08, pts[0][1]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    preview = new THREE.Line(g, new THREE.LineBasicMaterial({ color: COLORS[opts.mode], toneMapped: false, depthTest: false }));
    preview.renderOrder = 60;
    preview.userData.noAO = true; preview.userData.helper = true;
    (it.preview || app.engine.scene).add(preview);
  };
  const cancel = () => { drag = null; poly = null; clearPreview(); };
  async function create(ptsW, y) {
    if (ptsW.length < 3) return;
    let cx = 0, cz = 0;
    for (const [x, z] of ptsW) { cx += x; cz += z; }
    cx /= ptsW.length; cz /= ptsW.length;
    const pts = ptsW.map(([x, z]) => [r3(x - cx), r3(z - cz)]);
    const ent = createEntity('gmarea', { mode: opts.mode, name: opts.mode === 'teleport' ? 'ATP' : 'Área travada', position: [r3(cx), r3(y), r3(cz)], pts });
    try {
      const r = await st.createEntity(ent);
      const id = r?.ids?.[0];
      const e = id && st.entity(id);
      app.toast(opts.mode === 'teleport' ? `🌀 ${atpLabel(e)} criada — escolha o destino nas propriedades.` : '🚧 Área travada criada: quem entrar não sai (o mestre desliga ou libera).', 'ok', 5000);
      if (id) openProps(id);
    } catch (err) { toastErr(err); }
  }
  const tool = {
    id: 'gm-areas', icon: '🚧', label: 'Áreas do mestre: área travada (one way) e teleporte (ATP)', gm: true, cursor: 'crosshair',
    onActivate: () => cancel(),
    onDeactivate: () => cancel(),
    renderOptions: box => {
      const sel = (k, list, label) => h('label', h('span', label), h('select', { onchange: ev => { opts[k] = ev.target.value; cancel(); } }, list.map(([v, l]) => h('option', { value: v, selected: opts[k] === v }, l))));
      box.append(
        sel('mode', [['lock', '🚧 Área travada (entra, não sai)'], ['teleport', '🌀 Área de teleporte (ATP)']], 'Tipo'),
        sel('shape', [['rect', '▭ Retângulo (arrastar)'], ['poly', '⬠ Polígono (cliques)']], 'Forma'),
        h('button.mini', { onclick: () => openList() }, '📋 Áreas da mesa'),
        h('span.hint', opts.shape === 'poly' ? 'Clique os cantos; duplo clique ou Enter fecha · Backspace desfaz · Esc cancela' : 'Arraste no chão. Só o mestre vê as áreas.'),
      );
    },
    onPointerDown(ev, ndc) {
      if (ev.button !== 0) return;
      const p = ground(ndc);
      if (!p) return;
      const s = snap(p);
      if (opts.shape === 'poly') {
        poly ||= { pts: [], y: s.y };
        const f = poly.pts[0];
        if (f && poly.pts.length >= 3 && Math.hypot(s.x - f[0], s.z - f[1]) < 0.45) { const pts = poly.pts, y = poly.y; cancel(); create(pts, y); return; }
        poly.pts.push([s.x, s.z]);
        showPreview(poly.pts, poly.y, false);
        return;
      }
      drag = { a: s.clone(), b: s.clone() };
    },
    onPointerMove(ev, ndc) {
      const p = ground(ndc);
      if (!p) return;
      const s = snap(p);
      if (poly?.pts.length) { showPreview([...poly.pts, [s.x, s.z]], poly.y, true); return; }
      if (!drag) return;
      drag.b.copy(s);
      const { a, b } = drag;
      showPreview([[a.x, a.z], [b.x, a.z], [b.x, b.z], [a.x, b.z]], a.y, true);
    },
    onPointerUp(ev) {
      if (!drag || ev.button !== 0) return;
      const { a, b } = drag;
      drag = null;
      clearPreview();
      let x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
      if (x1 - x0 < 0.8 || z1 - z0 < 0.8) { x0 = a.x - 3; x1 = a.x + 3; z0 = a.z - 3; z1 = a.z + 3; } // clique simples: 6 × 6 m
      create([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], a.y);
    },
  };
  it.registerTool(tool);
  // fechar/desfazer o polígono pelo teclado e pelo duplo clique
  window.addEventListener('keydown', ev => {
    if (it.tool !== 'gm-areas' || !poly) return;
    if (ev.key === 'Enter' && poly.pts.length >= 3) { ev.preventDefault(); const { pts, y } = poly; cancel(); create(pts, y); }
    else if (ev.key === 'Backspace') { ev.preventDefault(); poly.pts.pop(); if (!poly.pts.length) cancel(); else showPreview(poly.pts, poly.y, false); }
    else if (ev.key === 'Escape') { cancel(); }
  }, true);
  it.dom.addEventListener('dblclick', () => {
    if (it.tool !== 'gm-areas' || !poly) return;
    const pts = poly.pts.slice();
    // o duplo clique já somou o mesmo ponto 2×
    while (pts.length > 1 && Math.hypot(pts[pts.length - 1][0] - pts[pts.length - 2][0], pts[pts.length - 1][1] - pts[pts.length - 2][1]) < 0.05) pts.pop();
    const y = poly.y;
    cancel();
    if (pts.length >= 3) create(pts, y); else app.toast('Polígono precisa de 3 pontos ou mais.', 'info');
  });

  // ================================================================ janelas do mestre
  function openProps(id) {
    if (!st.isGM) return;
    const wid = 'gmarea-' + id;
    const render = () => {
      const f = findAreaAny(st, id);
      if (!f) { closeWindow(wid); return; }
      const e = f.e, sid = f.sceneId;
      const upd = ch => st.updateEntity(id, ch, sid).catch(toastErr);
      const row = (label, el) => h('label.form-row', h('span.form-label', label), el);
      const body = h('div.gma-props',
        h('div.gma-head', h('b', e.mode === 'teleport' ? `🌀 ${atpLabel(e)}` : '🚧 Área travada'), h('span.hint', ` · cena "${f.scene.name || 'sem nome'}"`)),
        row('Nome', h('input', { type: 'text', value: e.name || '', onchange: ev => upd({ name: ev.target.value.slice(0, 60) }) })),
        h('label.check-row', h('input', { type: 'checkbox', checked: e.on !== false, onchange: ev => upd({ on: ev.target.checked }) }), e.mode === 'teleport' ? 'Ligada (leva quem entrar)' : 'Ligada (quem está dentro não sai)'),
        row('Tipo', h('select', { onchange: ev => upd({ mode: ev.target.value }) }, [['lock', '🚧 Área travada'], ['teleport', '🌀 Área de teleporte']].map(([v, l]) => h('option', { value: v, selected: e.mode === v }, l)))),
      );
      if (e.mode === 'teleport') {
        const others = allAtps(st).filter(a => a.e.id !== id);
        body.append(
          row('Destino', h('select', { onchange: ev => upd({ dest: ev.target.value || null }) },
            h('option', { value: '', selected: !e.dest }, '— nenhum (não leva a lugar nenhum) —'),
            others.map(a => h('option', { value: a.e.id, selected: e.dest === a.e.id }, `${atpLabel(a.e)}${a.e.name && a.e.name !== atpLabel(a.e) ? ' — ' + a.e.name : ''} · cena "${a.scene.name || '?'}"${a.e.on === false ? ' (desligada)' : ''}`)))),
          h('div.hint', others.length ? 'O destino não precisa devolver para cá: cada ATP tem o seu (ida e volta só se você ligar as duas).' : 'Crie outra ATP (nesta ou em outra cena) para usar como destino.'),
          row('Quem usa', h('select', { onchange: ev => upd({ who: ev.target.value }) }, [['players', 'Personagens dos jogadores (andando)'], ['all', 'Qualquer token (inclusive NPCs e o que o mestre arrastar)']].map(([v, l]) => h('option', { value: v, selected: (e.who || 'players') === v }, l)))),
          row('Destino em outra cena', h('select', { onchange: ev => upd({ cross: ev.target.value }) }, [['party', 'A mesa vai junto, com todos os personagens de jogadores'], ['table', 'A mesa vai junto, só com quem entrou'], ['token', 'Só o token vai (a mesa fica nesta cena)']].map(([v, l]) => h('option', { value: v, selected: (e.cross || 'party') === v }, l)))),
        );
        const back = allAtps(st).filter(a => a.e.dest === id);
        if (back.length) body.append(h('div.hint', '⬅️ Chegam aqui: ' + back.map(a => atpLabel(a.e)).join(', ')));
      } else {
        const ents = Object.values(f.scene.entities || {});
        const inside = ents.filter(t => t.kind === 'token' && areaContains(e, t.position));
        const freed = (e.free || []).map(tid => f.scene.entities[tid]).filter(Boolean);
        const list = [...new Set([...inside, ...freed])];
        body.append(h('div.form-section', '🧍 Tokens dentro / liberados'),
          list.length ? h('div.gma-toks', list.map(t => {
            const free = (e.free || []).includes(t.id);
            return h('div.gma-tok', h('span', `${t.name || 'Token'}${isPlayerToken(t, st.state.users, st.state.actors) ? '' : ' (NPC)'}${areaContains(e, t.position) ? '' : ' · fora'}`),
              h('button.mini' + (free ? '' : '.primary'), { onclick: () => upd({ free: free ? (e.free || []).filter(x => x !== t.id) : [...(e.free || []), t.id] }) }, free ? '🔒 Prender de novo' : '🔓 Liberar'));
          })) : h('div.hint', 'Nenhum token dentro agora.'),
          h('div.hint', 'Só personagens de jogadores ficam presos; o mestre move qualquer token livremente. Liberado = sai quando quiser.'));
      }
      body.append(h('div.form-actions',
        h('button', { onclick: () => goTo(f) }, '🎯 Ir até'),
        h('button', { onclick: () => openList() }, '📋 Todas as áreas'),
        h('button.danger', { onclick: async () => { if (await confirm('Apagar a área?', areaTitle(e))) { st.deleteEntities([id], sid).catch(toastErr); closeWindow(wid); } } }, '🗑 Apagar')));
      openWindow(wid, { title: e.mode === 'teleport' ? `🌀 Propriedades — ${atpLabel(e)}` : '🚧 Propriedades — área travada', content: body, width: 430 });
    };
    render();
    liveWins.set(wid, render);
  }
  function goTo(f) {
    if (st.viewSceneId !== f.sceneId) st.viewScene?.(f.sceneId);
    const p = worldPts(f.e);
    let x = 0, z = 0;
    for (const q of p) { x += q[0]; z += q[1]; }
    setTimeout(() => app.cameras.focusOn([x / (p.length || 1), f.e.position?.[1] || 0, z / (p.length || 1)]), st.viewSceneId === f.sceneId ? 0 : 900);
  }
  function openList() {
    if (!st.isGM) return;
    const wid = 'gmarea-list';
    const render = () => {
      const groups = [];
      for (const [sid, s] of Object.entries(st.state?.scenes || {})) {
        const list = Object.values(s.entities || {}).filter(e => e.kind === 'gmarea').sort((a, b) => (a.mode === b.mode ? (a.num || 0) - (b.num || 0) : a.mode === 'teleport' ? -1 : 1));
        if (list.length) groups.push(h('div.gma-group', h('div.form-section', `🗺️ ${s.name || 'Cena'}${sid === st.state.activeSceneId ? ' (ativa)' : ''}`), list.map(e => {
          const d = e.mode === 'teleport' && e.dest ? findAreaAny(st, e.dest) : null;
          return h('div.gma-row',
            h('span.gma-name', e.mode === 'teleport' ? `🌀 ${atpLabel(e)}${e.name && e.name !== atpLabel(e) ? ' ' + e.name : ''} → ${d ? atpLabel(d.e) + (d.sceneId !== sid ? ` (${d.scene.name || 'outra cena'})` : '') : '—'}` : `🚧 ${e.name || 'Área travada'}`),
            h('button.mini' + (e.on !== false ? '.primary' : ''), { title: 'Ligar/desligar', onclick: () => st.updateEntity(e.id, { on: e.on === false }, sid).catch(toastErr) }, e.on !== false ? 'Ligada' : 'Desligada'),
            h('button.mini', { onclick: () => openProps(e.id) }, '⚙️'),
            h('button.mini', { onclick: () => goTo({ sceneId: sid, e }) }, '🎯'));
        })));
      }
      openWindow(wid, { title: '🚧 Áreas do mestre', width: 470, content: h('div.gma-list', groups.length ? groups : h('div.hint', 'Nenhuma área ainda. Use a ferramenta 🚧 na barra da esquerda.'), h('div.form-actions', h('button', { onclick: () => it.setTool('gm-areas') }, '✏️ Desenhar área'))) });
    };
    render();
    liveWins.set(wid, render);
  }
  // janelas abertas acompanham as mudanças (outra cena, outro mestre)
  const liveWins = new Map();
  let liveT = null;
  const refresh = () => { clearTimeout(liveT); liveT = setTimeout(() => { for (const [wid, fn] of liveWins) { if (!isWindowOpen(wid)) liveWins.delete(wid); else if (!document.querySelector(`.window input:focus, .window select:focus`)) fn(); } }, 150); };
  st.on('entity.updated', (sid, e) => { if (e?.kind === 'gmarea' || e?.kind === 'token') refresh(); });
  st.on('entity.created', refresh);
  st.on('entity.deleted', refresh);
  app.gmAreas = { openProps, openList, findAreaAny: id => findAreaAny(st, id) };

  // abrir pelo duplo clique / "Propriedades"
  const origOpen = app.openEntity.bind(app);
  app.openEntity = e => (e?.kind === 'gmarea' && st.isGM ? openProps(e.id) : origOpen(e));
  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!st.isGM) return null;
    // chão vazio: criar área 6 × 6 m aqui (o desenho livre fica na ferramenta 🚧)
    if (!e && point) {
      const p = point.toArray ? point.toArray() : point;
      const sq = mode => () => { opts.mode = mode; create([[p[0] - 3, p[2] - 3], [p[0] + 3, p[2] - 3], [p[0] + 3, p[2] + 3], [p[0] - 3, p[2] + 3]], p[1] || 0); };
      return [{ header: '🚧 Áreas do mestre' }, { icon: '🚧', label: 'Criar área travada aqui (6 × 6 m)', action: sq('lock') }, { icon: '🌀', label: 'Criar área de teleporte (ATP) aqui', action: sq('teleport') }, { icon: '✏️', label: 'Desenhar área (retângulo/polígono)…', action: () => it.setTool('gm-areas') }, { icon: '📋', label: 'Todas as áreas do mestre…', action: () => openList() }];
    }
    if (!e) return null;
    if (e.kind === 'gmarea') {
      const out = [{ icon: '⚙️', label: `Propriedades da área (${areaTitle(e)})`, action: () => openProps(e.id) },
        { icon: e.on === false ? '▶️' : '⏸️', label: e.on === false ? 'Ligar a área' : 'Desligar a área', action: () => st.updateEntity(e.id, { on: e.on === false }).catch(toastErr) },
        { icon: '📋', label: 'Todas as áreas do mestre…', action: () => openList() }];
      return out;
    }
    if (e.kind === 'token') {
      const a = Object.values(st.scene?.entities || {}).find(x => x.kind === 'gmarea' && x.mode === 'lock' && x.on !== false && areaContains(x, e.position));
      if (!a) return null;
      const free = (a.free || []).includes(e.id);
      return [{ icon: free ? '🔒' : '🔓', label: free ? `Prender de novo na área travada (${a.name || 'área'})` : `Liberar da área travada (${a.name || 'área'})`, action: () => st.updateEntity(a.id, { free: free ? (a.free || []).filter(x => x !== e.id) : [...(a.free || []), e.id] }).catch(toastErr) }];
    }
    return null;
  });

  // ================================================================ jogador: preso na área travada
  const areasHere = () => sc.viewsOf('gmarea').map(v => v.e).filter(e => e?.mode === 'lock' && e.on !== false);
  const lockFor = (tok, p) => (st.isGM || tok?.kind !== 'token' || !isPlayerToken(tok, st.state?.users, st.state?.actors) ? null : lockingArea(areasHere(), tok, p));
  // segmentos da cena + bordas da área (cache: refeito quando mudam os segmentos ou a área)
  let segCache = { segs: null, id: null, key: null, arr: null };
  const segsWith = area => {
    const key = JSON.stringify([area.position, area.pts, area.rotation?.[1] || 0, area.scale || null]);
    if (segCache.segs !== sc.segments || segCache.id !== area.id || segCache.key !== key) segCache = { segs: sc.segments, id: area.id, key, arr: sc.segments.concat(areaEdges(area)) };
    return segCache.arr;
  };
  const phys = app.physics;
  if (phys?.constrain) {
    const orig = phys.constrain.bind(phys);
    phys.constrain = (entity, from, to, bypass = false) => {
      const area = entity && from ? lockFor(entity, from) : null;
      if (!area) return orig(entity, from, to, bypass);
      const saved = sc.segments;
      let r;
      sc.segments = segsWith(area);
      try { r = orig(entity, from, to, bypass); } finally { sc.segments = saved; }
      if (!areaContains(area, [r.pos[0], from[1], r.pos[2]])) r = { pos: from.slice(), blocked: true };
      if (!areaContains(area, [to[0], from[1], to[2]])) warn(6000); // empurrando a borda invisível: avisa de vez em quando
      return r;
    };
  }
  let warnT = 0;
  const warn = (gap = 2500) => { const now = performance.now(); if (now - warnT > gap) { warnT = now; app.toast(LOCK_MSG, 'info', 3000); } };
  const snapBack = t => { const v = sc.view(t.id); if (v) { v.dragging = false; v.targetPos?.set(...t.position); v.displayPos?.set(...t.position); } };
  const blocked = (id, pos) => {
    if (st.isGM || !Array.isArray(pos)) return false;
    const t = st.entity(id);
    const a = t?.kind === 'token' ? lockFor(t, t.position) : null;
    if (!a || areaContains(a, pos)) return false;
    warn(); snapBack(t);
    return true;
  };
  const oMove = st.moveToken.bind(st), oUpd = st.updateEntity.bind(st), oUpds = st.updateEntities.bind(st);
  st.moveToken = (id, position, facing, sceneId) => (blocked(id, position) ? Promise.resolve(null) : oMove(id, position, facing, sceneId));
  st.updateEntity = (id, changes, sceneId) => (changes && 'position' in changes && blocked(id, changes.position) ? Promise.resolve(null) : oUpd(id, changes, sceneId));
  st.updateEntities = (updates, sceneId) => {
    const ok = (updates || []).filter(u => !(u?.changes && 'position' in u.changes && blocked(u.id, u.changes.position)));
    return ok.length ? oUpds(ok, sceneId) : Promise.resolve(null);
  };

  // posição ao vivo para o servidor (3ª pessoa andando sem parar): só em cenas com áreas
  const last = new Map();
  let pt = 0;
  app.frameHooks.push(dt => {
    if ((pt += dt) < 0.3) return;
    pt = 0;
    if (st.isGM || st.isSpectator || !(st.scene?.gmAreasN > 0)) return;
    for (const t of st.myTokens()) {
      const v = sc.view(t.id);
      if (!v?.displayPos) continue;
      const p = v.displayPos, l = last.get(t.id);
      if (l && Math.hypot(p.x - l[0], p.z - l[2]) < 0.35) continue;
      const arr = [r3(p.x), r3(p.y), r3(p.z)];
      last.set(t.id, arr);
      if (!l) continue; // primeira leitura: só referência
      app.socket.request('gmarea.at', { sceneId: st.viewSceneId, id: t.id, p: arr }).catch(() => { });
    }
  });

  // ================================================================ teleporte: chegada sem deslizar, câmera junto
  const snapView = id => {
    const v = sc.view(id);
    if (!v) return;
    v.dragging = false;
    v.displayPos?.copy(v.targetPos);
    v.fall = null;
    if (v.act) { v.act.vy = 0; v.act.teleport = 3; v.act.teleportUntil = performance.now() + 600; v.act.px = v.displayPos.x; v.act.py = v.displayPos.y; v.act.pz = v.displayPos.z; }
    const c = v.custom?.controller;
    if (c && typeof c.speed === 'number') { c.lastPos?.copy?.(v.displayPos); c.vy = 0; c.speed = 0; c.air = null; }
    last.delete(id);
    if (app.cameras.followTarget === v) clearTimeout(it._followCommit); // não manda a posição de antes do teleporte
  };
  sc.on('entity.changed', (e, changes, msg) => { if (msg?.tp && e?.kind === 'token') snapView(e.id); });
  // último token seguido em 3ª pessoa (a troca de cena desmonta a vista e a câmera cai para a orbital)
  let followId = null, followSeen = 0;
  app.frameHooks.push(() => { const f = app.cameras.mode === 'follow' ? app.cameras.followTarget?.e?.id : null; if (f) { followId = f; followSeen = performance.now(); } });
  app.socket.on('gmarea.arrived', m => {
    const ids = m.tokenIds || [];
    const wasFollowing = followId && ids.includes(followId) && performance.now() - followSeen < 4000;
    const want = wasFollowing ? followId : (m.cross ? ids[0] : null);
    if (!want) return;
    const t0 = performance.now();
    const tryFollow = () => {
      const v = sc.view(want);
      if (v && st.viewSceneId === m.sceneId) {
        snapView(want);
        if (wasFollowing) { app.interaction.select([want]); if (app.cameras.followTarget !== v || app.cameras.mode !== 'follow') app.cameras.setMode('follow', { view: v }); app._refreshCamButtons?.(); }
        else app.cameras.focusOn?.(v.displayPos.toArray());
        app.toast('🌀 Você atravessou para outro lugar.', 'info', 2500);
        return;
      }
      if (performance.now() - t0 < 15000) setTimeout(tryFollow, 250);
    };
    tryFollow();
  });
  app.socket.on('gmarea.used', m => { if (st.isGM) app.toast(`🌀 ${(m.names || []).join(', ')}: ${m.from} → ${m.to}${m.cross ? ` (cena "${m.sceneName}")` : ''}`, 'info', 4000); });
}

function injectStyle() {
  if (document.getElementById('gma-style')) return;
  const s = document.createElement('style');
  s.id = 'gma-style';
  s.textContent = `
.gma-props .gma-head { margin-bottom: 6px; }
.gma-props .form-row { display: flex; gap: 8px; align-items: center; margin: 6px 0; }
.gma-props .form-row .form-label { flex: 0 0 140px; }
.gma-props .form-row select, .gma-props .form-row input[type=text] { flex: 1; min-width: 0; }
.gma-toks { display: flex; flex-direction: column; gap: 4px; margin: 4px 0; }
.gma-tok, .gma-row { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
.gma-row { padding: 3px 0; border-bottom: 1px solid var(--border, #333); }
.gma-row .gma-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;
  document.head.appendChild(s);
}
