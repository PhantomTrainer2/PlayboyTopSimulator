// V7 (item 46, pedido Z): modelo 3D pronto (GLB/VRM) importado pelo mestre. Pipeline: lê o arquivo, analisa com o
// GLTFLoader (sem seguir nenhum endereço externo; nada do arquivo é executado além dos decodificadores locais), tira
// câmeras e luzes, reduz texturas acima de 2048, centraliza o pivô no chão, avisa acima de 100 mil triângulos, envia
// ao servidor (POST /api/rooms/:id/models, só mestre) e aplica ao token como mídia 'model' (o token já escala o modelo
// para a estatura, põe os pés no chão, liga clipes pelo nome e tem balanço procedural quando não há clipes).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { h, clear, openWindow, closeWindow, isWindowOpen, confirm } from '../../ui/dom.js';
import { createEntity } from '../../shared/entities.js';

export const MODEL_FOLDER = 'Modelos 3D';
export const MODEL_MAX_BYTES = 25 * 1024 * 1024;
export const MODEL_WARN_TRIS = 100000;
export const MODEL_MAX_TRIS = 300000;
const MAX_TEX = 2048;
const WIN = 'glb-library';
// estados do token ← nomes de clipe (o token também tenta os nomes padrão; isto só serve para o aviso ao mestre)
const STATE_HINTS = { parado: /idle|stand|parad|wait|espera|respir/i, andando: /walk|andar|move/i, correndo: /run|correr|sprint/i, atacando: /attack|atac|slash|punch|soco|strike|swing/i, morto: /death|die|morr|dead/i };

let _loader = null;
/** GLTFLoader próprio: bloqueia qualquer endereço que não seja data:/blob: (o servidor já recusa arquivos externos). */
function loader(renderer) {
  if (_loader) return _loader;
  const mgr = new THREE.LoadingManager();
  mgr.setURLModifier(url => { if (/^(data|blob):/i.test(url)) return url; throw new Error('Recurso externo bloqueado: ' + String(url).slice(0, 60)); });
  const draco = new DRACOLoader(mgr).setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/');
  const g = new GLTFLoader(mgr).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  if (renderer) {
    const ktx2 = new KTX2Loader(mgr).setTranscoderPath('/vendor/three/examples/jsm/libs/basis/');
    try { ktx2.detectSupport(renderer); g.setKTX2Loader(ktx2); } catch { /* sem KTX2: arquivo que o exige falha com aviso */ }
  }
  return (_loader = g);
}

/** Primeira checagem (nome, tamanho): o servidor refaz tudo. */
export function validateFile(file) {
  if (!file || !/\.(glb|vrm)$/i.test(file.name || '')) return 'Formato não aceito: envie um arquivo .glb ou .vrm';
  if (!file.size) return 'Arquivo vazio';
  if (file.size > MODEL_MAX_BYTES) return 'Arquivo maior que 25 MB';
  return null;
}

