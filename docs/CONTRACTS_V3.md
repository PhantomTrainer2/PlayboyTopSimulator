# Contratos V3 — Expansão "Caludio.txt" (50 pedidos)

Leia antes: `docs/ARCHITECTURE.md` (seção "Módulos da expansão V2") e `docs/CONTRACTS_V2.md`.
Projeto: VTT 3D no navegador (Three.js r186 WebGL2, ES Modules sem build, import map `/vendor/three/...`),
servidor Node (Express + ws) autoritativo em `server/`. UI e comentários em **pt-BR**.

## 0. Regras para quem implementa um pacote

1. **Não edite arquivos do núcleo** (lista abaixo). Crie arquivos novos no seu diretório e plugue pelos
   pontos de extensão. Se precisar MESMO de uma mudança no núcleo, descreva-a no relatório final
   (arquivo, trecho, motivo) — o integrador aplica. Exceção: os arquivos que a seção do seu pacote diz
   que são seus.
2. **Carregamento automático**:
   - Cliente: todo `public/js/mods/<nome>.js` com `export function install(app)` é importado e
     instalado no início (antes da cena carregar). Arquivos começando com `_` são ignorados.
     Pode importar seus próprios arquivos de `public/js/<seu-diretório>/`.
   - Servidor: todo `server/mods/<nome>.js` com `export function register(api)` é carregado ao iniciar
     (reinicie o servidor para testar). Veja `loadServerMods()` em `server/handlers.js` para o `api`.
3. **Desempenho é requisito** (o mestre reclamou de FPS):
   - Compartilhe geometrias/materiais (`engine/optimize.js`: `sharedGeometry`, `sharedMaterial`,
     `boxesGeometry`, `mergeStatic`, `disposeObject`). Objetos estáticos: uma malha por material.
   - Muitas cópias iguais → `InstancedMesh`. Nada de alocação por quadro (reuse Vector3).
   - Luzes: há um orçamento fixo (as N mais próximas ficam acesas). Não crie luzes por partícula/efeito
     persistente; use emissivo/sprites. Sombras só onde importa.
   - Gere conteúdo pesado sob demanda (lazy) e em cache.
4. **Teste no app real** (obrigatório antes do relatório). Harness pronto em
   `C:/Users/gallo/AppData/Local/Temp/claude/C--Users-gallo-Desktop-PUC-Tabletop2/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/qa/`
   (`run.mjs`, `lib.mjs` com `mainEval` e `joinAsGM`). Copie para uma pasta SUA (no seu scratchpad) e:
   - servidor: `PORT=<sua porta> VTT_DATA=<pasta temp sua> node server/index.js` (porta exclusiva do pacote,
     ver tabela); pare SÓ o seu processo no fim (PowerShell: `Get-NetTCPConnection -LocalPort <porta>`),
     **nunca** `taskkill /IM node.exe` ou `/IM python.exe` (outros agentes estão rodando);
   - `node run.mjs http://localhost:<porta> ./seu-teste.mjs ./saida` (Edge headless; já tem a flag que
     libera WebSocket em localhost; `page.evaluate` roda em mundo isolado — use `mainEval` para acessar
     `window.vtt` = app);
   - erros de console do patchright às vezes não chegam: confira com `mainEval` e screenshots;
   - tela 3D preta = shader que não compilou: veja `renderer.info.programs` + `gl.getProgramParameter`.
5. Ao terminar: `node --check` em todos os seus arquivos, remova páginas/arquivos de teste do projeto,
   e devolva um relatório: o que fez (por item do pedido), API, como testou (com resultados), limitações
   honestas, e mudanças de núcleo que precisa.

### Arquivos do núcleo (do integrador — não editar)
`public/js/app.js`, `main.js`, `modules.js`, `state/store.js`, `net/*`, `shared/*`, `core/*`,
`engine/{renderer,sceneManager,interaction,cameras,physics,vision,levels,keys,optimize,primitives,materials,assets,audio,vfx}.js`,
`engine/entities/{tokenView,propView,structureViews,lightUtil}.js`, `ui/{dom,inspector,chat,sheet*,combat,owners,chest,links,objectCatalog,pushLink}.js`,
`ui/panels/*` (exceto os que um pacote cria), `server/{index,handlers,rooms}.js`.

## 1. Pontos de extensão (cliente) — `app` = `window.vtt`

