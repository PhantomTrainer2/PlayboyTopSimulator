// Céu, sol/lua, luz ambiente, ciclo dia/noite, presets de clima (dia, tarde, noite, nublado,
// chuvoso, tempestade com relâmpagos), névoa volumétrica e mapa de ambiente (PMREM) para reflexos.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { kelvinToRGB, clamp, smoothstep, lerp } from '../core/util.js';
import { SkyDome, SKY_PARAMS, lightningAt } from './sky.js';
import { VistaRing, resolveVista } from './vistaRing.js';

const SHADOW_STEPS = [16, 24, 36, 54, 80];

export class Environment {
  constructor(engine) {
    this.engine = engine;
    const scene = engine.scene;
    this.pmrem = new THREE.PMREMGenerator(engine.renderer);

    this.sky = new SkyDome();
    scene.add(this.sky.mesh);
    // V8 (S, 3.1a): anel de cenário distante (montanhas/colinas/floresta/skyline) — 1 desenho, logo depois do céu
    this.vista = new VistaRing(this.sky);
    scene.add(this.vista.mesh);
    this._vistaWarm();

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    // V8 (S, 3.3a): resolução da sombra do sol segue o preset (setShadowRes); bias −0,0005 e radius para suavizar o PCF
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 220;
    scene.add(this.sun, this.sun.target);

    this.moon = new THREE.DirectionalLight(0x9db4ff, 0.3);
    this.moon.castShadow = false;
    scene.add(this.moon, this.moon.target);

    // clarão dos relâmpagos (sem sombra para não custar caro)
    // V9 (1.2a): SEMPRE visível (intensidade 0 sem raio). Alternar `visible` por raio mudava o nº de DirectionalLights e o three
    // recompilava todos os materiais iluminados no 1º quadro do raio (a mesa travava a cada trovão). Como sol e lua, a contagem é fixa.
    this.flashLight = new THREE.DirectionalLight(0xc8d4ff, 0);
    this.flashLight.visible = true;
    scene.add(this.flashLight, this.flashLight.target);

    this.hemi = new THREE.HemisphereLight(0xbfd6ff, 0x3a3020, 0.8);
    scene.add(this.hemi);
    // V8 (S, 3.3a): hemisfério de dia #7da2cc (céu) / #4a3f35 (chão); noite e céu encoberto interpolam a partir daí
    this._hsDay = new THREE.Color('#7da2cc'); this._hgDay = new THREE.Color('#4a3f35');
    this._hsNight = new THREE.Color(0.35, 0.42, 0.65); this._hgNight = new THREE.Color(0.06, 0.06, 0.09);
    this._hsGray = new THREE.Color(0.72, 0.74, 0.78);
    this._pOver = {}; this._skyCol = new THREE.Color(); this._skyColKey = '';
    this._bgGround = new THREE.Color(0.23, 0.24, 0.25); this._groundHalf = 100;

    this.settings = null;
    this.daylight = 1;
    this.flash = 0;
    this.focus = new THREE.Vector3();
    this.serverNow = () => Date.now();
    this.seed = 0;
    this._envKey = '';
    this._roomEnv = null;
    this._envTarget = null;
    this._displayTime = null;
    this._shadowR = 30;
    this._lastBolt = null;
    // V8 (S): a resolução do mapa de sombras acompanha o preset gráfico (recria o alvo só ao mudar)
    this.setShadowRes(engine.settings?.shadowRes);
    engine.on?.('graphics', s => this.setShadowRes(s?.shadowRes));
  }

  /** V8 (S, 3.3a): resolução da sombra do sol (baixa 1024, média 2048, alta/ultra 4096). Só muda o tamanho do alvo — o three
   *  redimensiona o mapa no próximo desenho e nenhum programa de shader muda. O raio do PCF acompanha para a suavidade ficar igual. */
  setShadowRes(res) {
    const r = Math.max(512, Math.min(4096, Math.round(Number(res) || 2048)));
    const sh = this.sun.shadow;
    sh.radius = 1.5 * r / 2048;
    if (sh.mapSize.x === r) return false;
    sh.mapSize.set(r, r);
    sh.needsUpdate = true;
    this._shadowResNow = r;
    return true;
  }