function downscale(img, max) {
  const w = img.width || img.naturalWidth, hh = img.height || img.naturalHeight;
  const s = Math.min(1, max / Math.max(w, hh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(hh * s));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/**
 * Analisa o GLB: tira câmeras/luzes, reduz texturas, centraliza o pivô (x/z) e o pé (y=0), conta triângulos.
 * Devolve a cena e as estatísticas; `changed` diz se vale reexportar (senão sobe o arquivo original).
 */
export async function inspectGlb(buf, renderer = null) {
  const gltf = await loader(renderer).parseAsync(buf, '');
  const scene = gltf.scene || gltf.scenes?.[0];
  if (!scene) throw new Error('O arquivo não tem cena');
  const animations = gltf.animations || [];
  let changed = false, cams = 0, lights = 0;
  const drop = [];
  scene.traverse(o => { if (o.isCamera) { cams++; drop.push(o); } else if (o.isLight) { lights++; drop.push(o); } });
  for (const o of drop) o.removeFromParent();
  if (drop.length) changed = true;
  let tris = 0, meshes = 0;
  const texs = new Map();
  scene.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    tris += Math.floor((g.index ? g.index.count : (g.attributes.position?.count || 0)) / 3);
    for (const m of [].concat(o.material || [])) for (const k of Object.keys(m)) { const t = m[k]; if (t && t.isTexture && t.image) texs.set(t.uuid, t); }
  });
  let maxTex = 0, shrunk = 0;
  for (const t of texs.values()) {
    const img = t.image;
    const w = img.width || img.naturalWidth || 0, hh = img.height || img.naturalHeight || 0;
    maxTex = Math.max(maxTex, w, hh);
    if (Math.max(w, hh) > MAX_TEX) {
      try { t.image = downscale(img, MAX_TEX); t.needsUpdate = true; shrunk++; changed = true; } catch { /* textura sem imagem desenhável: mantém */ }
    }
  }
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  if (Math.abs(c.x) > 0.01 || Math.abs(c.z) > 0.01 || Math.abs(box.min.y) > 0.01) {
    scene.position.set(scene.position.x - c.x, scene.position.y - box.min.y, scene.position.z - c.z);
    changed = true;
  }
  const names = animations.map(a => a.name || 'anim');
  const states = Object.keys(STATE_HINTS).filter(k => names.some(n => STATE_HINTS[k].test(n)));
  const height = size.y;
  const stats = {
    tris, meshes, textures: texs.size, maxTex, shrunk, cams, lights, changed,
    clips: names.slice(0, 60), states, anims: animations.length,
    height: +height.toFixed(3), width: +Math.max(size.x, size.z).toFixed(3),
    unitsOk: height >= 0.2 && height <= 5,
    warnTris: tris > MODEL_WARN_TRIS,
  };
  return { scene, animations, stats };
}

/** Reexporta a cena ajustada como GLB binário (texturas reduzidas, sem câmeras/luzes, pivô central). */
export async function exportGlb(scene, animations) {
  return new GLTFExporter().parseAsync(scene, { binary: true, animations, onlyVisible: true });
}

function disposeScene(scene) {
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [])) { for (const k of Object.keys(m)) { const t = m[k]; if (t && t.isTexture) t.dispose(); } m.dispose(); }
  });
}

/**
 * Fluxo completo do mestre: valida → analisa/ajusta → envia. Devolve { asset, stats, warnings }.
 * onStatus recebe textos de andamento para a janela.
 */
