# Contratos V4 — "Caludio pt2.txt" (87 pedidos)

Leia antes: `docs/ARCHITECTURE.md` (seções "Desempenho" e "Módulos da expansão V3") e
`docs/CONTRACTS_V3.md` (§1 pontos de extensão, §4 o que cada pacote da V3 expõe — vocês herdam esse código).
Projeto: VTT 3D no navegador (Three.js r186 WebGL2, ES Modules sem build, import map `/vendor/three/...`),
servidor Node (Express + ws) autoritativo em `server/`. UI, comentários e textos em **pt-BR**.
Texto original dos pedidos: `Caludio pt2.txt` na raiz (os números abaixo são as linhas dele).

## 0. Regras para quem implementa um pacote

1. **Não edite arquivos do núcleo nem de outro pacote.** Crie arquivos no seu diretório e plugue pelos pontos de
   extensão. Se precisar MESMO de algo no núcleo, descreva no relatório final (arquivo, trecho, motivo) — o
   integrador aplica. Exceção: os arquivos listados como seus na tabela do §2.
2. **Carregamento automático**: `public/js/mods/<nome>.js` com `export function install(app)` (cliente) e
   `server/mods/<nome>.js` com `export function register(api)` (servidor; reinicie para testar). Arquivos com `_` no
   início são ignorados. Veja `loadServerMods()` em `server/handlers.js` para o `api`.
3. **Desempenho e travadas são requisito** (o mestre reclamou de travadas — item 4/59):
   - Nada de alocação por quadro (reuse `Vector3`), nada de `JSON.stringify`/`traverse` da cena por quadro.
   - Geometria/material compartilhados (`engine/optimize.js`); muitas cópias → `InstancedMesh`.
   - **Luzes**: orçamento fixo (as N mais relevantes ficam acesas). Toda luz que você criar: crie UMA vez, registre
     com `ctx.registerLight`, ligue/desligue pela intensidade, NUNCA dentro de grupo que é escondido/mostrado.
     Sombras de luzes pontuais custam 6 renderizações: só onde importa.
   - Malhas enormes (terreno, chão de água, instâncias espalhadas): `noPointShadow(mesh)` (`engine/optimize.js`).
   - Rede: atualizações contínuas (posição, estado) no máximo ~10–12 Hz e só quando mudam; agrupe em
     `updateEntities`. Nunca uma escrita por quadro.
   - Trabalho pesado (gerar texturas, analisar imagem, pintar quadros) em Web Worker ou fatiado
     (`requestIdleCallback`/`setTimeout` em pedaços), nunca travando o quadro.
   - Shaders novos: não mude `transparent`/`alphaTest`/`side`/`vertexColors` de um material em tempo de jogo
     (cada combinação = shader novo = travada). O núcleo pré-compila o que entra na cena (`_warmShaders`).
4. **Teste no app real** (obrigatório). Harness em
   `C:/Users/gallo/AppData/Local/Temp/claude/C--Users-gallo-Desktop-PUC-Tabletop2/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/qa/`
   (`run.mjs`, `lib.mjs` com `mainEval`/`joinAsGM`; exemplos: `t40.mjs`, `t41.mjs`). Copie para uma pasta SUA no seu
   scratchpad:
   - servidor: PowerShell `$env:PORT='<porta>'; $env:VTT_DATA='<pasta temp sua>'; Start-Process node server/index.js`
     (porta exclusiva do pacote, ver §2); pare SÓ o seu processo no fim (`Get-NetTCPConnection -LocalPort <porta>`),
     **nunca** `taskkill /IM node.exe`;
   - `node run.mjs http://localhost:<porta> ./teste.mjs ./saida` (Edge headless; `page.evaluate` roda em mundo
     isolado — use `mainEval` para acessar `window.vtt`); confira screenshots (abra os PNG) e o console;
   - tela preta / "program not valid" = shader que não compilou: `renderer.info.programs` + `gl.getProgramParameter`.
   - Crie entidades de catálogo com `primitiveEntities(id, pos)` de `ui/objectCatalog.js` (traz `interact`, luz e
     emissores), não com `createEntity('prop', {primitive})` cru.
