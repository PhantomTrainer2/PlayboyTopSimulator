# PlayboyTop Simulator — Arquitetura e Contratos Internos

Virtual Tabletop 3D que roda no navegador (Three.js r186 + WebGL2) com servidor Node.js
autoritativo. **Sem etapa de build**: o cliente usa ES Modules nativos + import map, e as
bibliotecas são servidas a partir de `node_modules` (funciona offline/LAN).

## Convenções

- ES Modules em todo lugar (`"type": "module"` no package.json; servidor também é ESM).
- Imports no cliente (import map em `public/index.html`):
  - `import * as THREE from 'three'`
  - `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'`
  - `import * as CANNON from 'cannon-es'`
  - `import * as yaml from 'js-yaml'` (o js-yaml 5 não tem export default)
- Caminhos relativos entre módulos do cliente (`../core/util.js`).
- Texto de interface em **português (pt-BR)**. Comentários curtos em português.
- Mundo 3D em **metros**, eixo Y para cima. O chão do mapa é o plano XZ (y = 0).
- Nada de CDN: tudo local.
- Utilidades: `public/js/core/util.js` (uid, clamp, lerp, getPath/setPath/applyChanges,
  deepClone, deepMerge, debounce, throttle, escapeHtml, kelvinToRGB, hexToRgb, randomDie,
  seededRandom, assetTypeFromName...). Eventos: `public/js/core/events.js` (`Emitter`).

## Estrutura

```
server/
  index.js        Express (estático + REST + upload) e WebSocket (ws)
  rooms.js        Salas: estado em memória, persistência JSON em data/rooms/<id>.json
  handlers.js     Mensagens do protocolo + permissões + filtragem (camada do mestre)
  systems/*.json  Sistemas de RPG embutidos (D&D 5e, Tormenta20, Ordem Paranormal, CoC 7e, Genérico)
public/
  index.html      Lobby + shell do app + import map
  css/app.css     UI geral          css/sheets.css   temas das fichas
  js/main.js      Bootstrap
  js/core/        util.js, events.js
  js/shared/      formula.js (fórmulas/dados), geometry.js (visibilidade, colisão 2D)
  js/net/         socket.js (WebSocket), rtc.js (WebRTC: DataChannels + voz P2P)
  js/state/       store.js (espelho do estado da sala no cliente)
  js/engine/      renderer, postfx, environment, sceneManager, entities/*, vision, physics,
                  interaction, cameras, assets, materials, water, particles, vfx, audio, dice/*
  js/ui/          painéis e janelas (chat, ficha, biblioteca, inspector, combate, áudio...)
  js/scripting/   sandbox.js (host) + worker.js (Web Worker isolado p/ macros e eventos)
tools/
  blender/        Addon do Blender (exporta .vttmap/.glb com metadados)
  unity/          Scripts de editor Unity (marcadores + convenções de nomes p/ UnityGLTF)
  share.js        Túnel público (cloudflared) para convidar amigos pela internet
data/             Salas e assets enviados (criado em runtime)
```

## Modelo de dados (estado da sala)

```js
room = {
  id, name, createdAt,
  settings: { defaultSystem: 'ordem-paranormal', allowPlayerUploads: true, physicsDice: true },
  users:   { [userId]: { id, name, color, role: 'gm'|'player'|'spectator', diceTheme, online } },
  systems: { [systemId]: SystemDef },   // embutidos + customizados da sala
  activeSceneId,
  scenes:  { [sceneId]: Scene },
  actors:  { [actorId]: Actor },
  macros:  { [macroId]: { id, name, icon, code, ownerId, systemId? } },
  scripts: { [scriptId]: { id, name, event, entityId?, code, enabled } },   // só GM
  chat:    [ ChatMessage ],             // últimas 500
  combat:  { active, round, turn, combatants: [{ id, tokenId, actorId, name, img, initiative, hidden, defeated }] },
  audio:   { bgm: { url, name, playing, startedAt, offset, volume, loop }, ambience: [{ id, url, name, volume, playing, startedAt }], playlist: [{ id, url, name }] },
  assets:  [ { id, name, type, url, size, folder, ownerId } ],
  director:{ shots: { [id]: { id, name, position:[x,y,z], target:[x,y,z], fov } },
             rails: { [id]: { id, name, steps: [{ shotId, duration, ease }] } },
             auto: { turns: true, crits: true, dialogue: true }, streamKey }
}

Scene = {
  id, name,
  grid: { size: 1.5, unit: 'm'|'ft'|'in', type: 'square'|'none', show: true, color: '#ffffff', opacity: 0.25, diagonal: 'euclid'|'alt'|'chebyshev' },
  background: { image: url|null, width: 30, height: 30, color: '#3a3a3a' },
  bounds: { minX:-50, minZ:-50, size: 100 },        // área do fog of war
  environment: { timeOfDay: 14, timeSpeed: 0, sky: true, ambient: 1, sunIntensity: 3, moonIntensity: 0.3,
                 fog: { enabled: false, color: '#9aa4b0', density: 0.02, height: 3, falloff: 0.5, noise: 0.5 } },
  weather: { type: 'none'|'rain'|'snow'|'embers'|'dust'|'groundfog', intensity: 0.5, wind: [0.5, 0] },
  vision: { fogOfWar: true, tokenVision: true, globalLight: true /* luz do dia conta */ },
  entities: { [id]: Entity }
}
```

### Entidades (`Entity`)

Campos comuns: `{ id, kind, name, position:[x,y,z], rotation:[x,y,z] (euler rad), scale:[x,y,z],
hidden:false (camada do mestre), locked:false, ownerIds:[] }`. Específicos por `kind`
(defaults em `public/js/shared/entities.js`):

| kind | campos principais |
|------|-------------------|
| `token` | `actorId, media:{type:'image'\|'video'\|'spritesheet'\|'sequence'\|'model', url, frames?, cols, rows, fps, animations:{idle,walk,attack,death:{from,to,fps,loop,urls?}}}, billboard:'y'\|'spherical'\|'plane', size:[w,h], alphaMode:'clip'\|'blend', alphaTest, depthWrite, renderOrder, collider:{radius,height}, physics:'kinematic'\|'dynamic', gravity, vision:{enabled,range,mode:'normal'\|'darkvision'\|'thermal'\|'supernatural',darkRange,thermalRange,detectRange}, light:{...}?, effects:[], disposition, supernatural, facing, showName, bars` |
| `prop` | `model (url) \| primitive ('box','cylinder','sphere','plane','chest','lever','barrel','pillar','table')`, `material:{preset,color,...}`, `collider:'none'\|'box'`, `blocksVision`, `interact:{type:'none'\|'chest'\|'lever'\|'button'\|'destructible'\|'custom', state, hp, maxHp, sound, vfx}`, `castShadow, receiveShadow` |
| `wall` | `a:[x,z], b:[x,z], bottom, height, thickness, blocksMove, blocksVision, blocksLight, blocksSound, render, color, texture` |
| `door` | `a, b, height, thickness, state:'open'\|'closed'\|'locked'\|'destroyed', swing:1\|-1, color` |
| `window` | `a, b, height, sill, curtains` |
| `light` | `type:'point'\|'spot'\|'directional', color, useKelvin, kelvin, intensity, unit:'cd'\|'lm', distance, decay, angle, penumbra, target:[x,y,z], castShadow, shadowRes, shadowRadius, animation:'none'\|'flicker'\|'pulse'\|'strobe', animSpeed, animStrength, attachTo` |
| `sound` | `url, volume, loop, playing, refDistance, maxDistance, rolloff, distanceModel, startedAt` |
| `reverb` | `size:[x,y,z], preset:'cave'\|'carpet'\|'metal'\|'hall'\|'bathroom'\|'forest', wet` |
| `note` | `title, text, icon, normal:[x,y,z]` (hidden=true → só mestre) |
| `zone` | `shape:'box'\|'cylinder', size:[x,y,z], trap:{enabled,armed,once,sound,vfx,damage,saveFormula,dc,condition,message}` |
| `emitter` | `effect:'rain'\|'snow'\|'embers'\|'dust'\|'groundfog'\|'fire'\|'smoke'\|'sparks'\|'magic'\|'fireflies', size:[x,y,z], intensity, color` |
| `template` | `shape:'sphere'\|'cone'\|'cylinder'\|'line'\|'cube', length, angle, width, height, direction:[x,y,z], color` |
| `model` | `url, castShadow, receiveShadow, collision:true` (mapa importado) |
| `water` | `size:[w,d], shallowColor, deepColor, waveHeight, waveSpeed, foam, opacity` |
| `mirror` | `size:[w,h]` (Reflector planar) |
| `probe` | `radius` (Reflection probe cúbico) |

### Actor (ficha)
```js
{ id, name, img, type /* chave em system.actorTypes */, systemId, ownerIds: [], visibility: 'all'|'owners',
  data: { ... livre, definido pelo sistema ... }, effects: [ { id, conditionId, label, icon, rounds, origin } ] }
```

## Persistência das salas (`server/rooms.js`)

