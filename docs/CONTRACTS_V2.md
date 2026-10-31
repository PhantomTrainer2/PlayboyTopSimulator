# Contratos V2 — Expansão (pedidos dos jogadores)

Complementa `docs/ARCHITECTURE.md` (seção "Módulos da expansão V2"). Todos os módulos abaixo já estão
integrados em `public/js/modules.js`. Regras para criar módulos novos:

- **Não edite arquivos existentes** fora da lista do seu pacote. Crie arquivos novos e exporte
  `export function install(app)` no módulo principal — o integrador adiciona em `public/js/modules.js`.
- UI em pt-BR, comentários curtos em pt-BR, ES Modules, sem CDN, sem build.
- Teste com páginas em `public/dev/<nome>.html` (import map `/node_modules/...`, servidas por
  `python -m http.server` na raiz) ou no app real (`npm start`, porta livre, `VTT_DATA=<pasta temp>`).
  Remova as páginas de teste ao terminar (ou deixe só se úteis e documentadas).

## 1. Pontos de extensão já existentes no App (`window.vtt` = app)

| API | Uso |
|---|---|
| `app.registerFx(type, fn)` | `app.playFx({ type, ... })` executa localmente e envia para todos os outros na cena; quem recebe chama `fn(fx)` |
| `app.contextMenuProviders.push(({ entity, point }) => items)` | itens extras no menu do botão direito (`{ icon, label, action, danger? }`, `'-'`, `{ header }`) |
| `app.frameHooks.push((dt, t) => {})` | chamado a cada quadro |
| `app.extraPanels.push({ icon, label, gm, render(el) })` | nova aba na barra lateral (registre durante `install`) |
| `app.interaction.registerTool({ id, icon, label, gm, key?, cursor?, onActivate, onDeactivate, onPointerDown(ev, ndc), onPointerMove(ev, ndc), onPointerUp(ev, ndc), renderOptions(el) })` | ferramenta na barra esquerda; recebe todos os eventos de ponteiro do canvas enquanto ativa (o botão direito sem arrastar continua abrindo o menu) |
| `app.interaction.suspended = true` | desliga seleção/arrasto do mouse (modo ação, cenas cinematográficas) |
| `app.impactFrame(strength=1, ms=90, color=[1,1,1])` | quadro de impacto (alto contraste) + tremor |
| `app.cameras.shake(amp, dur)`, `app.cameras.aim` (0..1), `setMode('orbit'\|'iso'\|'follow'\|'free', { view })`, `flyTo(pos, target, dur)`, `focusOn(p)`, `playRail(steps)`, `followYaw`, `followTarget`, `keys` (Set de `KeyboardEvent.code`) | câmera |
| `app.engine` (`scene`, `camera`, `renderer`, `canvas`, `elapsed`, `onUpdate(fn)`, `postfx.setImpact`) | motor |
| `app.store` (`state`, `scene`, `user`, `isGM`, `entity(id)`, `actor(id)`, `system(id)`, `ownsEntity(e)`, `ownsActor(a)`, `myTokens()`, `myActor()`, `createEntity(e, sceneId?)`, `createEntities(list, sceneId?)`, `updateEntity(id, changes)`, `updateEntities([{id, changes}])`, `deleteEntities(ids)`, `updateActor(id, changes)`, `interact(id, action, value)`, `library(col)`, `saveLibrary(col, item)`, `deleteLibrary(col, id)`, `on(evt, fn)`) | estado (eventos: `load`, `entity.created/updated/deleted`, `actor.updated`, `library`, `combat`, `scene.updated`, `view.scene`…) |
| `app.scenes` (`view(id)`, `tokens()`, `viewsOf(kind)`, `segments`, `pick(ndc)`, `groundPoint(ndc)`, `surfaceHeightAt(x, z, fromY, excludeId)`, `getActorData(actor)`, `isDead(e)`) | cena 3D |
| `TokenView` (`e`, `root`, **`anim`** (grupo livre p/ animações procedurais), `body`, `mesh` (plano) / `model` (3D), `displayPos`, `targetPos`, `dragging`, `size`) | token |
| `app.applyDamage(ref, amount, resource?)` (negativo = cura), `app.applyCondition(ref, id, rounds)`, `app.rollFormula(f, { actorId, flavor, silent })`, `app.postChat({ type: 'system'\|'text', text })`, `app.toast(msg, type)`, `app.uploadFile(File)` → `{ url, name, type }`, `app.pickAsset(type)` | ações |
| `app.audio.playOneShot(nomeOuUrl, { position, volume })`, `app.vfx.spawn(type, opts)` | som/efeitos locais (use `app.playFx` para sincronizar) |
| `app.combatGate(tokenId)` → `{ ok, reason }` | (integrador) restrições de combate por turno |
| `app.weaponsOf?.(token)` | (armas) |

