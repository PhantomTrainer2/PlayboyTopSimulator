// V7 (U-atmosfera, blocos 1 e 3; U-atmosfera2 blocos 1, 3 e 4): controle da atmosfera cyberpunk no cliente.
//  - liga/desliga e INTENSIDADE (0..1) por categoria, gravados na sala (room.state.settings.cyberAtmos:
//    { on, holo, air, rail, steam, rain, fog, sound } booleanos e { holo_int, air_int, steam_int, fog_int, sound_int }
//    numéricos). Ausente = ligado e 100%. Só o mestre muda (servidor: server/mods/cyberAtmos.js).
//    Visual: holo/air/steam mostram uma fração estável dos objetos; fog = força da cor da zona. rail e rain: só liga/desliga.
//  - esconde o objeto (content.visible / root.visible) e não mexe em nada que o mestre escondeu;
//  - sons por síntese WebAudio (sem arquivos), no barramento "ambience" do mixer (volume mestre/ambiente já vale):
//    trânsito distante e vozes ao longe (ruído filtrado com ondulação lenta), sirene ocasional (a cada 25–70 s,
//    panorâmica) e música de bar (acorde em loop, espacial) perto dos letreiros BAR (até 2 bares em 45 m);
//  - zumbido de neon: até 6 letreiros/hologramas mais perto da câmera tocam o loop 'hum' (app.audio.addSpot);
//  - névoa por quadrante do mapa (cor do uniform de névoa que já existe, sem shader novo) e chuva ácida (só tinge o
//    traço da gota da chuva global). Só vale em cena com environment.cyberAtmos (gravada pelo gerador cyberpunk).
// Nada aqui roda por quadro além de contas simples sobre cores já alocadas; nenhum material ou shader é criado.
// Os sons são atualizados 1×/s; as notas de bar e as sirenes são agendadas por timer (não por quadro).
import * as THREE from 'three';
import { loopUrl } from '../build/sounds.js';
import { logLimited } from '../core/util.js';

const HOLO_RE = /^pack:(holo-big|led-wall|neon-span)$/;
const AIR_RE = /^pack:(air-swarm|air-blimp|air-flyers)$/;
const RAIL_RE = /^pack:monorail$/;
const HUM_RE = /^pack:(holo-big|neon-span)$/;
const STEAM_NAME = 'Vapor de bueiro';
const HUM_MAX = 6, HUM_RANGE = 60;
const BAR_MAX = 2, BAR_RANGE = 45;
// volumes dos sons (antes do barramento "ambience" e da intensidade da categoria "sound")
const VOL = { traffic: 0.05, voices: 0.02, siren: 0.035, bar: 0.05, hum: 0.1 };
// quadrantes do mapa: 0 NE magenta, 1 NW ciano, 2 SW verde ácido, 3 SE laranja (cor da névoa de cada zona)
const ZONE_FOG = ['#3b1248', '#0c3a46', '#1f3d16', '#43240f'].map(c => new THREE.Color(c));
// acordes do bar (Am, F, C, G) e o baixo de cada um; compasso ~2,2 s (110 BPM)
const CHORDS = [[110, [220, 261.6, 329.6]], [87.3, [174.6, 220, 261.6]], [130.8, [196, 261.6, 329.6]], [98, [196, 246.9, 293.7]]];
const BEAT = 0.545;

/** Ruído branco de 2 s (1× por contexto de áudio; o mesmo buffer alimenta todos os sons de ruído). */
const _noise = new WeakMap();
function noiseBuf(ctx) {
  let b = _noise.get(ctx);
  if (!b) {
    const n = Math.round(ctx.sampleRate * 2);
    b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    _noise.set(ctx, b);
  }
  return b;
}

/** Cama de fundo (trânsito distante + vozes ao longe), ligada ao destino. Funciona em AudioContext e OfflineAudioContext. */
export function buildBed(ctx, dest) {
  const bed = ctx.createGain(); bed.gain.value = 1; bed.connect(dest);
  // trânsito: ruído passa-baixas com ondulação lenta (0,09 Hz) no volume
  const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx); src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
  const tg = ctx.createGain(); tg.gain.value = VOL.traffic;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const ld = ctx.createGain(); ld.gain.value = VOL.traffic * 0.5;
  src.connect(lp); lp.connect(tg); tg.connect(bed); lfo.connect(ld); ld.connect(tg.gain);
  // vozes ao longe: faixa média (850 Hz) com pulsação de 0,31 Hz
  const src2 = ctx.createBufferSource(); src2.buffer = noiseBuf(ctx); src2.loop = true; src2.playbackRate.value = 1.07;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 850; bp.Q.value = 2.2;
  const vg = ctx.createGain(); vg.gain.value = VOL.voices;
  const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.31;
  const ld2 = ctx.createGain(); ld2.gain.value = VOL.voices * 0.8;
  src2.connect(bp); bp.connect(vg); vg.connect(bed); lfo2.connect(ld2); ld2.connect(vg.gain);
  for (const n of [src, src2, lfo, lfo2]) n.start();
  return { bed, stop() { for (const n of [src, src2, lfo, lfo2]) { try { n.stop(); } catch { /* já parou */ } } bed.disconnect(); } };
}