- Arquivo: `data/rooms/<id>.json` com o `JSON.stringify` da sala inteira (formato inalterado; o `id` dentro do JSON tem que ser o nome do arquivo).
- Quando: `scheduleSave(room)` marca a sala como alterada. A gravação vem 3 s depois da última alteração (`SAVE_DEBOUNCE_MS`), com teto de 15 s desde a primeira alteração ainda não gravada (`SAVE_MAX_WAIT_MS`), para edição contínua nunca ficar sem gravar.
- Como: o texto sai em pedaços que cedem o event loop a cada ~4 ms (`walkChunked`); o arquivo é escrito com `fs/promises` em `<id>.json.<seq>.tmp` e renomeado (atômico). Uma gravação por sala por vez; a ordem `seq` impede que gravação antiga sobrescreva a nova.
- Sem perda: SIGINT/SIGTERM esperam a gravação em curso e gravam o pendente (`flushAllAsync`); a última pessoa que sai da sala grava na hora (`saveRoomIfDirty`); 'exit' tem `flushAll` síncrono. SIGKILL perde no máximo a janela do teto (15 s).
- `saveRoomNow` (síncrono) continua para criar/importar sala; `room.save` (botão 💾) dispara a gravação assíncrona (um pedido durante outra gravação sai logo depois dela).
- Medidas: `saveStats` (maior trecho síncrono do salvamento, nº de gravações). Testes: `tools/qa/tests/v7z_save*.mjs`.

## Protocolo WebSocket (JSON)

Toda mensagem: `{ t: 'tipo', ...payload, rid? }`. Se o cliente enviar `rid`, o servidor
responde `{ t:'ack', rid, ok, error?, data? }`.

Cliente → servidor (principais): `hello`, `entity.create|update|delete`, `token.move`, `drag`,
`scene.create|update|delete|activate`, `actor.create|update|delete`, `chat`, `roll`,
`combat.update`, `audio.update`, `macro.save|delete`, `script.save|delete`, `system.save|delete`,
`interact`, `ping`, `ruler`, `rtc.signal`, `director.update|play`, `user.update`, `user.role`,
`fog.reset`, `room.settings`.

Servidor → cliente: `welcome {user, state, serverTime}`, `entity.created|updated|deleted`,
`scene.*`, `actor.*`, `chat.message`, `combat`, `audio`, `user.joined|left|updated`, `drag`,
`interact`, `ping`, `ruler`, `rtc.signal`, `director.play`, `fog.reset`, `error`.

Atualizações usam **mapas de mudanças com caminho por pontos**: `{ 'vision.range': 12, name: 'Orc' }`
(`null` remove a chave). Aplicar com `applyChanges(obj, changes)` de `core/util.js`.

A camada do mestre é **filtrada no servidor**: entidades `hidden`, notas ocultas, sussurros e
rolagens cegas nunca chegam aos jogadores.

**Quadros binários (V5):** o único uso é o relé de voz pelo servidor (`net/voiceRelay.js`). Cliente → servidor
`[1, seq(2 bytes), µ-law 16 kHz…]` (40 ms por quadro, só enquanto fala); servidor → cliente
`[1, tamanho do cid, cid, seq, áudio…]`, enviado só para quem pediu aquele par com `voice.relay.want { from:[cid] }`.
Quem fala recebe `voice.relay.need { need, to }`. Limite: 60 quadros/s por conexão, 4 KB por quadro.

## Contratos dos módulos isolados

### Dados 3D — `public/js/engine/dice/dice3d.js`
```js
export class Dice3D {
  constructor(container /* HTMLElement p/ canvas overlay transparente */)
  simulate(requests /* [{sides}] */) // síncrono: roda a física até repousar (sleep)
      → { values: number[] /* 1 por request; d100 → 1..100 */, anim /* JSON compacto */ }
  play(anim, { theme }) → Promise<void>   // reproduz animação (todos os clientes)
  setQuality / clear() / dispose()
}
export const DICE_THEMES = { id: { label, ... } }
```
Lados suportados fisicamente: 4, 6, 8, 10, 12, 20, 100 (d100 = d10 dezenas + d10 unidades).
Outros lados → valor via `randomDie` sem animação. Limite de ~20 dados físicos por rolagem.

### Partículas/Clima — `engine/particles.js`, VFX — `engine/vfx.js`, Água — `engine/water.js`
```js
new WeatherSystem(scene)
  .setWeather({ type, intensity, wind:[x,z] })
  .addEmitter(id, { effect, position:[x,y,z], size:[x,y,z], intensity, color })
  .updateEmitter(id, partial) / .removeEmitter(id)
  .update(dt, camera, elapsed, focus /* THREE.Vector3: centro da área de clima */)
new VFXSystem(scene).spawn(type, { position, target?, color?, duration?, scale? }) ; .update(dt, camera)
new WaterSurface({ width, depth, shallowColor, deepColor, waveHeight, waveSpeed, foam, opacity }) // extends THREE.Mesh
  .update(elapsed) ; .setSceneDepth(depthTexture, camera, width, height)
```

### Áudio — `engine/audio.js`
```js
export class AudioEngine {
  unlock(); setVolumes({ master, music, ambience, effects, voice });
  setServerTimeOffset(ms);
  setListener(position, forward);  setOcclusionFn((from,to) => numeroDeParedes);
  setReverbZones([{ id, center, size, preset, wet }]);
  setBGM({ url, playing, startedAt, offset, volume, loop }); setAmbience([{ id, url, volume, playing, startedAt }]);
  addSpot(id, opts) / updateSpot(id, opts) / removeSpot(id);
  playOneShot(urlOuNomeSintetizado, { position?, volume? });   // nomes: 'dice','door-open','door-close','lock','trap','explosion','heal','lever','chest','footstep','ping','notify','hit','magic'
  playFootstep(position);
  attachVoice(userId, mediaStream); setVoicePosition(userId, pos|null); setVoiceVolume(userId, v); removeVoice(userId); getVoiceLevel(userId);
  update(dt);
}
```

### Fórmulas — `public/js/shared/formula.js`
```js
parseFormula(str) → AST (lança FormulaError com mensagem em pt-BR)
evaluate(exprStr, data, vars?) → number                 // sem dados (valores derivados)
async rollFormula(formula, data, { roller, vars }) → RollResult
   // roller: async (requests: [{ sides, count }]) → number[][]  (permite dados 3D)
RollResult = { formula, total, terms:[{ notation, sides, results:[{value,kept,exploded,crit,fumble}], subtotal, label }],
               breakdown /* string legível */, isCrit, isFumble }
```
Sintaxe: `NdM`, `(expr)dM`, `d%`, `kh/kl/dh/dl[n]`, `!` (explodir), `r<n`, `cs>=n` (sucessos),
`+ - * / %`, parênteses, `floor ceil round abs min max if(c,a,b)`, comparadores, `@caminho.var`,
rótulos `2d6[fogo]`.

### Fichas — `public/js/ui/sheet.js`
```js
renderSheet(container, ctx) → { update(actor), destroy() }
renderHud(container, ctx)   → { update(actor), destroy() }   // HUD de combate (overlay)
computeDerived(actor, system) → dados efetivos (data + derivados)
ctx = { actor, system, editable, onChange(changes), roll(formula, { flavor, vars }),
        useItem(item, path), portraitCanvas? , conditions }
```

### Ferramentas externas
- Blender addon (`tools/blender/vtt_exporter.py`) e Unity (`tools/unity/*.cs`) seguem a
  convenção de metadados de importação abaixo.

## Convenção de metadados em modelos importados (GLTF/GLB/.vttmap)

Cada nó pode carregar `extras.vtt` (custom properties do Blender → `userData.vtt` no Three.js)
**ou** usar prefixo no nome (útil para Unity/qualquer exportador):

| Prefixo do nome | `extras.vtt.type` | Efeito na importação |
|---|---|---|
| `COL_` | `collider` | Vira colisor (paredes no contorno XZ do bounding box); malha invisível |
| `WALL_` | `wall` | Parede: bloqueia movimento e visão (segmento no maior eixo do bbox) |
| `DOOR_` | `door` | Porta inteligente (estado em `extras.vtt.state` ou sufixo `[locked]`) |
| `WINDOW_` | `window` | Janela (bloqueia movimento, deixa luz/visão passar) |
| `LIGHT_` | `light` | Luz (`extras.vtt.light = {type,color,intensity,distance,animation}`); luzes KHR_lights_punctual também são convertidas |
| `SPAWN_` | `spawn` | Ponto de spawn (vira nota do mestre) |
| `NOTE_` | `note` | Nota espacial (`extras.vtt.text`) |
| `SOUND_` | `sound` | Som espacial (`extras.vtt.url`) |
| `REVERB_` | `reverb` | Zona de reverb (`extras.vtt.preset`) |
| `WATER_` | `water` | Substitui a malha por água dinâmica |
| `MIRROR_` | `mirror` | Substitui por espelho planar |
| `GLASS_` | `glass` | Aplica material de vidro |
| `TRAP_` | `trap` | Zona de armadilha (oculta) |

Parâmetros por nome: `DOOR_Entrada[locked]`, `LIGHT_Tocha[flicker]`, `REVERB_Caverna[cave]`.
O arquivo `.vttmap` é um GLB com extensão própria (o importador trata igual a `.glb`).

## Módulos da expansão V2 (instalados em `public/js/modules.js`)

Cada módulo exporta `install(app)` e se pluga nos pontos de extensão do App (`registerFx`,
`contextMenuProviders`, `frameHooks`, `extraPanels`, `interaction.registerTool`,
`scenes.surfaceHooks`, `primitives.registerPrimitive`). Detalhes de dados em
[`CONTRACTS_V2.md`](CONTRACTS_V2.md).