**Biblioteca da mesa** (servidor): `store.saveLibrary('weapons'|'prefabs'|'characters'|'presets', item)` —
todos recebem (`store.library(col)`); só o mestre grava (exceto `characters`: o dono).

**Chaves que jogadores podem alterar no próprio token**: `position, rotation, facing, anim, light,
effects, showName, equipped`.

**Registro de primitivas** (`engine/primitives.js`): `registerPrimitive(id, { label, category, icon,
build(params, ctx) → Object3D | { object, tick(dt,t), dispose() }, defaults, collider, surface, light,
emitter, interact, hidden })`. Prop com `primitive: id` e `params: {...}` usa o construtor. Geometrias/
materiais compartilhados em cache devem ter `userData.shared = true` (o PropView clona materiais
compartilhados e não descarta geometria compartilhada). `ctx = { envMap, assets, entity, isGM }`.

**Texturas** (`engine/proceduralTextures.js`, já existe): `SURFACES`, `getSurfaceTextures(id)`,
`surfaceMaterial(id, { repeat:[x,y], color, side })`. Ids: plaster, brick, stone, wood, metal,
rusty-metal, concrete, tiles, wallpaper, rock, marble, cobblestone, planks, parquet, carpet, dirt,
grass, gravel, sand, snow, asphalt, roof-tiles, thatch. `scale` = metros por repetição.

## 2. Esquema de entidades (adições)

- **wall**: `material` (id de superfície; padrão `plaster`), `state: 'intact'|'damaged'|'destroyed'|'open'`,
  `hp`, `maxHp`, `level` (andar), `groupId`.
- **prop**: `params`, `level`, `groupId`, `roof: true` (peça de telhado; `roofHidden` esconde),
  `footprint: { minX, minZ, maxX, maxZ, bottom, top }` (casa, p/ ocultar telhado automaticamente),
  `surface` (som de passos), `stairs: { fromLevel, toLevel, bottom:[x,y,z], top:[x,y,z] }`,
  `interact.links: [{ targetId, action, when: 'any'|'on'|'off'|'open' }]`, `interact.items: [{ id, name, icon, qty, description }]`.
- **door / window**: `level`, `groupId`; janela: `open` (bool).
- **token.media** (billboard com lados): `sides: 1|2|4`, `backUrl`, `sideUrl`, `leftUrl`, `rightUrl`,
  `frontArc` (graus, setor frontal), `backArc` (graus), `mirror` (espelha ao ver pelo outro lado),
  `recipe` (dados do criador de personagem). Spritesheets de costas/lado usam o mesmo layout (cols/rows/animations) da frente.
- **token.equipped**: `{ weaponId, ammo, durability, mount: 'hand'|'back'|'hip'|'holster', drawn: bool, reserve }`.
- **terrain** (novo kind, 1 por cena) — ver §5.
- Andares: altura padrão de andar = 3 m; `level = round(y / 3)` quando ausente.

## 3. Pacote de assets (Fork "assets")

`engine/assetPack.js` registra `pack:<id>` (categorias: **Moderno, Medieval, Natureza, Terror,
Masmorra**). **Obrigatórios** (usados pelos geradores):
`modern-car, streetlight, traffic-cone, bench-park, trash-can, dumpster, fire-hydrant, sofa, armchair,
coffee-table, tv-stand, desk-office, office-chair, bookshelf-modern, bed-double, bed-single, nightstand,
wardrobe-modern, dining-table, chair-modern, fridge, stove, kitchen-counter, bathtub, toilet,
sink-bathroom, floor-lamp, ceiling-lamp, potted-plant, crate-wood, barrel-wine, cart, well, campfire,
anvil, bookshelf-old, bed-medieval, wardrobe-old, throne, table-long, bench-wood, stool, chair-wood,
candle, candelabra, torch-wall, chandelier, banner, weapon-rack, hay-bale, market-stall, statue,
cauldron, cage, altar, rug, tent, sack, keg, tavern-bar, rock, boulder, rock-cluster, log, stump, bush,
flowers, mushroom, mushroom-glow, crystal, tombstone, tombstone-cross, coffin, cross-wood, skull-pile,
ritual-circle, blood-pool, pillar-stone, pillar-broken, sarcophagus, treasure-pile, brazier, prison-bars, fence-iron`.
Opcionais: os demais da lista do pedido (veículos, banheiro, hospital, terminais...).
Luz/partículas acompanhantes via `light`/`emitter` da definição (o integrador cria as entidades).

## 4. Arquitetura e geradores (Fork "generators")

