// V9 (3.2e): lentes acesas dos semáforos e dos bonecos de pedestre. UMA InstancedMesh para a cena (material luminoso sem
// iluminação, cor HDR por instância: o bloom existente faz o brilho), sem sombra e sem luz real. O estado sai do relógio
// único (shared/trafficLights.js) com a hora do servidor — a mesma conta que para os carros — e do nó do grafo de ruas
// (scene.traffic): custo de rede zero. Confere 4×/s e só reescreve a instância que mudou.
//  - Poste tombado, quebrado, apagado (escondido) ou fora do alcance do LOD: sem lente.
//  - Modo do mestre (settings.traffic.lights): 'flash' = amarelo piscando; 'off' = tudo apagado.
//  - Mapa salvo sem grafo: sem nó por perto, todos usam o deslocamento 0 (piscam juntos, mas cumprem o ciclo).
import * as THREE from 'three';
import { signalHeads, pedHeads } from '../build/streetFurniture.js';
import { stateOf, canWalk, nearestNode, lightMode } from '../shared/trafficLights.js';

const CHECK_MS = 250, SCAN_MS = 1500, FLASH_MS = 500;
// intensidade HDR por cor: o vermelho e o amarelo altos perdiam a cor no mapeamento de tons (viravam um disco quase branco)
const HDR = { R: 1.8, Y: 2.4, G: 5.5 };
const COLOR = { G: '#30ff60', Y: '#ffb020', R: '#ff2a1a' };
const DROP = { R: 0, Y: 1, G: 2 }; // posição da lente na cabeça (de cima para baixo)
const PED_R = 0.085;