5. **Outros pacotes rodam em paralelo**: programe contra as interfaces do §3 usando `app.x?.y?.()` e funcione sem
   elas (o integrador testa tudo junto no fim). Não espere o outro pacote.
6. Ao terminar: `node --check` em todos os seus arquivos, remova arquivos de teste do projeto, e devolva um relatório:
   o que fez (por número de pedido), API, como testou (com resultados e prints que você OLHOU), limitações honestas,
   e mudanças de núcleo que precisa. Se a sua cota de uso acabar no meio, apenas pare: o integrador retoma você.

### Arquivos do núcleo (do integrador — não editar)
`public/js/app.js`, `main.js`, `modules.js`, `state/store.js`, `net/socket.js`, `shared/*`, `core/*`,
`engine/{renderer,sceneManager,interaction,cameras,physics,vision,levels,keys,optimize,primitives,materials,assets,audio,vfx,xray,batcher}.js`,
`engine/entities/{tokenView,propView,structureViews,structureUtil,miscViews,lightUtil}.js` (exceto as classes cedidas no §2),
`ui/{dom,inspector,chat,sheet,sheetComponents,combat,owners,links,objectCatalog,pushLink}.js`,
`ui/panels/*` (exceto os cedidos), `server/{index,handlers,rooms}.js`.

## 1. Pontos de extensão (novos desta versão em **negrito**; os da V3 continuam — ver CONTRACTS_V3 §1)

| Ponto | Uso |
|---|---|
| **`app.scenes.stepHandlers.push(({view, position, surface}) => true\|false)`** | tocar o próprio som de passo (true = tratado; o núcleo não toca o padrão) |
| **`app.sheetToolbar.push((actor, {gm, owner}) => elemento\|null)`** | botão na barra da janela da ficha |
| **`app.actorCreatedHooks.push(async (actorId, {fromDialog}) => …)`** | logo depois de criar uma ficha pela interface |
| **`api.refKeys.push('caminho.do.id')`** (servidor) | ao apagar uma entidade, tokens cujo campo aponta para ela são limpos (já cobre `vehicleId`, `mountId`, `furniture.id`, `carry.id`, `held.entity`) e voltam a `pose: null` |
| **`app.perms`** (núcleo) | `canControl(e)`, `canCustomize(e)` (aparência/nome/mídia), `canDelete(e)`; respeite antes de abrir editores |
| **`app.interactLabelProviders.push(e => 'rótulo'\|null)`** | rótulo da ação padrão mostrado em 3ª pessoa ("E — Abrir a geladeira"); a ação em si continua em `app.defaultActions` |
| `app.registerFx`, `app.contextMenuProviders`, `app.defaultActions`, `app.frameHooks`, `app.extraPanels`, `app.settingsSections`, `app.keys`, `app.interaction.followHooks`, `registerTokenAddon`/`registerMediaType` (tokenView), `registerPrimitive`, `registerViewClass`/`registerEntityKind`, `scenes.surfaceHooks`, `surfaceHeightAt`, `playStep` | como na V3 |

`app.extraPanels` ganha o campo `player: true` para abas que os JOGADORES podem ver (pedido 58: jogador só vê Chat,
Ficha, Diário, Inventário e Ajustes; o resto é do mestre).

### Contrato do token — campos novos (sincronizados; o DONO pode alterar, salvo indicação)
| Campo | Dono do código | Significado |
|---|---|---|
| `gait` | B | `'walk' \| 'sneak' \| 'run'` modo de andar escolhido (correr também com Shift) |
| `drunk` | I (acúmulo) / B (efeito) / A (animação) | 0..1 embriaguez |
| `gear` | I | `{ flashlight: {on, mount:'hand_l'\|'hand_r'\|'head'\|'chest'\|'weapon', color, range, battery, durability}, nvg: {on, battery} }` |
| `inventory` | I | inventário pessoal `{ slots, items: Item[] }` (ver §3.1) |
| `stamina` | B | 0..1 fôlego atual (escalada); máximo/consumo vêm de `staminaMax` (mestre) |
| `climbing` | B | `{ id, side, h }` quando está escalando |
| `lift` | núcleo | 1..10 levitação ao arrastar com o mouse (1 = preso ao chão; 10 = passa por cima do que for mais alto) — **mestre** |
| `accuracy` | E | 0..10 precisão com armas de fogo — **mestre** |
| `limbs` | E | membros perdidos `{ armL, armR, legL, legR, head }` (desmembramento, só se `gore.dismember` do token = true — **mestre**) |
| `customLock` | núcleo | `true` = o dono não pode mudar aparência/nome/mídia (mestre decide; padrão da mesa em `settings.playerCustomize`) |
| `class` | J | `{ id, level, style, features:[], resources:{} }` classe/estilo de RPG ligada ao token |