`engine/architecture.js` registra (hidden: false, categoria **Arquitetura**): `floor {w, d, thickness, material}`,
`roof {w, d, height, style:'gable'|'hip'|'flat'|'shed', material, overhang}`, `stairs {w, length, height,
steps, material, rail}`, `column {height, radius, material}`, `fence {length, height, style:'wood'|'iron'|'picket'|'stone'}`.
`engine/generators.js`: `generateHouse(opts)` e `generateMap(type, opts)` → `{ entities, scene: overrides }`.
`ui/generatorDialog.js` + `install(app)` (aba **🏗️ Construir** para o mestre, ferramenta 🏠 "Posicionar casa").
Telhados: props `roof: true` com `groupId` + `footprint`; escadas com `stairs`.

## 5. Terreno, grama e árvores (Fork "nature")

`engine/nature.js`: primitiva `tree` (`params: { species: 'oak'|'pine'|'birch'|'palm'|'dead'|'sakura'|'willow',
season: 'summer'|'spring'|'autumn'|'winter', leafColor, height, seed, wind }`, vento animado).
`engine/terrain.js`: `TerrainView` (kind `terrain`):
```
terrain = { kind:'terrain', size: 80, center:[0,0], res: 160, maxHeight: 3,
  layers: ['grass','dirt','stone','sand'],                // canais RGBA do splat
  tiles: { 'i_j': { h: base64(Uint8 32×32), s: base64(Uint8 32×32×4) } },   // blocos editados
  ops: [ { op:'fill', layer:'grass' }, { op:'stroke', layer:'dirt', mode:'paint'|'raise'|'lower'|'smooth'|'flatten', points:[[x,z],…], radius, strength } ],
  grass: { enabled, density, height, color, colorVariance, wind } }
```
TerrainView: `update(e, changes)`, `pickables`, `surfaceHeightAt(x,z)`, `surfaceTypeAt(x,z)`,
`applyBrush({ x, z, radius, strength, mode, layer })` → Set de chaves de tiles alteradas,
`encodeTiles(keys)` → `{ 'tiles.i_j': {h, s} }`, `tick(dt, t)`, `setTokens(list)` (grama se curva).
`install(app)` registra a ferramenta 🖌️ Terreno (cria a entidade `terrain` se não existir).

## 6. Clima, cobertura do chão e VFX (Fork "weather")

`particles.js`: `setLayers([{ type, intensity }])` (camadas ambientes simultâneas: fireflies, magic,
petals, leaves, ash, spores, sparkles, embers, dust, groundfog, snow, rain) + `AMBIENT_LAYERS`.
`groundCover.js`: `new GroundCover(scene)` → `setArea({minX,minZ,size})`, `setSnow({ enabled, maxHeight, accumulateMinutes, startedAt })`,
`setWet({ enabled, startedAt })`, `stampTrail(x, z, radius)`, `setLighting({...})`, `update(dt, elapsed, serverNow, camera)`.
Cena: `weather.layers`, `weather.snowCover = { enabled, maxHeight, accumulateMinutes, startedAt }`, `weather.wetGround = { enabled, startedAt }`.
`vfx.js`: novos tipos + `DAMAGE_TYPES` + `spawnDamage(typeId, opts)`; tipo desconhecido = aviso único e no-op.
Ids novos: shockwave, pierce, acid, psychic, radiant, necrotic, force, thunder, blood-burst, muzzle,
tracer, bullet-impact, dust-impact, wood-splinters, stone-debris, metal-sparks, glass-shatter,
slash-arc, blood-decal, scorch-decal.

## 7. Criador de personagem 2D (Fork "character")

`ui/charCreator.js`: `openCharacterCreator(app, { tokenId?, actorId? })`; `install(app)` adiciona item
"🧑‍🎨 Criar personagem 2D" no menu de tokens/ cena e botão na aba Fichas (via provider/painel).
Gera spritesheets PNG (frente/costas/lado) com animações (respirar, piscar, andar), envia por
`app.uploadFile` e grava `token.media = { type:'spritesheet', url, backUrl, sideUrl, sides, cols, rows, fps, animations, recipe }`.

## 8. Armas e animações de token (Fork "combat")

`engine/tokenAnimator.js`, `engine/weapons.js`, `ui/panels/arsenalPanel.js`, `install(app)`:
fx `anim` e `weapon`, menu "Atacar / Equipar", modo ação (3ª pessoa e mira livre), arsenal na biblioteca
`weapons`, munição/pentes/durabilidade em `token.equipped`, dano via `app.applyDamage`, objetos via
`store.interact(id, 'damage', n)` (paredes também aceitam `damage`), `app.combatGate(tokenId)`.
