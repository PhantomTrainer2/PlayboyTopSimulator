// Pacote D — Água e umidade: rios/mares fundos, oceano infinito com ilha, nado (tabuleiro e
// 3ª pessoa), câmera submersa, objetos que boiam, tokens molhados/com neve.
// V4: bacia real com profundidade (water/basin.js) e visão submersa detalhada por tipo de água, poças reais
// com respingos/ondas (water/puddles.js), secagem no tempo do mestre, minigame de pesca (water/fishing.js,
// server/mods/water.js) e água no gerador de cenários (water/decorate.js).
// API (app.water):
//   decorateMap(map, { kind: 'none'|'river'|'lake'|'sea'|'pool'|'island', seed }) → map (com map.water = resumo)
//   puddleAt(x, z) → 0..1 · splash([x, y, z], { strength, silent }) · autoStepSplash (true; false = quem chama splash é o B)
//   fishing: { start(tokenId?, point?), stop(), session, hasRod(e) } · kindOf(entity) → 'lake'|'river'|'sea'|'pool'|'swamp'
//   surfaceAt(x, z, { y?, floorY? }) → { y, level, depth, entityId, flow:[vx,vz], normal:[x,y,z], edge, shape } | null
//   isSwimming(viewOuId) → boolean · makeWet(tokenId, amount = 1, { set?, snow? }) · wetness(viewOuId) → { wet, snowy, sheltered }
//   waveHeight(x, z, t?) → altura da onda (m) relativa ao nível · buoyancy(x, z, { length, width, heading, draft, y }) → { y, pitch, roll, … }
//   isFloatable(entity) · time() (relógio das ondas, igual ao shader) · world (consultas internas)
import { setWaterClock, waterTime, WaterSurface, waterInfo, waveAt, waterKind, WATER_KINDS } from '../engine/water.js';
import { installPuddles } from '../water/puddles.js';
import { installFishing } from '../water/fishing.js';
import { decorateMap, registerWaterPrims } from '../water/decorate.js';
import { warmWaterSounds } from '../water/sounds.js';
import * as THREE from 'three';
import { WaterWorld } from '../water/world.js';
import { WaterFx } from '../water/fx.js';
import { installSwim } from '../water/swim.js';
import { installWetness } from '../water/wetness.js';
import { installFloaters, isFloatable } from '../water/floaters.js';
import { installVehicleWater } from '../water/vehicles.js'; // V8 (C3): veículo terrestre afunda e o motor morre
import { installUnderwater } from '../water/underwater.js';
import { installWaterUI, openWaterDialog, WATER_PRESETS } from '../water/ui.js';
import { installHoles } from '../water/holes.js';
import { installWaterCover } from '../water/cover.js';
import { installLandCut } from '../water/landcut.js';
import { installCarve } from '../water/carve.js'; // V8 (C3): leito escavado no terreno de verdade
import { isCarved } from '../water/basin.js';
import { installIce } from '../water/ice.js';
import { ICE_STATE } from '../water/iceModel.js';
import { installBodyHandles } from '../water/body.js';
import { WATER_KINDS as GEN_WATER } from '../build/waterDecor.js';
import '../water/breath.js'; // V5 (S): barra 🫁 Fôlego (registerNeed) também no cliente
import { installSwimUI, openSwimDialog } from '../water/swimUI.js';

// V5 (S, pedido 11): opções de água do gerador (a lista é do construtor; só os rótulos e a lagoa são daqui)
const GEN_LABELS = { sea: 'Mar (costa curva de um lado)', island: 'Mar em volta (ilha, costa irregular)' };
for (const k of GEN_WATER) if (GEN_LABELS[k[0]]) k[1] = GEN_LABELS[k[0]];
if (!GEN_WATER.some(k => k[0] === 'lagoon')) GEN_WATER.push(['lagoon', 'Lagoa clara em volta']);