  /** Compila o material do anel já na criação (cena auxiliar): o 1º quadro não trava. */
  _vistaWarm() {
    try {
      const r = this.engine.renderer, tmp = new THREE.Scene();
      const m = new THREE.Mesh(new THREE.BufferGeometry(), this.vista.material);
      m.frustumCulled = false; tmp.add(m);
      r.compile(tmp, this.engine.camera);
    } catch (e) { /* sem WebGL no momento: compila no 1º desenho */ }
  }

  /** Aplica configurações de ambiente da cena. */
  apply(env, sceneId = '', scene = null) {
    this.settings = env;
    if (this._displayTime === null) this._displayTime = env.timeOfDay ?? 12;
    let h = 0;
    for (const c of String(sceneId)) h = (h * 31 + c.charCodeAt(0)) % 9973;
    this.seed = h;
    // V8 (S, 3.1a): perfil do anel de cenário ('auto' resolve pelo tema/nome da cena) e cor do chão em volta
    this.vista.setKind(resolveVista(env, scene), h);
    const bg = scene?.background?.color;
    this._bgGround.set(bg || '#3b3d40');
    this._groundHalf = Math.max(50, scene?.bounds?.size || 100); // o chão do mapa vai até ±max(50, bounds.size) (sceneManager.applySceneSettings)
  }

  get preset() { return this.settings?.skyPreset || 'auto'; }
  get params() { return SKY_PARAMS[this.preset] || SKY_PARAMS.auto; }

