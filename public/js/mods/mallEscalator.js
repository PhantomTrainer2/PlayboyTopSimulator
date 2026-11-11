// V7 (W2k, item 33) — escada rolante animada (cliente). Só as escadas "Escada rolante…" do shopping. Os degraus fixos
// saem do desenho (a escada continua valendo para andar e colisão: levels.js). As pisadas ficam numa única malha por
// escada (geometria dinâmica: as TREADS+1 caixas são reescritas a cada quadro, as que estão fora do lance viram ponto),
// então cada escada custa 1 chamada de desenho e 1 material compartilhado. Sem shader, sem luz, sem InstancedMesh.
import * as THREE from 'three';
import { std } from '../build/kit3d.js';

const SPEED = 0.45;   // m/s (horizontal) de subida
const TREADS = 12;    // pisadas por lance (espaçadas len/TREADS)
const SCAN_MS = 500;  // procura escadas novas a cada 0,5 s (sem varrer a cena por quadro)
const NT = TREADS + 1;

export function install(app) {
  const byId = new Map();   // id da escada -> { view, esc, mesh, ... }
  let scanT = 0;
  const treadMat = std('#c4ccd4', 0.45, 0.6);
  const skirtMat = std('#4a5058', 0.7, 0.4);
  const _v = new THREE.Vector3(), _n = new THREE.Vector3();

  function build(view, e) {
    const len = e.params?.length ?? 6, w = e.params?.w ?? 1.2, hgt = e.params?.height ?? 3;
    const th = Math.atan2(hgt, len), tanT = hgt / len;
    const esc = new THREE.Group();
    esc.name = 'Escada rolante (animação)';
    esc.userData.noMerge = true;
    // Molde de uma pisada (caixa), já girada pelo ângulo da escada; cada quadro só desloca e copia.
    const tpl = new THREE.BoxGeometry(w - 0.1, 0.05, 0.36);
    const V = tpl.attributes.position.count;
    const pos = new Float32Array(NT * V * 3), nor = new Float32Array(NT * V * 3);
    const idx = [];
    for (let k = 0; k < NT; k++) for (const i of tpl.index.array) idx.push(i + k * V);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, treadMat);
    mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
    esc.add(mesh);
    const sg = new THREE.BoxGeometry(0.08, 0.5, 1);
    for (const s of [-1, 1]) {
      const k = new THREE.Mesh(sg, skirtMat);
      k.scale.set(1, 1, Math.hypot(len, hgt));
      k.rotation.x = -th;
      k.position.set(s * (w / 2 + 0.02), (len / 2) * tanT - 0.2, len / 2);
      k.castShadow = false; k.receiveShadow = false;
      esc.add(k);
    }
    view.root.add(esc);
    tpl.dispose();
    return { view, esc, mesh, V, phase: 0, sgn: (e.escalator?.dir ?? e.dir) === 'down' ? -1 : 1, tplPos: tpl.attributes.position.array.slice(), tplNor: tpl.attributes.normal.array.slice(),
      rot: new THREE.Matrix4().makeRotationX(-th), len, tanT, content: null, hgt, zs: [] };
  }

  /** Esconde o degrau fixo (primeira malha do conteúdo da escada) — a escada rolante desenha as pisadas. */
  function hideFixed(s) {
    const c = s.view.content;
    if (!c || c === s.content) return;
    s.content = c;
    const steps = c.children?.[0];
    if (steps?.isMesh) steps.visible = false;
  }

  // mesma zona da esteira no servidor (server/mods/mallEscalator.js): escada 'Escada rolante…' ou escalator: {dir}
  const isEsc = e => e?.kind === 'prop' && (e.primitive === 'stairs' || !!e.stairs) && (!!e.escalator || /Escada rolante/.test(e.name || ''));

  function scan() {
    const st = app.store;
    const seen = new Set();
    for (const e of Object.values(st.scene?.entities || {})) {
      if (!isEsc(e)) continue;
      seen.add(e.id);
      const view = app.scenes.view(e.id);
      if (!view?.root) continue;
      let s = byId.get(e.id);
      if (!s || s.view !== view) { if (s) drop(s); s = build(view, e); byId.set(e.id, s); }
    }
    for (const id of [...byId.keys()]) if (!seen.has(id)) { drop(byId.get(id)); byId.delete(id); }
  }

  function drop(s) { s.esc.removeFromParent(); s.mesh.geometry.dispose(); }

  /** Reescreve as pisadas da escada: cada uma em z = off + (k-1)·P, só as que estão dentro do lance. */
  function place(s) {
    const P = s.len / TREADS, off = ((s.phase % P) + P) % P, V = s.V, pa = s.mesh.geometry.attributes.position.array, na = s.mesh.geometry.attributes.normal.array;
    s.zs.length = 0;
    for (let k = 0; k < NT; k++) {
      const z = off + (k - 1) * P, on = z >= 0 && z <= s.len;
      if (on) s.zs.push(+z.toFixed(3));
      const base = k * V * 3;
      if (!on) { pa.fill(0, base, base + V * 3); na.fill(0, base, base + V * 3); continue; }
      const oy = z * s.tanT + 0.03;
      for (let i = 0; i < V; i++) {
        const o = base + i * 3;
        _v.set(s.tplPos[i * 3], s.tplPos[i * 3 + 1], s.tplPos[i * 3 + 2]).applyMatrix4(s.rot);
        pa[o] = _v.x; pa[o + 1] = _v.y + oy; pa[o + 2] = _v.z + z;
        _n.set(s.tplNor[i * 3], s.tplNor[i * 3 + 1], s.tplNor[i * 3 + 2]).applyMatrix4(s.rot);
        na[o] = _n.x; na[o + 1] = _n.y; na[o + 2] = _n.z;
      }
    }
    s.mesh.geometry.attributes.position.needsUpdate = true;
    s.mesh.geometry.attributes.normal.needsUpdate = true;
    s.esc.userData.treadZ = s.zs.slice();
  }

  function tick(dt) {
    scanT -= dt * 1000;
    if (scanT <= 0) { scanT = SCAN_MS; scan(); }
    if (!byId.size) return;
    for (const s of byId.values()) {
      s.phase += dt * SPEED * s.sgn;
      if (s.esc.parent !== s.view.root) s.view.root.add(s.esc);
      hideFixed(s);
      place(s);
    }
  }

  app.frameHooks.push(dt => tick(dt));
  app.store.on?.('view.scene', () => { for (const s of byId.values()) drop(s); byId.clear(); });
}