| Ponto | Uso |
|---|---|
| `app.registerFx(type, fn)` + `app.playFx({type,...})` | efeito sincronizado para todos |
| `app.contextMenuProviders.push(({entity, point}) => items)` | itens no botão direito |
| `app.defaultActions.push((entity, {ev, mode}) => fn \| null)` | ação do duplo clique (antes da padrão) |
| `app.frameHooks.push((dt, t) => …)` | por quadro (roda depois da visão) |
| `app.extraPanels.push({ icon, label, gm, render(el) })` | aba na barra lateral |
| `app.settingsSections.push({ title, render(el) })` | seção em ⚙️ Ajustes |
| `app.keys.register(id, {label, keys:['KeyH'], group})`, `app.keys.on(id, fn)`, `app.keys.isDown(id)` | atalhos configuráveis (o jogador troca em Ajustes). Já existem: `move.forward/back/left/right/run/jump/crouch`, `interact` (E) |
| `app.interaction.followHooks.push(ctx => …)` | movimento em 3ª pessoa: `ctx = { view, dir, dt, run, speed, yFn, handled }` — mude `ctx.speed`, `ctx.dir`, `ctx.yFn = y => novoY`, ou `ctx.handled = true` para assumir o controle (veículo, nado, pulo) |
| `app.interaction.registerTool(def)` | ferramenta na barra (ver terrain.js) |
| `app.interaction.moveGate` | (núcleo) restrições de combate |
| `app.interaction.suspended = true` | desliga cliques do editor (modo ação, câmera conduzida) |
| `registerTokenAddon({ create, update, tick, dispose, anim })` de `engine/entities/tokenView.js` | decora tokens (overlays, poses, expressões). `anim(view, want, {moving, dead})` troca a animação escolhida |
| `registerMediaType(type, { build(view, media) → { texture, tick?, dispose? } })` de `tokenView.js` | mídia nova de token (ex.: `'doll'`) |
| `registerPrimitive(id, def)` de `engine/primitives.js` | objetos procedurais (catálogo, geradores). `def`: label, category, icon, build, defaults, collider, surface, light, emitter, interact, hidden |
| `registerViewClass(kind, Class)` de `engine/sceneManager.js` + `registerEntityKind(kind, defaults, label)` de `shared/entities.js` | tipo de entidade novo (registre nos DOIS lados: cliente e servidor) |
| `app.scenes.surfaceHooks.push((x,y,z,cur) => 'snow' \| null)` | superfície de passos |
| `app.scenes.surfaceTypeAt`, `surfaceHeightAt`, `playStep`, evento `scenes.on('token.step', …)` | chão |
| `app.arms` (armas), `app.levels` (andares), `app.groundCover` (neve/chuva no chão), `app.vfx.spawn/spawnDamage`, `app.audio.playOneShot(nome, {position})`, `app.environment`, `app.weather` | sistemas existentes |
| `app.store`: `entity(id)`, `scene`, `updateEntity`, `createEntities`, `interact(id, action, value)`, `moveToken`, `actor(id)`, `updateActor`, `isGM`, `ownsEntity(e)`, `user` | estado e escrita (o servidor valida) |

Entidades: `token` (position, facing [rad, direção = (cos, sin) no XZ], size [w,h], media, collider {radius,height}, ownerIds, actorId), `prop` (primitive, params, position, rotation, scale, interact {type,state,…}, surface, level, groupId), `wall` (a,b [x,z], bottom, height, material, state, hp), `door`/`window` (a,b, bottom, state/open, sill, height), `light`, `emitter`, `water`, `zone`, `terrain`… (`public/js/shared/entities.js`).

### Contrato do token (campos sincronizados que o DONO pode alterar)
`pose` · `expression` · `held` · `carry` · `wet` · `snowy` · `outfit` · `concealed` · `vehicleId` · `seat` · `mountId` · `emote` · `wounds` (além de position, facing, anim, media, size, equipped…).