/** Uma sirene (triângulo com dois subidas/descidas entre 620 e 980 Hz). Retorna a duração em s. */
export function playSiren(ctx, dest, when = ctx.currentTime, rnd = Math.random) {
  const T = 2.4, END = when + T * 2;
  const o = ctx.createOscillator(); o.type = 'triangle';
  const g = ctx.createGain(); g.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (pan) pan.pan.value = rnd() * 1.2 - 0.6;
  o.connect(g); g.connect(lp);
  if (pan) { lp.connect(pan); pan.connect(dest); } else lp.connect(dest);
  o.frequency.setValueAtTime(620, when);
  for (let c = 0; c < 2; c++) {
    o.frequency.linearRampToValueAtTime(980, when + c * T + T / 2);
    o.frequency.linearRampToValueAtTime(620, when + (c + 1) * T);
  }
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(VOL.siren, when + 0.3);
  g.gain.setValueAtTime(VOL.siren, END - 0.3);
  g.gain.linearRampToValueAtTime(0, END);
  o.start(when); o.stop(END + 0.05);
  o.onended = () => { o.disconnect(); g.disconnect(); lp.disconnect(); if (pan) pan.disconnect(); };
  return T * 2;
}

/** Agenda compassos de música de bar (acorde, baixo e chimbal) a partir de t0 para o destino (um PannerNode, p.ex.).
 *  k = índice do próximo acorde; devolve { next, end } (novo índice e instante em que os compassos acabam). */
export function scheduleBar(ctx, dest, t0, k = 0, bars = 1, rnd = Math.random) {
  const bar = BEAT * 4;
  let t = t0;
  for (let b = 0; b < bars; b++, k++, t += bar) {
    const [root, notes] = CHORDS[k % CHORDS.length];
    // acorde (triângulos suaves, passa-baixas): sobe e desce ao longo do compasso
    const pg = ctx.createGain(); pg.gain.setValueAtTime(0, t); pg.gain.linearRampToValueAtTime(0.012, t + 0.15); pg.gain.setValueAtTime(0.012, t + bar - 0.2); pg.gain.linearRampToValueAtTime(0, t + bar);
    const plp = ctx.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 1200;
    plp.connect(pg); pg.connect(dest);
    for (const f of notes) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      o.connect(plp); o.start(t); o.stop(t + bar + 0.05);
    }
    // baixo (dente de serra, batidas 1 e 3)
    for (const beat of [0, 2]) {
      const bt = t + beat * BEAT;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = root;
      const blp = ctx.createBiquadFilter(); blp.type = 'lowpass'; blp.frequency.value = 320;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.025, bt); g.gain.exponentialRampToValueAtTime(0.001, bt + BEAT * 1.6);
      o.connect(blp); blp.connect(g); g.connect(dest);
      o.start(bt); o.stop(bt + BEAT * 1.7);
    }
    // chimbal (ruído agudo curto, oito por compasso, pulsado pelo acorde)
    const src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx);
    for (let i = 0; i < 8; i++) {
      const ht = t + i * BEAT / 2;
      const s = ctx.createBufferSource(); s.buffer = src.buffer;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000;
      const g = ctx.createGain(); g.gain.setValueAtTime(i % 2 ? 0.006 : 0.003, ht); g.gain.exponentialRampToValueAtTime(0.0008, ht + 0.04);
      s.connect(hp); hp.connect(g); g.connect(dest);
      s.start(ht, rnd() * 1.5); s.stop(ht + 0.05);
    }
  }
  return { next: k, end: t };
}