Animações novas que A desenha (outros pacotes pedem pelo nome em `token.anim = {name, t}` ou estado):
`sneak` (andar com cuidado, na ponta dos pés), `walk` × `run` claramente diferentes, `drunk` (andar cambaleando), `drunk_fall`,
`climb`, `climb_idle`, `hang`, `mount_up`, `dismount`, `enter_car`, `exit_car`, `skate`, `fish_cast`, `fish_reel`,
`rage` (fúria: inspira, grita), `cast_big`, `throw_grenade`, `flip_table`. Expressões novas: `rage`, `dizzy`, `drunk`.
Quem não tiver a animação cai para a mais próxima (`resolveAnim`).

## 2. Pacotes, portas e arquivos

| Pacote | Porta | Pedidos | Arquivos SEUS |
|---|---|---|---|
| A — Personagens: arte e animação | 3331 | 9, 21, 22, 23, 24, 26, 27, anims de 31/45/67/80/81/87 | `public/js/characters/**` (exceto `characters/import/`), `ui/charCreator.js`, `engine/paperDoll.js`, `mods/characters.js` |
| P — Personagem a partir de PNG | 3332 | 47 | `public/js/characters/import/**`, `mods/charimport.js` |
| B — Movimento e ações do corpo | 3333 | 7, 25, 31, 41, 46, 48, 67, 80, 81 (efeito), 24 (lógica do pulo) | `public/js/actions/**`, `mods/actions.js`, `server/mods/actions.js` |
| K — Regras: testes automáticos e mesa | 3334 | 5, 6 | `public/js/rules/**`, `mods/rules.js`, `server/mods/rules.js` |
| C — Veículos e montarias v2 | 3335 | 1, 2, 3, 13, 14, 34, 35, 36, 37, 38, 39, 41 (veículo), 45 (disparo), 53, 59 (veículos), 72, 79 | `public/js/vehicles/**`, `mods/vehicles.js`, `server/mods/vehicles.js` |
| D — Água v2 e pesca | 3336 | 15 (com G), 20, 32, 78 | `public/js/water/**`, `engine/water.js`, classe `WaterView` em `engine/entities/miscViews.js` (só ela), `mods/water.js`, `server/mods/water.js` |
| E — Destruição, armas e gore | 3337 | 49, 54, 55, 56, 57, 59 (destruição), 60, 63, 64 | `public/js/destruction/**`, `mods/destruction.js`, `server/mods/destruction.js`, `engine/{weapons,actionMode}.js`, `combat.js`, `ui/panels/arsenalPanel.js`, `ui/weaponIcons.js`, `engine/entities/windowView.js` |
| F — Natureza, luz e filtros | 3338 | 16 (chão branco), 17, 18, 19, 61 (vinheta), 71, 85 | `engine/{nature,terrain,groundCover,particles,grading,postfx,sky,environment,wind}.js`, `mods/nature.js`, `ui/panels/lightingPanel.js` |
| G — Construções v2 | 3339 | 8, 15 (opção no gerador), 50, 51, 52, 61, 68 | `engine/{generators,architecture,assetPack,assetPack2}.js`, `public/js/build/**`, `ui/generatorDialog.js`, `mods/{power,shops,food}.js`, `server/mods/{power,shops}.js`, `engine/entities/doorView.js` |
| H — Comunicação e interface do jogador | 3340 | 58, 73, 74, 75, 76, 77 | `public/js/comms/**`, `public/js/playerui/**`, `mods/{comms,playerui}.js`, `server/mods/{comms,journal}.js`, `net/rtc.js` |
| I — Inventário e itens | 3341 | 52 (contêineres), 69, 70, 81 (bebida), 83, 84, 57 (munição), 18 (itens de fruta/semente) | `public/js/inventory/**`, `public/js/items/**`, `mods/{inventory,items}.js`, `server/mods/{inventory,items}.js`, `ui/chest.js` |
| J — Classes e magias | 3342 | 86, 87 | `public/js/classes/**`, `mods/classes.js`, `server/mods/classes.js` |
| Integrador (núcleo) | 3311 | 4, 10, 11, 12, 16 (luzes piscando), 28, 29, 30, 33, 40, 42, 43, 44, 59, 62, 65, 66, 82 + integração | o resto |