- `pose`: `'stand' | 'crouch' | 'sit' | 'sit_floor' | 'lie' | 'sleep' | 'hidden' | 'dead' | 'swim' | 'drive' | 'ride' | 'carry'` (vazio = em pé).
- `concealed: true` → o servidor esconde o token de todos menos dono e mestre (guarda-roupa, embaixo da cama).
- `anim: { name, t }` → animação única (todos veem). Nomes de animação (sprites e personagens criados):
  `idle, walk, run, crouch, crouch_walk, jump, fall, land, sit, sit_floor, lie, sleep, dead, death,
  attack, attack_slash, attack_thrust, attack_overhead, shoot, punch, slap, grab, throw, hold, carry,
  carry_shoulder, carry_back, drink, eat, swim, ride, drive, hurt, dodge, cheer, talk, wave`.
  Quem não tem uma animação cai para a mais próxima (`run→walk`, `crouch_walk→crouch→idle`...).
- `expression` (opcional, sincronizado) e expressão **derivada** localmente (auras) — nomes:
  `neutral, happy, sad, angry, scared, disgusted, serene, surprised, pain, sleep, dead, flirty`.

## 2. Pacotes, donos e portas de teste

| Pacote | Porta | Diretórios/arquivos SEUS |
|---|---|---|
| A — Personagens 2.5D | 3321 | `engine/paperDoll.js` (pode reescrever), `ui/charCreator.js`, `public/js/characters/*`, `public/js/mods/characters.js` |
| B — Ações do personagem | 3322 | `public/js/actions/*`, `public/js/mods/actions.js`, `server/mods/actions.js` |
| C — Veículos e montarias | 3323 | `public/js/vehicles/*`, `public/js/mods/vehicles.js`, `server/mods/vehicles.js` |
| D — Água e umidade | 3324 | `engine/water.js`, classe `WaterView` em `engine/entities/miscViews.js` (só ela), `public/js/water/*`, `public/js/mods/water.js`, `server/mods/water.js` |
| E — Destruição e sangue | 3325 | `public/js/destruction/*`, `public/js/mods/destruction.js`, `server/mods/destruction.js` |
| F — Natureza e renderização | 3326 | `engine/{nature,terrain,groundCover,particles,grading,postfx,sky,environment}.js`, `engine/wind.js`, `public/js/mods/nature.js`, `ui/panels/lightingPanel.js` |
| G — Construções, lojas e geração | 3327 | `engine/{generators,architecture,assetPack}.js`, `engine/assetPack2.js` (novo), `ui/generatorDialog.js`, `public/js/build/*`, `public/js/mods/{power,shops,food}.js`, `server/mods/{power,shops}.js` |

Interfaces entre pacotes (use se existir; funcione sem):
- A expõe `app.characters` = `{ OUTFITS, HAIRSTYLES, ACCESSORIES, renderPortrait(recipe), normalize(recipe) }` e a mídia `'doll'` (`media = { type:'doll', recipe }`), lendo `view.e.pose`, `view.e.expression`, `view.expressionOverride` (auras), `view.e.outfit`, `view.animState`.
- B expõe `app.actions` = `{ setPose(tokenId, pose), jump(tokenId), carry(carrierId, targetId), drop(), …, AURAS }`.
- C expõe `app.vehicles` = `{ enter(tokenId, vehicleId, seat), exit(tokenId), list() }`; registra primitivas `veh:*` e montarias `mount:*`.
- D expõe `app.water` = `{ surfaceAt(x, z) → { y, depth } | null, isSwimming(view), makeWet(tokenId, amount) }`.
- E expõe `app.blood` = `{ splatter(position, {amount, direction}), pool(tokenId), wound(tokenId, at) }` e `app.destruction` = `{ damage(entityId, amount, type), explode(position, radius) }`.
- F expõe `app.wind` = `{ at(x, z) → {dir:[x,z], strength}, zones }` e `app.nature` (estações/ciclo de vida).
- G expõe `app.power` (circuitos) e `app.shops`.

## 3. Os pedidos por pacote (texto original em `Caludio.txt` na raiz)

**A — Personagens 2.5D** (5, 8, 15, 31, 36-visual, 29-roupas): personagens criados "LINDOS", semi-realistas
pintados em 2D/2.5D de alta resolução como na referência `fotoexemplo.jpeg` (retratos pintados, iluminação
dramática, proporções humanas reais), billboard com vários lados, animações fluidas (andar, correr,
agachar, pular, piscar, respirar…), customização completa (corpo: músculos, peso, altura, tamanho de
seios e bunda; rosto, cabelo, pele, roupas, acessórios) e expressões. Mais roupas/estilos (catálogo usado
no guarda-roupa e nas lojas).

