// Camada de dados 3D: canvas transparente sobre a tela, reprodução das animações gravadas
// pela simulação física (diceSim). Todos os clientes reproduzem exatamente a mesma rolagem.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { simulateRoll } from './diceSim.js';
import { getDieGeometry } from './diceMesh.js';
import { getDieMaterial, DICE_THEMES, listDiceThemes, disposeDiceThemeCache } from './diceThemes.js';
import { PHYSICAL_SIDES, getDieShape } from './diceGeometry.js';

export { DICE_THEMES, listDiceThemes, disposeDiceThemeCache, PHYSICAL_SIDES };

const HOLD_MS = 2500;   // tempo que os dados ficam parados na tela
const FADE_MS = 450;    // duração do sumiço
const DEFAULT_TRAY = [20, 12];
const FOV = 28; // FOV estreito: pouca distorção nas bordas (leitura clara da face)

const easeInCubic = t => t * t * t;

export class Dice3D {
  /** @param {HTMLElement} container elemento que recebe o canvas overlay */
  constructor(container = document.body) {
    this.container = container;
    this.enabled = true;
    this.groups = [];
    this._raf = 0;
    this._quality = 'high';

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    const canvas = renderer.domElement;
    canvas.classList.add('dice-layer');
    Object.assign(canvas.style, {
      position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
      pointerEvents: 'none', visibility: 'hidden',
    });
    container.appendChild(canvas);
    if (getComputedStyle(canvas).zIndex === 'auto') canvas.style.zIndex = '40';

    const scene = new THREE.Scene();
    this.scene = scene;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this._envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    scene.environment = this._envRT.texture;
    scene.environmentIntensity = 0.85;

    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a50, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-6, 22, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 4;
    scene.add(sun, sun.target);
    this.sun = sun;

    // chão invisível que só recebe sombra
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.32 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    this.camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.5, 400);
    this._fit(DEFAULT_TRAY);

    this._coreGeo = new THREE.IcosahedronGeometry(1, 2);
    this._coreMats = new Map();
    this._tmpQa = new THREE.Quaternion();
    this._tmpQb = new THREE.Quaternion();

