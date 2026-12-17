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
    sid: null, group: null, geo: [], fgeo: [], mats: null, t: 0, cullT: 0, stats: { shown: 0, total: 0 },
  };

  const mats = () => S.mats || (S.mats = {
    paint: COLORS.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.25 })),
    glass: new THREE.MeshStandardMaterial({ color: '#16202a', roughness: 0.15, metalness: 0.4 }),
    tyre: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff2a2a', emissiveIntensity: 1.4, roughness: 0.4 }),
    glow: new THREE.MeshStandardMaterial({ color: '#103050', emissive: '#40c8ff', emissiveIntensity: 1.2, roughness: 0.4 }),
    // W5: luzes dos voadores por silhueta (mesmo MeshStandardMaterial emissivo do 'glow': só muda a cor, sem programa novo)
    glowAmber: new THREE.MeshStandardMaterial({ color: '#3a2406', emissive: '#ffb02a', emissiveIntensity: 1.3, roughness: 0.4 }),
    glowMag: new THREE.MeshStandardMaterial({ color: '#40103a', emissive: '#ff40d0', emissiveIntensity: 1.2, roughness: 0.4 }),
    glowLime: new THREE.MeshStandardMaterial({ color: '#1c3410', emissive: '#9cff3a', emissiveIntensity: 1.2, roughness: 0.4 }),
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

  /** W5: 4 silhuetas de voador, escolhidas pelo 'modelo' do voador (o servidor sorteia entre os menos usados, por id): 0 sedã voador (luz ciano), 1 táxi com faixa amarela
   *  (luz âmbar, letreiro no teto), 2 van de carga (luz magenta), 3 moto/drone de entrega (luz verde). Mesmos 4 grupos de
   *  material do carro de chão (pintura, vidro, acabamento escuro no lugar dos pneus, luz) = mesmo nº de draw calls. */
  function flyGeo(shape) {
    if (S.fgeo[shape]) return S.fgeo[shape];
    const parts = [[], [], [], []];   // 0 pintura, 1 vidro, 2 acabamento escuro, 3 luz
    const box = (w, h, d, x, y, z, g) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); parts[g].push(b); };
    const pod = (r, h, x, y, z, g = 2) => { const c = new THREE.CylinderGeometry(r, r * 0.8, h, 10); c.translate(x, y, z); parts[g].push(c); };
    if (shape === 0) {                                  // sedã voador: baixo e largo, 4 propulsores, faixa de luz ao redor
      box(1.84, 0.4, 4.7, 0, 0.7, 0, 0); box(1.5, 0.22, 1.3, 0, 0.62, 2.4, 0);
      box(1.46, 0.44, 2.1, 0, 1.1, -0.35, 1);
      box(0.1, 0.34, 1.1, -0.9, 1.0, -2.0, 0); box(0.1, 0.34, 1.1, 0.9, 1.0, -2.0, 0);   // aletas traseiras
      for (const x of [-0.75, 0.75]) for (const z of [-1.5, 1.5]) pod(0.27, 0.22, x, 0.42, z);
      box(1.5, 0.1, 0.08, 0, 0.72, 2.8, 3); box(1.5, 0.1, 0.08, 0, 0.72, -2.38, 3); box(1.3, 0.05, 3.2, 0, 0.45, 0.2, 3);
    } else if (shape === 1) {                           // táxi: cabine alta, faixa preta nas laterais, letreiro no teto
      box(1.84, 0.5, 4.6, 0, 0.72, 0, 0); box(1.6, 0.5, 2.5, 0, 1.2, -0.2, 0);
      box(1.64, 0.36, 2.52, 0, 1.2, -0.2, 1);
      box(0.05, 0.16, 4.4, -0.93, 0.78, 0, 2); box(0.05, 0.16, 4.4, 0.93, 0.78, 0, 2);   // faixa lateral
      box(1.2, 0.04, 1.1, 0, 1.47, -0.2, 2);                                              // faixa xadrez no teto
      for (const x of [-0.75, 0.75]) for (const z of [-1.5, 1.5]) pod(0.26, 0.22, x, 0.42, z);
      box(0.6, 0.18, 0.26, 0, 1.58, -0.2, 3); box(1.4, 0.1, 0.08, 0, 0.8, 2.32, 3); box(1.4, 0.1, 0.08, 0, 0.8, -2.32, 3);
    } else if (shape === 2) {                           // van de carga: caixa alta atrás, cabine curta na frente, propulsores grandes
      box(2.0, 0.45, 5.6, 0, 0.62, 0, 0); box(2.0, 1.35, 3.6, 0, 1.52, -0.95, 0); box(1.9, 0.8, 1.5, 0, 1.15, 1.95, 0);
      box(1.7, 0.45, 0.9, 0, 1.3, 2.35, 1);
      box(0.06, 0.5, 2.8, -1.01, 1.5, -0.95, 2); box(0.06, 0.5, 2.8, 1.01, 1.5, -0.95, 2);   // faixa de carga
      for (const x of [-0.8, 0.8]) for (const z of [-1.9, 1.8]) pod(0.36, 0.26, x, 0.4, z);
      box(1.6, 0.14, 0.08, 0, 2.05, -2.77, 3); box(1.5, 0.1, 0.08, 0, 0.8, 2.72, 3); box(1.8, 0.05, 3.6, 0, 0.36, 0, 3);
    } else {                                            // moto/drone de entrega: casulo pequeno, 4 hélices, pacote pendurado
      box(0.8, 0.5, 1.9, 0, 0.95, 0, 0); box(0.7, 0.5, 0.8, 0, 0.4, -0.1, 0);               // casulo e pacote
      box(0.6, 0.3, 0.7, 0, 1.25, 0.45, 1);
      box(2.3, 0.06, 0.1, 0, 1.0, 0.55, 2); box(2.3, 0.06, 0.1, 0, 1.0, -0.55, 2);
      for (const x of [-1.15, 1.15]) for (const z of [-0.55, 0.55]) pod(0.45, 0.04, x, 1.06, z);
      box(0.5, 0.1, 0.08, 0, 0.98, 0.97, 3); box(0.5, 0.1, 0.08, 0, 0.98, -0.97, 3); box(0.6, 0.05, 0.6, 0, 0.12, -0.1, 3);
    }
    const out = mergeGeometries(parts.map(list => mergeGeometries(list, false)), true);
    S.fgeo[shape] = out;
    return out;
  }

  /** Malha de um voador: silhueta pelo 'modelo' que o servidor sorteia entre os menos usados (0–3); o táxi é sempre amarelo, as outras usam a cor sorteada. */
  function flyMesh(kind, color) {
    const m = mats();
    const shape = (kind >>> 0) % 4;
    const paint = shape === 1 ? m.paint[6] : m.paint[color % COLORS.length];
    const lamp = [m.glow, m.glowAmber, m.glowMag, m.glowLime][shape];
    return new THREE.Mesh(flyGeo(shape), [paint, m.glass, m.tyre, lamp]);
  }

  function carMesh(row, id) {
    const kind = row.kind % KINDS.length;
    const color = row.color % COLORS.length;
    const m = mats();
    const mesh = row.fly ? flyMesh(row.kind, color) : new THREE.Mesh(modelGeo(kind), [m.paint[color], m.glass, m.tyre, m.lamp]);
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
        mesh = carMesh(r, id);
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
        const R = SHOW_DIST * (mesh.visible ? 1.1 : 1); // V9 (1.1c): folga na saída (não pisca no limite)
        mesh.visible = _p.lengthSq() < R * R;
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
    /** Teste: malha de voador com a silhueta dada (0–3) e a cor dada (não entra na cena). */
    makeFlier(shape, color = 0) { return flyMesh(shape, color); },
    /** Limpa os carros desenhados (a simulação continua no servidor). */
    clear() { clearCars(); },
  };
}