**B — Ações** (4, 21, 22, 29, 36-lógica, 39, 40, 41, 43, 50): pular (Espaço) e agachar (Ctrl) com teclas
configuráveis, em 3ª pessoa e no tabuleiro; sentar (bancos, cadeiras, camas, chão); deitar/dormir/cochilar
na cama; esconder no guarda-roupa/embaixo da cama (`concealed`); trocar de roupa no guarda-roupa (abre
catálogo do A); socos/tapas/agarrões desarmado; pegar objetos pequenos na mão, guardar e arremessar;
comer/beber (rio, copo, garrafa; comida grande some aos poucos); carregar corpos/objetos (braços,
cavalinho, ombro — um por vez); morrer de forma dramática (cai deitado, sem se mexer, sangue nas costas —
peça a poça ao E se existir); auras em NPCs ("Amedrontador", "Forte", "Fedorento", "Amigável", …) com
reação automática de expressão num raio de 18 m e aura diferente por jogador.

**C — Veículos e montarias** (6, 10, 11, 12, 19, 34-veículos): entrar/sair, dirigir (física arcade),
farol, seta, buzina, combustível (posto de gasolina, bomba, galão transportável), dano; interiores e
modelos bonitos/realistas para carros, motos, helicópteros, aviões, navios (velas, vento — use `app.water`
e `app.wind` se existirem); portas dos veículos abrem; cavalos e montarias medievais/modernas com
animação; cenários de perseguição infinitos (o cenário rola para sempre; montarias, veículos ou
jogadores correndo).

**D — Água e umidade** (17, 18): rios e mares fundos, oceano infinito (ilha), nadar (mouse e 3ª pessoa),
objetos boiam, tokens ficam molhados (chuva, poça, rio) e com neve; base para navios (C).

**E — Destruição e sangue** (13, 16, 22-sangue): portas e janelas destrutíveis (janela já tem estado
`broken` com cacos — complete o dano no servidor), queda do prédio quando a base quebra (estragando o que
estiver perto), inflamáveis → explosão, fogo, fumaça; sangue nos golpes (sons de sangue), sangue no chão
que seca e escurece com o tempo, ferimentos nos tokens.

**F — Natureza e renderização** (25, 26, 27, 28, 45, 46, 48, 49): chuva molha chão/árvores/grama
(passos molhados, gotas caindo de galhos), neve nas árvores/grama (ambiente branco; bater na árvore
derruba neve, às vezes soterra o jogador), ciclo de vida da vegetação (slider de estação, morrer,
florescer, folhas caem, frutas por árvore, flores na grama), bug visual da neve conforme distância/ângulo
da câmera, visual mais realista e iluminação/sombras melhores (internos, noite), grama mais viva e
configurável (altura, largura), zonas de vento com slider (vegetação, barracas, varais), filtro/iluminação
cel-shading (Zelda BOTW / Ghibli), **o pincel de terreno não funciona — corrija**.

**G — Construções, lojas e geração** (3, 20, 30, 34-móveis, 35, 38, 42, 47): interruptores e disjuntores
por cômodo/estrutura, geração sem caminhos sem saída (escada dando em parede, corredores mortos) e sem
objetos repetidos, lojas (roupas, armas, acessórios, cabelo; NPC cabeleireiro), portas de móveis abrem
(armários, guarda-roupas, geladeira…), estabelecimentos com interiores ricos (hospital, escola,
biblioteca, açougue, mercados, shopping, restaurantes de culturas diferentes; medieval e moderno; preset
ou aleatório), comidas bonitas animadas (fumaça/vapor), gerador de terror (Resident Evil/Silent Hill:
caminho linear ou mansão; sangue, destruído, macabro).

**Integrador (núcleo)**: otimização geral, bugs de editor (1, 2, 7, 9, 14, 20-escadas, 23, 24, 32, 33,
37, 44), integração e testes finais.

## 4. Resultado da integração (o que existe de fato)

### Núcleo (integrador)
- **Atalhos**: `app.keys` (`register`, `on`, `isDown`, `label`); padrões `move.*` (WASD/setas), `move.run`
  (Shift), `move.jump` (Espaço), `move.crouch` (Ctrl/C), `interact` (E). Os grupos "Ações" e
  "Veículos e montarias" são registrados pelos pacotes B e C. Tudo editável em ⚙️ Ajustes.