    this._onResize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      this._fit(this._currentTray());
      if (this.groups.length) renderer.render(scene, this.camera);
    };
    window.addEventListener('resize', this._onResize);
    this._tick = this._tick.bind(this);
  }

  /** Dimensões da bandeja adequadas ao aspecto da tela local. */
  trayForViewport() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    if (aspect >= 1) return [Math.min(26, Math.max(12, 12 * aspect)), 12];
    return [12, Math.min(26, Math.max(12, 12 / aspect))];
  }

  /**
   * Simula a rolagem (síncrono). requests: [{ sides }] — 1 dado por request.
   * @returns {{ values:number[], anim:object|null }}
   */
  simulate(requests, opts = {}) {
    const [w, d] = this.trayForViewport();
    return simulateRoll(requests, { trayWidth: w, trayDepth: d, ...opts });
  }

  /**
   * Reproduz uma animação gravada. Resolve quando os dados param.
   * @param {object} anim resultado de simulate().anim (pode vir de outro cliente)
   * @param {{ theme?: string|object }} opts
   */
  play(anim, { theme } = {}) {
    if (!anim || !anim.dice || !anim.dice.length || !this.enabled) return Promise.resolve();
    return new Promise(resolve => {
      const group = new THREE.Group();
      const dice = [];
      const cores = [];
      for (const d of anim.dice) {
        const { material, core } = getDieMaterial(theme, d.kind);
        const mesh = new THREE.Mesh(getDieGeometry(d.kind), material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (core) {
          const coreMesh = new THREE.Mesh(this._coreGeo, this._coreMaterial(core.color));
          const r = getDieShape(d.kind).inradius * core.scale;
          coreMesh.scale.setScalar(r);
          coreMesh.userData.baseScale = r;
          mesh.add(coreMesh);
          cores.push(coreMesh);
        }
        group.add(mesh);
        dice.push({ mesh, frames: d.frames, n: Math.max(1, Math.floor(d.frames.length / 7)) });
      }
      const count = anim.count || Math.max(...dice.map(d => d.n));
      const entry = {
        group, dice, cores, resolve,
        fps: anim.fps || 30,
        count,
        tray: anim.tray || DEFAULT_TRAY,
        start: performance.now(),
        settled: false,
        settledAt: 0,
      };
      this._applyFrames(entry, 0);
      this.scene.add(group);
      this.groups.push(entry);
      this._fit(this._currentTray());
      this._start();
    });
  }

  /** Remove todos os dados imediatamente (resolve promessas pendentes). */
  clear() {
    for (const g of this.groups) {
      this.scene.remove(g.group);
      if (!g.settled) g.resolve();
    }
    this.groups = [];
    this._stop();
  }

  setEnabled(v) {
    this.enabled = !!v;
    if (!this.enabled) this.clear();
  }

  /** 'low' | 'medium' | 'high' */
  setQuality(q) {
    this._quality = q;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'low' ? 1 : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2));
    this.renderer.shadowMap.enabled = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this._onResize();
  }

  dispose() {
    this.clear();
    window.removeEventListener('resize', this._onResize);
    this._coreGeo.dispose();
    for (const m of this._coreMats.values()) m.dispose();
    this._envRT.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------- internos ----------

  _coreMaterial(color) {
    if (!this._coreMats.has(color)) {
      this._coreMats.set(color, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), toneMapped: false }));
    }
    return this._coreMats.get(color);
  }

  _currentTray() {
    let w = DEFAULT_TRAY[0], d = DEFAULT_TRAY[1];
    if (this.groups.length) {
      w = 0; d = 0;
      for (const g of this.groups) { w = Math.max(w, g.tray[0]); d = Math.max(d, g.tray[1]); }
    }
    return [w, d];
  }

  /** Posiciona a câmera para enquadrar a bandeja no viewport. */
  _fit([w, d]) {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const cam = this.camera;
    cam.aspect = aspect;
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const margin = 1.12;
    const h = Math.max((d / 2) * margin / tanV, (w / 2) * margin / (tanV * aspect));
    cam.position.set(0, h, h * 0.16);
    cam.lookAt(0, 0, 0);
    cam.near = Math.max(0.5, h * 0.2);
    cam.far = h * 3;
    cam.updateProjectionMatrix();
    const s = this.sun.shadow.camera;
    const ext = Math.max(w, d) * 0.75;
    s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext;
    s.near = 1; s.far = 60;
    s.updateProjectionMatrix();
  }

  _applyFrames(g, t) {
    const qa = this._tmpQa, qb = this._tmpQb;
    for (const d of g.dice) {
      const f = d.frames;
      const tt = Math.min(t, d.n - 1);
      const i = Math.floor(tt);
      const j = Math.min(i + 1, d.n - 1);
      const a = tt - i;
      const ia = i * 7, ib = j * 7;
      d.mesh.position.set(
        f[ia] + (f[ib] - f[ia]) * a,
        f[ia + 1] + (f[ib + 1] - f[ia + 1]) * a,
        f[ia + 2] + (f[ib + 2] - f[ia + 2]) * a,
      );
      qa.set(f[ia + 3], f[ia + 4], f[ia + 5], f[ia + 6]).normalize();
      qb.set(f[ib + 3], f[ib + 4], f[ib + 5], f[ib + 6]).normalize();
      d.mesh.quaternion.slerpQuaternions(qa, qb, a);
    }
  }

  _start() {
    this.renderer.domElement.style.visibility = 'visible';
    if (!this._raf) this._raf = requestAnimationFrame(this._tick);
  }

  _stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    this.renderer.clear();
    this.renderer.domElement.style.visibility = 'hidden';
  }

  _tick(now) {
    this._raf = 0;
    now = performance.now();
    for (let k = this.groups.length - 1; k >= 0; k--) {
      const g = this.groups[k];
      if (!g.settled) {
        const t = (now - g.start) / 1000 * g.fps;
        this._applyFrames(g, t);
        if (t >= g.count - 1) {
          g.settled = true;
          g.settledAt = now;
          g.resolve();
        }
      } else {
        const held = now - g.settledAt;
        if (held > HOLD_MS) {
          const k2 = Math.min(1, (held - HOLD_MS) / FADE_MS);
          const s = 1 - easeInCubic(k2);
          for (const d of g.dice) d.mesh.scale.setScalar(Math.max(0.001, s));
          if (k2 >= 1) {
            this.scene.remove(g.group);
            this.groups.splice(k, 1);
            continue;
          }
        }
      }
      // pulsação do núcleo mágico
      for (const c of g.cores) c.scale.setScalar(c.userData.baseScale * (0.92 + 0.1 * Math.sin(now * 0.006 + c.id)));
    }
    if (!this.groups.length) { this._stop(); return; }
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(this._tick);
  }
}

/** Conveniência: simula + reproduz localmente e devolve os valores ao fim da animação. */
export async function rollDice(requests, dice3d, { theme } = {}) {
  const { values, anim } = dice3d.simulate(requests);
  await dice3d.play(anim, { theme });
  return { values, anim };
}
