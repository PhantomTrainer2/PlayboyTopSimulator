// V8 (2.4a) — conteúdo 3D dentro de um recipiente OCO (baú, caixão, sarcófago, lixeira, caçamba). Os itens do
// inventário (entity.inventory.items) aparecem em tamanho real dentro da região interna, reaproveitando a arrumação
// da carga dos veículos (vehicles/cargo.js buildCargo: prateleiras, "pilha de N" para o excedente). Só monta quando a
// tampa está aberta ou abrindo; reconstrói quando os itens ou o `interact.state` mudam; ao fechar, descarta.
// Corpo deitado / esqueleto (entity.container.visual 'corpse' | 'skeleton') é um adereço visual dentro da mesma região.
// Carregado sob demanda por engine/assetPack2.js (openable) — nada disto pesa até alguém abrir um recipiente.
import * as THREE from 'three';
import { invOf } from './model.js';
import { withHint } from './itemModels.js';
import { buildCargo, disposeCargo } from '../vehicles/cargo.js';

let W = null; // engine/weapons.js (para saber se a arma é de corte ou de fogo)
import('../engine/weapons.js').then(m => { W = m; }).catch(() => { });

// materiais/geometrias do corpo e do esqueleto (compartilhados: nada a descartar por instância)
const MATS = {};
const mat = (k, c, r = 0.85) => (MATS[k] ||= Object.assign(new THREE.MeshStandardMaterial({ color: c, roughness: r }), { userData: { shared: true } }));
const GEOS = {};
const bx = (w, h, d) => (GEOS[`b${w},${h},${d}`] ||= Object.assign(new THREE.BoxGeometry(w, h, d), { userData: { shared: true } }));
const sp = r => (GEOS[`s${r}`] ||= Object.assign(new THREE.SphereGeometry(r, 10, 8), { userData: { shared: true } }));
const cy = (r, l) => (GEOS[`c${r},${l}`] ||= Object.assign(new THREE.CylinderGeometry(r, r, l, 7), { userData: { shared: true } }));
const part = (parent, g, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = false; o.receiveShadow = true; parent.add(o); return o; };

/** Cadáver deitado de costas (cabeça em +z do recipiente), ~1,7 m. */
function corpseModel() {
  const g = new THREE.Group();
  const skin = mat('skin', '#b9a88f'), shirt = mat('shirt', '#4a4f5c'), pants = mat('pants', '#2e2a26'), shoe = mat('shoe', '#1d1a18');
  part(g, bx(0.34, 0.14, 0.52), shirt, 0, 0.07, 0.15);          // tronco
  part(g, sp(0.095), skin, 0, 0.1, 0.55);                        // cabeça
  part(g, bx(0.32, 0.12, 0.2), pants, 0, 0.06, -0.2);             // quadris
  for (const s of [-1, 1]) {
    part(g, bx(0.1, 0.1, 0.6), shirt, s * 0.27, 0.05, 0.1, 0, s * 0.12, 0);      // braços cruzados ao longo do corpo
    part(g, bx(0.1, 0.1, 0.55), pants, s * 0.1, 0.05, -0.65);                    // pernas
    part(g, bx(0.1, 0.07, 0.2), shoe, s * 0.1, 0.035, -1.05);                    // pés
    part(g, sp(0.045), skin, s * 0.27, 0.05, -0.2);                              // mãos
  }
  return g;
}
/** Esqueleto deitado: crânio, coluna, costelas, ossos longos. */
function skeletonModel() {
  const g = new THREE.Group();
  const bone = mat('bone', '#e3dccb', 0.7), dark = mat('boneDark', '#1a1612');
  part(g, sp(0.08), bone, 0, 0.08, 0.7);
  part(g, bx(0.07, 0.04, 0.05), bone, 0, 0.04, 0.63);
  for (const s of [-1, 1]) part(g, sp(0.02), dark, s * 0.03, 0.1, 0.76);
  part(g, cy(0.014, 0.6), bone, 0, 0.03, 0.2, Math.PI / 2, 0, 0);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) part(g, cy(0.01, 0.2), bone, s * 0.09, 0.05, 0.38 - i * 0.07, 0, 0, Math.PI / 2 + s * 0.25);
  part(g, bx(0.28, 0.03, 0.14), bone, 0, 0.03, -0.18);
  for (const s of [-1, 1]) {
    part(g, cy(0.014, 0.5), bone, s * 0.24, 0.03, 0.3, Math.PI / 2, 0, 0);
    part(g, cy(0.016, 0.7), bone, s * 0.09, 0.03, -0.62, Math.PI / 2, 0, 0);
    part(g, bx(0.06, 0.03, 0.14), bone, s * 0.09, 0.02, -1.04);
  }
  return g;
}
const VISUALS = { corpse: corpseModel, skeleton: skeletonModel };