- **Desfazer**: `store.undo()` / `store.redo()` (Ctrl+Z / Ctrl+Y ou Ctrl+Shift+Z), 100 passos por usuário;
  edições seguidas das mesmas entidades em menos de 1,5 s viram um passo. Só entra no histórico o que
  passa por `store.createEntities/updateEntity/updateEntities/deleteEntities/moveToken`; escritas de
  automação mandadas direto pelo `socket.request` (molhado/neve do D) ficam de fora.
- **fx**: os tratadores recebem `(fx, meta)`; `meta.local = true` quando o efeito saiu deste cliente.
- **Dano de arma em objetos**: `actionMode` aplica o dano real em props com `interact.hp` e veículos
  (`interact.type === 'vehicle'`), e manda `targetId`/`amount` no fx `impact`.
- **Visão**: luzes com `userData.reveals` (faróis dos veículos) entram em `visionLights()`.
- **Destroços de parede**: 1 `InstancedMesh` por parede, pousando na superfície de baixo
  (`ctx.surfaceHeightAt`). Janela quebrada não bloqueia mais a passagem.
- **Água**: o pré-passe de profundidade respeita `alphaTest` (billboards não furam a água);
  `surfaceTypeAt` usa `WaterView.containsPoint` (rios por caminho e oceano).
- **Câmera de 3ª pessoa**: `yawBehind(facing)` (`engine/cameras.js`) põe a câmera atrás do token.
- **Sombras e shaders**: ver "Desempenho" em `ARCHITECTURE.md` (`maxShadowLights`, `noPointShadow`,
  sombras pontuais sob demanda, pré-compilação).

### A — `app.characters`
`OUTFITS`, `OUTFIT_SETS`, `HAIRSTYLES`, `ACCESSORIES`, `normalize`, `randomRecipe(seed, {base, era})`,
`applyOutfit(recipe, setId | patch)`, `renderPortrait(recipe, size)`, `renderFrame`, `media`,
`tokenSize`, `applyToToken`, `listOutfits({slot, era})`, `playLocal`, `stats`.
Mídia `{ type: 'doll', recipe }`; o tratador expõe `poses` e `handlesPose(pose)`. Quadros pintados em
até 3 web workers, cache LRU de 256 MB (ajustável em ⚙️ Ajustes).

### B — `app.actions`
`AURAS`, `TINT_OUTFITS`, `CARRY_LABELS`, `onConsume[]`, `setPose`, `jump`, `crouch`, `standUp`, `sit`, `lie`,
`sleep`, `nap`, `hide`, `unhide`, `changeOutfit`, `pickUp`, `drop`, `stow`, `throwHeld`, `eat`, `drink`,
`drinkWater`, `consumeItem`, `inventory`, `carry`, `release`, `punch`, `slap`, `grab`, `breakFree`, `kill`,
`revive`, `setAura`, `auraDialog`, `isCarried`, `carrierOf`, `holdable`, `furnitureSpec`.
- Token: `furniture {id, slot, mode, h, dir, tilt, stand}`, `aura {preset, radius, perUser}`,
  `carry {id, style, kind}`, `held {name, icon, entity, left, consumable, companions?}`.
- Servidor: `actions.pickUp`, `actions.drop`, `actions.stow`, `actions.unstow`, `actions.useItem`,
  `actions.carry`, `actions.release`, `actions.breakFree`; `pose: 'dead'` bloqueia o movimento até "Reviver".
- Primitivas podem declarar `holdable: true|false` e `consumable: { kind: 'food'|'drink', bites, heal }`.
- Ajustes em tempo de execução (no lugar de ganchos do núcleo): `scenes.isDead` também vê
  `pose === 'dead'`; `interaction.moveGate` encadeado; tratador do fx `anim` e `app.playFx` encadeados.

### C — `app.vehicles`
`enter(tokenId, vehicleId, seat?)`, `exit(tokenId)`, `list()`, `seatOf(tokenId)`, `riders(vehicleId)`,
`lights(id)`, `horn(id)`, `refuel(id)`, `damage(id, amount, at?)`, `chase.{start, stop, set, state,
centerOnCamera}`, `manager`, `fuelRate`, `runOverDamage`.
- Primitivas: 8 carros, moto, bicicleta, helicóptero, avião, lancha, veleiro, carruagem, carroça
  (`veh:*`); cavalo, mula, camelo, lobo, elefante (`mount:*`); `veh:gas-station`, `veh:fuel-pump`,
  `veh:jerrycan`, `veh:ramp`.
