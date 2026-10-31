// Paisagem sonora (V5, pacote A):
//  - "ouvido" das músicas de área: onde a pessoa está na cena (foco da câmera orbital, a câmera em 1ª/3ª
//    pessoa ou o próprio token, conforme Áudio → Ouvinte) → app.audio.setEar;
//  - chuva/vento/trovão de fora ABAFADOS dentro de construções (item 100): teto acima do ouvido (mesmo raio
//    para cima do molhado dos tokens, water/wetness.js — telhado escondido pelo corte de andar também conta)
//    + paredes em volta (segmentos de som) → app.audio.setIndoor(0..1), com transição suave no motor
//    (câmera orbital muito afastada = visão geral do mapa: não abafa);
//  - volume "Fogo" no mixer pessoal (padrão 100%).
import * as THREE from 'three';
import { countCrossings } from '../shared/geometry.js';

// 8 direções levemente giradas: um raio exatamente pelo canto de duas paredes não "escapa" da sala
const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4 + 0.19), Math.sin(i * Math.PI / 4 + 0.19)]);
const WALL_REACH = 30; // m: até onde procura paredes em volta

export function install(app) {
  const st = app.store;
  if (app.settings.volumes && app.settings.volumes.fire == null) app.settings.volumes.fire = 1;
  app.audio.setVolumes(app.settings.volumes);

  const rc = new THREE.Raycaster();
  const UP = new THREE.Vector3(0, 1, 0);
  const origin = new THREE.Vector3();
  const ear = [0, 1.6, 0];
  let roofObjs = [], listT = 99, earT = 0, inT = 0;
  let last = { x: NaN, y: NaN, z: NaN, t: -99, k: 0 };
  let earScale = 1; // câmera orbital bem afastada (visão geral do mapa) = "ouve o mundo", sem abafar

  function refreshRoofs() {
    roofObjs = [];
    for (const v of app.scenes.views.values()) {
      const k = v.e?.kind;
      if ((k === 'prop' || k === 'model') && v.content) roofObjs.push(v.content);
    }
  }

  function computeEar() {
    const cam = app.engine.camera;
    earScale = 1;
    if (app.settings.listener === 'token') {
      for (const e of st.myTokens()) {
        const v = app.scenes.view(e.id);
        if (v) { ear[0] = v.displayPos.x; ear[1] = v.displayPos.y + 1.6; ear[2] = v.displayPos.z; return ear; }
      }
    }
    const mode = app.cameras.mode;
    if (mode === 'follow' || mode === 'free') { ear[0] = cam.position.x; ear[1] = cam.position.y; ear[2] = cam.position.z; }
    else { // orbital/iso: onde a câmera olha
      const t = app.cameras.target;
      ear[0] = t.x; ear[1] = t.y + 1.2; ear[2] = t.z;
      const d = cam.position.distanceTo(t);
      earScale = d <= 18 ? 1 : d >= 40 ? 0 : 1 - (d - 18) / 22;
    }
    return ear;
  }

  /** 0 = ao ar livre · 0,35 = só cobertura (toldo/árvore) · 1 = dentro de construção fechada. */
  function indoorAt(p) {
    const sc = st.scene;
    if (!sc) return 0;
    if (sc.environment?.sky === false) return 1;           // cena interna (masmorra, interior)
    const z = app.audio.zoneAt?.(p);
    if (z && z.preset !== 'forest') return 1;               // zona de reverb de sala/caverna
    origin.set(p[0], p[1] + 0.05, p[2]);
    rc.set(origin, UP);
    rc.far = 40;
    const roof = roofObjs.length > 0 && rc.intersectObjects(roofObjs, true).length > 0;
    if (!roof) return 0;
    let walls = 0;
    const segs = app.scenes.segments || [];
    for (const [dx, dz] of DIRS) if (countCrossings(p[0], p[2], p[0] + dx * WALL_REACH, p[2] + dz * WALL_REACH, segs, 'sound') > 0) walls++;
    return walls >= 6 ? 1 : walls >= 4 ? 0.75 : 0.35;
  }

  app.frameHooks.push(dt => {
    if (!st.state || !app.audio) return;
    if ((earT += dt) >= 0.1) {
      earT = 0;
      app.audio.setEar(computeEar());
    }
    if ((listT += dt) > 3) { listT = 0; refreshRoofs(); }
    if ((inT += dt) < 0.25) return;
    inT = 0;
    const w = app.audio._weather;
    if (!w || (w.rain <= 0 && w.wind <= 0)) { app.audio.setIndoor(0); return; } // sem clima: nada a abafar
    const now = app.engine.elapsed ?? performance.now() / 1000;
    // só refaz o teste se o ouvido andou (ou a cada 1,5 s: portas abrindo/fechando, telhado novo)
    if (!(Math.abs(ear[0] - last.x) + Math.abs(ear[2] - last.z) < 0.4 && Math.abs(ear[1] - last.y) < 0.4 && now - last.t < 1.5)) {
      last = { x: ear[0], y: ear[1], z: ear[2], t: now, k: indoorAt(ear) };
    }
    app.audio.setIndoor(last.k * earScale);
  });
  st.on('view.scene', () => { listT = 99; last.t = -99; });

  // depuração/testes: window.vtt.soundscape.indoorAt([x,y,z])
  app.soundscape = { indoorAt: p => { refreshRoofs(); return indoorAt(p); }, ear };
}