/**
 * ctx = contexto da primitiva (ctx.entity); root = grupo do objeto; region = { x0, x1, z0, z1, y, h } (interior, local de root).
 * opts = { max = 12 }. → { tick(dt, k), dispose() }
 */
export function createContents(ctx, root, region, opts = {}) {
  const app = globalThis.vtt;
  const group = new THREE.Group();
  group.name = 'contents';
  group.userData.part = true;
  const vgroup = new THREE.Group(); // adereço visual (corpo/esqueleto)
  vgroup.name = 'contents-visual';
  vgroup.userData.part = true;
  root.add(group, vgroup);
  const rt = { trunkA: 1 };
  let sig = null, acc = 1, shown = false, visual = null, vkind = null, dead = false;
  const live = () => (ctx?.entity?.id && app?.store?.entity?.(ctx.entity.id)) || ctx?.entity || null;

  function teardown() {
    disposeCargo(rt);
    visual?.removeFromParent(); visual = null; vkind = null;
    sig = null; shown = false;
  }
  function rebuild(e, items, vk) {
    const hinted = items.map(it => withHint(app, it, W));
    const meta = { cargo: { local: group, x0: region.x0, x1: region.x1, z0: region.z0, z1: region.z1, y: region.y, h: region.h } };
    // fromBack: os itens começam pelo FUNDO do recipiente (ficam atrás da parede da frente, não escondidos por ela)
    try { buildCargo(rt, { e, content: group }, meta, hinted, g => app.scenes?.warmObject?.(g), opts.max ?? 12, true); } catch (err) { console.warn('[conteúdo] carga', err); }
    if (vk !== vkind) {
      visual?.removeFromParent(); visual = null;
      const make = VISUALS[vk];
      if (make) {
        visual = make();
        const len = region.z1 - region.z0, k = Math.min(1, (len - 0.1) / 1.75, ((region.x1 - region.x0) - 0.05) / 0.62);
        visual.scale.setScalar(Math.max(0.35, k));
        visual.position.set((region.x0 + region.x1) / 2, region.y, (region.z0 + region.z1) / 2 - 0.05);
        visual.traverse(o => { if (o.isMesh) { o.userData.entityId = e.id; o.castShadow = false; } });
        vgroup.add(visual);
      }
      vkind = vk;
    }
    shown = true;
  }
  return {
    tick(dt, k) {
      if (dead) return;
      const e = live();
      if (!e) return;
      const open = e.interact?.state === 'open' || k > 0.04;
      if (!open) { if (shown && k < 0.02) teardown(); return; }
      if ((acc += dt) < 0.2) return;
      acc = 0;
      const items = invOf(e)?.items || [];
      const vk = e.container?.visual || (/coffin|sarcophagus/.test(e.primitive || '') && items.some(i => /^(ossos?|esqueleto)\b/i.test(i.name || '')) ? 'skeleton' : null);
      const s = items.map(i => `${i.id}:${i.qty || 1}`).join('|') + '#' + (vk || '');
      if (s === sig) return;
      sig = s;
      rebuild(e, items, vk);
    },
    dispose() { dead = true; teardown(); group.removeFromParent(); vgroup.removeFromParent(); },
  };
}
