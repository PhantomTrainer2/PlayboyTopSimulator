// V8 (Cyber 9, item 3): moradores como tokens por proximidade nos prédios baixos e médios do cyberpunk.
// Só no cliente: figuras efêmeras locais (sem entidade no servidor, sem nada salvo). A menos de 35 m da câmera
// aparecem até 12 moradores, cada um como busto na janela acesa (debruçado no peitoril): cabelo, camisa, braços e
// implante LED na têmpora, com atividade: olhando pela janela, fumando, dançando, cozinhando ou consertando implante.
// Despawn ao passar de 42 m (histerese). Determinístico por prédio e janela: a mesma pessoa aparece no mesmo lugar.
// Zero custo longe: nenhum objeto existe fora do raio. Materiais padrão compartilhados (mesmo programa dos prédios).
import * as THREE from 'three';

const NEAR = 35, FAR = 42, MAX = 12;   // m e número máximo de figuras ao mesmo tempo
const FLOORS_MAX = 8;                  // prédios com até 8 andares (baixos e médios)
const OCC = 0.4;                       // fração das janelas acesas com morador
const TICK_MS = 250;                   // reavaliação da proximidade (4×/s)
const SCAN_MS = 1000;                  // procura de prédios novos na cena

const ACTS = ['look', 'smoke', 'dance', 'cook', 'repair'];
const SHIRTS = ['#2b2f3a', '#7a1c22', '#1f5c6b', '#c9ccd1', '#5a2a7a', '#d8a51c'];
const HAIR = ['#0d0d10', '#3a2a22', '#d9e0ea'];
const IMPLANT = ['#00e5ff', '#ff2fb0', '#b6ff00'];

