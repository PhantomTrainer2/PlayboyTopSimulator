// V8 (V2, 3.4) — Hera subindo pelas paredes (engine/ivy.js gera a malha). 1 desenho para a cena inteira, balança com o vento.
//   scene.ivy = { mode: 'auto' | 'on' | 'off', density: 0..1,6 }   (só o mestre escreve: scene.update é requireGM no servidor)
//   wall.ivy  = 'on' | 'off' | ausente (por parede: 'on' vence até com a cena desligada; 'off' nunca tem hera)
// 'auto' = mapas medievais, japoneses e de ruínas/aldeias (pelo bioma do terreno e pelo nome da cena); cidades modernas, masmorras,
// escolas, hospitais etc. ficam sem hera. Só faces EXTERNAS (face dentro de piso de casa não recebe) e nunca sobre portas/janelas.
// Desempenho: material único pré-aquecido no ócio (ligar a hera no meio do jogo não compila nada); a malha só é refeita quando
// paredes/portas/janelas/pisos mudam (com pausa de 0,7 s) ou o ajuste do mestre muda — nada por quadro.
import * as THREE from 'three';
import { buildIvyData, ivyGeometry, makeIvyMaterial, IVY_LEAF_CAP } from '../engine/ivy.js';
import { wallSeg, noGrassRect } from '../engine/terrain.js';
import { h } from '../ui/dom.js';
import { logLimited } from '../core/util.js';

const MODERN = /cidade|city|moderna|modern|cyber|t[óo]quio|tokyo|escola|hospital|mall|shopping|masmorra|dungeon|caverna|nave|laborat|f[áa]brica|industrial|escrit[óo]rio|hotel|pr[ée]dio|metr[ôo]|aeroporto|delegacia|banco|apartamento|casa de|mans[ãa]o/i;
const OLD = /vila|aldeia|vilarejo|castelo|fortaleza|medieval|feudal|ru[ií]na|abandon|assombr|cemit[ée]rio|forte\b|acampamento|torre|mosteiro|guerra|japão|japao/i;
const RUIN = /ru[ií]na|abandon|assombr|cemit/i;