## 3. Interfaces entre pacotes

### 3.1 Inventário (I) — `app.inventory`
- Qualquer entidade pode ter `inventory: { slots: 12, items: Item[], locked?: bool, linkedUsers?: string[] }`
  (token = inventário pessoal; prop = armário, geladeira, baú, porta-malas, caçamba; o mestre edita `slots`).
- `Item = { id, kind, name, icon, qty, weight?, data?: {} }`. `kind` padronizados: `generic`, `food`, `drink`
  (`data.alcohol` 0..1), `potion` (`data.effect`), `ingredient`, `key` (`data.vehicleId` ou `data.doorId`),
  `flashlight`, `battery`, `nvg`, `ammo` (`data.caliber`, `data.rounds`), `magazine`, `weapon` (`data.weaponId`),
  `grenade`, `radio`, `phone`, `seed` (`data.plant`), `fruit`, `fuse` (cilindro do disjuntor, G), `jerrycan`.
- API: `open(entityId, {as?: tokenId})`, `get(entityId)`, `add(entityId, item)` (mestre/servidor),
  `remove(entityId, itemId, qty)`, `move(fromId, toId, itemId, qty)`, `has(entityId, pred)`, `count(entityId, pred)`,
  `use(entityId, itemId, {by})`, `registerKind(kind, { label, icon, use(ctx) })`, `canAccess(entityId, tokenId)`
  (perto ≤ 2 m, dono, ou vinculado pelo mestre), `link(entityId, userIds)`.
- Servidor (I): handlers `inv.move/add/remove/use/link/setSlots`, `api.itemHooks[kind]` para efeitos no servidor.
- Quem guarda itens em móveis/veículos (C porta-malas e caçamba, G geladeiras e armários, F frutas/sementes,
  E munição, H rádio/celular) cria/lê `inventory` e chama `app.inventory.open`. I migra/convive com o baú (`ui/chest.js`)
  e o `interact.items` do pacote G da V3.

### 3.2 Regras (K) — `app.rules`
- `skill(tokenId, key) → { mod, value, label } | null` (lê a ficha do sistema: dnd5e, tormenta20, ordem-paranormal,
  coc7, generic — `server/systems/*.json`, componente `pericias`).
- `check(tokenId, key, { dc, label, action }) → Promise<{ ok, total, natural, dc, skipped }>` — rola no chat.
  `skipped: true` (e `ok: true`) quando não há ficha, quando o mestre desligou o teste dessa ação ou fora de cena.
- `wants(action) → bool` (o mestre liga/desliga por ação). Ações: `destroy`, `steal`, `hide`, `climb`, `jump`, `drive`,
  `pilot`, `lockpick`, `drink`, `grab`, `breakfree`, `swim`, `sneak`, `throw`.
- Chaves de perícia: `athletics, acrobatics, stealth, sleight, strength, dexterity, constitution, perception, attack,
  driving, piloting, survival, intimidation`.
- B usa `skill(...,'acrobatics'|'athletics')` para a altura do pulo e `check` para escalar/esconder; C usa
  `driving`/`piloting` para a dirigibilidade; E usa `destroy`; I usa `steal`/`drink`.

### 3.3 Efeitos de tela (F) — `app.screenFx`
`set(id, params)`, `clear(id)`: `nightvision {strength, noise}` (I), `drunk {strength}` (B/I), `underwater` (D, se quiser),
`blackwhite`, `sepia`, `horror {vignette}`. Filtros por cena: `scene.grade.filter`.

### 3.4 Água (D) para o gerador (G)
D expõe `app.water.decorateMap(map, { kind: 'none'|'river'|'lake'|'sea'|'pool'|'island', seed })` que acrescenta
entidades de água ao resultado de `generateMap` (sem cobrir construções); G mostra a opção "Água" no diálogo e chama.