/** Fração estável (0..1) de um id, para mostrar só parte dos objetos: FNV-1a + finalizador (ids parecidos se espalham). */
function frac(id) {
  const s = String(id || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function install(app) {
  // ajustes: do mestre (sala: room.state.settings.cyberAtmos, gravado pelo servidor) e do jogador (local). Qualquer "não" desliga.
  const room = () => app.store?.state?.settings?.cyberAtmos || {};
  const local = () => app.settings?.cyberAtmos || {};
  const flag = k => room()[k] !== false && local()[k] !== false;
  const on = k => flag('on') && flag(k);
  const lvlOf = k => { const v = room()[k + '_int']; return typeof v === 'number' && isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; };
  const L = {}; // intensidade por categoria (lida 1×/s em refresh)
  const lvl = k => (k in L ? L[k] : 1);
  const _w = new THREE.Vector3();
  const _zc = new THREE.Color(), _base = new THREE.Color();
  let acc = 0;
  let zcx = 0, zcz = 0, zoneOn = false; // centro do mapa e se a névoa por zona vale (lido 1×/s)
  let zoneIdx = 0, rainTouched = false;
  _zc.copy(ZONE_FOG[0]);
  const spots = new Set(); // ids de spots de zumbido ativos
  const hidden = new WeakSet(); // objetos que ESTE módulo escondeu (só esses voltam a aparecer)
  let snd = null; // som: { ctx, out, bed, voices: Map(id → { pan, g, k, nextT }), sirenT, barT, idleAt }

  /** Cena cyberpunk (environment.cyberAtmos) — o único caso em que este módulo mexe em névoa e chuva. */
  const cyberScene = () => app.store?.scene?.environment?.cyberAtmos ? app.store.scene : null;

  function applyVisibility(views) {
    for (const v of views) {
      const pid = v.e?.primitive || '';
      if (v.e?.kind === 'emitter' && v.e.name === STEAM_NAME && v.root) { // vapor de bueiro: esconde o emissor inteiro
        const want = on('steam') && frac(v.e.id) < lvl('steam');
        if (v.root.visible !== want && (want || hidden.has(v.root))) { v.root.visible = want; if (want) hidden.delete(v.root); else hidden.add(v.root); }
        continue;
      }
      const k = HOLO_RE.test(pid) ? 'holo' : AIR_RE.test(pid) ? 'air' : RAIL_RE.test(pid) ? 'rail' : null;
      if (!k || !v.content) continue;
      const want = on(k) && (k === 'rail' || frac(v.e?.id || pid) < lvl(k));
      if (!want) {
        if (v.content.visible) { v.content.visible = false; hidden.add(v.content); }
      } else if (hidden.has(v.content)) {
        v.content.visible = true; hidden.delete(v.content);
      }
    }
  }

  function refreshHum(views) {
    const a = app.audio;
    if (!a || !(flag('sound')) || !flag('on')) { for (const id of spots) a?.removeSpot?.(id); spots.clear(); return; }
    const cam = app.engine?.camera?.position;
    if (!cam) return;
    const near = [];
    for (const v of views) {
      const pid = v.e?.primitive || '';
      if (!HUM_RE.test(pid) || !v.content || !v.content.visible) continue;
      v.content.getWorldPosition(_w);
      const d = _w.distanceTo(cam);
      if (d <= HUM_RANGE) near.push({ id: 'v7atm.' + (v.e.id || pid), d, x: _w.x, y: _w.y, z: _w.z });
    }
    near.sort((p, q) => p.d - q.d);
    const want = new Set(near.slice(0, HUM_MAX).map(s => s.id));
    for (const id of spots) if (!want.has(id)) { a.removeSpot?.(id); spots.delete(id); }
    const url = loopUrl('hum');
    for (const s of near.slice(0, HUM_MAX)) {
      a.addSpot(s.id, { url, position: [s.x, s.y, s.z], loop: true, playing: true, volume: VOL.hum * lvl('sound'), refDistance: 2, maxDistance: 24 });
      spots.add(s.id);
    }
  }

  // ---- sons: cama + sirene + música de bar (um grafo só, enxertado no barramento "ambience")
  function buildSound(ctx) {
    const out = ctx.createGain(); out.gain.value = 0;
    out.connect(app.audio.buses.ambience);
    const s = { ctx, out, bed: buildBed(ctx, out), voices: new Map(), sirenT: 0, barT: 0, k: 0, idleAt: 0 };
    s.barT = setInterval(() => tickBars(s), 400);
    return s;
  }
  function disposeSound() {
    if (!snd) return;
    clearTimeout(snd.sirenT); clearInterval(snd.barT);
    for (const vc of snd.voices.values()) { vc.pan.disconnect(); vc.g.disconnect(); }
    snd.bed.stop(); snd.out.disconnect();
    snd = null;
  }
  function tickBars(s) {
    const now = s.ctx.currentTime;
    for (const vc of s.voices.values()) {
      if (vc.nextT < now) vc.nextT = now + 0.1;
      while (vc.nextT < now + 1.0) { const r = scheduleBar(s.ctx, vc.pan, vc.nextT, vc.k, 1); vc.k = r.next; vc.nextT = r.end; }
    }
  }
  function sirenLoop(s) {
    if (!snd || snd !== s) return;
    playSiren(s.ctx, s.out, s.ctx.currentTime + 0.05);
    s.sirenT = setTimeout(() => sirenLoop(s), 25000 + Math.random() * 45000);
  }
  function refreshSound(sc, views) {
    const a = app.audio, ctx = a?.ctx;
    const want = !!sc && flag('on') && flag('sound') && lvl('sound') > 0 && !!ctx && ctx.state === 'running' && !!a.buses?.ambience;
    if (!want) {
      if (snd) {
        snd.out.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
        clearTimeout(snd.sirenT); snd.sirenT = 0;
        for (const [id, vc] of snd.voices) { vc.g.disconnect(); vc.pan.disconnect(); snd.voices.delete(id); }
        if (!snd.idleAt) snd.idleAt = ctx.currentTime;
        if (ctx.currentTime - snd.idleAt > 3) disposeSound(); // fora da cena cyberpunk: libera o grafo
      }
      return;
    }
    if (!snd || snd.ctx !== ctx) { disposeSound(); snd = buildSound(ctx); }
    const s = snd;
    s.idleAt = 0;
    s.out.gain.setTargetAtTime(lvl('sound'), ctx.currentTime, 0.5);
    if (!s.sirenT) s.sirenT = setTimeout(() => sirenLoop(s), 8000 + Math.random() * 12000);
    // bares: os letreiros "BAR" (neon-anim com texto BAR) mais perto da câmera, até BAR_MAX dentro de BAR_RANGE
    const cam = app.engine?.camera?.position;
    const bars = [];
    if (cam) for (const v of views) {
      if (v.e?.primitive !== 'pack:neon-anim' || v.e.params?.text !== 'BAR') continue;
      const obj = v.root || v.content;
      if (!obj) continue;
      obj.getWorldPosition(_w);
      const d = _w.distanceTo(cam);
      if (d <= BAR_RANGE) bars.push({ id: v.e.id, d, x: _w.x, y: _w.y + 1.5, z: _w.z });
    }
    bars.sort((p, q) => p.d - q.d);
    const keep = new Set(bars.slice(0, BAR_MAX).map(b => b.id));
    for (const [id, vc] of s.voices) if (!keep.has(id)) { vc.g.disconnect(); vc.pan.disconnect(); s.voices.delete(id); }
    for (const b of bars.slice(0, BAR_MAX)) {
      let vc = s.voices.get(b.id);
      if (!vc) {
        const pan = ctx.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse';
        pan.refDistance = 3; pan.rolloffFactor = 1.4; pan.maxDistance = 60;
        const g = ctx.createGain(); g.gain.value = VOL.bar;
        pan.connect(g); g.connect(s.out);
        vc = { pan, g, k: 0, nextT: ctx.currentTime + 0.1 };
        s.voices.set(b.id, vc);
      }
      vc.pan.positionX.value = b.x; vc.pan.positionY.value = b.y; vc.pan.positionZ.value = b.z;
    }
  }

  /** Chuva ácida (cor do traço) e névoa por zona: lê a cena 1×/s; a névoa é recalculada por quadro abaixo. */
  function refreshWeather(sc) {
    const w = app.weather?.global;
    if (sc && w) {
      w.configure({ color: sc.environment.cyberAtmos.rainTint || undefined });
      w.group.visible = flag('on') && flag('rain') && (app.weather.weather?.intensity ?? 0) > 0;
      rainTouched = true;
    } else if (!sc && rainTouched && w) { // saiu da cena cyberpunk: a chuva volta ao normal
      w.group.visible = (app.weather.weather?.intensity ?? 0) > 0; rainTouched = false;
    }
    const b = sc?.bounds;
    zoneOn = !!(sc && sc.environment.cyberAtmos.zones && sc.environment.fog?.enabled && on('fog') && lvl('fog') > 0);
    if (zoneOn) {
      if (b) { zcx = b.minX + b.size / 2; zcz = b.minZ + b.size / 2; }
      _base.set(sc.environment.fog.color || '#3b1248');
    }
  }

  function refresh() {
    for (const k of ['holo', 'air', 'rail', 'steam', 'fog', 'sound']) L[k] = lvlOf(k);
    const views = [...(app.scenes?.views?.values?.() || [])];
    applyVisibility(views);
    refreshHum(views);
    const sc = cyberScene();
    refreshWeather(sc);
    refreshSound(sc, views);
  }

  // por quadro: a névoa do ambiente é reescrita pelo motor antes deste ponto; aqui só troca a cor pela da zona (suave)
  app.engine?.preRender?.push(dt => {
    if (zoneOn) {
      const cam = app.engine.camera?.position;
      const u = app.engine.postfx?.atmosphere?.uniforms;
      if (cam && u?.fogColor) {
        const dx = cam.x - zcx, dz = cam.z - zcz;
        zoneIdx = dx >= 0 ? (dz < 0 ? 0 : 3) : (dz < 0 ? 1 : 2);
        _zc.lerp(ZONE_FOG[zoneIdx], Math.min(1, dt * 0.6));
        u.fogColor.value.copy(_base).lerp(_zc, 0.6 * lvl('fog'));
      }
    }
    acc += dt;
    if (acc < 1) return;
    acc = 0;
    try { refresh(); } catch (err) { logLimited('error', '[cyberAtmos]', err); }
  });
  // ⚙️ Ajustes (mestre): liga/desliga e intensidade de cada categoria da sala. O servidor só aceita as chaves conhecidas
  // (server/mods/cyberAtmos.js). A intensidade é gravada ao soltar o controle (evento change), não a cada arraste.
  app.settingsSections?.push({
    title: '🌃 Atmosfera cyberpunk (mestre)', gm: true,
    render(el) {
      const ITEMS = [['on', 'Atmosfera toda'], ['holo', 'Hologramas e telões'], ['air', 'Drones, blimps e carros voando'], ['rail', 'Monotrilho elevado'], ['steam', 'Vapor de bueiros e chaminés'], ['rain', 'Chuva ácida colorida'], ['fog', 'Névoa por zona'], ['traffic', 'Tráfego de carros nas ruas'], ['walk', 'Pedestres nas calçadas'], ['sound', 'Sons: trânsito, sirenes, vozes, bares e zumbido']];
      const LEVEL = { holo: 'Quantidade', air: 'Quantidade', steam: 'Quantidade', fog: 'Força da cor', sound: 'Volume', traffic: 'Densidade', walk: 'Densidade' };
      for (const [k, label] of ITEMS) {
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = room()[k] !== false;
        cb.onchange = () => app.socket.request('room.settings', { changes: { ['cyberAtmos.' + k]: cb.checked } }).catch(err => app.toast?.(err.message, 'error'));
        const lab = document.createElement('label'); lab.append(cb, ' ' + label);
        el.append(lab, document.createElement('br'));
        if (LEVEL[k]) {
          const sl = document.createElement('input');
          sl.type = 'range'; sl.min = 0; sl.max = 100; sl.step = 5;
          // V7 (item 26): densidade do tráfego começa baixa (25%); as outras categorias seguem lvlOf (100% se não gravado)
          sl.value = Math.round((k === 'traffic' ? (typeof room().traffic_int === 'number' ? room().traffic_int : 0.25) : k === 'walk' ? (typeof room().walk_int === 'number' ? room().walk_int : 0.2) : lvlOf(k)) * 100);
          sl.onchange = () => app.socket.request('room.settings', { changes: { ['cyberAtmos.' + k + '_int']: sl.value / 100 } }).catch(err => app.toast?.(err.message, 'error'));
          const sLab = document.createElement('label'); sLab.append('   ' + LEVEL[k] + ' ', sl);
          el.append(sLab, document.createElement('br'));
        }
      }
      el.append(Object.assign(document.createElement('small'), { textContent: 'Monotrilho e chuva ácida: só ligar ou desligar. Tráfego: carros andam pelas ruas e param em semáforos, outros carros e pessoas.' }));
    },
  });
  app.cyberAtmos = {
    refresh, spots, on, zone: () => zoneIdx, lvl,
    /** Estado do som (para teste): volume do grafo e quantos bares tocam agora. */
    sound: () => snd ? { gain: snd.out.gain.value, bars: snd.voices.size, siren: !!snd.sirenT } : null,
  };
}