  /** Direção do sol para a hora (0..24). V8 (S): elevação máxima padrão 45° (environment.sunElevationMax; luz oblíqua ao meio-dia). */
  _sunDir(hour) {
    const t = ((hour - 6) / 12) * Math.PI; // 6h nasce, 18h se põe
    const maxDeg = this.settings?.sunElevationMax == null ? NaN : Number(this.settings.sunElevationMax); // null = sem valor (reset do gerador)
    const elev = Math.sin(t) * THREE.MathUtils.degToRad(Number.isFinite(maxDeg) ? clamp(maxDeg, 15, 85) : 45);
    const az = THREE.MathUtils.degToRad(-60) + ((hour - 6) / 12) * Math.PI;
    return new THREE.Vector3(Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az));
  }

  update(dt) {
    const env = this.settings;
    if (!env) return;
    const p = this.params;
    // hora do dia. Com avanço automático (timeSpeed = horas de jogo por minuto real) o host só grava a hora a
    // cada ~5 s: entre as gravações o relógio daqui ANDA sozinho (previsão a partir da última hora recebida) e o
    // erro é corrigido devagar — sol, lua e sombras se movem continuamente em vez de dar um tranco a cada 5 s.
    const tod = env.timeOfDay ?? 12;
    const now = this.engine.elapsed;
    if (tod !== this._srvTod) { this._srvTod = tod; this._srvAt = now; }
    const rate = Math.max(0, Number(env.timeSpeed) || 0) / 60; // horas de jogo por segundo
    const target = rate > 0 ? tod + rate * Math.min(30, now - this._srvAt) : tod;
    let cur = this._displayTime;
    let diff = target - cur;
    diff -= Math.round(diff / 24) * 24;
    if (rate > 0 && Math.abs(diff) < 0.5) cur += rate * dt + diff * Math.min(1, dt * 0.8);
    else cur += Math.abs(diff) < 0.01 ? diff : diff * Math.min(1, dt * 2.5); // mudança manual: transição rápida
    cur = (cur + 24) % 24;
    this._displayTime = cur;
    this.timeRunning = rate > 0;

    const dir = this._sunDir(cur);
    const elev = dir.y;
    const day = smoothstep(-0.08, 0.18, elev);
    // Escuridão da cena (0 normal → 1 preto total): apaga céu, sol, lua, luz ambiente e reflexos do céu.
    // Luzes pontuais/spots (casas, postes, lanternas, faróis) não mudam — viram a única luz da cena.
    // Cena de terror sem valor definido já fica mais escura (0,12).
    const dk = this.darkness;
    const lightK = Math.pow(1 - dk, 1.6);
    this.lightK = lightK;
    this.daylight = day * lightK;
    const showSky = env.sky !== false;
    // V8 (S, 3.1b): overrides do mestre aplicados ANTES do setState — cobertura de nuvens (null = a do preset) e cor do céu
    // (null = automática). O objeto do preset é copiado só quando o override muda (nada alocado por quadro).
    let pp = p;
    const ccv = env.cloudCover;
    const cc = (ccv !== null && ccv !== undefined && ccv !== '' && Number.isFinite(Number(ccv))) ? clamp(Number(ccv), 0, 1) : null;
    if (cc !== null) {
      if (this._pOverSrc !== p || this._pOverCc !== cc) { this._pOverSrc = p; this._pOverCc = cc; this._pOver = { ...p, coverage: cc }; }
      pp = this._pOver;
    }
    const scKey = typeof env.skyColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(env.skyColor) ? env.skyColor.toLowerCase() : '';
    if (scKey !== this._skyColKey) { this._skyColKey = scKey; if (scKey) this._skyCol.set(scKey); }
    this._cloudKey = cc === null ? '' : Math.round(cc * 10);

    // relâmpagos (tempestade): agenda igual para todos os clientes
    let flash = 0;
    if (p.lightning) {
      const L = lightningAt(this.serverNow(), this.seed);
      if (L) {
        flash = L.flash;
        const az = L.azimuth;
        this.sky.uniforms.boltDir.value.set(Math.cos(az), 0, Math.sin(az));
        this.sky.uniforms.boltSeed.value = L.seed;
        if (this._lastBolt !== L.id) {
          this._lastBolt = L.id;
          this.engine.emit?.('lightning', { near: L.near, delay: L.near ? 0.25 + (L.seed % 1) * 0.6 : 1.2 + (L.seed % 1) * 2.2 });
        }
      }
    }
    this.flash = flash;

    // sol (com centro da sombra estabilizado em texels: sem "tremer" ao mover a câmera)
    const center = this._stableShadowCenter(dir);
    this.sun.position.copy(center).addScaledVector(dir, 100);
    this.sun.target.position.copy(center);
    const k = Number(env.sunKelvin) > 0 ? Number(env.sunKelvin) : lerp(1900, 5800, smoothstep(0.0, 0.5, elev));   // V8 (D3a): env.sunKelvin opcional (Golden Hour = 3200 K)
    this.sun.color.setRGB(...kelvinToRGB(k));
    this.sun.intensity = (env.sunIntensity ?? 2.2) * day * 0.65 * (p.sun ?? 1);
    this.sun.visible = this.sun.intensity > 0.01;
    this.sun.shadow.intensity = p.shadow ?? 1;

    // lua (oposta ao sol; no preset "lua de dia" fica alta no céu mesmo de dia)
    const mdir = dir.clone().multiplyScalar(-1);
    mdir.y = Math.max(p.moonDay ? 0.55 : 0.35, mdir.y);
    mdir.normalize();
    this.moon.position.copy(this.focus).addScaledVector(mdir, 80);
    this.moon.target.position.copy(this.focus);
    this.moon.intensity = Math.max(0.25, env.moonIntensity ?? 0.35) * 2.0 * (1 - day) * (1 - (p.gray || 0) * 0.75) * (p.moonLight || 1);
    this.moon.color.setRGB(...(p.moonColor ? p.moonColor.map(c => 0.4 + c * 0.6) : [0.62, 0.71, 1.0]));
    this.moon.visible = this.moon.intensity > 0.005;
    // à noite a luz principal (a que projeta sombra) vira a LUA: sombras de luar, sem recompilar
    // shaders (o número de luzes com sombra não muda). O sol fraco do crepúsculo vira só preenchimento.
    this.keyIsMoon = this.moon.intensity * 0.8 > this.sun.intensity;
    if (this.keyIsMoon) {
      const sunI = this.sun.intensity, sunC = this.sun.color.clone();
      const mc = this._stableShadowCenter(mdir);
      this.sun.position.copy(mc).addScaledVector(mdir, 100);
      this.sun.target.position.copy(mc);
      this.sun.color.copy(this.moon.color);
      this.sun.intensity = this.moon.intensity * 0.85;
      this.sun.shadow.intensity = 0.8 * (1 - (p.gray || 0) * 0.6);
      this.moon.color.copy(sunC);
      this.moon.intensity = sunI + this.moon.intensity * 0.15;
      this.moon.position.copy(this.focus).addScaledVector(dir.y > -0.2 ? dir : mdir, 80);
    }
    // ficam sempre "visíveis" (intensidade 0 quando apagadas): o número de luzes não muda → sem recompilar
    this.sun.visible = true;
    this.moon.visible = true;
    this.sun.intensity *= lightK;
    this.moon.intensity *= lightK;

    // clarão
    const az = this.sky.uniforms.boltDir.value;
    // V9 (1.2a): só posição/intensidade (sem alocar Vector3 por quadro e sem mexer em `visible`: ver o construtor)
    this.flashLight.position.set(az.x * 40, 70, az.z * 40).add(this.focus);
    this.flashLight.target.position.copy(this.focus);
    this.flashLight.intensity = flash * 3.2;
    this.flashLight.visible = true;

    // luz ambiente (céu encoberto = mais difusa e acinzentada)
    const amb = env.ambient ?? 1;
    const g = p.gray || 0;
    // interiores/masmorras (sem céu): ambiente bem mais baixo → tochas, lareiras e sombras dão o clima
    const indoor = showSky ? 1 : 0.55;
    // (óculos de visão noturna deste cliente amplificam a luz residual: fxAmbient)
    const nvAmb = this.engine.postfx?.fxAmbient || 0;
    this.hemi.intensity = amb * lerp(0.17, 0.45 * 1.9, day) * (p.hemi ?? 1) * indoor * lightK + flash * 0.5 + nvAmb;
    // V8 (S, 3.3a): dia #7da2cc/#4a3f35 (mais escuro que o antigo: a intensidade abaixo compensa) interpolado para a noite e o céu encoberto
    const dk2 = smoothstep(0.3, 0.7, day);
    this.hemi.color.copy(this._hsNight).lerp(this._hsDay, dk2).lerp(this._hsGray, g);
    this.hemi.groundColor.copy(this._hgNight).lerp(this._hgDay, dk2);
    // tingimento da luz pelo preset (céu vermelho, lua de sangue, arcano…)
    if (p.lightTint) {
      const [tr, tg, tb] = p.lightTint;
      const tint = this._tintCol || (this._tintCol = new THREE.Color()); // V9: cor reaproveitada (nada alocado por quadro)
      tint.setRGB(tr, tg, tb);
      this.sun.color.multiply(tint);
      this.hemi.color.multiply(tint);
      this.moon.color.multiply(tint);
    }

    // céu
    this.sky.mesh.visible = showSky;
    this.sky.mesh.position.copy(this.engine.camera.position);
    this.sky.uniforms.flash.value = flash;
    this.sky.setState({ sunDir: dir, moonDir: mdir, elev, sunColor: this.keyIsMoon ? this.moon.color : this.sun.color, p: pp, time: this.engine.elapsed, wind: this.wind, skyColor: scKey ? this._skyCol : null });
    this.vista.update(this.engine.camera, showSky, this._bgGround, this._groundHalf);
    this.sky.uniforms.toon.value = this.engine.postfx?.toonSky || 0;
    this.sky.uniforms.intensity.value = lightK + flash * 0.6 * (1 - lightK);
    if (showSky) {
      this.engine.scene.background = null;
    } else {
      if (!this._bg) this._bg = new THREE.Color();
      this._bg.setRGB(0.012, 0.012, 0.016).multiplyScalar(lightK);
      this.engine.scene.background = this._bg;
    }
    // exposição mais baixa à noite para manter contraste
    this.engine.renderer.toneMappingExposure = 1.25 * (this.engine.settings.exposure ?? 1) * lerp(0.9, 1, day);

    this._applyFog(env, p, day, flash);
    // anel de cenário: névoa/bruma densas empurram as camadas distantes mais para a cor do horizonte
    const fd = env.fog?.enabled ? (env.fog.density ?? 0.03) : 0;
    this.vista.uniforms.fadeK.value = 1 + clamp((fd + (p.haze || 0)) * 10, 0, 0.6);
    this._updateEnvMap(showSky, cur, day, p);
    this.engine.scene.environmentIntensity = (this._envBase ?? 0.1) * lightK;
  }

  /** Escuridão efetiva 0..1 (environment.darkness; cena de terror sem valor = 0,12). */
  get darkness() {
    const env = this.settings || {};
    const v = Number(env.darkness);
    if (Number.isFinite(v)) return clamp(v, 0, 1);
    return this.horror ? 0.12 : 0;
  }

  /** Névoa volumétrica de altura (configuração da cena + neblina automática do clima). */
  _applyFog(env, p, day, flash) {
    // V7 (U): limiar do bloom por cena (cyberpunk: néon magenta só brilha com limiar mais baixo). Sem a chave, volta ao padrão.
    const bp = this.engine.postfx?.bloomPass;
    // (o UnrealBloomPass não tem userData: guarda o limiar padrão aqui; antes isto dava erro a cada quadro e cortava a névoa e o reflexo do céu)
    if (bp) {
      const bt = env.bloomThreshold == null ? NaN : Number(env.bloomThreshold); // null = sem valor (reset do gerador)
      // sem valor na cena: o limiar é o do ⚙️ Ajustes → Gráficos (o mesmo que renderer.js aplica)
      bp.threshold = Number.isFinite(bt) ? bt : (this.engine.settings?.bloomThreshold ?? bp.threshold);
      // V8 (J-C, A5): força do bloom por cena (cyberpunk: prédios deixam de virar mancha branca). Mesma conta do postfx.applyGrade
      // (força dos Ajustes × bloom do filtro de cor × toon), com a força da cena no lugar da dos Ajustes. Sem a chave, só
      // restaura o padrão se esta cena (ou a anterior) tinha mudado a força; nada é gravado quando não há valor de cena.
      const bs = env.bloomStrength == null ? NaN : Number(env.bloomStrength), px = this.engine.postfx, rg = px?._resolved;
      if (Number.isFinite(bs) && bs >= 0) {
        const k = (rg?.bloom ?? 1) * (rg?.toon > 0 ? 1.35 : 1), v = bs * k;
        if (Math.abs(bp.strength - v) > 1e-4) bp.strength = v;
        this._bloomStrOver = true;
      } else if (this._bloomStrOver) {
        this._bloomStrOver = false;
        bp.strength = (this.engine.settings?.bloomStrength ?? 0.35) * (rg?.bloom ?? 1) * (rg?.toon > 0 ? 1.35 : 1);
      }
    }
    const u = this.engine.postfx?.atmosphere?.uniforms;
    if (!u) return;
    const f = env.fog || {};
    const manual = !!f.enabled;
    const haze = p.haze || 0;
    u.fogEnabled.value = manual || haze > 0 ? 1 : 0;
    if (manual) {
      u.fogColor.value.set(f.color || '#9aa4b0');
      u.fogDensity.value = (f.density ?? 0.03) + haze;
      u.fogHeight.value = f.height ?? 2.5;
      u.fogFalloff.value = Math.max(0.02, f.falloff ?? 0.6);
      u.fogNoise.value = f.noise ?? 0.5;
    } else if (haze > 0) {
      u.fogColor.value.copy(this.sky.uniforms.horizon.value).multiplyScalar(1.4).addScalar(0.02);
      u.fogDensity.value = haze;
      u.fogHeight.value = 8;
      u.fogFalloff.value = 0.12;
      u.fogNoise.value = 0.6;
    }
    // a névoa é iluminada pelo dia/noite e pelos relâmpagos (e apaga com a escuridão da cena)
    // V7 (U): fog.lit (cyberpunk) reforça a névoa de noite; sem a chave, igual ao de antes
    const lit = lerp(0.07, 1, day) * (1 - (p.gray || 0) * 0.35) * (this.lightK ?? 1) * (manual && f.lit ? f.lit : 1) + flash * 1.2;
    u.fogLight.value.setScalar(lit);
  }

  /** Centro da sombra do sol "encaixado" na grade de texels do mapa de sombra. */
  _stableShadowCenter(dir) {
    const r = this._shadowR;
    const size = this.sun.shadow.mapSize.x || 2048;
    const texel = (2 * r) / size;
    const fwd = dir.clone().negate().normalize();
    const up = Math.abs(fwd.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const up2 = new THREE.Vector3().crossVectors(fwd, right).normalize();
    const f = this.focus;
    const sx = Math.round(f.dot(right) / texel) * texel;
    const sy = Math.round(f.dot(up2) / texel) * texel;
    const sz = f.dot(fwd);
    return right.multiplyScalar(sx).addScaledVector(up2, sy).addScaledVector(fwd, sz);
  }

  /** Recalcula o mapa de ambiente quando a hora/clima mudam o suficiente. */
  _updateEnvMap(showSky, hour, day, p) {
    const key = showSky ? `sky:${Math.round(hour * 4)}:${this.preset}:${this._cloudKey ?? ''}:${this._skyColKey || ''}` : 'room';
    if (key === this._envKey) return;
    this._envKey = key;
    const prev = this._envTarget;
    if (showSky) {
      const s = new THREE.Scene();
      const m = this.sky.envMesh();
      const prevFlash = this.sky.uniforms.flash.value;
      this.sky.uniforms.flash.value = 0;
      s.add(m);
      this._envTarget = this.pmrem.fromScene(s, 0.02);
      this.sky.uniforms.flash.value = prevFlash;
      this.engine.scene.environment = this._envTarget.texture;
      this._envBase = lerp(0.05, 0.3, day) * (p.dim ?? 1);
    } else {
      if (!this._roomEnv) this._roomEnv = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
      this._envTarget = null;
      this.engine.scene.environment = this._roomEnv.texture;
      this._envBase = 0.07;
    }
    if (prev && prev !== this._envTarget) prev.dispose();
    this.engine.emit?.('environment', this.engine.scene.environment);
  }

  /** Área coberta pela sombra do sol: segue a câmera em degraus fixos (evita a sombra "pular"). */
  setFocus(v, radius = 30) {
    this.focus.copy(v);
    const want = clamp(radius, 10, 80);
    const r = SHADOW_STEPS.find(s => s >= want) || SHADOW_STEPS[SHADOW_STEPS.length - 1];
    if (r !== this._shadowR) {
      this._shadowR = r;
      const sc = this.sun.shadow.camera;
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
      sc.updateProjectionMatrix();
    }
  }

  get hour() { return this._displayTime ?? 12; }
}