### 3.5 Personagens (A) para P, B, C, J
`app.characters`: além da V3, `sampleAnim(name, t, opts) → pose` (o mesmo esqueleto/rig usado no desenho),
`ANIM_NAMES`, `creatorExtensions.push({ icon, label, onClick(ctx) })` (botões na barra do criador — P usa para
"Importar PNG"). A desenha `e.gear.flashlight` na mão quando `mount` é `hand_l/hand_r`.

### 3.6 Outros
- Chaves de veículo (C + I): item `kind:'key', data.vehicleId`. Sem a chave, NPC/jogador não liga o motor
  (o mestre sempre pode). Carros gerados de NPCs vêm trancados com a chave no inventário do dono.
- Disjuntor (G): itens `kind:'fuse'` dentro do `inventory` do quadro (2 cilindros) para funcionar.
- Lanterna (I): SpotLight criada uma vez por token com lanterna, registrada no orçamento; a do MEU token pode
  projetar sombra. Cone visível (malha aditiva barata).
- Voz (H): processamento por par no grafo de áudio de `net/rtc.js` (filtro passa-baixas + ganho por paredes/portas
  entre os tokens; reverb por zona `reverb`; rádio/celular ignoram a distância se houver sinal).
- Classes (J): efeitos de magia com `app.vfx`/partículas próprias, parâmetros do mestre (tamanho, área, cor, nº de
  alvos, nº de partículas). Fúria: aura (partículas aditivas) + `expression: 'rage'` + `anim: 'rage'`.

## 4. Resultado

### Núcleo (integrador)
- **Telhados** (`engine/levels.js`, `engine/xray.js`): modo por usuário `app.settings.roofMode` = `'xray'`
  (padrão: nada some, bolha transparente) ou `'hide'` (esconde telhado/andares de cima em "só sombra": material
  `colorWrite:false` que continua no mapa de sombras; `view._shadowOnly` fica fora de clique, superfícies e raio-X).
  A bolha vale em qualquer câmera para `levels.focusToken()` e inclui as instâncias do `batcher`.
- **Escadas**: `levels._walkPath` anda pelos degraus; a câmera de 3ª pessoa não é mais desligada (`flyTo` trocava
  o modo para órbita).
- **3ª pessoa** (`engine/thirdPerson.js`): "E — rótulo" do objeto mais próximo à frente; E curto =
  `interaction.defaultActionFor(e)` ou `interactWith(e)`; segurar E = menu de contexto. Rótulos:
  `app.interactLabelProviders`. Ignora veículos (`veh:*`/`mount:*`) e escadas (têm o próprio E).
- **Token iluminado** (`tokenView.litBillboard`): `emissiveIntensity = e.glow ?? 0`, `receiveShadow`, sombra
  amostrada 0,28 m à frente do plano (sem auto-sombra).
- **Arrasto** (`interaction._moveDrag`): no chão, `liftReach(e)` pela levitação `e.lift` 1..10; `view.dragRun`
  (corrida) local e remota (`drag.walk` no protocolo); régua só com `state.combat.active`.
- **Orçamento de luzes**: `userData.budgetDimT`/`budgetDim` (fade perto do limite) aplicado em `animateLight`.
- **Área de transferência**: `interaction.copySelected(cut)`, `paste(at?)` (Ctrl+C/X/V), ids, `groupId`,
  `companionOf`, vínculos e circuitos remapeados; `localStorage['vtt:clipboard']` para colar em outra aba.
- **Painel ♟️ Tokens** (`ui/panels/tokensPanel.js`), **menu dentro da tela** (`dom.placeInViewport`),
  **espectador** (`cameras.setMode('follow', { spectate: true })` → `followMoveInput()` nulo).
- **Servidor**: `REF_KEYS`/`api.refKeys` + `clearRefsTo` ao apagar; `isDeadToken` (pose dead ou PV ≤ 0) bloqueia
  mover/arrastar para jogadores; `CUSTOM_KEYS` (`media`, `size`, `outfit`) exigem `settings.playerCustomize !== false`
  e `!e.customLock`; `collider` do próprio token com limites; drag repassa `walk`.
