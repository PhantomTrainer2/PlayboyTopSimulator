// Skate: shape de maple com lixa e kicktail, trucks de alumínio, rodas de uretano. O skatista fica
// em pé (pose/animação 'skate' desenhada pelo pacote A). W dá remadas, A/D inclinam, S freia com o pé,
// Espaço = ollie, Shift = manual (empina nas rodas de trás). Física em physics.js (type 'board').
import * as THREE from 'three';
import { PI, M, mat, geo, cyl, rbox, P, part, mergePart, ctex } from './kit.js';

function gripTex() {
  return ctex('skate-grip', 128, 256, (g, w, h) => {
    g.fillStyle = '#18191b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w * 0.15, h * 0.2); g.lineTo(w * 0.85, h * 0.32); g.stroke();
  }, { srgb: true });
}
function deckTex(color) {
  return ctex('skate-deck' + color, 256, 64, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText('VTT SK8', w / 2, h / 2 + 11);
  });
}

/** Shape com as pontas levantadas (kicktail), extrudado na largura. */
function deckGeo() {
  return geo('skate-deck', () => {
    const L = 0.8, W = 0.205, T = 0.013, tail = 0.13, kick = 0.055;
    const nx = 24, nz = 8;
    const pos = [], uv = [], idx = [];
    const zOf = i => -L / 2 + L * i / nx;
    const yOf = z => { const d = Math.abs(z) - (L / 2 - tail); return d > 0 ? (d / tail) ** 1.6 * kick : 0; };
    const halfW = z => { const e = Math.max(0, Math.abs(z) - (L / 2 - 0.1)) / 0.1; return W / 2 * Math.sqrt(Math.max(0.05, 1 - e * e)); };
    // topo e base
    for (const [side, dy] of [[1, T], [-1, 0]]) {
      const base = pos.length / 3;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
        const z = zOf(i), x = (j / nz * 2 - 1) * halfW(z);
        pos.push(x, yOf(z) + dy, z); uv.push(j / nz, i / nx);
      }
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const a = base + i * (nz + 1) + j, b = a + 1, c = a + nz + 1, d = c + 1;
        if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
    }
    // borda
    const base = pos.length / 3;
    const ring = [];
    for (let i = 0; i <= nx; i++) ring.push([zOf(i), 1]);
    for (let i = nx; i >= 0; i--) ring.push([zOf(i), -1]);
    for (const [z, s] of ring) { const x = s * halfW(z); pos.push(x, yOf(z) + T, z, x, yOf(z), z); uv.push(0, 0, 0, 1); }
    for (let k = 0; k < ring.length - 1; k++) { const a = base + k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

export function skateboard(p = {}) {
  const root = new THREE.Group();
  const parts = { lamps: {}, noWheelSet: true };
  const board = new THREE.Group(); board.name = 'board'; root.add(board);
  const deckY = 0.085;
  const topMat = mat('skate-top', () => new THREE.MeshStandardMaterial({ map: gripTex(), roughness: 0.95 }));
  const botMat = mat('skate-bot' + (p.color || '#d8432b'), () => new THREE.MeshStandardMaterial({ color: '#ffffff', map: deckTex(p.color || '#d8432b'), roughness: 0.55 }));
  // a mesma geometria com dois materiais: grupos por face (topo = lixa, resto = madeira pintada)
  const dg = deckGeo();
  if (!dg.groups.length) { const n = dg.index.count; const top = 24 * 8 * 6; dg.addGroup(0, top, 0); dg.addGroup(top, n - top, 1); }
  const deck = new THREE.Mesh(dg, [topMat, botMat]);
  deck.position.y = deckY; deck.castShadow = true; deck.receiveShadow = true;
  board.add(deck);
  const alu = M.alloy(), wheelM = M.matte(p.wheel || '#f2eee2', 0.55);
  const wheels = [];
  for (const z of [0.23, -0.23]) {
    P(board, rbox(0.06, 0.03, 0.08, 0.01), alu, 0, deckY - 0.016, z);            // base do truck
    P(board, rbox(0.17, 0.022, 0.03, 0.01), alu, 0, deckY - 0.04, z);            // eixo (hanger)
    P(board, cyl(0.012, 0.016, 0.03, 8), M.plastic('#e8b23a'), 0, deckY - 0.028, z + (z > 0 ? -0.02 : 0.02)); // amortecedor
    for (const s of [1, -1]) {
      const w = new THREE.Group(); w.position.set(s * 0.095, 0.027, z); board.add(w);
      P(w, cyl(0.027, 0.027, 0.032, 14), wheelM, 0, 0, 0, 0, 0, PI / 2);
      P(w, cyl(0.011, 0.011, 0.034, 8), alu, 0, 0, 0, 0, 0, PI / 2).castShadow = false;
      wheels.push(w);
    }
  }
  parts.animate = st => {
    // o personagem 'doll' (pacote A) já desenha a prancha sob os pés na animação 'skate'
    board.visible = !st.dollRider;
    const spin = st.speed / 0.027 * st.dt;
    for (const w of wheels) w.rotation.x += spin;
    // inclina o shape na direção da curva (os trucks esterçam)
    board.rotation.z += ((-st.steer * 0.12) - board.rotation.z) * Math.min(1, st.dt * 8);
  };
  const meta = {
    type: 'board', seats: [{ pos: [0, deckY + 0.015, 0], pose: 'skate', scale: 1, dy: 0, label: 'Skatista', exit: [0.45, 0, 0], standOn: true }],
    size: [0.24, 0.12, 0.82], wheelbase: 0.46, wheelR: 0.027,
    cam: { dist: 3.8, height: 1.7, look: 1.1 },
    phys: { maxSpeed: 9, accel: 2.2, brake: 3.5, grip: 7, steer: 0.5, jump: 3.6 },
    fuel: 0, hp: 15, sound: 'skate', horn: null, key: false, lights: false, signals: false, noTrunk: true,
    boxes: [], boardTime: 0.35, boardAnim: 'skate', exitAnim: null,
  };
  return { root, parts, meta };
}
