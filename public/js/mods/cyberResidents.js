// V8 (Cyber 9, item 3): moradores como tokens por proximidade nos prédios baixos e médios do cyberpunk.
// Só no cliente: figuras efêmeras locais (sem entidade no servidor, sem nada salvo). A menos de 35 m da câmera
// aparecem até 12 moradores, cada um como busto na janela acesa (debruçado no peitoril): cabelo, camisa, braços e
// implante LED na têmpora, com atividade: olhando pela janela, fumando, dançando, cozinhando ou consertando implante.
// Despawn ao passar de 42 m (histerese). Determinístico por prédio e janela: a mesma pessoa aparece no mesmo lugar.
// Zero custo longe: nenhum objeto existe fora do raio. Materiais padrão compartilhados (mesmo programa dos prédios).
// W4 (cyber, item 2): moradores só nas janelas acesas de verdade (entidades 'window' com lit, geradas por themeCity.js) ou nas
// células acesas da pele 'cyber-facade' que as cobre, dos andares de cima (o térreo é vitrine/loja), sem encostar em letreiro/LED/AC.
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
      torso: boxG(0.42, 1.05, 0.26, 0, -0.025, 0),   // W4 (cyber, item 2): desce até o peitoril da janela (antes 0,5 flutuava)
      head: new THREE.SphereGeometry(0.13, 10, 8).translate(0, 0.72, 0),
      hair: boxG(0.28, 0.08, 0.26, 0, 0.84, -0.01),
      arm: boxG(0.1, 0.42, 0.1, 0, -0.21, 0),       // articulada no ombro (origem = ombro)
      implant: boxG(0.035, 0.03, 0.07, 0, 0, 0),
      ember: boxG(0.02, 0.02, 0.02, 0, 0, 0),
    };
    S.mats = {
      // W4 (cyber, item 2): leve emissivo da própria cor = luz de fundo da janela acesa (sem luz nova, mesmo programa)
      skin: new THREE.MeshStandardMaterial({ color: '#c69076', roughness: 0.6, emissive: '#c69076', emissiveIntensity: 0.08 }),
      shirt: SHIRTS.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, emissive: c, emissiveIntensity: 0.1 })),
      hair: HAIR.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: 0.03 })),
      implant: IMPLANT.map(c => new THREE.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 2.2, roughness: 0.4 })),
      ember: new THREE.MeshStandardMaterial({ color: '#300', emissive: '#ff7a1a', emissiveIntensity: 2.4, roughness: 0.9 }),
    };
    return S;
  }

  /** Janelas acesas dos andares de cima (entidade 'window' com lit, level >= 1; o térreo é vitrine/loja e fica de fora).
   *  W4 (cyber, item 2): a pele 'pack:cyber-facade' agora é desenhada à frente da parede (cyberTowers.js, SKIN_Z) e cobre as janelas
   *  reais dessa face a partir do 1º andar. Nessas faces os moradores usam as células acesas da PRÓPRIA pele (skinLayout, a mesma
   *  conta que desenha a pele), em pé à frente do vidro; as janelas reais cobertas pela pele são descartadas. Nas demais paredes
   *  (sem pele) valem as janelas reais, no plano da parede. O busto fica no vão, logo à frente do vidro (o vidro aceso é quase
   *  opaco: atrás dele o morador sumiria) e com o torso terminando no peitoril (a parede abaixo fecha o corpo, sem flutuar).
   *  Normal para fora = perpendicular do segmento, virada para longe do centro do prédio (caixa das paredes do mesmo
   *  groupId); só janelas na borda dessa caixa (parede externa). Sem encostar em letreiro, LED, holograma ou ar-condicionado. */
  function scanScene(sc) {
    const slots = [], ents = Object.values(sc.entities || {});
    const obst = [];   // letreiros animados, letreiros/LED/hologramas de quadra e ar-condicionado: { x, y, z, hw, hh }
    const box = new Map();   // groupId -> caixa das paredes
    for (const e of ents) {
      if (e.primitive === 'pack:neon-anim') obst.push({ x: e.position[0], y: e.position[1] + (+e.params?.y || 3.5), z: e.position[2], hw: (+e.params?.w || 3.2) / 2 + 0.3, hh: 0.7 });
      else if (e.primitive === 'pack:ac-unit') obst.push({ x: e.position[0], y: e.position[1] + 0.4, z: e.position[2], hw: 0.9, hh: 0.6 });
      else if (e.primitive === 'pack:cy-blockfx' && Array.isArray(e.params?.items)) { const it = e.params.items; for (let k = 0; k + 7 < it.length; k += 8) obst.push({ x: it[k], y: it[k + 1], z: it[k + 2], hw: it[k + 3] / 2 + 0.3, hh: it[k + 4] / 2 + 0.3 }); }
      else if (e.kind === 'wall' && e.groupId && e.a && e.b) {
        const b = box.get(e.groupId) || { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
        for (const p of [e.a, e.b]) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.z0 = Math.min(b.z0, p[1]); b.z1 = Math.max(b.z1, p[1]); }
        box.set(e.groupId, b);
      }
    }
    const blocked = (mx, mz, nx, nz, wy) => { const tx = -nz, tz = nx; return obst.some(o => Math.abs((o.x - mx) * nx + (o.z - mz) * nz) < 1.6 && Math.abs((o.x - mx) * tx + (o.z - mz) * tz) < o.hw + 0.55 && Math.abs(o.y - (wy + 0.2)) < o.hh + 1.0); };
    // W4 (cyber, item 2): peles de fachada (mesma geometria de cyberTowers.js); sem o módulo carregado ainda, só as janelas reais
    const skins = [];
    const facades = ents.filter(e => e.primitive === 'pack:cyber-facade' && (+e.params?.h || 0) >= 6.5);
    if (facades.length && !S.skinMod) loadSkinMod();
    if (S.skinMod) for (const e of facades) {
      const L = S.skinMod.skinLayout(e.params?.w, e.params?.h);
      if (!L) continue;
      const ry = e.rotation?.[1] || 0, n = [Math.sin(ry), Math.cos(ry)], t = [Math.cos(ry), -Math.sin(ry)], y0 = (+e.position[1] || 0) + 0.0;
      skins.push({ e, L, n, t, y0 });
      const front = S.skinMod.SKIN_Z + 0.14;   // à frente do vidro da pele
      for (const c of L.cells) {
        if (!c.lit) continue;
        const key = e.id + ':' + c.u.toFixed(2) + ':' + c.y.toFixed(1), r = rngOf(hashStr(key));
        if (r() >= OCC) continue;
        const wy = y0 + c.y + 0.9 + 0.5;   // base do torso: peitoril da pele (30% do andar) + meio busto, igual às janelas reais
        const mx = e.position[0] + t[0] * c.u + n[0] * front, mz = e.position[2] + t[1] * c.u + n[1] * front;
        // letreiro/LED da própria fachada
        if (L.rects.some(q => Math.abs(q.u - c.u) < q.hw + 0.9 && Math.abs((y0 + q.y) - (wy + 0.2)) < q.hh + 1.0)) continue;
        if (blocked(mx, mz, n[0], n[1], wy)) continue;
        const act = ACTS[Math.floor(r() * ACTS.length)];
        slots.push({
          key, x: mx, z: mz, y: wy, ry,
          act, shirt: Math.floor(r() * SHIRTS.length), hair: Math.floor(r() * HAIR.length), imp: Math.floor(r() * IMPLANT.length),
          ph: r() * 6.283, tilt: r() * 0.4 - 0.2,
        });
      }
    }
    for (const e of ents) {
      if (e.kind !== 'window' || !e.lit || (e.level | 0) < 1 || !e.a || !e.b) continue;
      if (e.state === 'broken' || e.state === 'destroyed') continue;
      const b = box.get(e.groupId);
      if (!b) continue;
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz);
      if (len < 1.0) continue;
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
      let nx = -dz / len, nz = dx / len;
      if (nx * (mx - (b.x0 + b.x1) / 2) + nz * (mz - (b.z0 + b.z1) / 2) < 0) { nx = -nx; nz = -nz; }
      // parede externa: o meio da janela fica na borda da caixa do prédio
      if (Math.min(Math.abs(mx - b.x0), Math.abs(mx - b.x1), Math.abs(mz - b.z0), Math.abs(mz - b.z1)) > 0.6) continue;
      const key = e.id;
      const r = rngOf(hashStr(key));
      if (r() >= OCC) continue;
      const sill = e.sill ?? 0.9, wy = (e.bottom || 0) + sill + 0.5;   // base do torso na altura do peitoril
      // W4 (cyber, item 2): janela real coberta por uma pele de fachada (mesmo plano, dentro da largura, do 1º andar para cima): a pele é o que se vê
      if (skins.some(k => { const dx = mx - k.e.position[0], dz = mz - k.e.position[2]; return Math.abs(dx * k.n[0] + dz * k.n[1]) < 0.6 && Math.abs(dx * k.t[0] + dz * k.t[1]) < k.L.w / 2 && (e.bottom || 0) > k.y0 + 2.5; })) continue;
      if (blocked(mx, mz, nx, nz, wy)) continue;
      const act = ACTS[Math.floor(r() * ACTS.length)];
      slots.push({
        key, x: mx + nx * 0.06, z: mz + nz * 0.06, y: wy, ry: Math.atan2(nx, nz),
        act, shirt: Math.floor(r() * SHIRTS.length), hair: Math.floor(r() * HAIR.length), imp: Math.floor(r() * IMPLANT.length),
        ph: r() * 6.283, tilt: r() * 0.4 - 0.2,
      });
    }
    return slots;
  }

  /** W4 (cyber, item 2): carrega cyberTowers.js só quando a cena tem peles de fachada (o mod não puxa o módulo no início do app). */
  function loadSkinMod() {
    if (S.skinLoading) return;
    S.skinLoading = true;
    import('../build/cyberTowers.js').then(m => { S.skinMod = m; S.count = -1; }).catch(() => { S.skinLoading = false; });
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
      // W4: pré-compila os materiais dos moradores (uma vez) antes do 1º aparecer: sem isso o 1º morador compilava os
      // programas no quadro em que surgia (pico; v9_pedestres_progs pegava junto com os pedestres)
      if (S.slots.length && !S.warmed) {
        S.warmed = true; shared();
        const M = S.mats, dummy = new THREE.Group();
        for (const m of [M.skin, M.ember, ...M.shirt, ...M.hair, ...M.implant]) dummy.add(new THREE.Mesh(S.geo.implant, m));
        try { app.scenes?.warmObject?.(dummy); } catch { }
      }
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