- **Interface do jogador**: `app.playerRestricted` (padrão para jogadores; `settings.playersFullUI` libera):
  abas Chat, Fichas, `extraPanels` com `player: true`, Ajustes; sem barra de ferramentas (`interaction.toolsLocked`);
  `app.toggleSidebar()` (F2/⇥, lembrado); `app.toggleMic()` + botão 🎙️ na barra; voz também em ⚙️ Ajustes.
- **Permissões no cliente**: `app.perms.{canControl, canCustomize, canDelete}`; GM: "Travar aparência" no menu.
- **Boot resistente**: o criador de personagens é importado dinamicamente em `main.js` (erro nele não impede a
  mesa de abrir).
- **Ganchos novos**: `scenes.stepHandlers`, `app.sheetToolbar`, `app.actorCreatedHooks`, `api.refKeys`.
- **Sem recompilar shaders no meio do jogo** (causa das travadas de vários segundos ao spawnar):
  - `sceneManager._padLights()` (antes de cada quadro) completa com luzes vazias (`userData._pad`, intensidade 0)
    até o orçamento da qualidade: nº de pontuais/spots e de sombras fica constante. Pontuais e spots têm orçamentos
    de sombra separados (`_shadowBudgets`); direcionais de entidade: no máximo 1 com sombra (limite de 16 unidades
    de textura por material).
  - `scenes.warmObject(obj)` (também `ctx.warmObject`): compila em paralelo (KHR_parallel_shader_compile), no alvo
    HDR, cada par malha×material e as variantes do passe de sombra (profundidade/distância, com o mesmo estado que o
    WebGLShadowMap aplica — `_shadowState`), sobe as texturas novas e cede a vez quando a tarefa passa de ~6 ms.
    `PropView` só anexa o conteúdo depois (no máximo 15 s). Regra para pacotes: **nunca trocar a variante de um
    material visível no meio do jogo** (onBeforeCompile/needsUpdate ao começar um efeito); aplique o patch quando a
    mídia fica pronta (`token.media`/`model.loaded`) e ligue por uniform; pré-aqueça o que nasce invisível.
  - `_warmShaders` (cena inteira) não roda mais a cada objeto (eles se aquecem sozinhos); `onReflectiveChanged(view)`
    só refaz reflexos se o objeto é refletivo ou há sondas.
  - `PropView.segments()` em cache por conteúdo + transformação + estado (o `rebuildSegments` da cena inteira roda a
    cada mudança de objeto).
  - Pré-passe de profundidade da água: só com água no frustum; malhas com alfa numa chamada (grupo de "fantasmas"
    com estado de render próprio); nunca redesenha mapas de sombra.
- **Colar** (`paste`): remapeia em profundidade toda string igual a um id copiado e os ids de grupo dentro de
  strings/chaves (circuitos `grupo:andar:cômodo` nos interruptores e como chaves do quadro, `generatorFor`, `links`).
- **Inspetor de porta**: `doorType` (modelos do G), `slide`, `auto`.

### Pacotes
- **A — personagens**: anatomia por camadas (braço atrás/na frente do tronco), mãos com dedos e formas, rosto e
  pescoço refeitos, IK de pés, 58 animações (`ANIM_NAMES`), máquina de estados do pulo, épocas `feudal`/`cyberpunk`
  (`ERAS`), `gear.flashlight`, `limbs`. API: `characters.sampleAnim/sampleJoints`, `creatorExtensions`.
- **B — movimento**: pulo pela ficha (`actions.jumpHeight`), `token.gait` (O), passos sintetizados (`stepSynth`,
  camadas molhado/poça/encharcado), saídas de ação (U, `actions.exits/exit/unstuck`), pular janela, escalada com
  `stamina`/`climb`/`scene.climbDefault`, efeito de `drunk`. `actions.breakFree` aceita `rulesRollId`.
- **C — veículos**: perícia (`rules.skill('driving'|'piloting')`, `token.handling`), chaves (`kind:'key'`,
  `vehicle.keyIn`), elefante psíquico (lasers via `actionMode.applyHit`), moto/empinar, motores e buzinas
  sintetizados + importadas (`vehicle.horn/hornUrl`), caminhões, vidros (`vehicle.glass`), carga visível, faróis que
  falham (`scene.vehFx`), skate, `token.board` (animação de embarque).