export function install(app) {
  const st = app.store;
  const S = app.ivy = { mesh: null, mat: null, stats: null, rebuilds: 0, last: null, rebuild: () => schedule(true), cfg: () => sceneCfg() };
  let group = null, timer = 0, builtKey = '';

  /** Configuração efetiva desta cena (modo 'auto' resolvido). */
  function sceneCfg() {
    const sc = st.scene;
    if (!sc) return { mode: 'off', on: false, cover: 0.6, density: 0 };
    const mode = ['on', 'off', 'auto'].includes(sc.ivy?.mode) ? sc.ivy.mode : 'auto';
    const dens = Math.max(0, Math.min(1.6, Number.isFinite(+sc.ivy?.density) && sc.ivy?.density != null ? +sc.ivy.density : 1));
    let on = mode === 'on', cover = 0.65, d = 0.8 * dens;
    if (mode === 'auto') {
      const name = String(sc.name || '');
      const tv = app.scenes.viewsOf?.('terrain')?.[0];
      const biome = tv?._biome?.() || null;
      if (MODERN.test(name) && !OLD.test(name)) on = false;
      else if (OLD.test(name)) on = true;
      else on = !!tv && (biome === 'japan' || tv.grassCfg?.biome === 'medieval'); // sem pista (nome/bioma explícito): desligada, nunca em mapa moderno sem nome
      if (RUIN.test(name)) { cover = 0.9; d = 1.05 * dens; }
    }
    return { mode, on, cover, density: d };
  }

  function collect(cfg) {
    const ents = st.scene?.entities || {};
    const walls = [], openings = [], floors = [];
    for (const e of Object.values(ents)) {
      if (e.kind === 'wall') {
        if (e.render === false || e.ivy === 'off' || (!cfg.on && e.ivy !== 'on')) continue;
        const w = wallSeg(e);
        if (!w) continue;
        walls.push({ id: e.id, ax: w.ax, az: w.az, bx: w.bx, bz: w.bz, hw: w.hw, bottom: Number(e.bottom) || 0, height: Number(e.height) || 3, ivy: e.ivy });
      } else if (e.kind === 'door' || e.kind === 'window') {
        if (!Array.isArray(e.a) || !Array.isArray(e.b)) continue;
        const y0 = e.kind === 'door' ? 0 : (Number(e.sill) || 0.9), y1 = e.kind === 'door' ? (Number(e.height) || 2.2) : y0 + (Number(e.height) || 1.2);
        openings.push({ ax: +e.a[0], az: +e.a[1], bx: +e.b[0], bz: +e.b[1], y0, y1, hw: (Number(e.thickness) || 0.1) / 2 });
      } else if (e.kind === 'prop' && e.primitive === 'floor') {
        const q = noGrassRect(e);
        if (q && q.hw * q.hd * 4 <= 250) floors.push(q);
      }
    }
    return { walls, openings, floors };
  }

  function destroy() {
    if (S.mesh) { S.mesh.removeFromParent(); S.mesh.geometry.dispose(); S.mesh = null; }
    S.stats = null; builtKey = '';
  }

  function build() {
    timer = 0;
    const cfg = sceneCfg();
    if (!st.scene || (cfg.mode === 'off' && !Object.values(st.scene.entities || {}).some(e => e.kind === 'wall' && e.ivy === 'on'))) { destroy(); return; }
    const t0 = performance.now();
    const { walls, openings, floors } = collect(cfg);
    if (!walls.length) { destroy(); return; }
    const data = buildIvyData(walls, { density: cfg.density, coverage: cfg.cover, openings, floors });
    destroy();
    if (!data.leaves) return;
    const mat = S.mat ||= makeIvyMaterial();
    const mesh = new THREE.Mesh(ivyGeometry(data), mat);
    mesh.name = 'hera';
    mesh.castShadow = false; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.raycast = () => { };
    mesh.userData.noAO = true; mesh.userData.noDepth = true; mesh.userData.noPick = true;
    if (!group) { group = new THREE.Group(); group.name = 'hera-grupo'; app.engine.scene.add(group); }
    group.add(mesh);
    S.mesh = mesh; S.rebuilds++;
    S.stats = { leaves: data.leaves, stems: data.stems, walls: data.walls, tris: (data.leaves + data.stems) * 2, ms: +(performance.now() - t0).toFixed(1), drawCalls: 1, cap: IVY_LEAF_CAP, kScale: +data.kScale.toFixed(3) };
    app.scenes.warmObject?.(group).catch?.(err => logLimited('warn', '[hera] warm', err));
  }

  function schedule(now = false) {
    clearTimeout(timer);
    timer = setTimeout(() => { try { build(); } catch (err) { logLimited('warn', '[hera]', err); } }, now ? 30 : 700);
  }

  // material e programa prontos no ócio, mesmo sem hera: ligar depois não compila nada
  setTimeout(async () => {
    try {
      S.mat ||= makeIvyMaterial();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
      g.setAttribute('aIvy', new THREE.BufferAttribute(new Float32Array(12), 4));
      const dummy = new THREE.Mesh(g, S.mat);
      dummy.receiveShadow = true; dummy.castShadow = false; dummy.frustumCulled = false;
      const wg = new THREE.Group(); wg.add(dummy);
      await app.scenes.warmObject?.(wg);
      g.dispose();
    } catch (err) { logLimited('warn', '[hera] pré-aquecimento', err); }
  }, 6000);

  const touches = e => e && (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' || (e.kind === 'prop' && e.primitive === 'floor'));
  app.scenes.on?.('loaded', () => schedule());
  app.scenes.on?.('scene.settings', () => { const k = JSON.stringify(st.scene?.ivy || null) + '|' + (st.scene?.name || ''); if (k !== builtKey) { builtKey = k; schedule(true); } });
  app.scenes.on?.('entity.added', e => { if (touches(e)) schedule(); });
  app.scenes.on?.('entity.changed', (e, ch) => { if (touches(e) && (!ch || e.kind !== 'prop' || 'position' in ch || 'params' in ch || 'scale' in ch || 'ivy' in ch)) schedule(); });
  app.scenes.on?.('entity.removed', (id, kind) => { if (kind === 'wall' || kind === 'door' || kind === 'window' || kind === 'prop') schedule(); });

  // ---- ajustes do mestre
  app.settingsSections?.push({
    title: '🌿 Hera nas paredes', gm: true,
    render(el) {
      const sc = st.scene, cur = sceneCfg();
      const set = patch => st.updateScene(st.viewSceneId, patch).catch(err => app.toast?.(err?.message || String(err), 'error'));
      const sel = h('select', { onchange: ev => set({ 'ivy.mode': ev.target.value }) },
        ...[['auto', 'Automática (vilas, castelos, ruínas e Japão feudal)'], ['on', 'Sempre ligada nesta cena'], ['off', 'Desligada nesta cena']].map(([v, t]) => h('option', { value: v, selected: cur.mode === v }, t)));
      const dens = h('input', { type: 'range', min: 0.2, max: 1.6, step: 0.05, value: sc?.ivy?.density ?? 1, style: { width: '120px' }, onchange: ev => set({ 'ivy.density': Number(ev.target.value) }) });
      el.append(
        h('div.hint', 'Folhas e trepadeiras sobem pelas faces externas das paredes, sem cobrir portas e janelas, e balançam com o vento. Para uma parede só, clique nela com o botão direito: Hera → ligar / desligar / automático.'),
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', 'Modo'), sel),
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', 'Densidade'), dens),
        h('div.hint', cur.on ? `Nesta cena: ligada (${S.stats ? S.stats.leaves + ' folhas em ' + S.stats.walls + ' paredes' : 'sem paredes elegíveis'}).` : 'Nesta cena: desligada (só paredes marcadas "ligar").'),
      );
    },
  });

  // ---- menu da parede (mestre): Hera → ligar / desligar / automático
  const provider = ({ entity: e }) => {
    if (!st.isGM || e?.kind !== 'wall') return [];
    const set = v => st.updateEntity(e.id, { ivy: v }).catch(err => app.toast?.(err?.message || String(err), 'error'));
    return [
      { icon: '🌿', label: 'Hera: ligar nesta parede', action: () => set('on') },
      { icon: '🚫', label: 'Hera: desligar nesta parede', action: () => set('off') },
      { icon: '🔄', label: 'Hera: automática (segue a cena)', action: () => set(null) },
    ];
  };
  provider.menuGroup = '🌿 Hera';
  app.contextMenuProviders?.push(provider);
}
