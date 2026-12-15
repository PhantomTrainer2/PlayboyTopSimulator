// Pacote F — Natureza, luz e filtros (instalação no App).
//  - app.wind = { at(x, z) → { dir:[x,z], strength, gust }, zones, field }   (vento global + zonas)
//  - app.nature = { season(), setSeason(s|null), factors(), shakeTree(id, byTokenId), forest, FRUITS, LIFE,
//                   BLOSSOM_COLORS, harvest(treeId, tokenId), eatFromTree, takeSeed, plant({position, plant, by, item}),
//                   fruitState(treeId), dropLeaves(treeId), sweepLeaves(treeId), growNow(treeId) }
//  - app.screenFx = { set(id, params), clear(id), get(id), list() } — efeitos de tela deste cliente
//    (nightvision, drunk, underwater, blackwhite, sepia, horror); ver SCREEN_FX em engine/grading.js
//  - remendo global dos materiais: chuva (escurece/brilha), neve (embranquece o que está ao ar livre),
//    cel-shading (luz em faixas) — via Material.prototype.onBeforeCompile (sem editar o núcleo). Os dois
//    remendos ficam SEMPRE no shader (desligados por uniform): ligar chuva, neve ou um filtro desenhado não
//    recompila nada (antes, começar a chover recompilava todos os materiais = travada).
//  - partículas da natureza (gotas, folhas, pétalas, neve sacudida), montinhos de folhas no chão,
//    frutas (colher, comer, semente), mudas plantadas, menu da árvore, aba 🌿 Natureza
import * as THREE from 'three';
import { WindField } from '../engine/wind.js';
import { forest, NATURE_U, NATURE_STATE, seasonFactors, FRUITS, TREE_LIFE, BLOSSOM_COLORS, treeFruitState } from '../engine/nature.js';
import { SURF_U, CoverMask, patchSurfaceShader } from '../engine/groundCover.js';
import { patchToonShader, isHorrorScene } from '../engine/grading.js';
import { NatureParticles } from '../engine/particles.js';
import { contextMenu } from '../ui/dom.js';
import { renderNatureControls } from '../ui/panels/lightingPanel.js';
import { registerPrimitive } from '../engine/primitives.js';
import { sharedGeometry, sharedMaterial } from '../engine/optimize.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PATCH = { on: true };
const isTree = e => e?.kind === 'prop' && /^tree(-|$)/.test(e.primitive || '');
const AUTUMN = ['#c8501e', '#e07a24', '#b8321c', '#d9a02b', '#8f3a18'];
const REACH = 3.5;

// ------------------------------------------------------------------ V5 (55): fruta caída no chão
// Criada pelo servidor (nature.shake) com a fruta no inventário "largado": cai da copa (params.t0/fromY), quica
// de leve e fica no chão até alguém pegar (E / duplo clique / "Guardar na mochila"). Fora do catálogo.
registerPrimitive('fruit:drop', {
  label: 'Fruta caída', category: 'Natureza', icon: '🍎', hidden: true, collider: 'none', surface: 'grass',
  defaults: { fruit: 'apple', t0: 0, fromY: 0 },
  build(p, ctx) {
    const F = FRUITS[p.fruit] || FRUITS.apple;
    const r = F.r || 0.08, st = F.stretch || 1;
    const twin = p.fruit === 'cherry';
    const g = sharedGeometry('fruitdrop|' + (p.fruit || 'apple'), () => {
      const s1 = new THREE.SphereGeometry(r, 12, 9); s1.scale(1, st, 1); s1.translate(twin ? -r * 0.9 : 0, r * st, 0);
      const list = [s1];
      if (twin) { const s2 = new THREE.SphereGeometry(r, 12, 9); s2.translate(r * 0.9, r, r * 0.3); list.push(s2); }
      // cabinho
      const stem = new THREE.CylinderGeometry(r * 0.08, r * 0.1, r * 0.6, 5); stem.translate(twin ? -r * 0.9 : 0, r * st * 2 + r * 0.2, 0); list.push(stem);
      return mergeGeo(list);
    });
    const m = sharedMaterial('fruitdrop|' + F.color, () => new THREE.MeshStandardMaterial({ color: F.color, roughness: p.fruit === 'coconut' || p.fruit === 'pinecone' ? 0.85 : 0.45, metalness: 0 }));
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    const root = new THREE.Group(); root.add(mesh);
    root.userData.animated = true;
    let ground = null, done = false;
    const tick = () => {
      if (done) return;
      const app = globalThis.vtt;
      if (!app) return;
      const e = ctx?.entity && app.store.entity(ctx.entity.id);
      if (!e) return;
      // assenta no chão de verdade (terreno/piso) uma vez — o servidor só sabe a altura da base da árvore
      if (ground === null) {
        const y = app.scenes.surfaceHeightAt?.(e.position[0], e.position[2], (e.position[1] || 0) + 1.5, e.id);
        ground = Number.isFinite(y) ? y - (e.position[1] || 0) : 0;
      }
      const now = app.socket?.serverNow?.() ?? Date.now();
      const T = 0.55 + Math.sqrt(Math.max(0, Number(p.fromY) || 0)) * 0.12;
      const k = (now - (Number(p.t0) || 0)) / 1000 / T;
      if (k >= 1.35 || !(p.fromY > 0)) { mesh.position.y = ground; mesh.rotation.x = 0.3; done = true; return; }
      if (k < 0) { mesh.position.y = ground + p.fromY; return; }
      // queda (gravidade) e um quique pequeno
      mesh.position.y = ground + (k < 1 ? p.fromY * (1 - k * k) : Math.sin((k - 1) / 0.35 * Math.PI) * Math.min(0.25, p.fromY * 0.06));
      mesh.rotation.x = k * 4;
    };
    tick();
    return { object: root, tick };
  },
});
/** Junta geometrias simples (posição + normal + índice). */
function mergeGeo(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, ov * 3); nor.set(g.attributes.normal.array, ov * 3);
    for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.array[i] + ov;
    ov += g.attributes.position.count; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.userData.shared = true;
  return out;
}

