// Instalação dos módulos opcionais (cada um exporta install(app)). A ordem importa pouco:
// eles se registram nos pontos de extensão do App (fx, menus, ferramentas, painéis, quadros).
import { install as installAssetPack } from './engine/assetPack.js';
import { install as installTerrain } from './engine/terrain.js';
import { install as installGroundCover } from './engine/groundCover.js';
import { install as installBuild } from './ui/generatorDialog.js';
import { install as installCombat } from './combat.js';
import { install as installLevels } from './engine/levels.js';
import { install as installXray } from './engine/xray.js';
import { install as installThirdPerson } from './engine/thirdPerson.js';
import { DAMAGE_TYPES } from './engine/vfx.js';

/** Efeitos de dano por tipo (cortante, fogo, gelo, elétrico...) sincronizados: app.playFx({ type: 'damage', damageType, position, from }). */
function installDamageFx(app) {
  app.registerFx('damage', fx => {
    const id = fx.damageType || 'cortante';
    app.vfx.spawnDamage?.(id, { position: fx.position, from: fx.from, scale: fx.scale, color: fx.color });
    const dt = DAMAGE_TYPES.find(d => d.id === id);
    if (dt?.sound) app.audio.playOneShot(dt.sound, { position: fx.position });
  });
}

/** Passos na neve acumulada soam como neve (exceto sobre piso de madeira/metal/carpete). */
function installSnowSteps(app) {
  app.scenes.surfaceHooks.push((x, y, z, cur) => {
    if (['wood', 'metal', 'carpet', 'tile', 'water'].includes(cur)) return null;
    return (app.groundCover?.heightAt?.(x, z) || 0) > 0.02 ? 'snow' : null;
  });
}

const MODULES = [
  ['assetPack', installAssetPack],
  ['terrain', installTerrain],
  ['groundCover', installGroundCover],
  ['damageFx', installDamageFx],
  ['snowSteps', installSnowSteps],
  ['construir', installBuild],
  ['combat', installCombat],
  ['levels', installLevels],
  ['thirdPerson', installThirdPerson],
  ['xray', installXray],
];

export function installModules(app) {
  for (const [name, install] of [...MODULES, ...(app.extraModules || [])]) {
    try { install(app); } catch (e) { console.error(`[módulo ${name}] falhou ao instalar`, e); }
  }
}
