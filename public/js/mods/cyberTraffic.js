// V7 (item 26): tráfego de carros do mapa cyberpunk — só o desenho. A simulação é do servidor
// (server/mods/cyberTraffic.js); aqui chega 'traffic.frame' ~10×/s com [id, x, z, giro, modelo, cor, altura, voador]
// por carro, e o cliente interpola entre os dois últimos quadros (sem atraso perceptível).
//  - Modelo leve: UMA malha por carro com 4 grupos de material (pintura, vidro escuro, pneus, luz emissiva). Os
//    materiais são compartilhados por cor (um por cor) e não há shader novo: MeshStandardMaterial, o mesmo programa
//    dos objetos do mapa. Sem sombra (castShadow desligado), sem luz real (só emissivo).
//  - Distância: carro além de 120 m da câmera não é desenhado (a simulação continua: é só o desenho).
//  - Só aparece na cena cyberpunk que a mesa está vendo (store.viewSceneId) e com 'Tráfego' ligado (ajustes do mestre,
//    room.state.settings.cyberAtmos.traffic; o servidor já manda quadros vazios quando está desligado).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR_SPECS } from '../vehicles/cars.js';

const KINDS = ['sedan', 'hatch', 'sports', 'suv', 'pickup', 'van', 'sedan'];
const COLORS = ['#7a1c22', '#2a4f8a', '#1f2a33', '#e8e8e4', '#c9ccd1', '#5a6b3a', '#d8a51c', '#3a3d42', '#8a2be2', '#0f5e4a', '#b5651d', '#f2f2ee'];
const SHOW_DIST = 120;      // m
const FRAME_MS = 100;       // período do servidor
const CULL_MS = 250;        // distância verificada 4×/s