| Módulo | Arquivos | O que faz |
|---|---|---|
| Pacote de assets | `engine/assetPack.js`, `engine/proceduralTextures.js` | ~130 primitivas `pack:<id>` (moderno, medieval, natureza, terror, masmorra) e 23 superfícies procedurais (cor+normal+rugosidade) |
| Terreno e natureza | `engine/terrain.js`, `engine/nature.js` | entidade `terrain` (altura + 4 camadas pintadas em tiles `tiles.i_j`), ferramenta 🖌️ (`Y`), grama instanciada com vento/afastamento de tokens, árvores `tree*` com estações, `grass-patch` |
| Cobertura do chão | `engine/groundCover.js`, `engine/particles.js` (`setLayers`) | neve acumulando por relógio do servidor (`weather.snowCover`), rastros, chão molhado/poças (`weather.wetGround`), camadas ambientes (`weather.layers`) |
| VFX de dano | `engine/vfx.js` (`DAMAGE_TYPES`, `spawnDamage`) + fx `damage` | efeitos por tipo de dano, destroços, faíscas, decalques |
| Construção | `engine/architecture.js`, `engine/generators.js`, `ui/generatorDialog.js` | pisos/telhados/escadas/colunas/cercas, `generateHouse`, `generateMap` (8 tipos), aba 🏗️ e ferramenta 🏠 |
| Andares | `engine/levels.js` | `level`/`groupId`/`roof`/`stairs` → telhado e andares somem por cliente, seletor de andar, subir/descer escada |
| Armas | `combat.js`, `engine/weapons.js`, `engine/actionMode.js`, `engine/tokenAnimator.js`, `ui/panels/arsenalPanel.js` | `app.arms`, biblioteca `weapons`, `token.equipped`, modo ação (`F`), fx `anim`/`weapon` |
| Personagem 2D | `public/js/characters/*`, `mods/characters.js`, `ui/charCreator.js`, `engine/paperDoll.js` (camada de compatibilidade) | mídia `doll` (`token.media = { type:'doll', recipe }`) pintada no navegador a partir da receita: 8 lados, ~40 animações, 12 expressões. As spritesheets antigas (`sides: 4`) são convertidas ao abrir o criador. Ver V3 |

Além dos módulos, o núcleo ganhou:

- **Interações no servidor** (`handlers.js`):
  - `interact` cobre porta/janela (`open`, `curtains`), parede (`damage`, `open`, `destroy`, `shake`…),
    luz/emissor (`off`), som, zona e token.
  - Os vínculos (`interact.links`) de botão/alavanca/baú rodam no servidor (profundidade ≤ 3).
  - `chest.take`/`chest.put` movem itens entre o baú e o inventário da ficha.
- **Estado anterior nas views**: o store altera a entidade no lugar, então as views guardam o
  estado anterior (`_state`, `_open`, `_istate`) para animar transições.
- **Passos por superfície**: `sceneManager.surfaceTypeAt` (água → userData/material/entidade →
  terreno → `surfaceHooks` → `environment.groundSurface`). `playStep` emite `token.step`.
- **Gradação de cor** (`engine/grading.js`):
  - Faz o próprio tone mapping, por isso `gradePass.material.toneMapped = false`; sem isso o three
    injeta as funções de tone mapping de novo e o shader não compila.
  - Os filtros ficam em `scene.grade`.
- **Envio direto** (`server/index.js`): `GET/POST /api/rooms/:id/push?key=` com a chave
  `director.pushKey` (só o mestre vê). O servidor avisa os mestres com `asset.pushed`. Os clientes
  ficam em `tools/blender/vtt_exporter.py` (Enviar para o VTT) e `tools/unity/Editor/VttPush.cs`.
- **Companheiros**: objetos do catálogo com `light`/`emitter` criam entidades com `companionOf`,
  que o cliente anfitrião do mestre move, oculta e apaga junto com o objeto.
- **Armadilhas**: `shared/traps.js` (presets). `trap.save` (`reflex`/`fort`/`will`) usa a
  resistência equivalente do sistema (`pickSystemSave`), inclusive as do tipo "rolar abaixo de"
  (CoC).

## Desempenho: regras que valem para todo o código

Medido numa cidade gerada (478 entidades, Edge headless, sem limite de FPS): de **16 FPS para 135 FPS**.