export async function importFile(app, file, { onStatus = () => { } } = {}) {
  const bad = validateFile(file);
  if (bad) throw new Error(bad);
  onStatus('Lendo o arquivo…');
  const buf = await file.arrayBuffer();
  onStatus('Analisando o modelo…');
  const r = await inspectGlb(buf, app.assets?.renderer || null);
  const st = r.stats;
  if (st.tris > MODEL_MAX_TRIS) { disposeScene(r.scene); throw new Error(`Modelo com triângulos demais (${st.tris.toLocaleString('pt-BR')}; limite ${MODEL_MAX_TRIS.toLocaleString('pt-BR')})`); }
  let out = buf;
  if (st.changed) {
    onStatus('Ajustando (câmeras e luzes, texturas, pivô)…');
    out = await exportGlb(r.scene, r.animations);
  }
  disposeScene(r.scene);
  if (out.byteLength > MODEL_MAX_BYTES) throw new Error('Depois do ajuste o arquivo ficou maior que 25 MB: reduza as texturas do modelo');
  onStatus('Enviando para a mesa…');
  const meta = JSON.stringify({ height: st.unitsOk ? st.height : 1.75, width: st.width, states: st.states });
  const res = await fetch(`/api/rooms/${app.store.state.id}/models?name=${encodeURIComponent(file.name)}&meta=${encodeURIComponent(meta)}`, {
    method: 'POST', headers: { 'x-session': app.session, 'content-type': 'model/gltf-binary' }, body: out,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Falha no envio (${res.status})`);
  prewarm(app, j); // sem await: o aquecimento não atrasa o aviso ao mestre
  const warnings = [];
  if (st.warnTris) warnings.push(`${st.tris.toLocaleString('pt-BR')} triângulos: pode pesar em PCs mais fracos`);
  if (!st.unitsOk) warnings.push('estatura estranha (unidades?): o token usa 1,75 m; ajuste pelo tamanho do token');
  if (st.shrunk) warnings.push(`${st.shrunk} textura(s) reduzidas para 2048 px`);
  return { asset: j, stats: st, warnings };
}

/**
 * Pré-compila os materiais do modelo ANTES do 1º token (na importação e quando o modelo chega à biblioteca de cada
 * cliente): o 1º uso de um programa novo bloqueia o thread principal, e isso não deve cair no meio da criação.
 * Não espera a resposta e não mexe na cena.
 */
export async function prewarm(app, asset) {
  if (!asset?.url || !app.assets?.loadModel || !app.scenes?.warmObject) return;
  try {
    const { scene } = await app.assets.loadModel(asset.url, asset.name);
    // mesmas flags do token (tokenView): as variantes de sombra são parte dos programas que o token usaria
    scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // K4: o token real recebe os remendos de molhado (ws2b) e tingimento (tp1) em 'model.loaded' ANTES do 1º quadro;
    // sem o mesmo evento aqui, o aquecimento compilava a variante sem remendo e o 1º token compilava a outra (~1 s).
    // A vista é de mentira (não entra na cena); os ouvintes são protegidos por try/catch.
    app.scenes.emit?.('model.loaded', { id: '__warm_model__', e: { kind: 'token', id: '__warm_model__' }, model: scene, mesh: null });
    await app.scenes.warmObject(scene);
  } catch (err) { console.warn('[modelo 3D] pré-aquecimento', err); }
}

/**
 * Dados de mídia do token a partir de um modelo da biblioteca. `prev` é a mídia que sai: se for o boneco procedural,
 * ela fica em `fallback` para voltar a ele se o modelo for removido da mesa (o servidor usa isso em asset.delete).
 */
export function modelMedia(asset, prev = null) {
  const fallback = prev?.type === 'doll' ? { type: 'doll', recipe: prev.recipe || {} } : (prev?.type === 'model' ? prev.fallback : null);
  return { type: 'model', v: 1, url: asset.url, name: asset.name, assetId: asset.id, states: asset.model?.states || [], ...(fallback ? { fallback } : {}) };
}

/** Tamanho do token: altura = estatura do modelo (1,75 m se as unidades forem estranhas). */
export function modelSize(asset) {
  const m = asset.model || {};
  const hh = Number.isFinite(m.height) && m.height >= 0.2 && m.height <= 5 ? m.height : 1.75;
  const w = Number.isFinite(m.width) && m.width > 0.05 ? Math.min(hh * 1.2, Math.max(0.3, m.width)) : hh * 0.4;
  return [+w.toFixed(2), +hh.toFixed(2)];
}

/** Aplica um modelo da biblioteca: a um token existente, à ficha (ator) ou cria um token novo. */
export async function applyModel(app, asset, { tokenId = null, actorId = null, position = null } = {}) {
  const st = app.store;
  const size = modelSize(asset);
  const collider = { radius: 0.25, height: size[1] };
  if (tokenId) {
    const e = st.entity(tokenId);
    if (!e) throw new Error('token não encontrado');
    if (app.perms?.canCustomize && !app.perms.canCustomize(e)) throw new Error('🔒 Aparência travada pelo mestre.');
    await st.updateEntity(tokenId, { media: modelMedia(asset, e.media), size, collider: { ...(e.collider || {}), ...collider } });
    return;
  }
  const aId = actorId && (st.ownsActor ? st.ownsActor(st.actor(actorId)) : st.isGM) ? actorId : null;
  const media = modelMedia(asset, aId ? st.actor(aId)?.tokenMedia : null);
  if (aId) await st.updateActor(aId, { tokenMedia: media, tokenSize: size }).catch(() => { });
  if (!st.isGM && !aId) throw new Error('Crie sua ficha primeiro (aba Fichas) para colocar seu personagem.');
  const ent = createEntity('token', {
    name: aId ? st.actor(aId).name : asset.name.replace(/\.(glb|vrm)$/i, ''), actorId: aId, media, size,
    position: position || app.cameras?.target?.toArray?.() || [0, 0, 0], collider,
    disposition: st.isGM && !aId ? 'hostile' : 'friendly', vision: { enabled: true, range: 40, mode: 'normal' },
  });
  const r = await st.createEntity(ent);
  if (r?.ids) app.interaction?.select?.(r.ids);
}

let _css = false;
const CSS = `
.glb { display:flex; flex-direction:column; gap:8px; padding:10px; height:100%; box-sizing:border-box; }
.glb-top { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.glb-status { font-size:12px; opacity:.8; min-height:16px; }
.glb-list { flex:1; overflow-y:auto; min-height:0; display:flex; flex-direction:column; gap:4px; }
.glb-row { display:flex; gap:8px; align-items:center; padding:6px 8px; border:1px solid var(--border); border-radius:8px; }
.glb-txt { flex:1; min-width:0; }
.glb-txt b { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.glb-txt small { opacity:.7; font-size:11px; }
.glb-empty { font-size:12px; opacity:.7; padding:12px; text-align:center; }
`;

/** Janela da biblioteca de modelos da mesa (todos veem; só o mestre importa e remove). */
export function openLibrary(app, opts = {}) {
  if (!_css) { _css = true; document.head.appendChild(h('style', CSS)); }
  if (isWindowOpen(WIN)) closeWindow(WIN);
  const st = app.store;
  const canImport = !!st.isGM;
  const status = h('div.glb-status');
  const list = h('div.glb-list');
  const upBtn = h('button.primary', { disabled: !canImport, title: 'Envie um .glb ou .vrm de até 25 MB', onclick: () => fileIn.click() }, '📦 Importar modelo (.glb)');
  const fileIn = h('input', {
    type: 'file', accept: '.glb,.vrm,model/gltf-binary', style: { display: 'none' },
    onchange: async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await doImport(f); },
  });
  async function doImport(f) {
    upBtn.disabled = true;
    try {
      const { asset, warnings } = await importFile(app, f, { onStatus: t => { status.textContent = t; } });
      status.textContent = warnings.length ? '⚠️ ' + warnings.join(' · ') : '✅ Modelo importado.';
      app.toast('📦 Modelo importado: ' + asset.name, warnings.length ? 'info' : 'ok', 5000);
    } catch (err) {
      status.textContent = '';
      app.toast(err.message || String(err), 'error', 7000);
    }
    upBtn.disabled = !canImport;
    render();
  }
  const models = () => (st.state.assets || []).filter(a => a.type === 'model' && a.folder === MODEL_FOLDER);
  function row(a) {
    const m = a.model || {};
    const info = [m.tris != null ? `${m.tris.toLocaleString('pt-BR')} triângulos` : null,
      m.clips?.length ? `${m.clips.length} animações` : 'sem animações (balanço automático)',
      m.height ? `${m.height.toFixed(2)} m` : null].filter(Boolean).join(' · ');
    return h('div.glb-row', h('div.glb-txt', h('b', { title: a.name }, a.name), h('small', info)),
      h('button', {
        title: 'Usar este modelo', onclick: async () => {
          try { await applyModel(app, a, opts); app.toast('📦 Modelo aplicado.', 'ok'); opts.close?.(); closeWindow(WIN); }
          catch (err) { app.toast(err.message || String(err), 'error', 6000); }
        },
      }, 'Usar'),
      canImport ? h('button', {
        title: 'Remover da biblioteca', onclick: async () => {
          if (!await confirm('Remover o modelo da biblioteca?', a.name)) return;
          app.socket.request('asset.delete', { id: a.id }).catch(err => app.toast(err.message, 'error'));
        },
      }, '🗑') : null);
  }
  function render() {
    clear(list);
    const L = models().sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (!L.length) list.append(h('div.glb-empty', canImport ? 'Nenhum modelo ainda. Importe um .glb (até 25 MB) e ele fica disponível para todos os tokens da mesa.' : 'O mestre ainda não importou modelos 3D.'));
    for (const a of L) list.append(row(a));
  }
  const body = h('div.glb', h('div.glb-top', upBtn, fileIn, h('span', { style: { fontSize: '11px', opacity: 0.7 } }, canImport ? 'Máx. 10 modelos por mesa' : 'Modelos da mesa')), status, list);
  const off = st.on?.('assets', () => { if (isWindowOpen(WIN)) render(); });
  openWindow(WIN, { title: '📦 Modelos 3D da mesa', content: body, width: 480, height: 520, onClose: () => { if (typeof off === 'function') off(); } });
  render();
  return { render };
}