export function install(app) {
  const S = { mesh: null, cap: 0, heads: [], sid: null, scanAt: 0, checkAt: 0, ready: false, warming: null, lit: 0 };
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const geo = new THREE.CylinderGeometry(1, 1, 1, 12);
  const colors = {};
  for (const k in COLOR) colors[k] = new THREE.Color(COLOR[k]).multiplyScalar(HDR[k]);
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _q = new THREE.Quaternion();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  function makeMesh(cap) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.name = 'semaforos';
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    for (let i = 0; i < cap; i++) m.setMatrixAt(i, ZERO);
    m.instanceMatrix.needsUpdate = true;
    m.castShadow = false; m.receiveShadow = false;
    m.frustumCulled = false; // as instâncias cobrem a cidade inteira: a esfera em cache ficaria velha
    m.raycast = () => { };   // não entra no clique nem na seleção
    return m;
  }

  /** Malha com pelo menos `n` instâncias, já com o programa compilado (fora do quadro) antes de entrar na cena. */
  function ensureMesh(n) {
    if (S.mesh && n <= S.cap) return true;
    if (S.warming) return false;
    const cap = Math.max(512, Math.ceil(n / 256) * 256), m = makeMesh(cap);
    S.warming = Promise.resolve(app.scenes.warmObject?.(m)).catch(() => { }).then(() => {
      if (S.mesh) { app.engine.scene.remove(S.mesh); S.mesh.dispose(); }
      S.mesh = m; S.cap = cap; S.warming = null;
      for (const h of S.heads) h.key = null;
      app.engine.scene.add(m);
    });
    return false;
  }
  app.scenes?.addWarmer?.('semaforos', () => (S.mesh ? app.scenes.warmObject(S.mesh) : null));

  /** Relê os postes da cena: uma instância por cabeça (carro) e uma por boneco de pedestre. */
  function scan() {
    const sc = app.store.scene, list = [];
    const prev = new Map(S.heads.map(h => [h.sig, h]));
    for (const id in sc?.entities || {}) {
      const e = sc.entities[id];
      if (e.kind !== 'prop' || (e.primitive !== 'pack:street-corner' && e.primitive !== 'pack:traffic-light')) continue;
      const car = signalHeads(e);
      if (!car.length) continue;
      const node = nearestNode(sc.traffic, e.position[0], e.position[2]);
      for (const [ped, h] of car.map(h => [false, h]).concat(pedHeads(e).map(h => [true, h]))) {
        const sig = `${id}|${ped ? 'p' : 'c'}|${h.x.toFixed(3)}|${h.y.toFixed(3)}|${h.z.toFixed(3)}|${h.ry.toFixed(3)}`;
        const o = prev.get(sig);
        list.push({ ...h, id, ped, sig, node, key: o && o.i === list.length ? o.key : null, i: list.length, state: o?.state ?? 'OFF' });
      }
    }
    for (let i = list.length; i < S.heads.length && S.mesh && i < S.cap; i++) { S.mesh.setMatrixAt(i, ZERO); S.mesh.instanceMatrix.needsUpdate = true; }
    S.heads = list;
  }

  /** O poste desta cabeça está de pé e desenhado? */
  function shown(id) {
    const e = app.store.scene?.entities?.[id];
    if (!e || e.hidden || e.wreck || e.interact?.state === 'destroyed') return false;
    const v = app.scenes.view(id);
    return !!v && !v._lodHidden && !!v.root.parent && v.root.visible && v.content?.visible !== false;
  }

  function update() {
    const sc = app.store.scene;
    if (!ensureMesh(S.heads.length || 1)) return;
    const mesh = S.mesh, now = app.socket.serverNow?.() ?? Date.now();
    const mode = lightMode(app.store.state?.settings, sc?.traffic);
    const flashOn = Math.floor(now / FLASH_MS) % 2 === 0;
    let dirty = false, lit = 0, last = null, up = false;
    for (const h of S.heads) {
      if (h.id !== last) { last = h.id; up = shown(h.id); }
      let st = 'OFF', drop = 0;
      if (up && mode !== 'off') {
        if (h.ped) st = mode === 'auto' ? (canWalk(h.node, h.axisRua, now) ? 'G' : 'R') : 'OFF';
        else {
          st = stateOf(h.node, h.axis, now, mode);
          if (st === 'FLASH') { st = flashOn ? 'Y' : 'OFF'; drop = DROP.Y; }
          else if (st !== 'OFF') drop = DROP[st];
        }
      }
      h.state = st;
      if (st !== 'OFF') lit++;
      const key = st + drop;
      if (h.key === key) continue;
      h.key = key; dirty = true;
      if (st === 'OFF') { mesh.setMatrixAt(h.i, ZERO); continue; }
      _n.set(Math.sin(h.ry), 0, Math.cos(h.ry));
      const r = h.ped ? PED_R : h.r;
      _p.set(h.x, h.y - (h.ped ? 0 : drop * h.step), h.z);
      _m.makeRotationFromQuaternion(_q.setFromUnitVectors(_up, _n)).scale(_s.set(r, h.ped ? 0.025 : 0.042, r)).setPosition(_p);
      mesh.setMatrixAt(h.i, _m);
      mesh.setColorAt(h.i, colors[st]);
    }
    mesh.count = Math.max(1, S.heads.length);
    mesh.visible = S.heads.length > 0; // cena sem semáforo: nenhum desenho
    S.lit = lit;
    if (dirty) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
  }

  app.frameHooks.push(() => {
    if (!app.engine?.scene || !app.scenes || !app.store) return;
    const t = performance.now(), sid = app.store.viewSceneId;
    if (sid !== S.sid) { S.sid = sid; S.heads = []; S.scanAt = 0; if (S.mesh) { for (let i = 0; i < S.cap; i++) S.mesh.setMatrixAt(i, ZERO); S.mesh.instanceMatrix.needsUpdate = true; } }
    if (t >= S.scanAt) { S.scanAt = t + SCAN_MS; scan(); S.checkAt = 0; }
    if (t < S.checkAt) return;
    S.checkAt = t + CHECK_MS;
    if (S.heads.length || S.mesh) update();
    else ensureMesh(1); // aquece cedo: o primeiro semáforo não compila em quadro de jogo
  });

  app.trafficLights = {
    get stats() { return { heads: S.heads.length, lit: S.lit, ready: !!S.mesh }; },
    /** Para teste: cada lâmpada com o estado desenhado agora. */
    get heads() { return S.heads.map(h => ({ id: h.id, ped: h.ped, axis: h.ped ? h.axisRua : h.axis, state: h.state, x: h.x, y: h.y, z: h.z, ry: h.ry, node: h.node, i: h.i })); },
    /** Para teste: cor e posição gravadas na instância i da malha. */
    instance(i) {
      if (!S.mesh) return null;
      const m = new THREE.Matrix4(), c = new THREE.Color();
      S.mesh.getMatrixAt(i, m); S.mesh.getColorAt(i, c);
      const p = new THREE.Vector3().setFromMatrixPosition(m);
      return { pos: p.toArray(), color: c.toArray(), scale: m.elements[0] !== 0 || m.elements[1] !== 0 || m.elements[2] !== 0 };
    },
  };
}