export function install(app) {
  // ondas pelo relógio do servidor: mesma fase em todos os clientes (boias e navios batem com o shader)
  setWaterClock(() => (app.socket?.serverNow?.() ?? Date.now()) / 1000);
  const world = new WaterWorld(app);
  const options = { underwater: true, drips: true, caustics: true, ...(app.settings.water || {}) };
  const _wv = {};
  registerWaterPrims();
  const water = app.water = {
    options, world, presets: WATER_PRESETS, WaterSurface, waterInfo, KINDS: WATER_KINDS,
    kindOf: e => waterKind(e),
    autoStepSplash: true,
    /** Acrescenta água ao resultado de generateMap (pacote G chama no diálogo do gerador). */
    decorateMap: (map, opts = {}) => decorateMap(map, opts),
    time: () => waterTime(),
    surfaceAt: (x, z, opts) => world.surfaceAt(x, z, opts),
    /** Altura da onda (m, relativa ao nível calmo) em (x, z). */
    waveHeight(x, z, t = waterTime()) { const q = world.query(x, z); return q ? world.wave(q.e, x, z, t).y : 0; },
    /**
     * Flutuação de um casco (navios do pacote C): amostra proa/popa/bombordo/boreste nas mesmas ondas do shader.
     * heading = direção da proa em rad (igual a token.facing: (cos, sin) no XZ).
     * @returns {null | { y, pitch, roll, level, depth, flow, entityId }} pitch > 0 = proa para cima; roll > 0 = bombordo para cima
     */
    buoyancy(x, z, o = {}) {
      const q = world.query(x, z, o.y ?? null);
      if (!q) return null;
      const L = o.length ?? 4, W = o.width ?? 1.6, hd = o.heading ?? 0, t = o.t ?? waterTime();
      const fx = Math.cos(hd), fz = Math.sin(hd), px = -fz, pz = fx;
      const H = (ax, az) => waveAt(ax, az, t, (q.e.waveHeight ?? 0.08) * (1 - ICE_STATE.amount), q.e.waveSpeed ?? 1, _wv).y; // V6: gelo sem ondas
      const hb = H(x + fx * L / 2, z + fz * L / 2), hs = H(x - fx * L / 2, z - fz * L / 2);
      const hp = H(x + px * W / 2, z + pz * W / 2), hst = H(x - px * W / 2, z - pz * W / 2);
      const level = q.info.level;
      return {
        y: level + (hb + hs + hp + hst) / 4 - (o.draft ?? 0),
        pitch: Math.atan2(hb - hs, L), roll: Math.atan2(hp - hst, W),
        level, depth: q.info.bed > 0 ? q.info.bed : null, flow: q.info.flow, entityId: q.e.id,
      };
    },
    isFloatable,
    openDialog: id => openWaterDialog(app, id),
    applyQuality() {
      for (const v of app.scenes.viewsOf('water')) v.water?.setQuality?.(options.caustics === false ? 0 : 1);
    },
  };

  const fx = new WaterFx(app);
  const swim = installSwim(app, world, fx);
  water.isSwimming = swim.isSwimming;
  water.settle = swim.settle;
  // V5 (S): perícia de natação, mergulho no tabuleiro e janela do mestre
  water.dive = swim.dive;
  water.swimSkillOf = swim.skillOf;
  water.openSwim = id => openSwimDialog(app, id);
  const wet = installWetness(app, world, fx, swim);
  water.makeWet = wet.makeWet;
  water.wetness = wet.wetness;
  const fl = installFloaters(app, world, fx);
  water.floating = fl.floating;
  water.sunk = fl.sunk;
  water._uw = installUnderwater(app, world);
  const pud = installPuddles(app, world, fx);
  water.puddleAt = pud.puddleAt;
  water.splash = (pos, o) => pud.splash(pos, o);
  water.puddles = pud;
  water.fishing = installFishing(app, world, fx);
  installWaterUI(app);
  // V5 (S): chão recortado sob a água funda (bacia real à vista) e alças do mestre para esticar a água em altura
  water.holes = installHoles(app, world);
  // V6 (item 4): máscara de toda água vista de cima (grama/flores não nascem dentro d'água)
  water.cover = installWaterCover(app, world);
  // V6 (item 3): água e vida marinha embaixo de terra (ilha/terreno acima do nível) não são desenhadas nem criadas
  water.landCut = installLandCut(app);
  // V8 (C3): escavar o leito de lagos/rios no relevo (⛏ no painel da água) — o terreno vira o fundo
  const cv = installCarve(app);
  water.carve = cv.carve; water.autoCarve = cv.autoCarve; water.carveWhyNot = cv.whyNot; water.isCarved = isCarved;
  water.fx = fx;
  water.vehStep = installVehicleWater(app, world, fx).vehStep;
  // V6 (item 6): água congelada com a neve no máximo (ou pelo mestre) — anda-se por cima, deslizando
  water.ice = installIce(app, world);
  water.handles = installBodyHandles(app);
  installSwimUI(app);
  warmWaterSounds();

  // Pré-compilação (em paralelo, sem travar) do que nasce INVISÍVEL e o núcleo não aquece sozinho: poças de chuva,
  // névoa/partículas/bolhas submersas, gotas e anéis, poça do mestre, boia/linha da pesca. Sem isto o 1º quadro em
  // que cada um aparece compila o shader na hora (travada ao começar a chover, mergulhar ou pescar).
  const warmTargets = () => {
    const list = [pud.mesh, fx.drops, fx.rings, ...(water._uw?.warmTargets || []), water.fishing?.warmGroup];
    const pm = pud.manualMat?.();
    if (pm) { const g = new THREE.Mesh(pud.mesh.geometry, pm); list.push(g); }
    return list.filter(Boolean);
  };
  let warmTimer = 0;
  const warmAll = () => {
    clearTimeout(warmTimer);
    warmTimer = setTimeout(async () => {
      for (const o of warmTargets()) { try { await app.scenes.warmObject?.(o); } catch { } }
    }, 2500);
  };
  // V8 (P5): o aquecedor refaz a pré-compilação a cada carga de cena E a cada troca de qualidade (as luzes mudam de contagem e os
  // programas antigos não servem: a 1ª poça/mergulho/pesca depois de alta→ultra compilava em jogo). Sem addWarmer, só no 'loaded'.
  app.scenes.addWarmer?.('agua', async () => { for (const o of warmTargets()) { try { await app.scenes.warmObject(o); } catch { } } });
  app.scenes.on('loaded', () => { if (!app.scenes.addWarmer) warmAll(); });
  warmAll();

  // por quadro: efeitos + cor do céu/horizonte para a água (o oceano some no horizonte com a cor do céu)
  let n = 0;
  app.frameHooks.push(dt => {
    fx.update(dt, world);
    if (++n % 10) return;
    const sky = app.environment?.sky?.uniforms;
    const views = app.scenes.viewsOf('water');
    if (!views.length) return;
    const k = sky?.intensity?.value ?? 1;
    for (const v of views) {
      const w = v.water;
      if (!w?.setSkyColors) continue;
      const wu = (w._mat || w.material).uniforms;
      if (!wu) continue;
      if (sky) {
        wu.uSkyColor.value.copy(sky.zenith.value).multiplyScalar(k);
        wu.uHorizonColor.value.copy(sky.horizon.value).multiplyScalar(k);
      }
      const q = options.caustics === false ? 0 : 1;
      if (wu.uQuality.value !== q) w.setQuality(q);
    }
  });
}