export function install(app) {
  const S = {
    frame: null,            // { sceneId, t (ms), rows: Map(id → { fly, kind, color, x, z, yaw, y }) }
    prev: new Map(),        // id → posição do quadro anterior
    cars: new Map(),        // id → Mesh
    sid: null, group: null, geo: [], mats: null, t: 0, cullT: 0, stats: { shown: 0, total: 0 },
  };

  const mats = () => S.mats || (S.mats = {
    paint: COLORS.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.25 })),
    glass: new THREE.MeshStandardMaterial({ color: '#16202a', roughness: 0.15, metalness: 0.4 }),
    tyre: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff2a2a', emissiveIntensity: 1.4, roughness: 0.4 }),
    glow: new THREE.MeshStandardMaterial({ color: '#103050', emissive: '#40c8ff', emissiveIntensity: 1.2, roughness: 0.4 }),
  });

  /** Geometria de um modelo (uma por tipo): carroceria, cabine, rodas e faróis/lanternas em grupos de material. */
  function modelGeo(kind) {
    if (S.geo[kind]) return S.geo[kind];
    const spec = CAR_SPECS[KINDS[kind % KINDS.length]] || CAR_SPECS.sedan;
    const L = spec.L, W = spec.W, wb = spec.wb || L * 0.58;
    const parts = [[], [], [], []];
    const box = (w, h, d, x, y, z, g) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); parts[g].push(b); };
    box(W, 0.55, L, 0, 0.42, 0, 0);                              // carroceria (pintura)
    box(W * 0.86, 0.5, L * 0.5, 0, 0.92, -0.1 * L, 1);            // cabine (vidro escuro)
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {   // rodas
      const c = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 10); c.rotateZ(Math.PI / 2);
      c.translate(x * (W / 2 - 0.05), 0.33, z * wb / 2); parts[2].push(c);
    }
    box(W * 0.8, 0.12, 0.08, 0, 0.5, L / 2 + 0.02, 3);             // faróis
    box(W * 0.8, 0.12, 0.08, 0, 0.5, -L / 2 - 0.02, 3);            // lanternas
    // um grupo por material: cada entrada de `parts` vira um grupo (pintura, vidro, pneus, luz)
    const out = mergeGeometries(parts.map(list => mergeGeometries(list, false)), true);
    S.geo[kind] = out;
    return out;
  }

  function carMesh(row) {
    const kind = row.kind % KINDS.length;
    const color = row.color % COLORS.length;
    const m = mats();
    const lamp = row.fly ? m.glow : m.lamp;
    const mesh = new THREE.Mesh(modelGeo(kind), [m.paint[color], m.glass, m.tyre, lamp]);
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = true;
    return mesh;
  }

  function ensureGroup() {
    if (S.group && S.group.parent) return S.group;
    S.group = new THREE.Group();
    S.group.name = 'trafego-cyber';
    app.engine.scene.add(S.group);
    return S.group;
  }

  function clearCars() {
    for (const mesh of S.cars.values()) { S.group?.remove(mesh); }
    S.cars.clear();
    S.prev.clear();
    S.stats.shown = 0; S.stats.total = 0;
  }

  /** Cena cyberpunk com tráfego, vista agora? */
  const sceneOk = () => {
    const st = app.store;
    const sc = st?.scene;
    return !!(sc && sc.traffic && sc.traffic.nodes && sc.traffic.nodes.length && st.viewSceneId === S.frame?.sceneId);
  };

  app.socket.on('traffic.frame', m => {
    if (!m || !app.store) return;
    if (m.sceneId !== app.store.viewSceneId) return;
    // quadro anterior guarda a posição para interpolar
    const prevRows = S.frame?.sceneId === m.sceneId ? S.frame.rows : new Map();
    const rows = new Map();
    const c = m.c || [];
    // 9 números por carro: [id, x, z, giro, modelo, cor, altura, voador, velocidade]
    for (let i = 0; i + 8 < c.length; i += 9) {
      rows.set(c[i], { x: c[i + 1], z: c[i + 2], yaw: c[i + 3], kind: c[i + 4], color: c[i + 5], y: c[i + 6], fly: c[i + 7] === 1, v: c[i + 8] });
    }
    S.prev = new Map();
    for (const [id, r] of prevRows) S.prev.set(id, r);
    S.frame = { sceneId: m.sceneId, t: performance.now(), rows };
    S.stats.total = rows.size;
    if (!rows.size) clearCars();
  });

  // interpolação e desenho: a cada quadro do motor (barato: um Mesh por carro, sem alocação por quadro)
  const _p = new THREE.Vector3();
  app.frameHooks.push(dt => {
    const fr = S.frame;
    if (!fr || !app.engine?.scene) return;
    if (!sceneOk()) { if (S.cars.size) clearCars(); S.frame = null; return; }
    const group = ensureGroup();
    const now = performance.now();
    const a = Math.min(1, Math.max(0, (now - fr.t) / FRAME_MS));
    const cam = app.engine.camera?.position;
    const cull = (S.cullT += dt * 1000) >= CULL_MS;
    if (cull) S.cullT = 0;
    let shown = 0;
    // carros que sumiram do quadro saem da cena
    for (const [id, mesh] of S.cars) if (!fr.rows.has(id)) { group.remove(mesh); S.cars.delete(id); }
    for (const [id, r] of fr.rows) {
      let mesh = S.cars.get(id);
      if (!mesh) {
        mesh = carMesh(r);
        S.cars.set(id, mesh);
        group.add(mesh);
        if (app.scenes?.warmObject) app.scenes.warmObject(mesh)?.catch?.(() => { });
      }
      const p = S.prev.get(id) || r;
      const x = p.x + (r.x - p.x) * a, z = p.z + (r.z - p.z) * a, y = (p.y ?? 0) + ((r.y ?? 0) - (p.y ?? 0)) * a;
      const dyaw = Math.atan2(Math.sin(r.yaw - p.yaw), Math.cos(r.yaw - p.yaw));
      mesh.position.set(x, r.fly ? y : 0.04, z);
      mesh.rotation.set(0, p.yaw + dyaw * a, 0);
      if (cull && cam) {
        _p.set(x - cam.x, 0, z - cam.z);
        mesh.visible = _p.lengthSq() < SHOW_DIST * SHOW_DIST;
      }
      if (mesh.visible) shown++;
    }
    S.stats.shown = shown;
    group.updateMatrixWorld(true);
  });

  /** Chama fn(x, z, id) para cada carro do tráfego a até r metros de (x, z) — sem alocar (carro do jogador, física). */
  function forNear(x, z, r, fn) {
    const fr = S.frame;
    if (!fr || !sceneOk()) return;
    const r2 = r * r;
    for (const [id, q] of fr.rows) {
      if (q.fly) continue;
      const dx = q.x - x, dz = q.z - z;
      if (dx * dx + dz * dz <= r2) fn(q.x, q.z, id);
    }
  }

  app.trafficCyber = {
    get stats() { return { ...S.stats, sceneId: S.frame?.sceneId || null }; },
    /** Último quadro recebido (para teste): [[id, { x, z, yaw, kind, color, y, fly }], ...]. */
    get rows() { return S.frame ? [...S.frame.rows.entries()] : []; },
    /** Carros do tráfego perto de (x, z) (obstáculos do carro dos jogadores; ver vehicles/manager.js). */
    forNear,
    /** Limpa os carros desenhados (a simulação continua no servidor). */
    clear() { clearCars(); },
  };
}