/** Todo material Standard/Lambert/Phong sem onBeforeCompile próprio recebe o clima e o toon. */
function installMaterialPatch(app) {
  const proto = THREE.Material.prototype;
  if (!proto.__vttNature) {
    const prev = proto.onBeforeCompile;
    proto.onBeforeCompile = function (shader, renderer) {
      prev.call(this, shader, renderer);
      if (PATCH.on) { patchSurfaceShader(shader, this); patchToonShader(shader, this); }
    };
    proto.customProgramCacheKey = function () { return this.onBeforeCompile.toString() + '|vtt2' + (PATCH.on ? 1 : 0); };
    proto.__vttNature = true;
  }
  app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m && !m.isShaderMaterial) m.needsUpdate = true; });
}

export function install(app) {
  installMaterialPatch(app);
  const st = app.store;
  const wind = new WindField();
  app.wind = { at: (x, z) => wind.at(x, z), get zones() { return wind.zones; }, field: wind };
  const serverNow = () => app.socket?.serverNow?.() ?? Date.now();
  forest.attach(app.engine.scene);
  forest.now = () => app.engine.elapsed;
  forest.serverNow = serverNow;
  const cover = new CoverMask(app.engine.renderer, app.engine.scene);
  const np = new NatureParticles(app.engine.scene);
  const mounds = [];
  // V8 (B2): driver de queda perto da câmera (ver o bloco do quadro abaixo)
  let fallCfg = null, fallT = 0, fallAcc = 0;
  const fallLog = [];
  const fallOf = s => { for (const e of Object.values(s.scene?.entities || {})) if (e.kind === 'terrain') return e.grass?.fall || null; return null; };
  let lastPointer = { x: 200, y: 200 };
  window.addEventListener('pointerdown', e => { lastPointer = { x: e.clientX, y: e.clientY }; }, true);

  const terrainAt = (x, z) => app.scenes.viewsOf('terrain')[0]?.surfaceHeightAt(x, z) ?? 0;
  const groundAt = (x, z) => terrainAt(x, z) + (app.groundCover?.heightAt?.(x, z) || 0) * 0.8;
  forest.litter.attach(app.engine.scene);
  forest.litter.groundAt = terrainAt;
  forest.litter.serverNow = serverNow;
  const isToken = o => { const id = o.userData?.entityId; return !!id && st.entity(id)?.kind === 'token'; };

  // ---------------------------------------------------------------- efeitos de tela (app.screenFx)
  // a API fica no PostFX (sobrevive a mudanças de qualidade gráfica); D, I e B usam
  app.screenFx = app.engine.postfx.screenFx;

  // ---------------------------------------------------------------- cena de terror / escuridão / florada
  const onSceneSettings = sc => {
    if (!sc) return;
    const horror = isHorrorScene(sc);
    if (app.environment) app.environment.horror = horror;
    // scene.mood === 'horror' sem o filtro: liga a vinheta de terror mesmo assim
    if (horror && sc.grade?.filter !== 'horror' && !sc.grade?.horror) app.engine.postfx.setGrade({ ...(sc.grade || {}), horror: true });
    forest.setBlossomMode(sc.nature?.blossom || 'auto');
    forest.regrowMin = Math.max(0, Number(sc.nature?.fruitRegrow ?? 5));
  };
  app.scenes.on('scene.settings', onSceneSettings);
  if (st.scene) onSceneSettings(st.scene);

  // ---------------------------------------------------------------- frutas, sementes e mudas
  const scenePayload = () => ({ sceneId: st.viewSceneId });
  /** Token que age na árvore: o meu mais perto (jogador) ou, para o mestre, o selecionado/mais perto. */
  function actorFor(rec, reach = REACH) {
    const sel = [...(app.interaction?.selected || [])].map(id => st.entity(id)).filter(e => e?.kind === 'token');
    const pool = st.isGM ? (sel.length ? sel : Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token')) : (st.myTokens?.() || []);
    let best = null, bd = st.isGM && sel.length ? Infinity : reach;
    for (const t of pool) { const d = Math.hypot(t.position[0] - rec.pos.x, t.position[2] - rec.pos.z); if (d < bd) { bd = d; best = t; } }
    return best;
  }
  async function treeAction(treeId, action, tokenId = null) {
    const rec = forest.byEntity.get(treeId);
    if (!rec) throw new Error('Árvore não encontrada');
    const tok = tokenId ? st.entity(tokenId) : actorFor(rec);
    if (!tok) throw new Error(st.isGM ? 'Selecione um personagem perto da árvore' : 'Chegue mais perto da árvore com o seu personagem');
    const r = await app.socket.request('nature.tree', { ...scenePayload(), treeId, tokenId: tok.id, action });
    if (action === 'harvest') app.toast(`${r.icon} ${r.item} no inventário de ${tok.name || 'personagem'}${r.where === 'sheet' ? ' (ficha)' : ''}.`, 'ok', 2500);
    else if (action === 'seed') app.toast(`🌱 ${r.qty > 1 ? r.qty + '× ' : ''}${r.item} guardada.`, 'ok', 2500);
    app.audio?.playOneShot?.('chest', { position: [rec.pos.x, rec.pos.y + 1, rec.pos.z], volume: 0.25 });
    forest._fruitDirty = true;
    return r;
  }

  /** Planta uma muda (o pacote I chama ao usar uma semente; a semente sai do inventário pelo I). */
  async function plant({ position, plant: what = null, by = null, item = null, minutes, consume = false } = {}) {
    let pos = Array.isArray(position) ? position.slice(0, 3) : position?.isVector3 ? position.toArray() : null;
    const tok = by ? st.entity(by) : null;
    if (!pos && tok) { const f = tok.facing || 0; pos = [tok.position[0] + Math.cos(f) * 0.8, tok.position[1], tok.position[2] + Math.sin(f) * 0.8]; }
    if (!pos) throw new Error('Onde plantar?');
    pos[1] = terrainAt(pos[0], pos[2]);
    const pl = what ?? item?.data?.plant ?? item?.vttData?.plant ?? null;
    const r = await app.socket.request('nature.plant', { ...scenePayload(), tokenId: tok?.id || null, position: pos, plant: pl, itemId: item?.id || null, minutes, consume: !!(consume && item) });
    app.toast(`🌱 Muda plantada — cresce em ${r.minutes >= 60 ? Math.round(r.minutes / 6) / 10 + ' h' : r.minutes + ' min'}.`, 'ok', 3000);
    np.burst('leaf', pos[0], pos[1] + 0.3, pos[2], 0.3, 0.2, 8, { colors: ['#6b4a2b', '#5a3d22', '#7a5636'] });
    return r;
  }

  /** Semente no MEU token (inventário do pacote I, token.inventory ou ficha). */
  function mySeed(tok) {
    const isSeed = i => i && (i.kind === 'seed' || i.vttKind === 'seed' || /semente|seed|muda\b|bolota|pinhão/i.test(i.name || ''));
    try { const inv = app.inventory?.get?.(tok.id); const it = (inv?.items || []).find(isSeed); if (it) return it; } catch { }
    const it = (tok.inventory?.items || []).find(isSeed);
    if (it) return it;
    const a = tok.actorId && st.actor?.(tok.actorId);
    return (a?.data?.inventario || []).find(isSeed) || null;
  }

  // ---------------------------------------------------------------- API
  const nature = {
    forest, FRUITS, LIFE: TREE_LIFE, BLOSSOM_COLORS, particles: np,
    season: () => (typeof st.scene?.nature?.season === 'number' ? st.scene.nature.season : null),
    factors: () => seasonFactors(NATURE_U.uNatSeason.value),
    /** Mestre: estação global contínua (0 primavera, 1 verão, 2 outono, 3 inverno) ou null = cada árvore com a sua. */
    setSeason: s => st.updateScene(st.viewSceneId, { 'nature.season': s === null ? null : Math.round(((s % 4) + 4) % 4 * 1000) / 1000 }),
    /** Sacode/bate na árvore (sincronizado): derruba neve (às vezes soterra quem está embaixo), folhas e balança. */
    shakeTree(entityId, byTokenId = null) {
      const e = st.entity(entityId);
      if (!isTree(e)) return false;
      const rec = forest.byEntity.get(entityId);
      if (!rec) return false;
      const snow = NATURE_U.uNatSnow.value * rec.snowMul;
      const canopy = rec.realH * 0.42;
      let victim = null, bd = canopy;
      for (const v of app.scenes.tokens()) {
        const d = Math.hypot(v.displayPos.x - rec.pos.x, v.displayPos.z - rec.pos.z);
        if (d < bd) { bd = d; victim = v.e.id; }
      }
      const bury = !!victim && snow > 0.35 && Math.random() < 0.25 + snow * 0.35;
      app.playFx({ type: 'nature.shake', id: entityId, victim, bury, by: byTokenId });
      // V5 (55): frutas maduras caem (o servidor tira da árvore e cria as frutas no chão); flores = pétalas (doShake)
      app.socket.request('nature.shake', { ...scenePayload(), treeId: entityId, tokenId: byTokenId || null }).then(r => {
        if (r?.fell) app.toast(`${r.icon} ${r.fell > 1 ? `Caíram ${r.fell} frutas` : 'Caiu 1 fruta'} (${r.item.toLowerCase()}) — pegue no chão.`, 'ok', 2600);
        else if (r?.reason === 'green') app.toast('As frutas ainda estão verdes — não caem.', 'info', 2200);
      }).catch(err => app.toast(err.message, 'error'));
      return true;
    },
    /** Frutas da árvore agora: { amount, ripe, max, left }. */
    fruitState: treeId => { const rec = forest.byEntity.get(treeId); return rec ? treeFruitState(rec, serverNow(), forest.regrowMin) : null; },
    harvest: (treeId, tokenId) => treeAction(treeId, 'harvest', tokenId),
    eatFromTree: (treeId, tokenId) => treeAction(treeId, 'eat', tokenId),
    takeSeed: (treeId, tokenId) => treeAction(treeId, 'seed', tokenId),
    plant,
    /** Mestre: derruba as folhas agora (vira um monte que some devagar). */
    dropLeaves: treeId => st.updateEntity(treeId, { 'params.life': 'bare', 'nature.leafDropAt': serverNow() }).then(() => app.playFx({ type: 'nature.leaves', id: treeId })),
    /** Mestre: varre as folhas do chão (voltam a acumular se ainda estiverem caindo). */
    sweepLeaves: treeId => st.updateEntity(treeId, { 'nature.litterClearAt': serverNow(), 'nature.leafDropAt': null }),
    /** Mestre: a muda vira árvore adulta agora. */
    growNow: treeId => st.updateEntity(treeId, { 'params.planted': null }),
  };
  nature.setMaterialPatch = on => { PATCH.on = !!on; app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m && !m.isShaderMaterial) m.needsUpdate = true; }); };
  app.nature = nature;

  // ---------------------------------------------------------------- sacudir árvore (efeito local de cada cliente)
  function seasonColors(rec) {
    const f = rec.season >= 0 ? seasonFactors(rec.season) : seasonFactors(NATURE_U.uNatSeason.value);
    const autumn = rec.life === 3 || (rec.life === 0 && f.autumn > 0.3);
    return { f, autumn };
  }
  function doShake(fx) {
    const rec = forest.byEntity.get(fx.id);
    if (!rec) return;
    const snowBefore = NATURE_U.uNatSnow.value * rec.snowMul;
    forest.shake(fx.id, fx.amp ?? 1);
    const H = rec.realH, top = rec.pos.y + H * 0.7, R = H * 0.32;
    app.audio?.playOneShot?.('hit', { position: [rec.pos.x, rec.pos.y + 1.5, rec.pos.z], volume: 0.35 });
    if (snowBefore > 0.08) np.burst('snow', rec.pos.x, top, rec.pos.z, R, H * 0.25, Math.round(40 + 160 * snowBefore), { color: '#f4f7fb' });
    const { f, autumn } = seasonColors(rec);
    if (autumn && f.loss < 0.95 && rec.life < 4) np.burst('leaf', rec.pos.x, top, rec.pos.z, R, H * 0.2, 45, { colors: AUTUMN });
    else if (rec.life < 4 && f.loss < 0.9 && !/pine|palm/.test(rec.species)) np.burst('leaf', rec.pos.x, top, rec.pos.z, R, H * 0.2, 10, { colors: ['#4f7f2e', '#6b9a3a'] });
    // V5 (55): flores caem conforme a florada (estação ou árvore marcada "Florada" pelo mestre)
    const bloom = rec.life === 1 ? 1 : rec.life === 0 ? f.bloom : 0;
    if (bloom > 0.3 && !/pine|dead/.test(rec.species)) np.burst('petal', rec.pos.x, top, rec.pos.z, R, H * 0.2, Math.round(25 + 45 * bloom), { color: rec.bloomHex || '#f49ac2' });
    if (NATURE_U.uNatWet.value > 0.2) np.burst('drop', rec.pos.x, top, rec.pos.z, R, H * 0.2, 120);
    // as folhas derrubadas engrossam o montinho por alguns minutos (local)
    if (rec.life < 4 && !/pine|palm/.test(rec.species)) { rec.litterBoost = Math.min(0.5, (rec.litterBoost || 0) + 0.12); rec.litterBoostAt = serverNow(); }
    if (fx.victim) {
      const v = app.scenes.view(fx.victim);
      if (v && snowBefore > 0.08) np.burst('snow', v.displayPos.x, v.displayPos.y + 2.2, v.displayPos.z, 0.6, 0.5, Math.round(30 + 60 * snowBefore), { color: '#ffffff' });
      if (v && fx.bury) {
        addMound(v);
        const gmOnline = Object.values(st.state?.users || {}).some(u => u.role === 'gm' && u.online);
        if (st.isGM || (!gmOnline && st.ownsEntity(v.e))) {
          setTimeout(() => {
            if (app.actions?.setPose) { try { app.actions.setPose(fx.victim, 'lie'); } catch { } st.updateEntity(fx.victim, { snowy: 1 }).catch(() => { }); }
            else st.updateEntity(fx.victim, { snowy: 1, pose: 'lie' }).catch(() => { });
          }, 450);
        }
        app.toast?.(`❄️ ${v.e.name || 'Alguém'} foi soterrado pela neve da árvore!`, 'info', 3500);
      }
    }
  }
  app.registerFx('nature.shake', doShake);

  // monte de neve sobre o token soterrado (local, derrete)
  const moundGeo = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const moundMat = new THREE.MeshLambertMaterial({ color: 0xeef3f8 });
  function addMound(v) {
    const m = new THREE.Mesh(moundGeo, moundMat);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.noAO = true;
    app.engine.scene.add(m);
    mounds.push({ m, v, t: 0, r: Math.max(0.6, (v.e.collider?.radius ?? 0.35) * 2.4) });
  }

  // golpes de arma que acertam um tronco também sacodem (mesmo resultado em todos os clientes)
  const prevWeapon = app.fxHandlers?.get?.('weapon');
  if (prevWeapon) {
    app.registerFx('weapon', (fx, meta) => {
      prevWeapon(fx, meta);
      try {
        if (fx.act !== 'impact' || !fx.position || fx.targetId) return;
        const [x, y, z] = fx.position;
        const rec = forest.nearest(x, z, 1.6);
        if (!rec || y > rec.pos.y + rec.realH) return;
        const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
        const snow = NATURE_U.uNatSnow.value * rec.snowMul;
        let victim = null, bd = rec.realH * 0.42;
        for (const v of app.scenes.tokens()) { const d = Math.hypot(v.displayPos.x - rec.pos.x, v.displayPos.z - rec.pos.z); if (d < bd) { bd = d; victim = v.e.id; } }
        doShake({ id: rec.entityId, victim, bury: !!victim && snow > 0.35 && h < 0.25 + snow * 0.35 });
      } catch (err) { console.warn('[natureza]', err); }
    });
  }

  // ---------------------------------------------------------------- menu da árvore e do chão
  const errToast = e => app.toast(e?.message || String(e), 'error');
  // V5 (55): fruta caída — E / duplo clique guarda na mochila do meu personagem perto
  app.defaultActions.unshift(e => (e?.kind === 'prop' && e.primitive === 'fruit:drop' && e.inventory?.dropped ? () => pickDropped(e) : null));
  app.interactLabelProviders?.unshift(e => (e?.kind === 'prop' && e.primitive === 'fruit:drop' && e.inventory?.dropped ? `Pegar ${(e.inventory.items?.[0]?.name || 'a fruta').toLowerCase()}` : null));
  async function pickDropped(e) {
    const inv = app.inventory;
    const me = inv?.actingToken?.(e.id);
    if (!me || !inv?.move) return inv?.open ? inv.open(e.id) : app.toast('Chegue mais perto.', 'info');
    for (const it of [...(st.entity(e.id)?.inventory?.items || [])]) {
      try { await inv.move(e.id, me.id, it.id, it.qty, { as: me.id }); } catch (err) { errToast(err); return; }
    }
    app.audio?.playOneShot?.('pickup', { volume: 0.5 });
  }

  app.contextMenuProviders.push(({ entity, point }) => {
    // chão: plantar a semente que o meu personagem carrega
    if (!entity) {
      if (!point) return null;
      const p = point.toArray ? point.toArray() : point;
      const mine = (st.myTokens?.() || []).filter(t => Math.hypot(t.position[0] - p[0], t.position[2] - p[2]) < 3);
      const tok = mine[0];
      const seed = tok && mySeed(tok);
      const items = [];
      // aqui quem gasta a semente é o servidor (consume); pelo inventário do pacote I, o I a remove
      if (seed) items.push({ icon: '🌱', label: `Plantar ${seed.name || 'semente'} aqui`, action: () => plant({ position: p, plant: seed.data?.plant || seed.vttData?.plant, by: tok.id, item: seed, consume: true }).catch(errToast) });
      if (st.isGM) items.push({ icon: '🌳', label: 'Plantar uma muda aqui (cresce com o tempo)', action: () => setTimeout(() => contextMenu(lastPointer.x, lastPointer.y, [{ header: 'Muda de…' }, ...[['oak', '', '🌳 Carvalho'], ['oak', 'apple', '🍎 Macieira'], ['oak', 'orange', '🍊 Laranjeira'], ['oak', 'pear', '🍐 Pereira'], ['oak', 'peach', '🍑 Pessegueiro'], ['oak', 'lemon', '🍋 Limoeiro'], ['oak', 'mango', '🥭 Mangueira'], ['sakura', 'cherry', '🍒 Cerejeira'], ['birch', '', '🌳 Bétula'], ['pine', '', '🌲 Pinheiro'], ['palm', 'coconut', '🌴 Coqueiro'], ['willow', '', '🌿 Salgueiro']].map(([species, fruit, label]) => ({ label, action: () => plant({ position: p, plant: { species, fruit } }).catch(errToast) }))]), 30) });
      return items;
    }
    if (!isTree(entity)) return null;
    const items = [];
    const rec = forest.byEntity.get(entity.id);
    const near = rec && actorFor(rec);
    if (st.isGM || near) items.push({ icon: '🌨️', label: 'Sacudir / bater na árvore', action: () => nature.shakeTree(entity.id, near?.id || null) });
    if (rec && (st.isGM || near)) {
      const fs = treeFruitState(rec, serverNow(), forest.regrowMin);
      const def = FRUITS[rec.fruit];
      if (def) {
        if (fs.left > 0 && fs.ripe >= 0.6) {
          items.push({ icon: '🧺', label: `Colher ${def.name.toLowerCase()} (${fs.left} no pé)`, action: () => treeAction(entity.id, 'harvest').catch(errToast) });
          items.push({ icon: '😋', label: `Comer ${def.name.toLowerCase()} do pé`, action: () => treeAction(entity.id, 'eat').catch(errToast) });
        } else items.push({ icon: def.icon, label: fs.max ? (fs.left ? 'Frutas ainda verdes' : 'Sem frutas no pé (voltam com o tempo)') : 'Não é época de frutas', disabled: true });
      }
      if (rec.life < 5 && (!def || (fs.left > 0 && fs.ripe >= 0.6))) items.push({ icon: '🌱', label: def ? `Pegar sementes (abre uma ${def.name.toLowerCase()})` : 'Pegar semente', action: () => treeAction(entity.id, 'seed').catch(errToast) });
    }
    if (!st.isGM) return items;
    const set = (k, v) => st.updateEntity(entity.id, { ['params.' + k]: v }).catch(errToast);
    const at = { ...lastPointer };
    const sub = list => () => setTimeout(() => contextMenu(at.x, at.y, list), 30);
    items.push({ icon: '🌳', label: 'Ciclo de vida ▸', action: sub([{ header: 'Ciclo de vida desta árvore' }, ...TREE_LIFE.map(l => ({ label: (entity.params?.life || 'auto') === l.id ? '✔ ' + l.label : l.label, action: () => set('life', l.id) }))]) });
    items.push({ icon: '🍎', label: 'Frutas ▸', action: sub([{ header: 'Frutas desta árvore' }, { label: (entity.params?.fruit ? '' : '✔ ') + '🚫 Sem frutas', action: () => set('fruit', '') }, ...Object.entries(FRUITS).map(([id, f]) => ({ label: (entity.params?.fruit === id ? '✔ ' : '') + f.label, action: () => set('fruit', id) }))]) });
    const own = entity.params?.blossomColor || '';
    items.push({ icon: '🌸', label: 'Cor das flores ▸', action: sub([{ header: 'Florada (primavera)' }, { label: (own ? '' : '✔ ') + '🔄 Automática (da cena / espécie)', action: () => set('blossomColor', '') },
      ...BLOSSOM_COLORS.map(b => ({ icon: '●', label: (own === b.id || own === b.color ? '✔ ' : '') + b.label, action: () => set('blossomColor', b.id) })),
      { label: '🎨 Personalizada…', action: () => pickColor(own && own.startsWith('#') ? own : '#f49ac2', c => set('blossomColor', c)) }]) });
    items.push({ icon: '🍂', label: 'Derrubar as folhas agora', action: () => nature.dropLeaves(entity.id).catch(errToast) });
    items.push({ icon: '🧹', label: 'Varrer as folhas do chão', action: () => nature.sweepLeaves(entity.id).catch(errToast) });
    if (entity.params?.planted) items.push({ icon: '⏩', label: 'Fazer a muda crescer agora', action: () => nature.growNow(entity.id).catch(errToast) });
    return items;
  });
  function pickColor(value, cb) {
    const inp = document.createElement('input');
    inp.type = 'color'; inp.value = value;
    Object.assign(inp.style, { position: 'fixed', left: lastPointer.x + 'px', top: lastPointer.y + 'px', opacity: '0', width: '1px', height: '1px' });
    document.body.appendChild(inp);
    inp.addEventListener('change', () => { cb(inp.value); inp.remove(); });
    inp.addEventListener('blur', () => setTimeout(() => inp.remove(), 300));
    inp.click();
  }
  app.registerFx('nature.leaves', fx => {
    const rec = forest.byEntity.get(fx.id);
    if (rec) np.burst('leaf', rec.pos.x, rec.pos.y + rec.realH * 0.7, rec.pos.z, rec.realH * 0.35, rec.realH * 0.25, 160, { colors: AUTUMN });
  });

  // ---------------------------------------------------------------- passos molhados (lama; poças e água são do pacote D/B)
  app.scenes.surfaceHooks.push((x, y, z, cur) => {
    const gc = app.groundCover;
    if (!gc || gc.wetAmount < 0.6 || st.scene?.environment?.sky === false) return null;
    return cur === 'dirt' ? 'mud' : null;
  });

  // ---------------------------------------------------------------- zonas de vento
  const collectZones = () => app.scenes.viewsOf('prop').filter(v => v.e.primitive === 'wind-zone' && !v.e.hidden).map(v => {
    const p = v.e.params || {};
    const s = Math.max(Math.abs(v.e.scale?.[0] ?? 1), Math.abs(v.e.scale?.[2] ?? 1));
    return { id: v.e.id, x: v.e.position[0], z: v.e.position[2], radius: (p.radius ?? 8) * s, strength: p.strength ?? 1.5, angle: (p.angle ?? 0) - (v.e.rotation?.[1] || 0) * 180 / Math.PI, mode: p.mode || 'add', gust: p.gust ?? 0.6 };
  });
  let zoneT = 0;
  // a máscara de cobertura refaz quando estruturas mudam (tokens não contam)
  const markCover = e => { if (e && e.kind !== 'token' && e.kind !== 'template') cover.dirty = true; };
  app.scenes.on('entity.added', e => markCover(e));
  app.scenes.on('entity.changed', e => { markCover(e); if (isTree(e)) forest._fruitDirty = true; });
  app.scenes.on('entity.removed', (id, kind) => { if (kind !== 'token') cover.dirty = true; });
  app.scenes.on('loaded', () => { cover.dirty = true; if (!app.scenes.addWarmer) scheduleWarm(); });

  // ---------------------------------------------------------------- pré-compilação (sem travar quem assiste)
  // Programas das árvores (folha, casca, cone, sombras), frutas e folhas do chão compilam em segundo plano
  // logo que a cena carrega — a 1ª árvore criada pelo mestre não trava o quadro de ninguém.
  let warmT = null;
  function scheduleWarm() {
    clearTimeout(warmT);
    warmT = setTimeout(() => {
      try {
        const g = forest.warmupObject();
        if (!g) return;
        // partículas da natureza (folhas, pétalas, gotas, neve) também: a 1ª folha caindo não compila na hora
        for (const c of np.root.children) if (c.isMesh) g.children.push(c);
        app.scenes.warmObject?.(g)?.finally?.(() => forest.disposeWarmup(g));
      } catch (err) { console.warn('[natureza] pré-compilação', err); }
    }, 1500);
  }

  // V8 (P5): com o registro de aquecedores, o mesmo aquecimento entra na fila do progressiveWarm a cada carga de cena E a cada
  // troca de qualidade (antes só no 'loaded': trocando alta→ultra com a cena aberta, a sombra das tochas sobre as árvores
  // compilava em jogo). O scheduleWarm acima fica para quem não tem addWarmer.
  app.scenes.addWarmer?.('natureza', async () => {
    const g = forest.warmupObject();
    if (!g) return;
    for (const c of np.root.children) if (c.isMesh) g.children.push(c);
    try { await app.scenes.warmObject(g); } finally { forest.disposeWarmup(g); }
  });

  // ---------------------------------------------------------------- por quadro
  let nearTrees = [], nearT = 0;
  const spawnAcc = { drop: 0, leaf: 0, petal: 0, snow: 0 };
  const focus = new THREE.Vector3();
  app.frameHooks.push((dt, t) => {
    const sc = st.scene;
    if (!sc) return;
    const w = sc.weather || {};
    wind.setGlobal(w.wind || [0.5, 0.2], typeof w.gust === 'number' ? w.gust : 0.5, w.windRandom || 0);
    if ((zoneT -= dt) <= 0) { zoneT = 0.5; wind.setZones(collectZones()); }
    wind.tick(t);

    // estação (scene.nature.season numérico = slider global; senão cada árvore usa a sua)
    const nat = sc.nature || {};
    NATURE_STATE.globalSeason = typeof nat.season === 'number';
    const target = NATURE_STATE.globalSeason ? nat.season : 1.2;
    const cur = NATURE_U.uNatSeason.value;
    let d = target - cur;
    if (d > 2) d -= 4; if (d < -2) d += 4;
    NATURE_U.uNatSeason.value = ((cur + d * Math.min(1, dt * 3)) % 4 + 4) % 4;

    // neve e chuva na vegetação e nas superfícies (só uniforms: os remendos já estão nos shaders)
    const gc = app.groundCover;
    const snow = gc ? gc.snowAmount : 0, wet = gc ? gc.wetAmount : 0;
    NATURE_U.uNatSnow.value = smooth(0, 0.55, snow);
    NATURE_U.uNatWet.value = wet;
    SURF_U.uVttSnow.value = PATCH.on ? smooth(0, 0.7, snow) : 0;
    SURF_U.uVttWet.value = PATCH.on ? wet : 0;
    if (gc) gc.surfaceWet = PATCH.on;
    const gu = app.scenes.gridMat?.uniforms;
    // grade some sob a neve e quase some no breu (não entrega o mapa no escuro)
    const lk = app.environment?.lightK ?? 1;
    if (gu) gu.opacity.value = (sc.grid?.opacity ?? 0.22) * (1 - 0.85 * Math.min(1, snow * 2)) * (0.2 + 0.8 * lk) * (app.smartGrid?.base ?? 1); // V8 (3.3b): grade inteligente
    const indoor = sc.environment?.sky === false;
    SURF_U.uVttOutdoor.value = indoor ? 0 : 1;
    const env = app.environment;
    if (env?.hemi) SURF_U.uVttSkyCol.value.copy(env.hemi.color).multiplyScalar(env.hemi.intensity * 1.4);
    focus.copy(app.cameras.target || app.engine.camera.position);
    if (wet + snow > 0.002 && !indoor) cover.update(dt, focus, isToken);

    // floresta (+ frutas e montinhos de folhas)
    forest.update(app.engine.camera, t);

    // partículas: gotas, folhas, pétalas, neve escorregando das copas
    if ((nearT -= dt) <= 0) {
      nearT = 1;
      nearTrees = [];
      for (const r of forest.trees) if (r.ready && r.visible && Math.hypot(r.pos.x - focus.x, r.pos.z - focus.z) < 28) nearTrees.push(r);
    }
    if (nearTrees.length) {
      const fs = seasonFactors(NATURE_U.uNatSeason.value);
      const ws = wind.at(focus.x, focus.z).strength;
      const mul = app.engine.settings?.particles ?? 1;
      spawnAcc.drop += dt * nearTrees.length * wet * 2.2 * mul;
      spawnAcc.leaf += dt * nearTrees.length * (fs.autumn * (1 - fs.loss) * 0.9 + 0.04 + ws * 0.05) * mul;
      spawnAcc.petal += dt * nearTrees.length * Math.max(fs.bloom, 0.15) * 0.7 * mul;
      spawnAcc.snow += dt * nearTrees.length * NATURE_U.uNatSnow.value * ws * 0.15 * mul;
      const pick = () => nearTrees[(Math.random() * nearTrees.length) | 0];
      for (; spawnAcc.drop >= 1; spawnAcc.drop--) {
        const r = pick(); if (r.life >= 4 && r.species !== 'pine') continue;
        const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * r.realH * 0.3;
        np.spawn('drop', r.pos.x + Math.cos(a) * rr, r.pos.y + r.realH * (0.45 + Math.random() * 0.25), r.pos.z + Math.sin(a) * rr, { vy: -1 });
      }
      for (; spawnAcc.leaf >= 1; spawnAcc.leaf--) {
        const r = pick();
        const { f, autumn } = seasonColors(r);
        if (r.species === 'pine' || r.species === 'palm' || r.life >= 4 || (r.life === 0 && f.loss > 0.97)) continue;
        if (!autumn && Math.random() > 0.2) continue;
        const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * r.realH * 0.32;
        np.spawn('leaf', r.pos.x + Math.cos(a) * rr, r.pos.y + r.realH * (0.5 + Math.random() * 0.3), r.pos.z + Math.sin(a) * rr,
          { color: autumn ? AUTUMN[(Math.random() * 4) | 0] : '#5d8a3a' });
      }
      for (; spawnAcc.petal >= 1; spawnAcc.petal--) {
        const r = pick();
        const f = r.season >= 0 ? seasonFactors(r.season) : fs;
        const blooming = r.life === 1 || (r.life === 0 && f.bloom > 0.3);
        if (!blooming || r.life >= 4 || !r.bloomHex) continue;
        const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * r.realH * 0.32;
        np.spawn('petal', r.pos.x + Math.cos(a) * rr, r.pos.y + r.realH * (0.5 + Math.random() * 0.3), r.pos.z + Math.sin(a) * rr, { color: r.bloomHex });
      }
      for (; spawnAcc.snow >= 1; spawnAcc.snow--) {
        const r = pick();
        np.burst('snow', r.pos.x, r.pos.y + r.realH * 0.65, r.pos.z, r.realH * 0.25, 0.4, 3, { size: 0.08 });
      }
    }
    // V8 (B2, item 2): pétalas e folhas (sakura, momiji, ginkgo) caindo só ao redor da câmera, no mesmo emissor 'np'
    // (cor por instância; sem programa novo). Config = grass.fall do terreno (só mapas que a trazem); teto de 60 vivas.
    if ((fallT -= dt) <= 0) { fallT = 1; fallCfg = window.__noLeaves || (sc.environment?.sky === false) ? null : fallOf(st); }
    if (fallCfg) {
      const cam = app.engine.camera.position, now = performance.now() / 1000;
      while (fallLog.length && now - fallLog[0] > 26) fallLog.shift();
      fallAcc += dt * fallCfg.rate * (app.engine.settings?.particles ?? 1);
      for (; fallAcc >= 1 && fallLog.length < 60; fallAcc--) {
        const it = fallCfg.items[(Math.random() * fallCfg.items.length) | 0];
        const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * 9, x = cam.x + Math.cos(a) * rr, z = cam.z + Math.sin(a) * rr;
        np.spawn(it.k, x, groundAt(x, z) + 3 + Math.random() * 4, z, { color: it.c[(Math.random() * it.c.length) | 0] });
        fallLog.push(now);
      }
      fallAcc = Math.min(fallAcc, 1);
    }
    np.update(dt, app.engine.camera, wind.at.bind(wind), groundAt);

    // montes de neve sobre tokens soterrados
    for (let i = mounds.length - 1; i >= 0; i--) {
      const md = mounds[i];
      md.t += dt;
      const k = md.t < 0.4 ? md.t / 0.4 : Math.max(0, 1 - (md.t - 18) / 12);
      if (k <= 0 || !md.v.root?.parent) { md.m.removeFromParent(); mounds.splice(i, 1); continue; }
      md.m.position.copy(md.v.displayPos);
      md.m.scale.set(md.r * k, md.r * 0.55 * k, md.r * k);
    }
  });

  // ---------------------------------------------------------------- aba do mestre
  app.extraPanels.push({ icon: '🌿', label: 'Natureza', gm: true, render: el => renderNatureControls(app, el) });

  // depuração/testes
  app.nature.debug = () => ({ forest: forest.stats(), litter: forest.litter.stats(), particles: np.active, wind: wind.at(focus.x, focus.z), season: NATURE_U.uNatSeason.value, snow: NATURE_U.uNatSnow.value, wet: NATURE_U.uNatWet.value, cover: cover.enabled, screenFx: app.screenFx.list() });
}