- Token: `vehicleId`, `seat`, `pose` (`drive`, `sit`, `ride`, `stand`). Prop: `vehicle.driverCid`.
- Servidor: `interactHooks.vehicle`, `fuel-pump`, `jerrycan`; handlers `veh.sync` (~12 Hz, motorista
  é a autoridade) e `veh.can`. Cena: `scene.chase` (modo perseguição).

### D — `app.water`
`surfaceAt(x, z, {y?, floorY?})`, `isSwimming(viewOrId)`, `makeWet(tokenId, amount, {set?, snow?})`,
`wetness(viewOrId)`, `waveHeight(x, z, t?)`, `buoyancy(x, z, {length, width, heading, draft, y})`,
`isFloatable(e)`, `time()`, `presets`, `openDialog(id)`, `world`, `settle(e)`.
- Água: `depth`, `shore`, `floorColor`, `flowSpeed`, `flowAngle`, `path` + `width` (rio),
  `infinite` + `island {shape, size, coast, beach}` (oceano). Prop: `float: true`.
- Token: `pose: 'swim'`, `wet`, `snowy` (0..1, o anfitrião mestre grava em passos de 0,25).

### E — `app.blood` e `app.destruction`
`app.blood = { splatter(pos, {amount, direction}), pool(tokenId, {force}), wound(tokenId, at, kind),
hit(tokenId, {from, point, type, amount}), clearWounds, clearAll }`;
`app.destruction = { damage(id, amount, type), explode(pos, radius, power), detonate, ignite,
extinguish, repair, rebuild, profile }`.
- Servidor: `destr.damage/explode/ignite/extinguish/repair/rebuild/cfg` (mestre), `gore.hit/add/wound/pool`
  (qualquer jogador, com limite de taxa), `gore.clear` (mestre); mensagem `destr.hurt` para o anfitrião.
- Entidades: `decals` (1 por cena, buffer circular de 360), `rubble`; token `wounds`; prop `flammable`,
  `explosive`, `wreck`. Ruínas guardadas em `room.state.destruction.ruins` (só no servidor).

### F — `app.wind`, `app.nature`
`app.wind = { at(x, z) → {dir, strength, gust}, zones, field }` (GLSL: `WIND_U`, `WIND_GLSL` →
`vttWindAt(xz)` em `engine/wind.js`); `app.nature = { season(), setSeason(s | null), factors(),
shakeTree(id, byTokenId), forest, FRUITS, LIFE, particles, setMaterialPatch(on), debug() }`;
`app.groundCover.puddleAt(x, z)`.
- Cena: `nature.season` (0..4 ou `null` = por árvore), `weather.wind`, `weather.gust`, `grade.toon`,
  `grade.toonStrength`, `grade.outline`. Árvore: `params.life`, `params.fruit`, `params.blossomColor`.
  Props `wind-zone`, `flag`, `banner-wind`, `clothesline`. fx `nature.shake`, `nature.leaves`.
- Materiais próprios entram na chuva/neve e no cel-shading chamando `patchSurfaceShader(sh, mat)`
  (`groundCover.js`) e `patchToonShader(sh, mat)` (`grading.js`) no seu `onBeforeCompile`.

### G — `app.power`, `app.shops`, `app.furniture`, `app.food`
`app.power = { isPowered, toggleSwitch, setCircuit, assign, openBreaker, refresh }`;
`app.shops = { open, buy, applyLook, importStyles, shopData }`;
`app.furniture = { info(e), open, close, showItems }`; `app.food = { info, consume, refill, near }`.
Geradores: `generateMap(tipo, { style, culture, shopKind, layout })`, `generateEstablishment`,
`buildFromPlan`, `registerMapType`, `registerRoomType`, `validateMap`.
- Campos: `circuit` (luzes/aparelhos/interruptores), `powered`, `off`; `interact.type` `switch`,
  `breaker`, `storage` (`storage.take`/`storage.put`), `shop`; prop `food {portions…}`; token `shop`/`npc`.
- Servidor: `interactHooks.switch/breaker/storage/shop`; handlers `power.set/assign/rename/refresh`,
  `shop.buy`, `shop.decide` (aprovação do mestre), `food.consume`, `food.refill`.