- **D — água**: bacia real (`water/basin.js`, `waterKind`, `round`/`coast`, `clarity`), visão submersa, poças
  (`water.puddleAt/splash`), secagem (`scene.water.dryTime`), pesca (`token.fishing`, servidor `water.fish.*`),
  `water.decorateMap` para o gerador. Molhado/neve aplicados no material quando a mídia fica pronta (só uniforms
  depois).
- **E — destruição/armas/gore**: pré-aquecimento de tudo que só aparece em jogo (`destruction/warm.js`); desabamento
  desliga luzes em vez de removê-las; janelas destrutíveis (`frameHp`, `frameGone`, `castRay` inclui janelas,
  `destruction.hitWindowsAlong`); bandeiras inflamável/explosivo (`destr.flags`); explosivos (`arms.ordnance`,
  `arms.detonate`, servidor `arms.blast`); `token.accuracy` 0..10; sons sintetizados em worker (`app.gunSounds`);
  munição pelo inventário (`arms.reload`); `app.arms.equip/resolve`; desmembramento (`token.gore.dismember`,
  `token.limbs`, `app.gore`); escrita de sangue (`destr:blood-text`, `app.bloodText`) e spray (entidade `paint`).
- **F — natureza/luz**: terreno com texturas-array (9 → 3 unidades), cor das flores por instância
  (`scene.nature.blossom`, `params.blossomColor`), frutas/sementes/plantar (`nature.plant`, servidor
  `server/mods/nature.js`), montes de folhas, `environment.darkness`, filtros `scene.grade.filter`, `app.screenFx`.
- **G — construções**: temas (feudal, Tóquio, cyberpunk), planta PNG (worker), 13 tipos de porta (`doorType`,
  `slide`, `auto`, `door.auto`), mobília em tudo + `inventory` + loot, decoração de terror, quadro com cilindros
  (`interact.fuses`, itens `fuse`) e gerador (`generatorFor`).
- **H — comunicação**: diário (`app.journal`, servidor `journal.js`), aba Inventário, rádio, celular, zonas de
  sinal (entidade `signal`), voz abafada por paredes/andares e eco por zona (`reverb.voice`), painel 📡; `rtc.js`
  enfileira sinais antes do `load`. Inventário vinculado: vê de longe, mexe a até 2 m (servidor e cliente).
- **I — inventário/itens**: `app.inventory` (§3.1), lanterna (L), óculos (N), bebidas, poções, receitas, munição.
- **J — classes/magias**: catálogo (5 estilos, 32 classes, 143 habilidades), `token.class` (+ `active`, `zones`,
  `summons`, `marks`), `actor.vttClass`, parâmetros do mestre em `room.state.classFx` (`classes.cfg.get/set`),
  efeito sincronizado `class.fx`, `classes.effect` (aplicar em token de outro), gancho de visibilidade para
  invisibilidade. API `app.classes.{cast, applyClass, setLevel, rest, endEffect, params, setCfg, canUse, costOf,
  preview, openPicker, openClassWindow, openFxEditor}`. Sem luzes novas (pool do VFX), materiais pré-aquecidos.
- **Token fantasma** (escondido, visto pelo dono/mestre): `material.userData.tokGhost.value` (0..1, pontilhado no
  shader do billboard) em vez de trocar `transparent` — sem recompilar.
- **K — regras**: `app.rules` (§3.2), testes automáticos por ação, mesa para o alto.
- `importRoom` mantém também `library`, `journal`, `comms`, `recipes`, `recipesKnown`, `destruction`.

- **P — personagem de PNG**: `characters/import/*` (análise da imagem, boneco 3D com pele por ossos, renderizador
  WebGL2 em worker), mídia `{ type: 'puppet', v: 1, src, joints, hem, shape, adjust, back, side, strokes, acc,
  armed, height, aspect, name, url }` com as mesmas animações da `doll`; `app.charImport.{open, applyToToken,
  tokenSize, service, stats}`; botão no criador (`creatorExtensions`) e no menu do token; respeita
  `perms.canCustomize`.