| Problema encontrado | Regra |
|---|---|
| Portas/janelas ignoravam `bottom`: num prédio de 7 andares, as 7 janelas iam para o térreo (uma dentro da outra) e cada parede recebia buracos de todos os andares | Vãos são por andar (`openingsFor` compara a altura); portas e janelas desenhadas herdam a base da parede |
| `openingsFor`/`hostWallFor` varriam a cena inteira para cada parede (quadrático) | Grade espacial (`_openingIndex`) + cache de parede hospedeira (`_hostMap`), refeitos só quando muda porta/janela/parede |
| Cada janela tinha ~17 malhas e materiais próprios | Geometria/material compartilhados (`engine/optimize.js`); janela fechada = instâncias no `InstanceBatcher` (1 draw para todas iguais); aberta vira malhas com dobradiça |
| Objetos clonavam os materiais compartilhados | Materiais compartilhados; cópia só quando o mestre deixa o objeto fantasma (`_ownMaterials`). Primitivas sem animação: `mergeStatic` (1 malha por material) e matrizes congeladas |
| As luzes de clarão dos efeitos ficavam num grupo que o passe de AO esconde → o nº de luzes mudava entre passes → todos os materiais trocavam de programa todo quadro | **Nunca** ponha luzes dentro de grupos que são escondidos/mostrados (raízes `noAO`/`noDepth`, tokens que somem pela visão). Prefira emissivo + bloom |
| Vidro com `transmission` fazia um passe extra da cena inteira e o three trocava `material.side` 2× por janela por quadro | Sem `transmission` em coisas repetidas. Materiais transparentes de dupla face recebem `forceSinglePass` automaticamente (`_singlePassSweep`) |
| 25 luzes pontuais calculadas em todo pixel | Orçamento constante (`maxLights` por qualidade: 6/8/12/16): só as N mais relevantes ficam visíveis, sem mudar o nº de luzes do shader |
| Cada sombra de luz pontual ocupa 1 unidade de textura em todo material iluminado; o terreno (11 texturas) + 4 sombras + sol passava de 16 e o shader não compilava ("program not valid") | Orçamento de sombras pontuais por qualidade (`maxShadowLights`: baixa 0, média 1, alta 2, ultra 3; teto `MAX_SHADOW_LIGHTS`) |
| Com `shadowMap.autoUpdate`, todo `renderer.render` da cena redesenhava TODAS as sombras: o passe de normais do GTAO e o pré-passe de profundidade da água dobravam o custo | `shadowMap.autoUpdate = false`; `PostFX.render` liga `needsUpdate` 1× por quadro, consumido pelo 1º passe da cena |
| Cubo de sombra de tocha = a cena 6 vezes por quadro, inclusive o terreno inteiro (50 mil triângulos) | `noPointShadow(mesh)` (`optimize.js`) tira terreno e florestas/frutas instanciadas das sombras pontuais (continuam com a sombra do sol). Sombras pontuais só são redesenhadas quando algo muda no alcance da luz (`_throttlePointShadows`: a luz, token/veículo, porta abrindo, câmera se há token perto) ou a cada 12 quadros |
| O 1º quadro em que a câmera via um material novo travava ~1 s compilando | `_warmShaders()` compila tudo o que entrou na cena 0,9 s depois da última entidade, já na variante do alvo HDR (cor linear, sem tonemapping) usada pelo `ScenePass` |
| (V4) O mestre criava uma tocha e TODOS travavam ~3 s: o nº de luzes pontuais mudou e todo material recompilou | `_padLights()`: luzes vazias completam o orçamento antes de cada quadro, então o nº de luzes/sombras do shader nunca muda |
| (V4) Spawnar um objeto com materiais novos travava os jogadores (variantes de cor e de sombra compiladas no 1º quadro) | `warmObject(obj)`: compila em paralelo as variantes de cor **e** de sombra (profundidade/distância) e sobe as texturas, em lotes de até ~6 ms, ANTES de anexar o objeto |
| (V4) Mestre travava olhando para a água: o "molhado" do token trocava o shader do material quando ele se molhava | Nunca trocar a variante de um material visível no meio do jogo: patch na hora em que a mídia fica pronta, efeito ligado por uniform; pré-aquecer o que nasce invisível |
| (V4) Terreno sumia ("chão branco") com muitas sombras | Terreno com texturas-array (3 unidades); direcionais de entidade: no máximo 1 com sombra |
| (V4) Pré-passe de profundidade da água rodava todo quadro mesmo sem água na tela | Só com água no frustum; malhas com recorte por alfa numa única chamada |
| (V4) Mestre (qualidade ultra) travava olhando para a água: o SSR troca `child.material` de todo objeto visível num passe; um erro no meio deixava a cena presa com o material dele | `VTTSSRPass` desfaz as trocas em `finally`; a água usa sempre o próprio material (`_mat`); todo passe que esconde/troca coisas usa `try/finally`; erros por quadro saem no máximo 1× a cada 5 s (`logLimited`) |
| (V4) Cidade (~3800 objetos): `updateMatrixWorld` da cena inteira em cada um dos ~6 desenhos por quadro | `scene.matrixWorldAutoUpdate = false` e uma atualização por quadro em `Engine._loop` |
| (V4) SSR = 3 desenhos da cena; GTAO e o pré-passe da água, mais 2 | Sem objeto refletivo/água na tela, o SSR dá lugar a um `ScenePass` comum; com GTAO, o g-buffer dele é desenhado antes e serve de profundidade para a água (sem token dentro d'água) |
| (V4) Sombra do sol redesenhada todo quadro | Só quando muda sol/foco/algo móvel no alcance (ou a câmera, com tokens perto); senão a cada 2 quadros (tokens/árvores com vento) ou 8 |
| (V4) SSR pesado demais numa cena grande | Abaixo de 20 FPS por 4 s (fora de carregamentos), o SSR é desligado na sessão com aviso |
| (V7) Jogador andando = 10 FPS; mestre na Visão do Grupo travava: a névoa refazia o polígono de TODAS as fontes e TODAS as luzes (centenas numa cidade) a cada quadro com alguém se mexendo, varrendo todos os segmentos | `shared/segGrid.js` (grade + raios célula a célula); `vision.js` guarda o polígono por fonte e por luz e só refaz o que mudou (diff dos segmentos: só o que está perto de uma porta que abriu) |
| (V7) Colisão, altura do chão, passos e oclusão do som varriam a cena inteira por passo/quadro | Consultas locais: `physics.near()` (grade, mesma ordem), `scenes.surfaces(excludeId, [x, z])` (índice espacial das caixas XZ), `SegGrid.countCrossings`. Para consultas num ponto, passe sempre `[x, z]` |
| (V7) Coisas por quadro que varriam todas as vistas (`myTokens`, checagens de sombra, raio-X, `visionLights`) | `store.myTokens()` em cache por versão; `scenes._moverList()` para "quem pode mexer"; candidatos do raio-X em cache de 1 s. Nada de `for (const v of scenes.views.values())` por quadro |
| (V7) Pré-passe de profundidade da água redesenhava a cena inteira | Só o que tem caixa perto da água (`_waterCull`; oceano = tudo); câmera parada e nada se mexendo na água = profundidade do quadro anterior (refeita a cada 6) |
| (V7) Dezenas de NPCs de papel pintando/subindo textura todo quadro fora da tela | `TOKEN_LOD` (`tokenView.js`): longe (> 25 m) e fora do campo de visão, a mídia anima a 1/8 dos quadros com o tempo acumulado |

Resultado com todos os módulos da V3 (Edge headless): taverna 144 FPS, cidade 141, vila 116,
masmorra 144; a vila foi de ~29 ms para ~10 ms de renderização por quadro.

Para medir no console do navegador: `vtt.engine.renderer.info` (draw calls, triângulos,
programas) e `vtt.engine.renderer.info.programs.length` antes/depois de mover a câmera.

## Módulos da expansão V3 (carregados automaticamente)

Todo `public/js/mods/<nome>.js` com `export function install(app)` é instalado no início; todo
`server/mods/<nome>.js` com `export function register(api)` é carregado pelo servidor
(`loadServerMods()` em `server/handlers.js`). APIs, campos novos e tipos de interação estão em
[`CONTRACTS_V3.md`](CONTRACTS_V3.md) §4.

| Pacote | Arquivos | API no cliente |
|---|---|---|
| A — Personagens 2.5D | `characters/*`, `mods/characters.js`, `ui/charCreator.js` | `app.characters`, mídia `doll` |
| B — Ações | `actions/*`, `mods/actions.js`, `server/mods/actions.js` | `app.actions` |
| C — Veículos e montarias | `vehicles/*`, `mods/vehicles.js`, `server/mods/vehicles.js` | `app.vehicles`, primitivas `veh:*` e `mount:*` |
| D — Água | `engine/water.js`, `water/*`, `mods/water.js` | `app.water` |
| E — Destruição e sangue | `destruction/*`, `mods/destruction.js`, `server/mods/destruction.js` | `app.blood`, `app.destruction` |
| F — Natureza e render | `engine/{nature,terrain,groundCover,grading,wind,sky,environment}.js`, `mods/nature.js` | `app.wind`, `app.nature`, `app.groundCover.puddleAt` |
| G — Construções e lojas | `engine/{generators,assetPack2}.js`, `build/*`, `mods/{power,shops,food}.js`, `server/mods/{power,shops}.js` | `app.power`, `app.shops`, `app.furniture`, `app.food` |

Núcleo novo nesta versão: `engine/keys.js` (atalhos configuráveis, `app.keys`), `engine/batcher.js`
(instanciamento de peças estáticas iguais), `engine/optimize.js`, `engine/xray.js` (bola de
transparência em 3ª pessoa), desfazer/refazer no `state/store.js` (`undo`/`redo`, 100 passos por
usuário), `registerTokenAddon`/`registerMediaType` (`tokenView.js`), `registerViewClass`
(`sceneManager.js`), `registerEntityKind` (`shared/entities.js`) e `interaction.followHooks`.

## Módulos da expansão V4 (carregados automaticamente)

Contratos, campos novos e regras de desempenho em [`CONTRACTS_V4.md`](CONTRACTS_V4.md) (§1 pontos de extensão,
§3 interfaces entre pacotes, §4 resultado de cada pacote).

| Pacote | Arquivos principais | API no cliente |
|---|---|---|
| A — Personagens (arte/animação) | `characters/*`, `characters/paint/*`, `ui/charCreator.js` | `app.characters.sampleAnim/sampleJoints`, `creatorExtensions` |
| B — Movimento | `actions/{stepSynth,footsteps,skills,gait,climb,windows,drunk,exits,hud}.js` | `app.actions` |
| C — Veículos v2 | `vehicles/{sound,moto,trucks,skate,psychic,cargo,glass,handling,flicker,panel}.js` | `app.vehicles` |
| D — Água v2 e pesca | `water/{basin,puddles,fishing,fishData,decorate,sounds}.js`, `server/mods/water.js` | `app.water` |
| E — Destruição, armas e gore | `destruction/*`, `engine/{weapons,actionMode}.js`, `combat.js`, `server/mods/destruction.js` | `app.blood`, `app.destruction`, `app.arms` |
| F — Natureza, escuridão e filtros | `engine/{terrain,nature,grading,environment,particles}.js`, `server/mods/nature.js` | `app.nature`, `app.screenFx` |
| G — Construções, portas, mapas PNG, terror | `build/*` (temas, portas, planta PNG em worker, terror), `server/mods/power.js` | `app.doors`, `app.power` |
| H — Comunicação e interface do jogador | `comms/*`, `playerui/*`, `net/rtc.js`, `server/mods/{comms,journal}.js` | `app.comms`, `app.journal` |
| I — Inventário e itens | `inventory/*`, `items/*` (poções, receitas, lanterna, óculos), `server/mods/{inventory,items}.js` | `app.inventory` |
| J — Classes e magias | `classes/*`, `mods/classes.js`, `server/mods/classes.js` | `app.classes` |
| K — Regras e mesa para o alto | `rules/*`, `server/mods/rules.js` | `app.rules` |
| P — Personagem a partir de PNG | `characters/import/*` (worker WebGL2), `mods/charimport.js` | `app.charImport`, mídia `puppet` |

Núcleo novo na V4: `engine/thirdPerson.js` (E para interagir), `ui/panels/tokensPanel.js`,
`engine/entities/{doorView,windowView,structureUtil}.js` (separados de `structureViews.js`),
`sceneManager.{_padLights, warmObject, stepHandlers}`, `app.{perms, playerRestricted, sheetToolbar,
actorCreatedHooks, interactLabelProviders}` e `dom.placeInViewport`.

## Expansão V5 ("Caludio V3")

| Área | Arquivos | Notas |
|---|---|---|
| Relé de voz | `net/voiceRelay.js`, `server/handlers.js` (`voice.relay.want`, quadros binários) | Plano B quando o P2P não conecta em ~6 s (ou cai); `app.settings.voiceRoute` = `auto` · `server` · `p2p`. A voz recebida vira um `VoiceGraph` com chave `relay:<cid>` em `app.rtc.graphs` (o roteador de voz trata igual) e cala a via P2P do mesmo par. |
| Filtros de voz | `comms/voiceChanger.js`, `comms/voiceWorklets.js` (AudioWorklet: tom, captura e tocador do relé), `comms/voiceFxUI.js`, `server/mods/comms.js` (`comms.voicefx`) | `app.rtc.micProcessor(raw)` devolve o stream processado que vai para os pares; estado em `room.state.comms.voiceFx[userId]`. |
| Sons da mesa (registro) | `sounds/catalog.js` (ids, rótulos, categorias, ganchos), `engine/audio.js` (`sfxDefine/sfxSet/sfxOf/sfxAt/sfxRoute/sfxHook/sfxBuffer/onSfxChange/sfxOriginal/playRendered`), `mods/sounds.js` (aba 🔊 Sons, editores, prévia, menu do objeto, voz de motor por arquivo), `server/mods/sounds.js` (`sounds.set`/`sounds.reset`, só mestre) | Estado em `room.state.sounds = { id: { url?, name?, volume?, rate?, mute?, synth?, mode? } }` (só o que difere do original; vai no `welcome` e em `{ t:'sounds' }`). Som novo num módulo: crie a entrada no catálogo com `hooks: [[ns, chave]]` e, no ponto que toca, `const rec = app.audio.sfxAt(ns, chave); if (rec) { const k = app.audio.sfxRoute(rec, opts); if (!k) return; volume *= k; }` (2 `Map.get`, sem alocar; sem sobreposições sai na 1ª linha). Sintetizados do motor (`playOneShot('nome')`) e spots com `sid` já consultam sozinhos. |
| Necessidades e estados (pacote N) | `needs/registry.js` (`registerNeed`, barras de fábrica), `needs/states.js`, `needs/nutrition.js`, `needs/rest.js`, `needs/client.js`, `needs/ui.js`, `mods/needs.js`, `characters/conditionAnims.js`, `server/mods/needs.js` | `token.needs` (0–100, só servidor/mestre), `token.states`, `token.rest`; simulação 1×/s no servidor pelo tempo de JOGO (dia do calendário × 24 + hora da cena ativa). Barra nova: `registerNeed({ id, rate, thresholds… })` num módulo compartilhado importado pelo cliente e pelo servidor — ver `tools/qa/v5/needs_api.md`. Animação composta no boneco/PNG: `"<base>~<código>"` criada sob demanda em `resolveAnim`; `app.condAnim(view, anim)`; `app.conditionsExtras` (seções na janela Condições). |
| Temperatura (pacote O) | `temperature/model.js` (barras 'cold'/'heat', clima, roupas, fontes, `tempCfg`), `temperature/space.js` (grade de ar: arestas bloqueadas por paredes/portas/janelas fechadas, cômodos, Dijkstra que contorna paredes), `temperature/{devices,sounds,tint,ui,generate}.js`, `needs/thermal.js`, `mods/temperature.js`, `server/mods/temperature.js` | Simulação a cada 2 s no servidor (tempo real, `tau`) + `tick` das barras no relógio de jogo do N. Token (só servidor/mestre): `thermo {a,f,i,s}`, `tbuff {cold|heat: {v,u}}`, `worn [ids]`, `thermal`. Mesa: `settings.temperature`; cena: `scene.temperature`. Aparelho: prop `interact.type 'climate'` (`device, state, set, mode, remote, radius?, power?`), mensagens `temp.device/wear/token/info/cfg`; fonte de calor do mestre em qualquer prop: `e.heat {power, radius, melt, off}`. Ganchos novos: `api.needs.onConsume`, `app.needsHudExtras`, `app.sfxPreviews`. Pele: uniform `uTpTint` (remendo aplicado com a mídia, junto do molhado). |
| Banheiro e higiene (pacote Q1) | `bathroom/model.js` (barras 'bladder'/'bowel'/'disgust'/'dirt', `bathCfg`, vaso/chuveiro, sexo da animação, tamanho dos itens, máscara, fontes de fedor, grade da inundação), `bathroom/{render,ui,sounds}.js`, `characters/bathAnims.js`, `mods/bathroom.js`, `server/mods/bathroom.js` | Simulação 1×/s em tempo real no servidor (+ `tick` do N no relógio de jogo): o consumido vira pendente (`api.needs.onConsume`) e escoa para a bexiga/intestino. Token (só servidor/mestre): `bath {act, hold, nose, mask, soiled, sex}`; prop vaso/chuveiro: `bath {bowl, items, clog, leak, shut, on}`; cena: entidade `filth` (`list` de poças/pilhas/vômito, `floods[vasoId]` = células da inundação em base64 calculadas pela grade de ar do pacote O). Mensagens `bath.*` (dono: relieve/answer/nose/mask/stop/flush/toss/retrieve/plunge/shower/wash; mestre: cfg/toilet/token/clean); servidor → só o dono: `bath.urge`. Animação: `app.social.animFor` envolvido (ação/banho) e códigos de condição novos `X` (apertado), `P` (mãos segurando), `N` (nariz tapado). |
| Água, bombeiros e barro (pacote Q2) | `firewater/model.js` (puro: `fwCfg`, recipientes `vesselCap/waterIn` — tipo `vessel` ou item comum pelo nome —, fontes `sourceKind/sourcePoint`, `jetEnds`, `FT`/`HYD`, `mudOf`), `firewater/{render,mud,ui,sounds,firetruck}.js`, `mods/firewater.js`, `server/mods/firewater.js` | Só o servidor escreve: prop `tap {on}` (pias), `hydrant {open, shut, hose:{from}}`, `ftruck {water, link}` (veh:firetruck), token `nozzle {src, from?, on, aim?, aimAt?}` e `mud {f, b}`. Mensagens `fw.*` (tap/sip/fill/drink/pour/hydrant/hose/link/mud; mestre cfg/truck/token/state). Jato 2×/s: `api.wildfire.quench` (novo no M: apaga células e molha o combustível) + água acumulada por objeto em chamas. Vazamento do hidrante usa a grade de inundação do Q1 (`api.bathroom.leakers`, `addDirt`, `dry`, `floodOf`). Caminhão: chassi `buildTruck('fire')` + carroceria própria, `meta.sirenSound = false` (sirene pelo id do catálogo). Barro: uniform `uMud` remendado na mídia do token (como o molhado), manchas no chão por ruído determinístico, partículas pelo emissor do banheiro. `app.firewater`. |
| Estabelecimentos e objetos (pacote P) | `places/products.js` (produtos-paródia, cardápios, `productItem`, `extendLoot`), `places/labels.js` (atlas de rótulos), `places/assets.js` (gôndola/expositor/prateleiras com produtos, sorveteria, cafeteria, pratos), `places/assetsClub.js` (boate, onsen), `places/show.js` + `showCfg.js` (show de luzes), `places/gen.js` (cômodos, mapas, `EXTRA_BUILDINGS.nightclub/cafe/icecream`, `MALL_STORES`), `places/onsen.js` + `onsenData.js`, `mods/places.js`, `server/mods/places.js` | Produtos de um móvel = 1 geometria (cor de vértice + UV no atlas) com 1 material. Show: `scene.club` (scene.update, mestre; formato conferido no servidor); materiais compartilhados animados 1×/quadro (`updateShow`), luzes reais só as do gerador (`light.show = 'stage'|'house'`: muda `color` e `userData.dim`). Onsen: `furniture.id` → `pack:onsen-pool`; o servidor alivia o cansaço pelo `tick` da barra. `app.places`. |
| Morte e gore (pacote R) | `gore/config.js` (ajustes `settings.gore`, tamanho do alvo, coreografias dos glory kills, partes), `gore/death.js` (cenário da morte, ragdoll), `gore/spray.js` (sangue no sentido do corte), `gore/dismember.js`, `gore/glory.js`, `gore/sounds.js`, `characters/goreAnims.js`, `mods/gore.js`, `server/mods/gore.js` | `token.deathStyle {k,v}` (sit/bed/drive/seat/water/prone/back) lido por `app.deathAnims(view)` (boneco/PNG) e `app.deathPose` (poses); `token.glory` (escolha/execução) e `token.ko` (desmaiado) não contam como mortos em `scenes.isDead`; mensagens `gore.ragdoll`, `gore.glory.start/choose/cancel`, `gore.wake`; `applyHit` manda `style`/`atk` no impacto e chama `app.glory.check` antes do dano; camada de decalques: 1400 com fusão das antigas no servidor e atualização incremental no cliente; `LIMBS` com `handL/handR`. |
| Núcleo: sem trava ao surgir | `engine/sceneManager.js` (`_warmTokenTemplate`), `engine/renderer.js` | Um token-modelo fica fora da cena e é pré-compilado (warmObject) ao carregar a cena e quando os gráficos mudam — o 1º token da sessão não compila tudo de uma vez (não descarte o modelo: liberaria os programas). O tipo de sombra é `PCFShadowMap` direto: com `PCFSoft` o three r186 troca para PCF só no 1º render de sombra e invalidava todo pré-aquecimento feito antes. Medir com `tools/qa/tests/{hitch,spawnhitch,tokenhitch}.mjs` (programas novos + pior quadro). |
| Masmorras com enigmas, acampamentos e cidade medieval (pacote T2) | `build/puzzleDefs.js` (puro: tipos, símbolos, `traceBeam`, `sanitizeEdit`, pista padrão), `build/puzzleAssets.js`, `build/dungeonPuzzles.js` (`buildPuzzle`, `buildPuzzleAt`, mapa `puzzle-dungeon`), `mods/puzzles.js`, `server/mods/puzzles.js`; `build/campAssets.js`, `build/monsterCamp.js` (`buildMonsterCamp`, `campGroundOps`, `monsterToken`, mapa/estabelecimento `monster-camp`), `mods/monsterCamps.js`; `build/castleAssets.js`, `build/medieval.js` (mapa `medieval-city`), `mods/medievalCity.js` | Enigma = nota OCULTA com `puzzle` (solução, efeitos, `undo`) + peças `interact.type 'puzzle'` (`puzzle`, `role`, `idx`); o servidor decide tudo (jogador só 'toggle' com token seu perto; placas também pelo `token.move`), aplica os efeitos (porta/luz/revelar/parede/zona; props com `interact.links` disparam a corrente da V4) e guarda o desfazer para `puzzle.reset`. Mestre: `puzzle.edit/reset/solve`; todos: `puzzle.fx`. Monstros dos acampamentos = tokens `monster` do bestiário (ficha automática) com as armas da ficha no inventário. |

## Expansão V6 ("Claudio4")

Relatório por item: `docs/RELATORIO_V6.md`. Notas e relatórios dos pacotes: `tools/qa/v6/agents.md`.

| Área | Arquivos | Notas |
|---|---|---|
| Proteção da aba | `mods/browserGuard.js`, `app.js` (`app.leaving`, `rtc.closeAll` em `pagehide`) | Ctrl/⌘+letra/número (menos C/V/X/Z/Y, AltGr) e F3/F6/F10 com `preventDefault` fora de campos de texto; `beforeunload` pede confirmação dentro da mesa (`app.leaving = true` antes de navegar de propósito); `app.toggleFullscreen()` + Keyboard Lock (Ctrl+W vai para a página só em tela cheia). Liga/desliga: `localStorage['vtt:guardTab']`. O harness aceita o diálogo `beforeunload` (`run.mjs`, `lib.mjs`). |
| Pulo e borda | `actions/skills.js` (`DEFAULT_JUMP` 1,15), `actions/movement.js` (`ledgeTop`, `MANTLE` 0,6) | No ar, bloqueado por segmento com topo até `MANTLE` acima dos pés (sem nada mais alto perto; parede/porta/janela não) → sobe na borda. |
| Morto parado | `server/mods/actions.js` (`DEAD_FROZEN`, permissão + `drag`), `actions/movement.js` (`moveGate`) | `deadTok` (pose, PV ≤ 0, condição) não muda pose (só para 'dead') nem chaves de movimento/animação; parar (`null`) pode; quem carrega leva o corpo. |
| Dados | `engine/dice/diceGeometry.js` (`d10u`, `geoKindOf`) | d10 mostra 1..10; o d100 usa `d10t` (00..90) + `d10u` (0..9). |
| Desfoque | `engine/lightVolumes.js` (`DoFPass.setParams`, `uMix`) | Raio `12·s^1,5`, mistura com a meia resolução até 80% (smoothstep em s/0,8). |
| Água, gelo e pontes (A) | `water/{cover,landcut,ice,iceModel}.js`, `server/mods/ice.js` (`water.freeze`), `water/decorate.js` (`water:bridge`), `engine/{water,waterHoles,terrain,nature}.js`, `engine/entities/{propView,miscViews}.js` | Máscara de água (`waterCoverAt`) tira grama/flores; oceano recorta o índice em terra a cada 8 m (`setCoverTest`); gelo por uniform (`uIce`), gancho de altura e deslize/tombo em 3ª pessoa; primitivas podem dar `segments(e, root)` próprios; ponte com faixa de chão contínua invisível + corrimãos. |
| Personagens (B) | `characters/import/{model,engine,puppetMedia}.js`, `characters/{socialAnims,anims,bathAnims,goreAnims,dollMedia}.js`, `gore/{config,glory}.js`, `vehicles/mounts.js`, `engine/entities/tokenView.js` | PNG reconstruído (cabeça/tronco/braço/pernas); conversa sentada composta; finalizações 1–5 (servidor decide quem escolhe: NPC → mestre); `bath_tub`; crina e coxa do cavalo; fantasma com transparência real + token-modelo transparente pré-aquecido. |
| Mestre e interação (C) | `shared/{reach,gmAreas}.js`, `mods/{reach,stow,gmAreas}.js`, `server/mods/{reach,stow,gmAreas}.js`, `engine/interaction.js`, `engine/thirdPerson.js` | `reach`: linha da mão ao objeto contra paredes/portas/janelas (cliente + messageGuard até 4,2 m). `stow`: tecla B, `inv.pickStow`/`inv.stow`. `gmAreas`: área travada (colisão + servidor) e ATPn (numeração da mesa, destino entre cenas, sem ping-pong). Busca de hover limitada (~16/s, só com o mouse solto). |
| Geradores e assets (D) | `engine/{generators,assetPack,assetPack2}.js`, `build/{kit3d,foodAssets,establishments,city,fromDrawing,church,medieval,monsterCamp,dungeonPuzzles,horror}.js`, `places/assets.js` | `roomOpenings`: passagem aberta reserva o vão inteiro; `torch-wall` com a origem no chão (suporte a 1,55 m); `pack:lantern-post` em praças; `params.set:false` em mesas com comida servida; ~20 assets com menos triângulos. Varredores: `tests/v6d_{dups,school,torches,assets}.mjs`. |
| Mapas temáticos e NPCs especiais (E) | `build/{themeCity,themeFeudal}.js`, `build/city.js` (ganchos de tema), `npc/{eggCatalog,easterEggs}.js`, `mods/easterEggs.js`, `server/mods/easterEggs.js`, `engine/proceduralTextures.js` (`roof-kawara`) | Tóquio/Cyberpunk sobre a cidade da V5; Japão feudal como vila nova. `applyEasterEggs(entities, ctx)` antes de criar todo mapa gerado: 1/100 por NPC, 1/100 por grupo (elenco), 1 de cada por cena; `settings.easterEggs` (só o mestre). |

## Expansão V7 ("Caludio V4")

Relatório por item: `docs/RELATORIO_V7.md`. Notas e relatórios dos pacotes (com testes e medições): `tools/qa/v7/agents.md`.
Os arquivos abaixo são os que a V7 criou ou mudou de forma relevante; o caminho é relativo a `public/js/` quando não
começa com `server/` ou `tools/`.

| Área | Arquivos | Notas |
|---|---|---|
| Lançador e acesso (item 0) | `tools/launcher/Launcher.cs`, `tools/launcher/build.ps1`, `PlayboyTop Simulator.exe` (raiz), `Guia de uso.txt`, `tools/share.js` | Lançador em C# compilado com o csc do .NET Framework. Acha o Node (runtime portátil, PATH ou Program Files), faz `npm install` na 1ª vez, liga o servidor e abre o navegador. `share.js` grava o link em `data/tunnel-url.txt`; `/api/info` devolve `tunnel`. `--teste` liga, confere e desliga. |
| Câmera de mira e lanterna (item 1) | `mods/aim.js` (`install`), `characters/aimPose.js` (`aimCode`, `parseAim`, `armTowards`, `applyAimPose`, `flashlightHand`, `aimArm`) | Mira enviada como código compacto (`aimCode`) para os outros jogadores verem o mesmo ângulo. Lanterna presa na mão (`flashlightHand`). Tecla Y em `engine/keys.js`. |
| Combate e finalizações (item 44) | `characters/combatAnims.js`, `gore/glory.js`, `engine/actionMode.js` (`applyHit`) | Combate com peso por tipo de arma. A checagem da finalização (`app.glory.check`) sai antes do dano; o servidor decide quem escolhe. Sangue sai na direção do golpe (`destruction/blood.js`, `installBlood`). |
| Desempenho da mesa (itens 4 e 5; pacote P) | `engine/vision.js` (névoa: só recalcula o que mudou), `engine/instancing.js` (`class Instancing`), `engine/staticLots.js` (`class StaticLots`), `mods/cityLod.js` (`install`), `engine/sceneManager.js` (getters `staticLots` e `instancing`), `engine/entities/propView.js` (`markDirty`) | `Instancing` só liga com `settings.instancing === true` (padrão: desligado). `StaticLots` roda com `settings.staticLots !== false`, mas as predefinições de qualidade (`engine/renderer.js`, `QUALITY_PRESETS`) trazem `false`: fica desligado. `cityLod`: prop de interior ou pequeno a mais de 110 m sai da cena; sombra de carro some a mais de 30 m (`VEH_SHADOW`). |
| Inventário, dinheiro, fichas e movimento (itens 8 a 13, 27) | `mods/invlink.js` ("Abrir como mochila", "Dar dinheiro"), `mods/itemlib.js`, `mods/dragLimit.js` (velocidade de arrasto), `mods/shelves.js` ("Pegar produtos") | Mochila e ficha usam a mesma lista de itens e a mesma carteira. `dragLimit` tem a regra de velocidade; o servidor confere a posição. Fichas privadas ficam no servidor (`requireGM`/`isGM`). |
| Mapas de terror (itens 3, 20 a 23) | `build/horror.js`, `build/horrorCity.js`, `build/horrorDecor.js`, `build/assetsHorror.js`, `mods/horrorScenes.js` ("Cena macabra", "Prender o corpo"), `gore/death.js`, `gore/config.js` (ragdoll), `horror/acts.js` | Cenas em loop entre dois tokens; corpos ragdoll e enforcados (tokens com corda) no menu do mestre. Balanço físico só no cliente (não é salvo). |
| Cidade cyberpunk (itens 2 e 26) | `build/cyberBlocks.js` (`cyberRegion`, `lotCover`, `cyberFillBlock`), `build/cyberBlockAssets.js` (primitiva `pack:cy-floors`), `build/cyberTowers.js`, `build/cyberShops.js`, `build/cyberAtmos.js` (`cyberAtmosStreet`), `mods/cyberAtmos.js` (`buildBed`, `playSiren`, `scheduleBar`), `server/mods/cyberAtmos.js` (`register`), `npc/cyberFolk.js` (`CYBER_FOLK`, `cyberFolkRecipe`) | Atmosfera (horizonte, relâmpagos, monotrilho, chuva ácida, névoa por zona) e sons gerados no navegador, com ajustes por categoria. Piso de cada quadra em uma peça só (`pack:cy-floors`). Carros em movimento: não feitos. |
| Japão e Tóquio (itens 7, 18, 19) | `build/assetsAsia.js` (`def('sakura')`, `kind`: jovem, velha, chorao), `build/tokyoAlleys.js` (becos e lanternas), `build/themeFeudal.js`, `build/themeCity.js` | Cerejeira com copa de tufos em 5 tons e cor por vértice (3 malhas por árvore). Campos de flores ampliados no feudal. |
| Estabelecimentos (itens 25 a 39) | `build/establishments.js`, `places/superFloor.js` (`SUPER_SECTIONS`), `places/assets.js` (gôndola sem sombra de produto), `engine/assetStalls.js` (`buildStall`, `stallParamsFor`), `places/stallGoods.js` (`stallGoodsOf`), `mods/stalls.js`, `server/mods/stalls.js` (`register`), `characters/serviceAnims.js` (`serviceAnims`), `mods/serviceAnims.js`, `mods/clinicPeople.js`, `places/clubMusic.js` (`installClubMusic`), `characters/clubAnims.js`, `mods/clubAnims.js`, `build/school.js` (`schoolPlan`), `places/assetsSchool.js`, `build/hospital.js` (`hospitalPlan`), `places/assetsHospital.js` | Barracas de feira: 17 tipos, cada uma montada em três partes. Animações de serviço (`svc_restock`, `svc_basket`), de boate (`club_dj`, `club_guard`) e de clínica. Escola e hospital com plano por andar (`schoolPlan`, `hospitalPlan`). |
| Torres e estátuas (itens 17 e 24) | `build/towers.js` (`TOWER_KINDS`, `buildTower`), `engine/assetStatues.js` (`statueParams`; colocada pelo gerador de cidade em `build/city.js`) | Torres entráveis com porta, escada e conteúdo por andar; só as torres dos portões têm conteúdo completo. |
| Relevo, fosso e caverna (itens 16 e 40) | `build/relief.js`, `build/medievalRelief.js`, `build/medieval.js`, `build/caveLink.js` (`linkCave`) | Relevo com colinas em platôs. Fosso é um anel de água (`Fosso`) com `moatDist` nas regras de posicionamento. `linkCave` cria a cena da caverna depois da cidade e liga por área de teleporte (ATP). |
| Veículos (itens 41 e 42) | `vehicles/cargo.js` (carga do porta-malas, `mergeStatic`), `shared/vehicleParts.js` (`engineOf`, `partsOf`, `partsEffects`, `wearParts`), `vehicles/engineView.js` (`installEngineView`: `openEngine`, `inspectEngine`, `partAction`), `vehicles/controls.js` ("Inspecionar motor") | Motores: i4, v6, v8, diesel, moto, ev, piston, marine, turbine. Servidor: `veh.part.action` — o mestre troca e repara; jogador só inspeciona perto do seu token. |
| Personagens (item 46 e easter eggs) | `characters/paint/hair.js` (grisalho, cortes), `characters/paint/clothes.js` (`PATTERNS`, `patternFill`), `characters/catalog.js` (peças, `OUTFIT_SETS`, calçados), `npc/cityFolk.js` (`randomRecipe`), `npc/eggCatalog.js`, `ui/charCreator.js` (aba Corpo: tipo de corpo) | Estilo "Anime / Toon" é o padrão; "Clássico (pintado)" continua disponível. `randomRecipe` escolhe o tipo por hash da semente, sem consumir `rnd()`, então personagens salvos não mudam. |
| Mapa e personagem por imagem (Bug.jpeg) | `build/imageMap.worker.js`, `build/imageMap.js`, `ui/generatorDialog.js` | Tipo automático (planta de traços ou battlemap colorida), grade da imagem e "fora do desenho" (rocha ou chão). |
| Tráfego e moradores da cidade cyberpunk (W2-A/A2, Cyber 8/9) | `server/mods/cyberTraffic.js` (simulação autoritativa a 10 Hz; `traffic.frame`; voadores em corredores abaixo de `FLY_CEIL`), `mods/cyberTraffic.js` (render), `mods/cyberResidents.js` (moradores em janelas acesas) | O estado do tráfego não fica em `room.state`. Moradores são figuras só do cliente, sem entidade no servidor (até 12, a menos de 35 m da câmera). |
| Pedestres nas calçadas do cyberpunk (W3, item 2) | `build/cyberGraph.js` (`buildCyberWalks`: anéis das quadras com inset 1,5 m, em `scene.traffic.walks`), `build/city.js` (`out.blocks`), `build/themeCity.js` (grava os anéis), `mods/cyberPedestrians.js` (1 InstancedMesh de billboards, atlas em canvas), ajuste `walk` em `mods/cyberAtmos.js` e `server/mods/cyberAtmos.js` | Só no cliente: posição = função pura do relógio, sem estado nem rede e sem entidades. Teto 60, some além de 60 m, desligado = mesh fora da cena (0 draw). Não colide nem bloqueia carros. Padrão e custo: ver `tools/qa/v7/w3_pedestres.md`. |
| Ponte levadiça (W2-C) | `server/mods/drawbridge.js` (regra autoritativa), `mods/drawbridge.js` (menu do mestre e animação), `build/medievalBridge.js` (primitiva e contorno) | Estado em `interact.type = 'drawbridge'`. Ao mudar, `app.scenes.rebuildSegments` refaz o contorno de colisão. |
| Guerra futurista genérica (W2-H, item 45) | `characters/warOrders.js` (ordens, variantes, conjuntos de roupa), `build/warCreatures.js` (criaturas pelo pipeline de terror), `vehicles/warVehicles.js` (máquinas, + `vehicles/catalog.js`), `build/warMaps.js` (três mapas) | Nomes e símbolos próprios, sem marca de franquia. `themeWar.genWar` não mudou. |
| Rostos fv 3 e cabelo anime (W2-G10) | `characters/paint/headV3.js` (`headLevelsV3`, `shadeHeadV3`, `drawFaceV3`), `characters/paint/hairV3.js` (`drawHairV3Back`, `drawHairV3Front`), `characters/catalog.js` (`FACE_PRESETS_V3`) | Ganchos aditivos em `paint/head.js` e `paint/hair.js`, só para `face.fv === 3`. fv 1 e fv 2 não mudam (`v7z_face_compat`). Ajuste da mesa: `faceV3Npc2` (padrão desligado; o mestre liga quando quiser). |
| Objetos na mão (W2-G6) | `characters/paint/handProps.js` (`HAND_PROPS`, `HOLD_POSE`, `heldPose`, `heldFor`, `paintHandProp`) | O token guarda o item em `e.handItem` (id de `HAND_PROPS`), nunca em `e.held`. Pintado no quadro do personagem, sem shader novo. |
| Marcas de sangue e poças (W2-F) | `destruction/blood.js` (classe `Marks`) | Pool fixo de 160 discos com o material das gotas. Local a este cliente (não sincronizado). |
| Garçom e barista com bandeja (W2-D5) | `mods/npcWalkers.js` (addon de `tokenView`, só visual), `places/diningSet.js` (primitivo `pack:dining-set`) | Não grava posição em `npc`. O servidor não foi alterado. |
| Telhados de shopping e corte de interior (W2-D7) | `build/establishments.js` (`genMall` marca `lodOcclude` nos telhados), `mods/cityLod.js` (corte de interior com telhado) | Só telhados marcados. O corte vale quando a câmera está acima do telhado e nenhum token em foco está abaixo dele. |
| Torres medievais: teto e reserva de terreno (W2-C2/C5, y2) | `build/towers.js` (`TOWER_MAX_FLOORS = 2`), `build/medieval.js` (`buildCastle` e `wallTower` reservam a pegada real em `used`) | A reserva corrige o piso de prédios no nível do terreno. Custo: menos construções em cidades pequenas. |
| Oficina cyber e ajustes de QA (W2-E2, D2, D6) | `build/cyberGarage.js` (oficina por cidade grande), `places/assetsMall.js` (`gym-cluster`), `build/hospital.js` (`roomSpot`, `clinicNpc`) | Ver `docs/RELATORIO_V7.md`, seção de limitações. |

### Regras de desempenho da V7

- Efeitos ligam por `uniform` ou por flag; nunca se troca a variante de shader de um material que já está na tela.
- Recursos de agrupamento (`StaticLots` para construções, `Instancing` para objetos repetidos) ficam desligados por
  padrão enquanto o ganho medido for pequeno. Quando ligados, se o WebGL der erro, o recurso se desliga sozinho na
  sessão (`logLimited` avisa uma vez).
- Objetos que saem do lote ou do grupo chamam `markDirty` antes de serem descartados. Props selecionados ou em edição
  saem do grupo na hora.
- Objetos novos passam por `app.scenes.warmObject` antes de aparecer; a névoa só recalcula o que mudou.
- Medição: `draw calls` com o contador `callsFull` (pré-passe incluído, `tests/v7ub_attr.mjs`). Compare A/B na mesma
  rodada, porque a máquina de testes tem ruído de ±3 a 5 ms.

### Ganchos novos

- `app.vehicles.openEngine(vid)` e `inspectEngine(vid, tokenId?)`: visão do motor (`vehicles/engineView.js`).
- `app.glory.check`: checagem de finalização antes do dano (`engine/actionMode.js`).
- `ctx.staticLots?.()` e `ctx.instancing?.()` em `propView.js` e `structureViews.js`: avisam quando uma malha entra ou sai do lote.
- `settings.staticLots` e `settings.instancing` (Ajustes → Gráficos, ver `ui/panels/settingsPanel.js`). A atmosfera cyberpunk tem painel próprio do mestre ("🌃 Atmosfera cyberpunk (mestre)") em `mods/cyberAtmos.js`.

### Servidor: varreduras por mensagem (V7 Z)

- Nenhum handler de jogo varre todas as entidades da sala a cada mensagem. Para achar tokens use
  `api.invLink.tokensIn(scene.entities)` (tokens da cena, na ordem da varredura) ou `api.invLink.tokensOf(room, actorId)`
  (tokens de um personagem, todas as cenas). O índice (`server/mods/invlink.js`) é conferido a cada consulta e refeito
  quando muda a estrutura; criar token ou trocar o personagem de um token chama `api.invLink.markTokens(room)`.
- A migração do inventário de mesas antigas roda ao abrir a sala (`roomOpenHooks` em `handlers.js`, antes do welcome),
  não na primeira mensagem de jogo. Custo medido: ~75 a 170 ms na entrada da primeira pessoa (sala de 16,5 mil entidades), uma vez por processo.
- Medição e critério: `tools/qa/tests/v7z_hot_bench.mjs` (sala sintética de 16,5 mil entidades, servidor real, Node) e
  `tools/qa/tests/v7z_hot_equiv.mjs` (equivalência do índice com a varredura original). Números em `agents.md`.
- Ainda varrem a sala a cada tick (1 Hz ou 10 Hz, não por mensagem): bathroom, items, swim, needs, temperature,
  wildfire, firewater, destruction e o relógio de tráfego (garantia de 2 s em cyberTraffic).

### Pendências técnicas da V7

- `tools/qa/v6/assemble_readme.py` corta o README a partir de "Versão 6": rodá-lo de novo apaga a Versão 7. Use
  `tools/qa/v7/assemble_readme.py`, que troca só a seção da V7 e preserva V5 e V6.
- Carros em movimento (item 26): feitos no servidor (`server/mods/cyberTraffic.js`, ver Cyber 8/9). Faltam os carros voadores completos.
- Warhammer (item 45): feito de forma genérica (pacote H, sem nomes de franquia).

### Cyber 8/9 (fechamento da expansão V7)
- **Tráfego no servidor** (`server/mods/cyberTraffic.js`): simulação autoritativa a 10 Hz; o servidor envia `traffic.frame` e não guarda o estado em `room.state`.
- **Becos, passarelas e escadas de incêndio** (`public/js/build/cyberBlocks.js`, `cyberRoofs.js`, `cyberBlockAssets.js`): andáveis; a chance de escada em prédio alto é de 85% (antes 70%).
- **Orçamento**: +3,7% de entidades contra `af8b62f` (`tools/qa/v7/agents.md`, seção "Cyber 8/9").
- **Padrões de desempenho**: `staticLots` vem desligado nas predefinições (`staticLots: false`); o instanciamento só liga com `settings.instancing === true`.
- **GLB**: importação de modelo 3D é só do mestre (`public/js/mods/glbimport.js`).

## Rodada W3
- **Sombra do sol** (`engine/sceneManager.js`, `_throttleSunShadow`): a direção/alvo do sol é comparada com tolerância de 1e-6 (`dirMoved`), não com `!==`. O `OrbitControls` faz o alvo oscilar ±1 ULP por quadro e a comparação exata redesenhava a sombra todo quadro (30/120 agora). Sonda: `tools/qa/tests/w3_sunprobe.mjs` (`FOLLOW=1` = 3ª pessoa).
- **Veículos** (`vehicles/manager.js`): `TEMPLATE_KINDS = ['veh:sedan', 'veh:truck']`; o caminhão é pré-aquecido ao carregar a cena (0 programas novos ao surgir).
- **Torres** (`build/towers.js`): `chests: true` em `buildTower` devolve baú mesmo com `loot: false` (fogo/saque continuam cortados); `medieval.js wallTower` usa nas torres de muralha/canto; `tower-prison` tem o "Baú do carcereiro".
- **Feiras** (`build/city.js`): em vila/cidade medieval, barracas de índice ímpar viram `market-tent` com a mesma loja.
- **Ovos de Páscoa** (`npc/easterEggs.js`): rosto fv 3 só quando `npcFaceV3On()` (ajuste do mestre); desligado = fv 2.
- **Boca fv 3** (`paint/headV3.js`): piso de espessura só em baixa resolução (`detail 0`).

- **Campo de flores do mestre** (`build/flowerField.js` primitiva `flowerfield`, `mods/flowerfield.js` menu e diálogo, `ui/creativeFields.js` listas): prop com `params {shape rect|round|oval, w, d, density, palette, seed}`; uma malha com `vcol(0.9, 0)` (1 desenho por campo; em Q=ultra aparece 1 variante desse material, pré-compilada na criação, ver `tools/qa/v7/w3_polimento.md`), teto de 4000 flores, sem colisor e sem sombra. Só o mestre cria (o servidor já recusa prop de jogador). Teste: `tools/qa/tests/w3_flores.mjs`; doc: `tools/qa/v7/w3_flores.md`.
- **Índice de superfícies** (`engine/sceneManager.js`, `_surfIndexView`): `v.root.updateWorldMatrix(true, true)` antes de medir a caixa do conteúdo. Sem isso um piso indexado logo ao ganhar conteúdo ficava com a caixa em y≈0 e fora da célula, e o token caía (subida de torres, intermitente) (verificado na W4: `tools/qa/tests/w4_torres_subida.mjs`).
- **Som dos monstros** (`mods/horrorScenes.js`): o campo da cena é `view._hxScn` (antes `_hx`, que o sync() zerava e apagava o estado de som de `mods/horror.js`).
- **Ajuste "Rostos novos (anime) nos NPCs gerados"**: chave `faceV3Npc2` (a antiga `faceV3Npc` foi abandonada: mesas antigas a tinham gravada como ligada). Padrão desligado. `fv 3` também em ovos de Páscoa só com o ajuste ligado.
- **Silhueta fv 3** (`paint/headV3.js`, `headLevelsV3`): abaixo das maçãs o contorno é uma superelipse (expoente 3) e mandíbula/queixo são menos afunilados; os formatos V, coração e diamante foram suavizados (rostos saíam triangulares).
- **Supermercado** (`build/establishments.js` genMarket): prédio avulso médio e grande com profundidade para os 14 corredores/seções; dentro da cidade o lote continua com 4 corredores.
- **Pedestres cyberpunk** (`mods/cyberPedestrians.js`, `build/cyberGraph.js buildCyberWalks`): 1 InstancedMesh de billboards andando nos anéis das quadras (`scene.traffic.walks`); ajustes `walk`/`walk_int` em `cyberAtmos`.
- **Campo de flores** (`build/flowerField.js`, `mods/flowerfield.js`): primitiva `flowerfield` criada só pelo mestre (retangular, redondo ou oval), 1 malha por campo.

- **Pré-compilação dos pedestres** (`mods/cyberPedestrians.js`): ao montar a lista da cena, `warmObject` num `InstancedMesh` fora da cena com a mesma geometria e material; o mesh só entra na cena depois (teto de 4 s). Teste: `tools/qa/tests/v9_pedestres_progs.mjs`.
- **Altura do campo de flores** (`build/flowerField.js` `setFlowerHeightSource`, ajustado em `mods/flowerfield.js` com a view do terreno): cada flor fica na altura do chão dela; sem terreno, plano. Detalhes: `tools/qa/v7/w3_polimento.md`.
- **Conversão de rosto dos NPCs** (`mods/npcFaceConvert.js` cliente, `server/mods/npcFaceConvert.js` handler `npc.faceConvert`): ação só do mestre em ⚙️ Ajustes. Troca `face.fv` 3 → 2 (`faceWithPreset(receita, preset, semente, 2)`) nos tokens `doll` da cena sem dono entre os jogadores (ovos de Páscoa contam); escreve por `entity.update`; devolve o "antes" e o cliente o registra para Ctrl+Z. `dryRun` só conta, para a confirmação. Teste: `tools/qa/tests/w3_converte_rosto.mjs`.
- **Boca fv 3 em token** (`characters/paint/headV3.js`, `lowMouth`): só `toon` + `fv 3` + `!(S.detail > 0)` (LOD 128/256); traço com espessura mínima em px e tom que contrasta com a pele. A 448 px nada muda (pixel-idêntico). Teste: `tools/qa/tests/w3_boca_captura.mjs` (TAG=antes|depois).
- **Fusão de almofadas no Japão feudal** (`build/establishments.js fuseDecorSets`, chamada em `build/themeFeudal.js genFeudalV6`): feita DEPOIS de sentar as famílias (`seatAtLowTables` lê as almofadas pela posição); entidades −2,5..−5% por mapa. Teste: `tools/qa/tests/w3_geradores_feudal.mjs` (TAG=antes serve o código sem a fusão).