/** Hash de texto (FNV-1a) e gerador pequeno (mulberry32): mesma sequência para a mesma chave. */
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function install(app) {
  const S = {
    sid: null, count: -1, slots: [], active: new Map(), group: null, cullT: 0, scanT: 0, mats: null, geo: null,
  };

  // geometria e materiais compartilhados (criados na primeira vez; nunca descartados)
  function shared() {
    if (S.geo) return S;
    const boxG = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
    S.geo = {
      torso: boxG(0.42, 0.5, 0.26, 0, 0.25, 0),
      head: new THREE.SphereGeometry(0.13, 10, 8).translate(0, 0.72, 0),
      hair: boxG(0.28, 0.08, 0.26, 0, 0.84, -0.01),
      arm: boxG(0.1, 0.42, 0.1, 0, -0.21, 0),       // articulada no ombro (origem = ombro)
      implant: boxG(0.035, 0.03, 0.07, 0, 0, 0),
      ember: boxG(0.02, 0.02, 0.02, 0, 0, 0),
    };
    S.mats = {
      skin: new THREE.MeshStandardMaterial({ color: '#c69076', roughness: 0.6 }),
      shirt: SHIRTS.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })),
      hair: HAIR.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })),
      implant: IMPLANT.map(c => new THREE.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 2.2, roughness: 0.4 })),
      ember: new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff7a1a', emissiveIntensity: 2.4, roughness: 0.9 }),
    };
    return S;
  }

  /** Prédios baixos/médios com pele de janelas acesas (entidade 'pack:cyber-facade'): janelas ocupadas por moradores. */
  function scanScene(sc) {
    const slots = [];
    for (const e of Object.values(sc.entities || {})) {
      if (e.primitive !== 'pack:cyber-facade') continue;
      const h = +e.params?.h || 0, w = +e.params?.w || 0;
      const floors = Math.round(h / 3);
      if (floors < 1 || floors > FLOORS_MAX || w < 3) continue;
      const ry = e.rotation?.[1] || 0, n = [Math.sin(ry), Math.cos(ry)], t = [Math.cos(ry), -Math.sin(ry)];
      const base = +e.params.base || e.position[1] || 0;
      const cols = Math.max(1, Math.floor(w / 3)), sp = w / cols;
      for (let f = 0; f < floors; f++) for (let i = 0; i < cols; i++) {
        const key = e.id + ':' + f + ':' + i;
        const r = rngOf(hashStr(key));
        if (r() >= OCC) continue;
        const u = (i - (cols - 1) / 2) * sp;
        const x = e.position[0] + t[0] * u + n[0] * 0.14, z = e.position[2] + t[1] * u + n[1] * 0.14;
        const act = ACTS[Math.floor(r() * ACTS.length)];
        slots.push({
          key, x, z, y: base + f * 3 + 1.0, ry,
          act, shirt: Math.floor(r() * SHIRTS.length), hair: Math.floor(r() * HAIR.length), imp: Math.floor(r() * IMPLANT.length),
          ph: r() * 6.283, tilt: r() * 0.4 - 0.2,
        });
      }
    }
    return slots;
  }

  function makeFigure(s) {
    const { geo, mats } = shared();
    const g = new THREE.Group();
    const head = new THREE.Group(); head.position.y = 0; g.add(head);
    const torso = new THREE.Mesh(geo.torso, mats.shirt[s.shirt]); g.add(torso);
    const hd = new THREE.Mesh(geo.head, mats.skin); head.add(hd);
    const hr = new THREE.Mesh(geo.hair, mats.hair[s.hair]); head.add(hr);
    const imp = new THREE.Mesh(geo.implant, mats.implant[s.imp]); imp.position.set(0.13, 0.74, 0.02); head.add(imp);
    const armL = new THREE.Mesh(geo.arm, mats.shirt[s.shirt]); armL.position.set(-0.27, 0.5, 0); g.add(armL);
    const armR = new THREE.Mesh(geo.arm, mats.shirt[s.shirt]); armR.position.set(0.27, 0.5, 0); g.add(armR);
    const ember = new THREE.Mesh(geo.ember, mats.ember); ember.visible = s.act === 'smoke'; ember.position.set(0.02, -0.46, 0.04); armR.add(ember);
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = s.ry;
    return { g, head, torso, armL, armR, imp, ember, s };
  }

  /** Movimento de cada atividade (só a pose; a posição do prédio não muda). */
  function animate(f, t) {
    const { s, head, torso, armL, armR, imp, ember } = f;
    const k = t + s.ph;
    head.rotation.set(s.tilt, 0, 0); armL.rotation.set(-1.2, 0, 0.1); armR.rotation.set(-1.2, 0, -0.1);
    torso.position.y = 0;
    imp.scale.setScalar(1 + 0.25 * Math.sin(k * 3)); // pulso do LED (escala: o material é compartilhado)
    ember.scale.setScalar(1);
    switch (s.act) {
      case 'look': head.rotation.y = Math.sin(k * 0.5) * 0.7; break;                       // olha para a rua
      case 'smoke': { const up = Math.sin(k * 0.7) > 0.4; armR.rotation.x = up ? -2.1 : -0.9; ember.scale.setScalar(0.9 + 0.5 * Math.sin(k * 9)); head.rotation.y = up ? 0.25 : 0; break; } // fuma
      case 'dance': torso.position.y = Math.abs(Math.sin(k * 4)) * 0.05; armL.rotation.x = -2.6 + 0.4 * Math.sin(k * 6); armR.rotation.x = -2.6 + 0.4 * Math.sin(k * 6 + 1.5); head.rotation.y = Math.sin(k * 2) * 0.3; break; // dança
      case 'cook': armR.rotation.x = -0.9 + 0.35 * Math.sin(k * 2.2); armL.rotation.x = -0.7; head.rotation.x = s.tilt + 0.3; break; // cozinha (mexe a panela)
      case 'repair': head.rotation.x = 0.35; armR.rotation.x = -2.3 + 0.15 * Math.sin(k * 5); imp.scale.setScalar(Math.sin(k * 12) > 0 ? 1.6 : 0.8); break; // conserta implante
    }
  }

  function clearAll() {
    if (S.group) { for (const f of S.active.values()) S.group.remove(f.g); }
    S.active.clear();
  }

  app.frameHooks.push(dt => {
    const st = app.store;
    const sc = st?.scene;
    const cyber = !!(sc && sc.environment?.cyberAtmos) && !globalThis.__cyNoRes; // __cyNoRes: só para o A/B de orçamento
    if (!cyber || !app.engine?.scene) { if (S.active.size) clearAll(); S.sid = null; return; }
    // a cena (ou o número de entidades) mudou: reconstrói a lista de janelas
    S.scanT += dt * 1000;
    const n = Object.keys(sc.entities || {}).length;
    if (S.scanT >= SCAN_MS && (st.viewSceneId !== S.sid || n !== S.count)) {
      S.scanT = 0; S.sid = st.viewSceneId; S.count = n; S.slots = scanScene(sc); clearAll();
    }
    if (!S.slots.length) return;
    if (!S.group || !S.group.parent) { S.group = new THREE.Group(); S.group.name = 'moradores-cyber'; app.engine.scene.add(S.group); }
    const cam = app.engine.camera?.position;
    if (!cam) return;
    S.cullT += dt * 1000;
    if (S.cullT < TICK_MS) { animateAll(performance.now() / 1000); return; }
    S.cullT = 0;
    // alvo: as janelas mais próximas dentro de NEAR (quem já está em cena fica até FAR, sem piscar)
    const cand = [];
    for (const s of S.slots) {
      const dx = s.x - cam.x, dz = s.z - cam.z, d = Math.hypot(dx, dz);
      const on = S.active.has(s.key);
      if (d < NEAR || (on && d < FAR)) cand.push([on ? d - 3 : d, s]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const want = new Set();
    for (const [, s] of cand) { if (want.size >= MAX) break; want.add(s.key); }
    for (const [key, f] of S.active) if (!want.has(key)) { S.group.remove(f.g); S.active.delete(key); }
    for (const s of S.slots) if (want.has(s.key) && !S.active.has(s.key)) { const f = makeFigure(s); S.group.add(f.g); S.active.set(s.key, f); }
    animateAll(performance.now() / 1000);
  });

  function animateAll(t) { for (const f of S.active.values()) animate(f, t); }

  app.moradoresCyber = {
    get stats() { return { active: S.active.size, slots: S.slots.length, sceneId: S.sid }; },
  };
}
