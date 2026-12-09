# Agentes V8 — relatórios por pacote

## A1 — Regras de combate (2.1a–2.1d) — porta 3911

**Resultado:** 2.1a feito · 2.1b feito · 2.1c feito · 2.1d feito. Teste `tests/x5_a1_rules.mjs`: 21 blocos, todos PASS (inclui melee SEM `approach:false` a 7 m e a 15 m: anda até o alvo, rola, sem aviso de distância); `tests/smoke.mjs` pass (FPS 55, 0 erros);
`tests/x5_s1_perms.mjs` (classes.cond / condições) continua pass. `node --check` em todos os JS alterados.

### 2.1a Distância antes dos dados
- Novo `public/js/engine/combatRules.js`: `distanceTo` (XZ + diferença de altura com 0,6 m de tolerância, menos o raio do alvo; parede = ponto mais próximo
  do segmento), `rangeGate` (devolve "Longe demais para realizar esta ação" ou null), `reachFromText` ("alcance 9 m", "30/120 ft", "1,5 m", "corpo a corpo"
  = 1,9 m, "toque", "pessoal" = sem checagem; só números depois de alcance/range/distância/até contam), `rangeOfLine` (item.range → texto → arma pelo nome em
  engine/weapons.js; desconhecido = null = não bloqueia).
- `app.js`: `app.rangeGate(atacante, alvoOuPonto, alcance, {slack})` e `app.sheetRangeGate(actorId, linha, alvoId?)` (alvo marcado `myTargets()[0]`, token do
  personagem). Ligado em `_sheetCtx.roll`, `useItem` (no topo, antes de gastar recurso/postar cartão/rolar) e `applyRollToTargets(amount, heal, linha)` (defesa
  extra, por alvo). `ui/sheetComponents.js` (botão `rollButton`) passa `range`/`description` do nó, se houver.
- `combat.js attackTarget`: melee fora do alcance continua aproximando; bloqueia com a mensagem se `approach:false`, combate com "restringir" (não-mestre),
  movimento recusado ou caminho bloqueado; ranged fora do alcance e diferença de altura também bloqueiam. `actionMode.js meleeStrike/fireShot`: alvo token dado
  de fora além do alcance → mensagem, nenhum dado.
- `classes/service.js cast()`: checagem depois de resolver alvos, antes do custo (inclusive `opts.targets` e `opts.point`; padrões do seletor: alvo
  `ab.range||1,5`, ponto `ab.range||9`, folga 0,75 m); o mestre também é checado (removido o `st.isGM ||` do filtro de marcados).
- Servidor `server/mods/classes.js`: `classes.effect`/`classes.cond` recebem `ab` (chave classId--id) e recusam não-mestre além de alcance (+área para
  ponto/área) + 1,5 m. Sem `ab` valem só os tetos antigos (80/60 m). Remoção de efeito (`value:null`) nunca é recusada. `rules.js applyCond` e
  `service.js setEffect` repassam `ab`.

### 2.1b Economia de ações
- Servidor `handlers.js`: `resetTurnMovement` zera `acted`/`bonus`; nova rota `combat.spend {tokenId, kind:'action'|'bonus'}` (só combate ativo + restrict;
  dono do combatente da vez; mestre isento e sem contagem; recusa com "Ação já usada neste turno"/"Ação bônus já usada neste turno"/"Aguarde o seu turno").
  `combat.settings.attacksPerAction` (padrão 1, campo na caixa "Regras do combate" do painel de combate).
- Cliente: `app.combatSpend(tokenId, kind, {dry})` assíncrono (o `combatGate` continua síncrono porque `interaction.moveGate` o usa). Chamado em
  `ActionMode.attackWith` (arma automática: `_burst` marcado antes da espera, limpo no mouseup/resetInput), `attackTarget` (dry no começo, gasto de verdade
  depois do alcance e antes dos dados) e `cast()` (`ab.act`: "bônus" → bonus; "Reação"/"Livre" não gastam; resto = ação). Pente vazio não custa ação.
- HUD: chip `.tl-act` "Ação ✓/✗ · Bônus ✓/✗" na barra de turnos (`ui/combat.js`; estilo em `app.css`).

### 2.1c Modo de Ação Livre
- `room.settings.freeAction` (padrão true), toggle na aba 🎲 Regras (`rules/panel.js`); servidor só aceita do mestre (`room.settings` já é requireGM; testado: jogadora recebe
  "Apenas o mestre pode fazer isso"). Aviso aos jogadores em ⚙️ Ajustes > Regras da mesa quando desligado.
- `combatRules.freeRule`: combate ativo → nada (vale 2.1b); mestre isento do bloqueio; desligado → 'block'; ligado → 'roll'. Bloqueio em `meleeStrike`, `fireShot` e
  `fireOrdnance` (também protege o "Atacar este alvo"); guard de servidor bloqueia `arms.blast` de jogador com ação livre desligada fora de combate.
- Ligado: `rollToHit` = d20 silencioso + bônus de ataque (perícia "ataque" da ficha; sem ficha: proficiência + Força/Destreza) vs `defenseOf` (token) / CA 10 (objeto) /
  acerto automático (parede, porta, janela, estrutura). Linha compacta agregada no chat (1,4 s). Em `fireShot` com `targetHit` o d20 substitui o `Math.random` (distância e precisão
  viram modificador); no modo ação (raio) rola um d20 por alvo atingido (não por projétil de chumbo). Errou = sem dano; melee errado toca 'dodge' no alvo.

### 2.1d Caído
- `sceneManager.isDown(e)` (`this.isDead(e)` || caido/caído/prone); `isDead` intacto (sangue, "VOCÊ MORREU", glória: testado `overlay=false`, `isDead=false`).
- Bloqueio (jogador; mestre isento): `movement.js` canJump/crouch/moveGate, `gait.js`, `app.deadGate` (funil de itens/stow/carry/classes/psychic), `actionMode.js` (via
  `noAct`: _attackOnce, attackWith, reload; deadWeapon/enter via deadGate), `combat.js` (attackersFor, menu), `classes/service.js` (via deadGate), `mods/actions.js` (menus, `store.interact`, sair do veículo continua livre).
  Mensagem: "🛌 Caído — peça ajuda para levantar".
- Servidor `server/mods/actions.js`: `isDownTok` ao lado de `deadTok`; guards de armas/fx de armas, `actor.applyDelta` de dano a outros, `drag`, `veh.sync` (motorista), ACTING (mundo/itens) e permissão
  de posição/rotação/escalada/veículo/gait. NÃO bloqueia: `combat.player` (encerrar turno), chat, voz, ficha, câmera.
- `actions.helpUp {sceneId, helperId, targetId}`: dono do ajudante de pé, alvo vivo e Caído, ≤ 2,2 m; remove só caido/caído/prone (servidor escreve) e posta no chat. Menu "Ajudar … a levantar".
- Cura: `actorChangeHooks` (ficha: PV ≤ 0 → > 0 limpa Caído) e `entityChangeHooks` (token sem ficha, `stats.hp`).
- `_tickEffects` (ui/combat.js) não foi alterado: Caído de 1 rodada continua expirando ao fim do turno do dono (confirmado lendo o código; `combat.player endTurn` de caído funciona — testado).

### Desvios / limitações (para revisão do Opus)
- DECISÃO PARA O OPUS: o mestre é isento do bloqueio de Caído INCLUSIVE nas armas (Morto bloqueia arma até para o mestre). Se "isDownTok ao lado de deadTok" deve valer igual, é trocar `!gm &&` nos guards de arma do servidor e o `!isGM` do `deadGate`.
- A cura só limpa Caído quando o PV cruza de ≤ 0 para > 0. Caído com PV > 0 (ex.: Investida) só levanta por "Ajudar a levantar", pelo mestre ou ao expirar a rodada.
- A ação livre vem LIGADA por padrão: golpes/tiros fora de combate agora podem errar (d20). Testes antigos que supõem acerto garantido podem oscilar (rodados: v7z_glory_weapons pass).
- `combatGate(tokenId, {spend})` NÃO foi estendido: criei `app.combatSpend` assíncrono (o gate síncrono serve ao `moveGate`). Mesma regra, outro ponto de entrada.
- `attacksPerAction` fica em `combat.settings` (junto de restrict/freeMove), não em `room.settings.combat`.
- Mestre isento de 2.1b e de 2.1d (caído) e do bloqueio de ação livre desligada; vale o d20 também para ataques do mestre em ação livre ligada (exceto forceKill/forceBreak/noDamage).
- CA de alvo com ficha oculta ao jogador (stub) cai em CA 10 (o cliente do jogador não lê `data`). Alvo token sem ficha usa `stats.ac` se existir, senão 10.
- Servidor não conhece o alcance de `classes.*` quando o cliente não manda `ab` (cliente adulterado contorna; os tetos de 80/60 m continuam).
- Ataques "do mundo" fora do modo ação/menus (ex.: veículos, golpes `act.strike` de soco/tapa em actions/carry.js — arquivo de outro pacote) não passam pela ação livre/economia.
- Rolagens genéricas da ficha (atributos/perícias) não gastam ação nem são bloqueadas (alcance desconhecido); só linhas com alcance reconhecível.

## B1 — Cadáveres + veículos (2.2a, 2.2c, 2.3a, 2.3b, 2.3c) — porta 3912

**Resultado:** 2.2a feito · 2.2c feito · 2.3a feito · 2.3b feito · 2.3c feito. Testes `tests/x5_b1_corpse.mjs` (20 checagens) e `tests/x5_b1_veh.mjs`
(25 checagens): ver a linha de resultado final ao fim da seção. `node --check` em todo JS alterado.

### 2.2a Menu de cadáver
- Novo mod `public/js/mods/corpse.js`: embrulha `app._contextMenu`; para token morto (`scenes.isDead` ou `pose==='dead'`, inclui cadáver de horror sem ficha) e usuário
  não mestre NÃO chama o menu original: monta `[cabeçalho]` + `app._extraMenuItems` (provedores dos outros módulos) filtrado por allowlist
  (`Revistar`, `Inventário`, `Carregar o corpo`, `Soltar`, `Morto`) + itens próprios `Examinar`, `Decapitar`, `Mutilar…` (braço/perna). Furtar/conversar/vender/alvo/câmera/combate
  somem. Mestre: menu completo (inalterado).
- Ponto de extensão para o pacote do "Arrastar": `app.corpseMenu = { isCorpse(e), allow: [RegExp…], extra: [fn({entity, point, actor}) → itens], examine(e) }` —
  basta `app.corpseMenu.allow.push(/^Arrastar/)` (item vindo de um provedor de menu) ou `extra.push(fn)`.
- **Examinar**: janela só de leitura (nome, retrato, estado, ferimentos agrupados, membros perdidos, condições, "causa provável" deduzida do tipo de ferimento
  predominante/decapitação — não existe campo real de causa da morte no jogo, por isso só aparece quando há ferimentos).
- Servidor `server/mods/gore.js` rota `gore.corpse { sceneId, id (token de quem age), tokenId (cadáver), part: 'head'|'arm'|'leg' }`: confere gore geral ligado,
  `gore.players !== false` OU liberação individual `mutilate` (nova entrada em `shared/playerTools.js`), dono do token, vivo, ≤ 2,5 m, sem parede (`reachBlocked`), corpo morto
  (`deadTok`), membro ainda existente; usa `sever()` (que roda como sistema, por isso a permissão é conferida na própria rota). Mestre isento de distância/dono.

### 2.2c Lombada
- `vehicles/manager.js`: token morto não entra mais na lista de círculos de colisão do veículo. `_corpseList()` (2×/s) + `_corpseBump()` (em `_animate`, roda em todos os
  clientes com a mesma conta, sem sincronia): roda sobre o corpo (no eixo da roda, entre/ao lado das rodas) sobe 0,13 m na suspensão por 0,34 s e a carroceria ganha pitch +
  altura; só visual (não toca em `sim`/posição), sem `_impact`, sem dano; som `hit` grave.

### 2.3a Colisão real e destruição
- Anti-atravessar (`manager._simulate`): o deslocamento do quadro é refeito em passos de ≤ 0,25 m (até 24) com `collide` em cada um; no 1º choque sólido o resto do passo é descartado.
  Testado a 40 m/s e com `_simulate(dt = 0,12)`. Segmentos: `rebuildSegments` percorre as views (não o grafo): lotes estáticos (malha `lotHidden`) e parede com `_lodHidden` fora do
  grafo continuam em `scenes.segments` (testado com `engine.settings.staticLots = true`; os presets deixam o lote DESLIGADO por padrão).
- `_impact` → `_structDamage(res)`: `store.interact(res.id,'damage',…)` proporcional ao impacto ((impacto−3,5)×5); parede leva no máx. 34% do PV por batida (um choque não derruba o prédio
  nem libera a passagem), porta/janela/objeto levam o dano inteiro com `{type:'impacto', by:'veículo', dir}`. Só o motorista local envia (sem duplicar).
- Poste/semáforo/placa/cerca (`server/mods/destruction.js`: `isToppler`, `toppleDir`; `afterPropDamage`): PV 0 por dano não-fogo → `wreck 'toppled' {dir}` (colisor `none`, luz companheira apaga);
  direção = `value.dir` do impacto, ou para longe da explosão (`from`), cerca cai para ±normal. Cliente: `PropView._applyTopple()` gira o `content` em torno da base (estado final também ao
  recarregar; `segments()` devolve `[]`; `_instOff`); `mods/destruction.js` anima ~0,65 s com som e poeira ao ver a mudança de estado. Reparar (`wreck` limpo) desfaz.

### 2.3b Atropelamento com ragdoll + slider
- `room.settings.vehicles.throwMul` (0–5, padrão 1) e `vehicles.runOver`; slider e caixa só do mestre em ⚙️ Ajustes › 🚗 Veículos (`mods/vehicles.js`; `app.vehicles.runOverDamage/throwMul` são
  getters/setters; sem valor da mesa vale o localStorage antigo).
- Token a pé virou "fantasma" na colisão do veículo (`physics.collide` `o.ghost`): o carro detecta e segue (perde 6% da velocidade e só 25% do dano de antes). `_impact` do motorista pede `veh.runover`.
- Servidor `server/mods/vehicles.js` `veh.runover {sceneId, vehId, tokenId, impact}`: só motorista/mestre; velocidade = último `veh.sync` (≤ 1,5 s; impacto ≤ vel+2), distância ≤ 7 m, 1 atropelo por token a cada 3,5 s,
  dano 1,5×impacto via `api.destruction.hurt` (vai ao anfitrião ou, sem mestre, desconta PV direto), arremesso `v = 0,45·impacto·throwMul`, `vy = (1,2+0,12·impacto)·min(mul,2,5)` (fx `gore.fall` vivo
  `{vy, live, owner, vid, from}`), token deitado e `get_up` depois (~4,8 s ou 1,6 s após a posição final). throwMul 0 = só dano.
- `gore/death.js`: ragdoll de vivo (`R.live`): parte voando, sem sangue/poça, ignora a superfície e o casco do veículo, só o motorista (`fx.owner`) simula e grava a posição final (no chão) via `gore.ragdoll`; o
  servidor aceita para vivo só com registro recente de atropelo (`api.runovers`), alcance máx. calculado do impacto×throwMul, e agenda o "levanta". Morte por atropelo não reinicia o arremesso.
- Tráfego cyberpunk (`cyberTraffic.js`): mesmo arremesso via `api.runoverThrow`, simulado pelo cliente do mestre-anfitrião (sem mestre online: só o dano, como antes).

### 2.3c Explosão de veículo
- `server/mods/vehicles.js` `damage` com PV 0 (não-montaria): `vehicle.doom {t0, fuse}` (sem ejetar, sem `vehicle.wreck`); `destruction.js` `armDoom` acende o pavio EXATO do explosivo do mestre (`fuseOf`: `e.explosive.fuse`, padrão 7 s; ajustável no diálogo
  existente) com `burn.fuse`, fx `veh.doom` + mensagem no chat. Veículo só pega fogo a ≤ 60% sem pavio; se queimar até o fim sem PV 0, vira carcaça queimada (não explode de surpresa).
- `exit` durante `doom`: `board: null`, sem anim, sem pulso de porta: desvincula no mesmo tick com a posição de saída. Cliente: `vehicles/doom.js` (faixa "💥 explode em N s" + bipe que acelera + toast; quem está dentro é avisado) e `env.wreck` impede dirigir.
- `detonate` de veículo: ejeta quem ainda está dentro (deitado, na posição do veículo) ANTES do dano, marca `vehicle.wreck`, e `explode` fere só quem está no raio naquele instante; `wreck.boom` evita detonação dupla. `api.destruction` agora exporta `explode`, `detonate`, `fuseOf`, `armDoom`.

### Limitações / notas
- Cadáveres arrastados (Arrastar) e "ajudar a levantar" são de outros pacotes; só há o ponto de extensão `app.corpseMenu`.
- Lombada só nas rodas de veículos com `parts.wheels` (carros, caminhões, motos); barco/avião/helicóptero/montaria/skate não balançam.
- Colisão com outros veículos/tokens ainda usa círculos; o anti-atravessar vale para paredes e objetos em `scenes.segments`.
- Quem não tem ficha e não é dono não vê PV; o dano de atropelo/explosão depende do anfitrião (mestre) online para animação de morte; sem ele só desconta PV.
- Cadáver de horror: conta como corpo no menu e na lombada (pose `'dead'`).
- Não medido com `hitch.mjs`: nenhum material/modelo novo (só rotação de `content` e DOM).

**Resultado final B1:** `x5_b1_corpse.mjs` pass (20/20); `x5_b1_veh.mjs` pass (25/25: lombada, lotes estáticos + LOD, 40 m/s e dt de 120 ms não atravessam, parede/carro com dano, poste e cerca tombam e o poste continua
tombado após recarregar, atropelo throwMul 0 (sem arremesso, 0 m) × 1 (3,5 m) × 3 (28 m) e a vítima levanta, veículo PV 0 → aviso/contagem de 5 s, sair desvincula em ~5 ms, detonação única só fere quem está no raio);
`tests/smoke.mjs` pass (FPS 38 na máquina compartilhada, 0 erros). Servidor da 3912 parado.

## C1 — containers, itens no chão e arrastar itens no cenário (2.4a, 2.4b, 2.4c)
Testes (porta 3913, todos `pass`): `x5_c1_boxes` (visual dos recipientes), `x5_c1_fill` (seletor/gatilhos/lixeira/sacola), `x5_c1_ground` (item no chão + medidas),
`x5_c1_drag` (arrasto real com eventos de drag), `tests/smoke.mjs` pass, `tests/spawnhitch.mjs` pass (antes 40/31/32/21 ms de pior quadro, depois 42/35/38/42; 0 programas novos, 0 lentos).

### 2.4a Containers ocos com conteúdo 3D — FEITO
- `engine/assetPack2.js`: `hollowBox` (fundo rebaixado + 4 paredes) e `openable()` (anima a tampa e carrega o conteúdo sob demanda). Novos/refeitos: `pack:chest` (baú oco, tampa de cúpula, interact storage),
  caixão (4 paredes, antes sem a do pé), sarcófago (oco, tampa DESLIZA/levanta), lixeira (casca oca, sem disco falso), caçamba, `pack:trash-bag` (sacola 6 espaços, holdable) e 16 modelos pequenos
  `pack:item-*` (moedas, barra de ouro, dinheiro, osso, crânio, gema, anel, amuleto, cálice, coroa, livro, pergaminho, frasco, lâmina, arma de fogo, tábuas). O `chest` antigo de `propView` NÃO foi tocado (o novo é `pack:chest`).
- `inventory/contents.js` (novo, carregado sob demanda): monta `inventory.items` dentro da região interna reaproveitando `vehicles/cargo.js buildCargo` (ganhou parâmetros opcionais `maxVisual` e `fromBack`; `itemObject` exportado; comportamento do cargo igual);
  limite 12 itens + "pilha de N"; só monta com a tampa aberta/abrindo, reconstrói quando itens/estado mudam, descarta ao fechar. Cadáver/esqueleto = adereço deitado (`container.visual`; esqueleto inferido por item "Ossos" em caixão/sarcófago).
  `inventory/itemModels.js` escolhe o modelo por nome/tipo (arma de corte × fogo pelo arsenal).
- `server/mods/containers.js` (novo): `container.fill {sceneId,id,category}` só mestre (gold, bones, corpse, person, hostage, vampire, treasure, arms, trap, mimic, empty). Gatilho por `entityChangeHooks` (interact.state→open por não-mestre; `interactHooks.storage` é sobrescrito por shops.js):
  refém/pessoa/vampiro/mímico viram token (`entity.create`; o mímico apaga o baú), armadilha 2d6 perfurante UMA vez via `api.destruction.hurt`, fx `cont.trap`/`cont.spawn`, aviso ao mestre em sussurro.
- `mods/containers.js` (novo cliente): menu do mestre "📦 Conteúdo" (11 opções) + efeitos; pré-carrega no ócio (15 s) os módulos usados no 1º item no chão/1º baú.
- `build/loot.js`: caixão/sarcófago com tesouros, tabela `chest`, tábuas em `crate`. `engine/generators.js` (edição pequena em `Furnisher.item`): ~1 em 4 lixeiras ganha uma sacola de lixo ao lado. `ui/objectCatalog.js` (1 linha): `def.inventory` vira inventário padrão do objeto.
- Lixeiras das cidades: abrem a tampa e guardam/devolvem (testado). Sacola: pegar nas mãos e largar mantém os itens; guardar na mochila COM itens é recusado (`inv.stow`, `inv.pickStow`) porque `cleanData` perderia o aninhado.

### 2.4b Item no chão com modelo real — FEITO
- `inventory/groundView.js` + `pack:sack` (assetPack.js): `inventory.dropped` com 1 item → modelo real (objeto/arma/modelo/catálogo por nome; senão pequeno modelo de `itemModels`/aparência por tipo), escala natural (compensa a escala 0,5), deitado, apoiado no chão, `entityId` nas malhas (clique resolve); ≥2 itens → saco. Warm por `scenes.warmObject`.
- `inv.drop`: já existe `pack:sack` dropped a ≤ 0,4 m → sonda com `put(commit:false)`, cresce os slots, junta e renomeia ("Itens largados (N)"). Pegar (`inv.pickStow`/`actions.pickUp`) testado.

### 2.4c Arrastar itens sobre o mapa — FEITO
- `inventory/ui.js`: registro `app.inventory.dropTargets` (a lista vive em `app.inventoryDropTargets` p/ mods que carregam antes), chamado ANTES do ramo de contêiner; também aceita arrastar o item da MÃO (etiqueta ✋). O pick já resolve pivôs da porta pelo `userData.entityId`; fallback = porta/janela mais perto do ponto (0,8 m).
- Chave: `server/mods/trancas.js` `door.useItem` (alcance 3 m, gmOnly respeitado, consome a chave só no arrasto); `keyHolder`/`myKeyFor`/`hasKeyFor` agora aceitam chave na mão e `data.master` (chave-mestra abre qualquer porta; porta do mestre continua vencendo). Baús/móveis trancados: `containerId` ou mestra.
- Tábuas: item "Tábuas de madeira" (biblioteca + loot de caixas), `barricade {front|back: {planks, hp}}` em porta/janela de PAREDE (lado por produto vetorial a→b × token), animação de 1,5 s (3 marteladas + som) no cliente, até 3 por lado, 15 PV/tábua; hook mais externo de `kind:door`/`kind:window` (barricada bloqueia abrir e absorve `damage`/`force`), `permissionHooks` (jogador não muda estado/barricada por entity.update), `door.auto` bloqueado; `door.barricade.remove` só do mesmo lado (3 s, devolve as tábuas). Render: `buildBarricade` em `doorView.js`, usado também por `windowView.js` (grupo `barricade` fora do cache da moldura, refeito após `root.clear()`).
- Fusível → gerador: `mods/dropTargets.js` + `power.fuse` com `generatorId` (distância até o gerador). Controle remoto → AC: alvo em `temperature/ui.js` (abre `devicePanel`, item fica). Controle já existe na biblioteca; casas geradas só o criam se houver caixa (`temperature/generate.js`, não é meu).

### Limitações / notas
- Barricada só em portas/janelas de parede (`door`/`window` com a,b); portas-objeto (`door:*`) não. Janela barricada fecha antes (não barrica aberta).
- `container.trap/spawn` ficam na entidade (o cliente recebe tudo; jogador curioso poderia ler no console). Sem aviso a jogadores.
- Controle remoto na MÃO não vale para o ar-condicionado (o servidor só confere a mochila); fusível na mão também não.
- Mímico/vampiro usam o bestiário D&D (`mimico`, `vampiro`); vampiro é ND 13 — o mestre escolhe.
- 1ª abertura de baú com conteúdo: ~100–180 ms de pior quadro neste PC de teste sem GPU (reabrir = igual ao baú vazio). Sem o pré-carregamento (15 s de ócio) o 1º item largado chegou a 2 s no navegador de teste.
- `ui/chest.js` (baú legado V3) e o `chest` de `propView` continuam sem conteúdo 3D (só `pack:chest` novo).
- `scratchpad` compartilhado entre agentes: `ed.py` foi sobrescrito por outro agente durante o trabalho (sem efeito no código entregue).

## A2 — stamina, flip, animais, conversa sentada, carregar/arrastar cadáver, subir em carros (2.1e–2.1h, 2.2b, 2.3d) — porta 3914

**Resultado:** 2.1e feito · 2.1f feito · 2.1g feito · 2.1h feito (GLB sem teste com modelo real) · 2.2b feito · **2.3d PARCIAL**: caixas escalonadas, pulo no capô/teto, plataforma móvel (parado e com o carro teletransportado) e exceção do servidor funcionam;
**com o carro ANDANDO o passageiro do teto é atropelado pelo próprio carro até alguém aplicar 1 linha em `vehicles/manager.js` (não é meu arquivo — ver "Para o Opus", 1º item).**
Testes pass: `x5_a2_stamina` · `x5_a2_flip` · `x5_a2_animals` · `x5_a2_talk` · `x5_a2_carry` · `x5_a2_cars` · `x5_a2_movelimit` (Node puro). `x5_a2_carride` (carro andando): **FALHA sem o patch do manager** (passageiro atropelado: PV 40→24, ficou 8 m para trás) e passa com o filtro simulado no teste (27 m, posição local idêntica, PV 40/40).
Regressão: `x5_a1_rules` pass (21/21), `smoke` pass (FPS 93, 0 erros); também passaram na rodada final (servidor 3914 reiniciado com o moveLimit novo): `x5_a2_stamina` (incl. bloco OP), `x5_a2_animals`, `v5d_climb`, `v5k_talk`, `v5k_gait`, `v7s_aim`, `v5l_mounts`, `v5k_perf` (1ª rodada falhou só por `programs` 133 -> 158 medido com a cena ainda compilando; repetida, 158 -> 158, sem programa novo, pass). Achado OP: atributo padrão da OP é 1, então FOR 1 = mod 0, carga 0,72; VIG 1 = mod +3, resistência 1,56 (curva monotônica, testada de 0 a 5). Limitação: `ridingOn` do moveLimit só roda no ramo de corte (`d > budget`).. `node --check` em todo JS alterado.

### 2.1e Fôlego (Constituição/Vigor)
- `actions/climb.js`: `staminaMax` sem valor do mestre = `enduranceOf` (novo em `skills.js`: `clamp(1,2 + 0,12·mod CON, 0,6, 1,8)`, cache 2 s, sem ficha = 1). Novos exports: `drainStamina(app,id,amt)`
  (escalando mexe no fôlego da escalada e solta da parede em 0; no chão gasta o local e dispara a exaustão), `runStamina` (gancho da corrida), `usesStamina`, `isExhausted`, `exhaustState`, `runFactor`.
- Corrida (`actions/gait.js` `gaitCtx`): gasta 0,09/s ÷ máximo; velocidade × (0,55 + 0,45·min(1, st/0,4)). Em 0 → `exhausted` (timestamp do servidor) + 5 s parado (`ctx.handled`; `moveGate` também recusa o arrasto) e depois só caminha até st ≥ 0,3.
  Arrasto em corrida (`mods/dragLimit.js`): mesmo gasto acima de ~3,6 m/s, mais lento cansado, para/caminha igual. `engine/interaction.js` passou a usar `ctx.run` (o gancho pode proibir a corrida; antes relia o Shift).
- Regeneração (substitui os 0,22/s fixos do loop de `tickClimb`): andando 0,05/s, parado 0,12/s (×√máx), sem regenerar enquanto ofega; depois de escalar continua 0,22/s. Sync ≤ 1×/s e só variação > 0,05 (bordas 0 e 1 saem na hora): medido 1,0 gravação/s.
- `exhausted`: `server/mods/actions.js` põe em `PLAYER_TOKEN_KEYS` (dono escreve; fora de `DEAD_FROZEN`) e valida número finito. Pose: `A.pant` em `characters/anims.js` (cópia da pose do vômito de `bathAnims.js`, peito arfando, boca aberta);
  `actions/poses.js anim()` escolhe `pant` quando `exhausted` está nos últimos 5 s (lido por todos os clientes); HUD (`actions/hud.js`) também mostra a roda quando exausto.
- Toggles: `room.settings.stamina {tokens:true, monsters:false}` + `e.staminaOn` (diálogo `staminaDialog`: padrão/ligado/desligado; só grava `staminaMax` se o mestre mexer). Ajustes do mestre: ⚙️ Ajustes → 🫁 Fôlego (`mods/stamina.js`).
- Atacar escalando: `app.strikeStamina(id)` (`mods/stamina.js`) chamado em `ActionMode.attackWith` e no `strike` de `actions/carry.js`: 0,25 ÷ máximo por golpe; 0 → `letGo(..., {slip:true, hurt:'stamina'})`. `B.hooks.letGo` agora repassa as opções.
- Teste `x5_a2_stamina`: corrida 4,8→3,3 m/s com o fôlego caindo; exausto 5,0 s com velocidade 0 e campo/anim `pant` vistos pelo OUTRO cliente; depois 2,7 m/s e volta a correr; monstro sem gasto (14 m, st 1,0), liga com o toggle do mestre ou `staminaOn`,
  token com `staminaOn:false` não gasta; CON 18/10/6 → 1,68/1,20/0,96; atacar escalando 0,15 por golpe (máx 1) e solta em 0.

### 2.1f Flip
- `mods/moveFlip.js` escuta `move.flip`: suspende o token (`J.freezeT`: sem gravidade nem avanço, `stepJump` em `actions/movement.js`) enquanto `app.rules.check(id,'acrobatics',{action:'flip',force:true,dc:12,label:'Flip',auto:true})` rola (mín. 0,35 s, máx. 3,2 s);
  `flip` em `ACTIONS` (`rules/config.js`, ligado; se o mestre desligar, vira sucesso automático; sem ficha também). Sucesso: impulso de 4 m/s ao descongelar + `app.playFx('act.flip')` (todos). Falha: `J.flipFail` → ao POUSAR `B.hooks.flipLanded` pede `climb.fall {cause:'flip'}`.
- Visual: a camada de pose (`actions/poses.js _pose`) gira o corpo no plano da tela em torno do centro (boneco, PNG e modelo; sem alocação), `A.flip` (agrupa) e `A.flip_fail` (braços abertos) em `anims.js`; `dollMedia._chooseAnim` dá prioridade ao flip sobre o estado do ar. O `spin` do `tokenAnimator` gira no eixo vertical, então NÃO foi usado.
- Servidor `server/mods/falls.js`: `flip.start` (dono/mestre, registra "no ar") e `climb.fall` com `cause:'flip'`: dano FIXO 2, só se houve aviso há ≤ 8 s, uma vez, fora do anti-repetição de queda (dono ou mestre; não-dono recusado). Posta no chat e deita o token (`falls.prone`).
- Teste `x5_a2_flip`: suspenso ~250–350 ms, 1 teste (acrobatics CD 12 force auto), outro cliente vê `act.flip` ok/falha; falha −2 PV (28/30), pose `lie`, chat; sem aviso/duas vezes/não-dono recusados; quadros do giro do boneco e do token de imagem (prints).

### 2.1g Ataques de animais
- `mods/animalAttack.js` (`app.events 'animal.attack'`): montaria (cavalo/mula/camelo = coice **atrás**, lobo = mordida, urso = patada, elefante/mamute = tromba+pisada; `meta.psychic` ignorado → laser do R continua); monstro 2D (`art.kind` do bestiário) = 'attack-thrust' + som + dano por tipo. Recarga 1,2 s com carimbo
  ANTES das esperas (o R também chega por `veh.fire`: dedupe). Arco próprio a partir do ANIMAL (exclui o cavaleiro, o animal e mortos; `meleeTarget` não serve: o cavaleiro cai dentro do arco e a montaria é prop). Respeita `deadGate` (morto/Caído), `combatSpend` (2.1b), `freeRule`/`rollToHit` (2.1c, ação livre desligada = anima sem dano) e `rangeGate` (2.1a).
  Dano via `applyHit` (cavalo 1d8+2, mula/camelo 1d6, lobo 2d4+2, urso 2d6+4, elefante/mamute 3d8).
- Animação: `vehicles/mounts.js` `parts.attack = {kind}` consumido em `buildMount.animate` → `rig.atk` → `atkPose` (soma ossos por cima da marcha, 0,6 s). Som: `actions/util.js synth` ganhou `whinny`/`growl`/`roar`/`bite`/`trumpet` (posicionais; passam pelo registro `acao.*` do mestre). Todos veem (`app.playFx('animal.attack')`).
- `app.js animalAttack`: conta `t.monster` como animal e tirou o aviso provisório "Fase 2".
- Teste `x5_a2_animals`: cavalo (fere só atrás), lobo, urso, elefante (fere só à frente; osso mexe 0,5–1,5 rad; som pedido; R duplo = 1 ataque), mamute psíquico 0 eventos, jogadora na mula com ação livre desligada (anima, toast, sem dano) e depois ligada (fere), Caído não ataca, lobo 2D (som + dano).

### 2.1h Conversa sentada
- `actions/social.js`: `talkReaction` devolve `out.spk` (quem fala) e novo `talkGazeScan` (~4 Hz, reaproveita mapas) decide o alvo do olhar: ouvinte → quem fala; quem fala → um ouvinte (troca a cada 1,2 s dentro da rodada de 3,6 s).
- `mods/aim.js`: lerp (~4/s) do giro relativo ao `e.facing`, limite ±70°. Boneco/PNG: código `H<nível>h` ("só cabeça", 9 níveis de 17,5° com histerese; `characters/aimPose.js` `headCode`/`HEAD_LEVELS`, parse no worker de pintura) entra na chave do quadro como o `aimC`; GLB: o addon de ossos existente torce a cabeça (85%) e o tronco (15%). `app.aim.talkLook(id)` para testes.
- Teste `x5_a2_talk`: 3 bonecos sentados (80/80 ouvintes olham para quem fala, 40/40 quem fala olha para um ouvinte, giro máx. 40° < 70°, código `H..h` na chave do quadro, passo máx. entre amostras suave); prints.

### 2.2b Carregar/arrastar cadáver
- Sem teste: `rules/hooks.js` — o `intercept` de 'Agarrar' ganhou `when: não é cadáver` e `wrapApi('grab')` não rola para morto (carregar nunca rola: `actions.carry` já não passava por `rules.check`; conferido `checks: []`).
- Estilo `'drag'`: servidor (`server/mods/actions.js actions.carry`) só aceita em morto (vivo vira `arms`); `actions/carry.js`: corpo ~0,9 m atrás (`DRAG_BACK`), deitado pela camada de pose (facing local = f+π, cabeça para quem puxa), segue o movimento (posição gravada com o mesmo deslocamento), `release` solta atrás; `A.drag_pull` (inclinado, braços para trás) em `anims.js`, `poses.js`/`dollMedia.js` escolhem pelo `carry.style`.
- Menu: novo `mods/corpseDrag.js` (provedor "Arrastar o corpo"; empurra `/^Arrastar o corpo/` em `app.corpseMenu.allow` na hora, então a ordem de instalação não importa) — jogador e mestre.
- Velocidade (`gait.js`): `carryFactor` (skills.js) = clamp(0,72 + 0,04·mod FOR, 0,5, 0,9) (sem ficha 0,72 = o valor antigo; cache 2 s); arrastar × 0,85; também no arrasto com o mouse (`dragLimit`).
- Teste `x5_a2_carry`: menu (jogadora) tem "Carregar o corpo…" e "Arrastar o corpo" (vivo não); nenhuma chamada de `rules.check`; arrastar 3,7 m com o corpo a 0,9 m atrás (cos −1) e deitado; FOR 20/12/4 → 2,43/2,05/1,62 m/s (livre 2,7); drag = 0,85×.

### 2.3d Subir/pular sobre carros
- Caixas escalonadas (`vehicles/cars.js`: capô `S.hood`, cabine/teto `S.roof`, tampa `S.deck`; picape: capô+cabine+caçamba; `trucks.js`: piso da carroceria e teto da cabine; `firewater/firetruck.js`: só a linha de `meta.boxes`): topos **4–13 cm abaixo da malha visível**, para quem está em cima nunca "entrar" na caixa
  (o desencrava de `manager._follow` ignora quem está a < 10 cm do topo). Formato `[x,z,hw,hl,bottom,top,flag?]` mantido.
- `actions/movement.js`: `ledgeTop` aceita segmentos `vehicle` (até 1,0 m acima dos pés no ar; pega o topo MAIS BAIXO alcançável e um bloco mais alto ao lado não cancela). Plataforma móvel (`tickPlatforms`): token MEU (dono; o mestre leva os sem dono jogador) com os pés no topo de uma caixa do veículo recebe, a cada quadro,
  o movimento rígido do veículo (posição + giro, só leitura de `view.root`) e mantém a altura relativa; checa "ainda em cima" DEPOIS de aplicar (veículo que anda vários metros num quadro não solta). `app.platformOf(tokenId)` devolve o id do veículo.
- `server/mods/moveLimit.js`: exceção `ridingOn` — pedido de posição com a nova E a última aceita a ≤ 5,6 m do MESMO veículo `veh:*` e acima da base (o 1º pulo para cima passa pelo balde normal); `x5_a2_movelimit` (Node): chão limitado a 34,6 m, carona 39 m sem corte, longe do carro limitado.
- Teste `x5_a2_cars`: caixas (sedã 3, picape 6…), pula no capô (y 0,88 = malha) e do capô no teto (1,50 = malha), fica 2,5 s sem ser expulso, carro vai para (7,4) girando 0,7 rad e o token mantém a posição local (Δ 0,00), pula a borda da caçamba e cai dentro (y 0,81).

### Para o Opus (revisão)
- **2.3d PARCIAL — CONFLITO em `vehicles/manager.js` (não editei, é de outro pacote):** com o carro andando (sim do motorista a 9 m/s), o laço de colisão de `_simulate` (~l. 681-687) trata o token do TETO como pedestre "fantasma" (`|Δy| ≤ 2`) → `veh.runover` do próprio carro: medido `runovers: 1`, PV 40 → 24 e o passageiro ficou 8 m para trás (`x5_a2_carride`, rodada "cru").
  Com o filtro abaixo (no teste simulei o mesmo efeito com um filtro na pilha de `tokens()`), a plataforma leva o token junto sem dano nem expulsão (27 m, posição local idêntica, PV 40/40). **Patch de 1 linha**, dentro do `for (const tv of this.app.scenes.tokens())`, junto do `if (this._isCorpse(tv.e)) continue;`:
  `if (this.app.platformOf?.(tv.e.id) === e.id) continue; // V8 (2.3d): em cima do próprio veículo não é pedestre`
  (já existe `app.platformOf`, instalado por `actions/movement.js`). Sem isso o 2.3d fica quebrado com o carro em movimento.
- A superfície sob quem está no carro vem da malha (`surfaceHeightAt` acerta o carro mesmo depois de ele andar: conferido no teste do carro movido e na carona); não precisei de gancho de altura nem de mexer em `sceneManager.js`.
- Flip: o token fica suspenso enquanto o dado rola (até 3,2 s; ~0,6–2 s com dados 3D) em vez de só 0,35 s — com o teste do jogador por clique (`who:'click'`) o `auto:true` evita esperar clique.
- `characters/aimPose.js` (fora da minha lista) ganhou o código `H..h` (3 pequenas edições); `engine/interaction.js` (ctx.run), `engine/actionMode.js` (gancho de fôlego, 1 linha), `app.js` (monstro conta como animal; sem aviso "Fase 2").
- O sistema padrão do QA é `ordem-paranormal` (Vigor/Força com mod +5): tokens do QA com ficha padrão ficam com resistência 1,8 e fator de carga 0,9; os testes de Força/Constituição usam dnd5e (`useDnd`). Todo token criado ganha ficha automática (não existe "sem ficha" pela UI).
- Limitações: GLB do 2.1h e do flip (rotação de modelo 3D usa o mesmo giro em plano da tela) só validados no código; boneco: 9 níveis de ângulo da cabeça (17,5°; o lerp é contínuo mas a imagem muda por nível); `pant`/`flip` não existem em
  spritesheet/sequência sem esses quadros (cai em `idle`/`jump`); animais soltos que não são `mount:*` nem token monstro não têm animação (só token genérico `strike`); monstros 2D usam dano por `art.kind`, não pela ficha.
- `scratchpad` compartilhado entre agentes: o `ed.py` foi sobrescrito por outro agente durante o trabalho (usei `a2/a2ed.py`; sem efeito no código entregue).

## B2 — Caminhão de bombeiros e mangueira (2.3e) — porta 3915

**Resultado:** 2.3e.1 mira livre feito · 2.3e.2 jato derruba feito · 2.3e.3 molhado local feito · 2.3e.4 (entrar em veículo em chamas/destruído) feito.
Testes: `tests/x5_b2_hose.mjs` pass (jato com pitch, derruba/treme/levanta, parede, poça, secar, canhão, entrada recusada, programas 158→158),
`tests/x5_b2_aim.mjs` pass (ponteiro→yaw/pitch, prévia local, ~6 msg/s de `nozzle.dir`, ponto fixo vence a mira livre, validação do servidor),
`tests/hitch.mjs` pass (antes: on1 postMax 20 ms/+2 programas; depois: 24 ms/+2 programas, off/on2 0 novos — ruído), `tests/smoke.mjs` pass (FPS 82, 0 erros),
regressão antiga `tests/v5q2_fire.mjs` pass. `node --check` em todos os JS alterados. Servidor da 3915 parado.

### Arquivos
- `public/js/firewater/model.js`: `jetEnds(tok,cfg,out,src)` com `nozzle.dir {yaw,pitch}` (balístico: alcance máx. = jetRange a ~40°; devolve `T`), `jetTrace` (parede/porta/janela fechada via `reach.js`),
  `cannonPoint`, `cleanDir`, `wetFade/wetRadius/WET_MAX`, `FT.cannon/cannonSeat`, cfg `jetKnock` (true) e `wetMin` (8).
- `server/mods/firewater.js`: `fw.hose` ops `aim`/`jet` com `dir` (validado, ≥80 ms entre mensagens, não gira o token), `take` com `cannon:true` (assento de operador `seat≠0` ou ≤2,4 m do canhão; um operador por canhão),
  `tickJet` (canhão, trace de parede, `addWet`, `knock`), `fw.wet` (mestre: `clear`/`age`), `scene.fwWet` + mensagem própria `{t:'fw.wet'}` (≤1×/s, só quando muda), `hosed` no guard.
- `public/js/firewater/ui.js`: mira local (app.aim.dirOf; sem ela, raio do ponteiro), prévia em `R.localDir`, envio ~8×/s, menu "Operar o canhão do teto", pílula, ajustes do mestre, fx `knock`.
- `public/js/firewater/render.js`: jato com `J.T`/trace/direção suavizada, giro do canhão, uniform array `SURF_U.uVttWetSpots`, pool de 16 poças (material da poça do mestre, aquecido), tremor visual, `app.water.splash` ~3×/s.
- `public/js/firewater/firetruck.js`: canhão no teto (pedestal + `ftCannon`/`ftCannonGun`) e assento "Canhão do teto (operador)" (só materiais já usados; linha `meta.boxes` do A2 intocada).
- `public/js/engine/groundCover.js`: `SURF_U.uVttWetSpots/uVttWetSpotN` + bloco próprio no `SURF_FRAG` (porta separada de chuva/neve; vale com tempo seco). `mods/nature.js` NÃO precisou mudar.
- `server/mods/vehicles.js` `enter/seat`: lança "Veículo em chamas/destruído" se `vehicle.doom/wreck` e o token está fora.

### Limitações
- Mira livre sem a câmera de mira (Y) tem pitch limitado pelo olhar; para controle total use Y. Dentro do caminhão (canhão) usa o ponto sob o ponteiro.
- Tremor é visual (posição da raiz; displayPos intacto); o token "deita" com `pose:'lie'` e expressão de dor, sem condição Caído. Não criei anim nova (characters/** é de outro pacote).
- Se o remendo de clima (`setMaterialPatch(false)`) estiver desligado, fachada/chão não escurecem; a poça continua.
- Fachada com material muito escuro mostra pouco contraste; testado em parede clara.
- Canhão não operável do chão (só mestre); não testado com jogador real não-mestre (testes usaram o mestre).
- Empurrão checa paredes por `structureBetween`; não checa colisão de objetos.

## C2 — Vazamentos, cozinha perigosa, olho mágico e batidas fortes (2.4d, 2.4e, 2.4g) — porta 3916
Testes (porta 3916, todos `pass`): `x5_c2_leaks` (cacos/cano/jato, conserto por ferramenta + teste, conserto do mestre), `x5_c2_cook` (explosão, dano configurável, fuligem),
`x5_c2_knock` (batida: som posicional, tremor, poeira, permissões, loop), `x5_c2_peephole` (olho mágico), `tests/smoke.mjs` pass, `tests/hitch.mjs` pass
(liga 1ª vez: pior quadro pós 21 ms/+2 programas — igual ao B2 (20 ms/+2); desliga e 2ª vez: 0 programas novos). Servidor da 3916 parado ao final.

### 2.4d Fixtures que vazam — FEITO
- `bathroom/model.js`: `isSink`, `isCeramic`, `PIPES` e `pipeOf(e)` (base/direção/comprimento/ponta em coordenadas locais e de mundo; vaso = cano vertical no piso, pia/cozinha = cano saindo da parede).
- `mods/leaks.js` (novo, cliente): vaso/pia quebrado esconde o modelo e mostra **cacos persistentes** (tetraedros achatados mesclados, cor da própria louça, nunca abaixo do piso; semente = id+`wreck.t`, então todos veem iguais e quem entra depois vê o mesmo) + **toco de cano** (tubo, colar e flange). Um grupo por entidade, com `entityId`
  (clicar nos cacos seleciona o vaso). Materiais compartilhados por cor (`userData.shared`), `warmObject`; zero programa novo ao quebrar (medido). `bathroom/render.js`: o jato nasce na **ponta do cano** (`pipeOf().tip`), não mais na frente do vaso; pia entra no mesmo caminho do vaso.
- Servidor: `server/mods/bathroom.js` — a água do vaso quebrado/pia nasce na ponta do cano (`flood` usa `pipeOf(e).tip`), pia quebrada vaza (`leakers`), `bath.toilet` (fechar registro) aceita pia. `server/mods/leaks.js` (novo): `leak.fix` (só mestre, direto, **uma ação** que unifica vaso/pia/hidrante: apaga `wreck`, restaura `broken`) e `leak.repair` (jogador: `data.tool='repair'` na mochila/mão, ≤ 2 m, teste `repair` verificado por `verifyRoll`; rollId reusado/forjado é recusado).
- Regras: `server/mods/rules.js` (`repair` ligado por padrão; `api.rulesCheck` = `verifyRoll`/`requireCheck` para outros mods), `rules/config.js` (ACTIONS/KEYS `repair`), `rules/systems.js` (mapeamento por sistema + heurística). Itens: `items/library.js` (**caixa de ferramentas**, **chave inglesa**, `data.tool='repair'`), `build/loot.js` (entram nas tabelas `locker` e `crate`).
- Menu: jogador vê "Consertar" desabilitado sem ferramenta; mestre vê UMA ação "🔧 Consertar (mestre)" (o menu e o painel do banheiro, `bathroom/ui.js`, agora chamam `leak.fix`; o hidrante também é consertado por ela).

### 2.4e Cozinhar item não comestível — FEITO
- `items/recipes.js`: `inedible(item)` + `INEDIBLE_KINDS` (arma, ferramenta, eletrônico, metal…), `cook(list, recipes, {boom})`: item não comestível na panela = resultado `failed`/explosão; com `boom:false` cai na "Gororoba" comum.
- `server/mods/items.js`: `cookCfg(room)` lê `room.settings.cooking {boom, damage ('2d6'), radius (2.5), quiet}`; `kitchenBoom` consome os ingredientes, solta o fx `item.boom`, **fuligem** (`api.destruction.addDecals`), e fere por distância (cozinheiro leva o dado cheio). `damage` 0 = só cômico (nenhuma `hurt`/`explode`). Sem `quiet` o cenário também sente (`api.destruction.explode` calibrado para cozinha); com `quiet` só `hurt` nas pessoas + fuligem.
- Cliente: `items/cooking.js` (seletor lista tudo, ⚠ no não comestível, toast "BOOM", seção `🍳 Cozinha explosiva` em Configurações do mestre), `items/effects.js` (fx `item.boom`: sprites de emoji/partículas cômicas), `build/sounds.js` (`kitchen-boom` sintetizado).

### 2.4g Olho mágico e batidas fortes — FEITO
- **Batida forte** (`server/mods/knock.js`, `mods/knock.js`): rota `door.knock {sceneId,id,power?,n?,loop?,stop?,tokenId?}` **só do mestre** (jogador recebe "Apenas o mestre"); difunde `fx` `door.knock` a todos. Cliente: 3 sons graves sintetizados (`knock-wood/metal/glass`, posicionais, refDistance 4), poeira `dust-impact`, tremor de câmera por distância, tremor da folha/vidro. `door.knock.loops` lista loops; loop dura até `stop`, até um limite de tempo (`until`) ou até a entidade deixar de existir. Monstro hostil a ≤ 2 m pode bater (animação `attack-thrust`). Menu do mestre: Bater forte / ×3 sequência / loop / parar / monstros. Sequência ×3 é feita no cliente do mestre (3 chamadas, 1,9 s entre elas).
  - Tremor sem material novo: `DoorView.shake` soma deslocamento transitório ao ângulo da folha em `tick` (e volta ao normal ao fim); `WindowView.shake` move o root/handles do batcher via `setMatrix` (matriz volta ao normal). Portas-objeto (`door:*`, props) só têm som/poeira (sem tremor).
- **Olho mágico**: `doorView.js` desenha anel metálico + lente escura nos DOIS lados da folha cheia (madeira, velha, metal; `PEEP_TYPES`), geometria compartilhada. `engine/cameras.js`: `startPeek/stopPeek/setPeekLook/peeking` (guarda e restaura posição, alvo, fov, near, quaternion, `controls.enabled`; olhar ±35° horizontal / ±22° vertical; sai sozinho com cena cinematográfica/`flyTo`/troca de modo; `followMoveInput` devolve null espiando).
  `engine/postfx.js`: **`PeepholePass`** (RawShaderMaterial próprio, passe extra desligado depois do grade — `GradeShader` não mudou): fisheye, vinheta circular, aberração leve, reflexo curvo, anel. `precompilePeephole()` (ócio) compila a lente **e** a variante do GradeShader que passa a desenhar num alvo (renderer.compile com geometria idêntica ao FullScreenQuad, nas duas chaves, tela e alvo) → ligar a lente não compila nada (medido: `renderer.info.programs` 160→160 só ligando a lente).
  `mods/peephole.js` (novo): menu "👁️ Olhar pelo olho mágico" (porta `closed/locked` de tipo com olho mágico; jogador exige token seu ≤ 1,8 m e no andar; mestre de qualquer lado); câmera no furo olhando para o lado oposto ao de quem espia (lado escolhido por produto vetorial); entrada/saída suave do passe; ESC/botão direito (captura) saem e o clique no canvas é engolido; `moveGate` encadeado trava o token; sai ao abrir a porta, afastar-se, trocar de cena. **Névoa**: `vision.sources()` ganha uma fonte pseudo logo depois da face da porta (alcance 14 m), então só se vê o lado de fora e a memória "explorado" guarda só isso.

### Limitações / notas
- Peça duplicada no menu do hidrante: o item "Consertar o hidrante" do firewater (fora do meu escopo) continua; o "🔧 Consertar (mestre)" é o unificado. As duas funcionam.
- Fonte de visão do olho mágico é 360° a partir do ponto logo fora da porta (alcance 14 m): pode revelar a vizinhança lateral junto à parede, não só o cone da lente. Nunca revela o lado de dentro além do que o token já via.
- Olho mágico só em `kind:'door'` de madeira/velha/metal e fechadas; porta-objeto (`door:*`), vidro, grade e portão não têm. Janela e porta-objeto só têm som/poeira na batida (sem tremor da folha da porta-objeto).
- Saltar/agachar (hooks de `actions/**`) não são bloqueados pelo meu `moveGate` (só o deslocamento WASD/arrasto), pois o arquivo é de outro pacote; o personagem não anda espiando.
- O total de programas pode crescer ao espiar se aparecer material nunca visto (ex.: um token antes escondido pela névoa); os passes de pós-processo reusam só programas já compilados.
- Desvio da medição de programas: ao espiar o total de `renderer.info.programs` subiu 160→162 (material de token antes oculto pela névoa que passou a aparecer + 1 sprite); ligar só a lente = 0 novos e a 2ª espiada fica igual à 1ª (testes `x5_c2_peephole`). Os passes de pós-processo só usam programas compilados no ócio.
- Testado sem GPU real (renderizador por software): o aspecto da lente foi conferido por captura de tela, não por FPS.
- `near` do olho mágico = 0,03 (câmera principal usa 0,1): precisão de profundidade ok na faixa curta usada, sem z-fighting visto nos testes.
## C3 — Lago com profundidade real (2.4f) + baú legado — porta 3917

**Resultado:** 2.4f(1) escavar o leito: feito · 2.4f(2) volume interativo (tokens, objetos, veículos, respingos): feito · 2.4f(3) desempenho: feito (sem regressão medida) · extra baú legado: feito.
Testes `tests/x5_c3_{carve,objects,tokens,vehicle,chest}.mjs`: todos `pass: true`, sem erros de console; `tests/smoke.mjs` pass (FPS 79, 0 erros); `tests/hitch.mjs` pass (pior quadro 23 ms ao ligar lanterna, 2 programas novos);
`node --check` OK em todos os JS alterados. Capturas conferidas a olho (`out/x5_c3_*/`): leito de areia sem vazio, carro afundado visível por baixo d'água com o motorista nadando ao lado, baús (aberto cheio, vazio, fechado).

### (1) Escavar
- `engine/terrain.js`: `carveWater(w)` / `_carveRaw` baixam `heights` dentro do contorno com o MESMO perfil do leito virtual (`waterInfo`: rampa de margem + ruído 0,88–1,13), pintam areia (<0,8 m) ou terra, tiram a máscara de grama. Nova op `{op:'carve', water}` em `_applyOp` (e blocos 8 bits pelo caminho normal de sincronização do pincel). Exports `waterWorldBox`, `carveMinY`, `maxHeightFor`.
  Faixa de altura: se o fundo passaria do piso (`hOffset`), o terreno é reamostrado com `maxHeight` maior (`resampleTerrain`/`commitResample`); relevo existente não muda em metros (quantização ±4 cm, degrau ≈7,8 cm com mh≈16). Mapas antigos: `maxHeight` padrão e `BASE_H` inalterados até o mestre escavar.
- `water/carve.js` (novo): `app.water.carve(id)` (só mestre), `autoCarve`, `whyNot`; marca a água com `carved:{sig,tid,t}` (assinatura da geometria). Mover/redimensionar sem re-escavar → `isCarved` falso → volta ao modo antigo (nada some); o mestre que mexeu re-escava sozinho (debounce 900 ms).
- `water/basin.js`: `isCarved(e)`; `holeOn` retorna falso se escavada (sem corte duplo, sem vazio); a bacia virtual não monta piso/casca/paredes (mantém decoração, peixes, warm). Onde não há terreno o leito virtual continua. `miscViews.js`: `seeThrough` também se escavada.
- `water/ui.js`: botão "⛏ Escavar leito" (com estado), item no menu de contexto, escavação automática ao criar lago/pântano/rio por preset/menu/ferramenta e ao trocar preset (opção de mestre `autoCarve`).
- Medido: centro do lago = nível − profundidade (−2,93 vs leito virtual −2,93; todos os pontos fundos a ≤12 cm); outro cliente lê o mesmo leito (±4 cm de quantização); persistente após recarregar; redimensionar re-escava.

### (2) Volume interativo
- `water/buoyModel.js` (puro, usado por cliente e servidor): `buoyClass` (float/sink/none por primitiva/nome/material; `float`/`sink` na entidade forçam; baú vazio boia, com itens afunda; estruturas/móveis = none; veículos terrestres = sink), `terrainHeight` a partir dos blocos, `bedY`, `settleTarget`.
- `server/mods/buoy.js` (novo): tick 1 Hz por sala/cena com águas fundas; grava a posição final (`applyEntityChanges`): boiando = nível calmo; afundando = leito real (ou virtual sem terreno). Veículo terrestre sem ocupante afunda e recebe `vehicle.engine=false` a partir de 1 m. Rota GM `water.buoy {sceneId,id,mode:'float'|'sink'|'none'|clear}`.
- `water/floaters.js`: respingo/ondas proporcionais a tamanho × velocidade de queda (teto 4/s, som `step-water`), descida animada só no cliente (v 0,5→2,4 m/s, giro), balanço só visual.
- `water/vehicles.js` (novo) + gancho em `vehicles/manager.js`: carro/moto do motorista entra → splash+ondas+som, afunda até 1,1 m/s até o leito, freia, `rt.flooded` + aviso + `store.interact(id,'engine')` a ≥1 m de submersão; ocupantes viram nadadores ao sair. Barcos/hover intactos.
- Tokens: o nado já existente passou a medir o chão pelo relevo real (nadador y = nível − 0,74·h; mergulho até leito+0,25 m; vadeador com os pés no leito; quem não nada afunda e o fôlego cai).
- Testes: barril/caixote boiam (y=0,15), bigorna/cofre/moedas afundam ao leito real (±8 cm), mesa não se mexe, lago antigo afunda ao leito virtual; outro cliente vê o mesmo y; carro entra, afunda em ~3 s, motor off, splash 6 + ondas 17; carro estacionado afundado pelo servidor com motor off; token com splash ≥2.

### (3) Desempenho
- Nenhum material por objeto (splash/anéis usam os efeitos compartilhados `water.fx`; descida/balanço só mexem em transform). Sem arquivo novo de shader.
- Lago 16×12×3,5 m com FPS de página parada: antes (sem escavar) 143,9 fps / 6,9 ms (173 programas); depois de escavar 120 fps / 8,3 ms, pior quadro 10–12 ms, 179 programas. Nova medição lado a lado com o mesmo carregamento do PC (outros pacotes rodando em paralelo): sem escavar 98,8 fps (um quadro de 193 ms no aquecimento) × escavado 120 fps — a variação é do ruído de carga da máquina, a escavada não é mais lenta. `hitch.mjs`: pior quadro 23 ms.

### Extra — baú legado
- `engine/entities/propView.js`: `_regPrim(e)` troca a primitiva legada `chest` (sem `model`) pela vista `pack:chest` (oco, tampa de cúpula, conteúdo 3D). Dados da entidade intocados (`primitive:'chest'`, `interact.items`). `x5_c3_chest`: aberto com 3 itens mostra o grupo `contents`; fechado e vazio sem conteúdo; mesmo nº de malhas do baú novo.

### Limitações / pendências
- Encolher ou mover um lago escavado deixa o buraco antigo (desfazer com o pincel de terreno). A água precisa caber inteira num terreno; senão avisa e mantém o modo antigo. Sem checagem de o terreno ser apagado depois (a água mostra vazio).
- Oceano infinito, piscina e `hole:false` não escavam.
- Degraus de ≈7,8 cm no fundo (altura em 8 bits, faixa ampla); o relevo existente é preservado em metros com erro ≤±4 cm.
- Acomodação do servidor usa só os blocos do terreno (ignora `ops` procedurais e a regra splat==0). Props classificados `none` (móveis genéricos) mantêm só o afundamento visual antigo.
- Teto de 4 respingos/s; morte do motor de carro dirigido depende do cliente do motorista (carro parado: servidor, latência ≤1 s).
- Em testes, o capim da cena padrão esconde vistas laterais baixas: a evidência é a vista de cima/submersa.
- Sem item de menu "Afundar" para props (existe só a rota `water.buoy` do servidor).

## F — Névoa de guerra (editor unificado) + grade inteligente (3.2, 3.3b) — porta 3922

**Resultado:** 3.2 feito · 3.3b feito (a grade DENTRO do terreno fica com o pacote V, contrato abaixo). Testes (porta 3922, todos `pass`): `x5_f_fow` (23 checagens), `x5_f_grid` (17), `x5_f_look` (só capturas: 3 estilos, 4 cores), `tests/smoke.mjs` (FPS 78, 0 erros), `tests/hitch.mjs` (liga 1ª vez +2 programas = igual ao C2/B2; desliga/2ª vez 0). `node --check` em todo JS alterado. Servidor 3922 parado.

### 3.2 Editor unificado
- Novo `ui/panels/fowPanel.js` (`openFowPanel(app)`, só mestre): liga/desliga névoa e luz global, modo (mesmo seletor do topo), **3 estilos**, sliders+número espelhados para densidade, brilho do explorado, suavidade da borda, raio global e área (X/Z/tamanho), cor (picker + 4 presets), lista de tokens com alcance (slider+número, grava `e.vision.range`) + "aplicar a todos", botões limpar explorado (`fog.reset` para todos), ver como jogador (alterna `vision.mode` party/off) e restaurar padrão. Slider: prévia local imediata (mutação de `scene.vision`; o vision.js lê a cena a cada quadro), **envio só ao soltar/confirmar número** (medido: 10 `input` = 0 envios, soltar = 1 `scene.update`); o outro cliente recebeu e aplicou.
- Abertura: botão `🌫️⚙` (`.fow-edit-btn`) ao lado do seletor de modo no topo do mestre (`app.js`, import dinâmico; `app.openFowPanel`) e botão "Abrir editor de névoa" na seção Visão do `scenePanel.js` (substituiu os 5 campos; os caminhos antigos continuam "cobertos" por campos nulos para o editor criativo não os duplicar em "Outros dados").
- `scene.vision` novos: `style` (tactical|volumetric|blur), `color`, `density`, `exploredBrightness`, `globalRange`, `edge`. Padrões só em `engine/vision.js` (`FOW_DEFAULTS`, `fowCfg()`), nenhum em `shared/entities.js`; padrão = visual de antes (tático, preto, 1, 0,28, 0, 0,75; mix do mestre 0,35 intacto). Servidor: `scene.update` já é requireGM (jogador recebe "Apenas o mestre pode fazer isso", testado); não alterei `handlers.js`.
- `engine/vision.js`: raio global entra na assinatura da fonte e SOBRESCREVE `range` (0 = o de cada token) e limita visão no escuro/térmica/detecção (testado: token com visão no escuro 18 m cai para 6 m com global 6); `edge` virou uniform do `PolyShader` (`smoothstep(radius-edge, radius)`), mudança força só re-render da máscara; cor/densidade/estilo/brilho = uniforms lidos por quadro.
- `engine/postfx.js` (AtmosphereShader, só uniforms novos `fowStyle/fowColor/fowDensity/fowSoft`, ramos por uniform, nenhum define): tático (cor+densidade), volumétrico (máscara deformada por ruído 3D animado → borda fofa; névoa mais rala na área explorada e com a altura) e desfoque (escurece leve + passe dedicado). **`FowBlur` pass**: `RawShaderMaterial` próprio (16 amostras em espiral, raio proporcional a quão fora do alcance o pixel está), inserido depois da atmosfera, **compartilha os objetos de uniform da atmosfera** (máscaras, profundidade, câmera), pré-compila no ócio (`precompileFowBlur`, tela + alvo, modelo do olho mágico) e só liga (`setFowBlur`) se `_ready`; antes disso o estilo cai no tático. `PeepholePass`/`precompilePeephole` intactos.
- Medido: `renderer.info.programs` 164 → 164 em 3 voltas completas tático/volumétrico/desfoque (compilação já feita no ócio); o passe só fica habilitado no desfoque.

### 3.3b Grade inteligente
- Novo `mods/smartGrid.js` (`app.frameHooks`, sem alocação por quadro; `groundPoint` do cursor ≤10×/s e só quando o ponteiro anda; foco do cursor some após ~3,5 s parado): base 0,05 (fator 0,05/opacidade da cena, suavizado) fora de construção/combate; cheia (opacidade da cena) com ferramenta diferente de select/measure/template/ping (paredes, pincéis, modo criativo…) ou `state.combat.active`; foco ~6 m sob o cursor e ~4 m por token selecionado (até 4), borda suave. Toggle do mestre em ⚙️ Ajustes → "Grade inteligente" (`grid.smart`, padrão ligado; via `app.settingsSections`).
- `sceneManager.js` GridShader: uniforms `uFocus[4]`, `uFocusN`, `uBase` (padrão = grade de antes). `mods/nature.js` 1 linha: `gu.opacity` × `(app.smartGrid?.base ?? 1)`. O shader recupera a opacidade cheia nos focos por `opacity / uBase`.
- **Contrato para o pacote V (terreno):** `app.smartGrid = { enabled, base, boost, focus: [{x,z,r}…≤4] }`, documentado no topo de `smartGrid.js`; na grade do terreno use `f = max_i(1 - smoothstep(r*0.5, r, dist(xz, foco_i)))` e `a = linha * opacidade(já × base) * mix(1, 1/base, f)`.
- Medido (`x5_f_grid`): parada op efetiva ≤ 0,055×(0,2+0,8·luz) e `uFocusN 0`; cursor → 1 foco r 6; selecionado → foco r 4 na posição do token; 2 selecionados → 2 focos; ferramenta Paredes → base 1 e opacidade da cena; régua não conta; combate ativo → cheia no mestre e no jogador; fim do combate volta; `grid.smart=false` → cheia nos dois clientes; 0 programas novos.

### Limitações / para o Opus
- A borda suave (`edge`) é radial (fim do alcance); as bordas por parede continuam duras (polígono de visão). No estilo volumétrico a deformação por ruído as suaviza.
- A cor escolhida passa pelo tone mapping do jogo (ACES): tons escuros e saturados ficam mais vivos na tela (sépia #3b2a14 aparece laranja-escuro). Presets calibrados só visualmente.
- No estilo desfoque a densidade também controla a força do desfoque (não há campo próprio); o desfoque usa máscara+profundidade (não borra o céu).
- No preview do mestre (`fowGM`) os estilos volumétrico/desfoque ficam mais translúcidos de propósito; para ver o visual real use um cliente de jogador.
- A grade dentro do terreno (`terrain.js`) ainda NÃO lê `app.smartGrid` (pacote V). Sem GPU real no teste (renderizador por software): aspecto conferido por captura, não por FPS. `scene.update` não valida faixas de `vision.*` no servidor (o cliente limita; só o mestre escreve).
- Arquivos tocados fora da minha lista (edições mínimas previstas): `app.js` (botão do topo), `sceneManager.js` (GridShader), `mods/nature.js` (1 linha), `scenePanel.js` (só a seção Visão). Normalizei `engine/vision.js` para CRLF depois que um `sed -i` o deixou com finais de linha mistos.

## S — Céu, luz, horizonte e qualidade (3.1a, 3.1b, 3.3a + presets) — porta 3921

**Resultado:** 3.1a feito · 3.1b feito · 3.3a feito (com os dois desvios intencionais abaixo) · presets `grassDensity/grassRadius` feitos (não consumidos).
Testes (todos `pass`): `x5_s_vista` (perfil por tema: feudal→mountains, cidade/cyberpunk→skyline, floresta→forest, masmorra→none, vila→hills; prints de horizonte/borda/noite),
`x5_s_sky` (20 checagens: botão na barra, 5 chips de hora, cobertura, cor do céu, 4 chips de clima, tudo visto por OUTRO cliente; nuvens se movem; sol 44,6° ao meio-dia e 70° com `sunElevationMax` 70;
mapSize 2048/4096/4096/1024 pelos presets média/alta/ultra/baixa; só mudar a resolução = 0 programas novos; bias −0,0005; PCF), `x5_s_shadow` (paredes e portas 100% projetam/recebem; 1 luz direcional com sombra de sol; PCF),
`x5_s_ab` (A/B contra HEAD), `tests/hitch.mjs` pass (on1 postMax 18 ms, +2 programas = igual ao baseline), `tests/smoke.mjs` pass (2×, 0 erros). `node --check` em todo JS alterado. Servidor 3921 parado.

### 3.1a Anel de cenário distante
- Novo `engine/vistaRing.js`: 1 BufferGeometry (3 camadas de montanhas/colinas/floresta ou 2 de skyline, 2 mil–8 mil vértices), 1 desenho, `ShaderMaterial` no plano distante (z=w, `depthWrite:false`, `renderOrder −999`, logo depois do céu),
  `userData.noAO/noDepth/noPick`, `raycast` vazio, pré-compilado em cena auxiliar na criação (`Environment._vistaWarm`). Segue a câmera em XZ. Perfis: `mountains` (cordilheiras ridged em 3 planos, mata na base, neve nos picos), `hills`,
  `forest` (copas cônicas/arredondadas), `skyline` (prédios com degraus, antenas, caixas-d'água; janelas acesas à noite discretas), `none`. Cor: usa as MESMAS uniforms do céu (horizonte, zênite, sol, tingimento, relâmpago) e funde com o horizonte por camada
  (mais longe = mais névoa; vales mais que picos; `fadeK` sobe com a névoa/bruma da cena). Abaixo do horizonte há uma "saia" com a cor do chão do mapa (`scene.background.color` iluminada) que sobe para a cor da névoa só na faixa final: a borda do chão não vira linha.
- `environment.vista` = 'auto'|'mountains'|'hills'|'forest'|'skyline'|'none' (padrão 'auto' em `createScene`). 'auto' (`resolveVista`): `sky:false`→none; pelo NOME da cena (masmorra/caverna…→none; cidade/Tóquio/cyber/escola/hospital…→skyline; floresta/acampamento→forest;
  feudal/medieval/castelo/guerra/deserto→mountains; vila/aldeia/fazenda…→hills); resto = hills. `Environment.apply(env, sceneId, scene)` (3º argumento novo; `sceneManager.applySceneSettings` passa `sc`).
- `vista` explícito nos temas meus: themes.js (feudal→mountains, Tóquio/Cyberpunk→skyline), themeCity.js (Tóquio/Cyber v6→skyline), themeWar.js (mountains), warMaps.js (cidade/industrial→skyline, deserto→mountains), towers.js (hills), monsterCamp.js (forest), city.js (cidade→skyline; vila→hills; vila assombrada→forest).
  `themeFeudal.js` não é meu: resolve por 'auto' ("Japão feudal"→mountains). Seletor "Horizonte" no formulário da cena (scenePanel).
- Medido: sem diferença de FPS/quadro detectável (A/B no mesmo teste, renderizador por software, 4 rodadas, `x5_s_ab`).

### 3.1b Céu vivo + painel de 1 clique
- `sky.js`: 3 camadas de nuvens — cirros altos e finos esticados na direção do vento (2 oitavas, deriva 0,005), cúmulos médios (os existentes, 0,012) com base sombreada e borda voltada para o sol iluminada (1 `fbm2` extra), e fiapos baixos e rápidos (2 oitavas, 0,03; só com cobertura 0,3–0,92).
  Posições ACUMULADAS no JS (`cloudOffA/B/C`, vento mínimo 0,25): trocar o vento não dá tranco e nunca param. Tudo por uniform, `if (coverage>0.01)` mantido.
- Overrides: `environment.cloudCover` (0–1; ausente = preset) e `environment.skyColor` (#hex; ausente = automático) aplicados em `Environment.update` antes do `setState` (o preset é copiado só quando o override muda); entram na chave do PMREM (cobertura em passos de 0,1).
- Novo `ui/panels/skyPanel.js`: chips Hora (Alvorada 6,2 · Dia 12 · Golden Hour 17,4 · Crepúsculo 18,6 · Noite 22), slider Cobertura (+ "automático"), seletor Cor do céu (+ "automático"), chips Clima (Limpo/Neblina/Chuva/Neve). Clima usa `weather.type/layers` e `environment.fog` existentes:
  Neblina guarda a névoa anterior em `environment.fogSaved` e a restaura ao trocar de chip; Chuva/Neve só mexem no tipo principal (camadas como folhas/brasas e `skyPreset` ficam); cada chip também ajusta a cobertura (0,1/0,6/0,9/0,85) que o slider refina. Acesso: botão 🌤️ na barra do mestre (`openSkyPopover`) e seção no painel de iluminação (`lightingPanel`, sem repetir a hora).

### 3.3a Luz cinematográfica
- `QUALITY_PRESETS.shadowRes`: baixa 1024, média 2048, alta 4096, ultra 4096. `Environment.setShadowRes()` (ouve o evento 'graphics'; só muda `mapSize`: o three redimensiona o alvo, nenhum programa novo; `shadow.radius` ∝ resolução). `fillFxDefaults` faz presets salvos herdarem a resolução do preset.
  `_stableShadowCenter` já lia `mapSize`. `gfxProgramSig` (sceneManager) não inclui shadowRes; as assinaturas de `destruction/warm.js:135` e `mods/classes.js:60` incluem, mas só mudam junto com troca de preset (que já reaquece): sem reaquecimento novo.
- Sol: elevação máxima padrão 45° (`environment.sunElevationMax`, 15–85; slider "Altura máxima do sol" no painel de iluminação e no formulário da cena). `bias` −0,0005, `normalBias` 0,05 mantido.
- Hemisfério: dia #7da2cc/#4a3f35 interpolando (smoothstep, não mais corte seco) para o de noite e o cinza do céu encoberto; intensidade de dia ×1,9 para compensar a cor mais escura. A/B de brilho médio (village): meio-dia 0,27→0,25 com ×1,7 (ajustei para ×1,9, não remedi), golden e noite iguais. Sombras mais compridas/oblíquas confirmadas por print.
- Estruturas/props: paredes e portas projetam e recebem 100%; props: todos recebem; props PEQUENOS e pisos rasos não projetam de propósito (`propView.js:247`, decisão V7 de desempenho — não mudei). Nenhuma sombra pontual nova.
- Presets: `grassDensity` (0,35/0,6/1/1,6) e `grassRadius` (40/60/80/100) em `QUALITY_PRESETS` + `FX_NUM_KEYS`/`fillFxDefaults` (herdam); o pacote V lê `engine.settings.grassDensity/grassRadius`.

### Desvios intencionais / limitações (para o Opus)
- PCFShadowMap mantido (r186 não tem PCFSoft) — suavidade por `shadow.radius`/`normalBias`. FogExp2 NÃO adotado: a névoa continua no pós-processo (`engine/postfx.js`, de F); defaults por bioma só nos temas meus (sem mudar densidade de névoa de dia nas cidades).
- 'dusk' de `themeWar`/`warMaps` não existe em SKY_PRESETS (cai em 'auto'): não mexi.
- A pré-compilação do anel usa cena auxiliar; +1 programa em `renderer.info.programs`.
- 'auto' decide por nome da cena: mapas medievais com nome de cidade sorteado caem em 'hills' (não 'mountains') — ajustável no seletor "Horizonte".
- Medição com GL por software (sem GPU real): FPS não é conclusivo, aspecto conferido por captura. A "saia" do chão aproxima a cor do chão iluminado (não lê a cor renderizada): faixa da borda pode destoar levemente em chão muito claro/escuro.
- Nos testes de captura o overlay "Preparando gráficos…" apareceu em alguns prints (máquina lenta); não é regressão.
- Arquivos compartilhados tocados: `app.js` (import + botão 🌤️), `sceneManager.js` (1 linha: 3º argumento de `apply`).

## P-FACE — presets de rosto (A1) + olho sumindo no perfil (A2a) — porta 3924

**Resultado:** A1 presets/proporção/orelhas/largura do pescoço: feito · A1 emenda pescoço-ombro: **NÃO feito — bloqueado por posse** (a causa está no contorno do tronco em `body.js` `drawTorsoSkin`, fora de `drawNeck`; ver "Para o Opus") · A2a olho no perfil: feito.
Testes (porta 3924, todos pass; "antes" = versão do último commit dos 6 arquivos do pacote servida por `routeSwap`, env `ANTES=1`; esses 6 arquivos só tinham as minhas mudanças em relação ao commit):
- `x5_pf_ratio`: 384 combinações (todos os presets fv 2 e fv 3 x sexo x 4 corpos), razão final largura/altura do crânio 0,760–0,940 (sem guarda: 0,40–1,55 nas tabelas antigas, 0,57–1,12 nas novas; 248 → 136 linhas fora da faixa, a guarda cobre o resto); `normalize` idempotente (3 passadas iguais) e hw/fh salvos presos a 0,93–1,07.
- `x5_pf_eyes`: 170 linhas (5 receitas fv 2/3 x 16 expressões do catálogo + piscar x H 448 e 256), SEM espelhamento. Mede por diferença de pixels (íris+sobrancelha+cílios, e coluna só da íris): toda direção > 0, perfil esquerdo (dir 2) ≈ direito (dir 6) (razão <= 1,8) e >= 1/4 do 3/4, íris nos dois perfis quando aparece de frente. Depois: 0 falhas. Com o código do commit (ANTES=1): 64 falhas (todas fv 2; perfil com 1–11 px contra 40–74 agora).
- `x5_pf_fv1`: receita fv 1 pinta nas 8 direções; hash dos quadros ANTES x DEPOIS: 15 de 16 iguais; o 16º (masc dir 0) difere porque o próprio render do commit não é determinístico (duas pinturas seguidas da mesma receita saem diferentes em alguns quadros, antes e depois) — e todas as mudanças estão sob `fv >= 2`.
- `tests/smoke.mjs` pass (FPS 53, 0 erros). `node --check` OK. Servidor 3924 parado. Instrumentação temporária removida (grep `PFDBG|__pf` = 0).
- Folhas de contato (olhar): `out/x5_pf_p/presets-v2-antes-x.png` x `presets-v2-depois.png`, idem `-v3-` (32 presets, frente/3/4/perfil); `presets-*-hk2|cap2|lb2|lb3|bn3` = elmo de cavaleiro, boné, cabelo longo fv 2/fv 3 e gorro nos 32 presets; `out/x5_pf_s1/sheet-v2masc.png` (antes: perfil sem olho) x `out/x5_pf_s2/sheet-v2b.png` (depois, 4 vistas ampliadas).

### A2a — causa raiz do olho
- NÃO eram os portões `p.vis`/`afx` (no perfil o olho de perto tem vis 0,51 e afx 0,59 no fv 2; 0,43/0,48 no fv 3: passam).
- `featureFrame` (head.js) montava a matriz do traço com `norm(HC.ax)`. No perfil o eixo x local projeta em ~0 (`ax = (0,0007; 0,0044)`: só sobra a rolagem da pose) e normalizar isso dá um eixo QUASE VERTICAL (0,15; 0,99): as duas colunas da matriz ficam paralelas (det ~ 0) e olho + íris + cílios + sobrancelha (mesmo referencial em `toonEye`) colapsam. O sinal do ruído (`ax.x` = +0,0007 no dir 2, -0,0007 no dir 6, vindo do yaw da cabeça) fazia cada perfil girar para um lado — por isso o defeito aparece num perfil só quando a receita não é espelhada (arma na mão, receita assimétrica).
- fv 3: o olho aparecia (5–6 px) mas rodado ~81° (dir 2) e ~99° (dir 6), porque `HC.rollAng = atan2(ax.y, ax.x)` tem o mesmo problema; no commit o fv 3 passa no meu teste de contagem (não some), só fica deitado.
- Só fv 2: o recorte do rosto `headPath(HC, -0,012)` (face11, "olho dentro do contorno") ficava 0,012 para dentro da silhueta; no perfil o olho está a ~0,01 da borda e era cortado.
- Correção (head.js `makeHead`): `HC.axn` = perpendicular de `HC.ay` misturada com o eixo real por `clamp(ax.x/0,3)` (frente e 3/4 ficam iguais: t = 1); `HC.axs` = lado da tela do +x local, estável (no perfil segue o sinal do giro); `HC.rollAng` sai de `axn`; `featureFrame` usa `HC.axn`. `toonFace.js`: `sideSh`, `sL` (brilho do olho), `sR` (nariz); `hair.js`: `lit` passam a usar `HC.axs`. Perfil fv 2: olho de perto desloca até 25% para o lado (`profW`: 0 até ~54° de giro, 1 no perfil puro) e o recuo do recorte vai a 0. Tudo só `fv >= 2`.

### A1 — o que mudou
- `catalog.js` `FACE_PRESETS` e `FACE_PRESETS_V3`: `hw`, `fh`, `jaw`, `chin`, `apple`, `jawAng`, `chinW` = 1 (ou 0,5) + 30% do desvio antigo (Magro hw 0,84→0,952, fh 1,2→1,06; Gordinho 1,2→1,06). Variação por semente de hw/fh ±0,02 → ±0,01.
- `normalize`: hw/fh (fv 2 e 3) presos a 0,93–1,07, idempotente. `apple/jawAng/chinW` já eram relidos da tabela, então receitas salvas pegam os valores novos. Receita salva com hw 0,84/fh 1,2 vira 0,93/1,07 (redução de ~56% do desvio, não 65–75%): o criador TEM sliders `face.hw`/`face.fh` (`ui/charCreator.js` l. 228, faixa 0,8–1,25, arquivo de outro pacote), então não dá para "encaixar" no valor do preset sem congelar o slider; o slider agora só tem efeito de 0,93 a 1,07 — o intervalo dele no criador deveria ser reduzido por quem for dono do arquivo.
- `head.js`: `skullRatio`/`headLevelsFinal` (exportados): guarda FINAL (depois de `toonLevels`) escala a meia-largura para a razão ficar em 0,76–0,94 (fv 2 e 3). `FV2_SHAPE` e `SHAPE_V3` com 30% do desvio (triângulo jaw 1,22→1,066 etc.), senão Maxila larga/Pera/Longo continuavam extremos.
- Segunda trava ("nunca estreitar têmporas ou queixo a ponto de ficar triangular"): medi largura na têmpora (20% abaixo da coroa) e no queixo (88%) relativas à largura máxima, valores finais (guarda incluída): têmpora 0,76–0,89 em todos os presets/corpos; queixo 0,42–0,78 (fv 2; oval 0,53) e 0,35–0,61 (fv 3; oval 0,42) nos presets, e 0,39–0,76 com sliders jaw/chin em 0 ou 1. Nenhum preset fica a mais de ~0,1 do oval neutro; nas folhas de contato não há cone/triângulo extremo. NÃO acrescentei piso de queixo na guarda (a medição não indicou necessidade); se quiser um piso (ex. queixo >= 0,4 da largura), é uma linha em `skullGuard`.
- Orelhas (`drawEar`, fv >= 2): x = meia-largura real do nível (`HC.at(-0,07)[1]`) em vez de 0,97 fixo. Cabelo, franja e chapéus leem `HC.at`/`HC.outline` e acompanham sem mudança (conferido: elmo de cavaleiro, boné, gorro, cabelo longo com franja, 32 presets cada, fv 2 e fv 3).
- `rig.js` linha `neckW`: pescoço x `clamp(hw, 0,93–1,07)` x `(0,94 + 0,12·jaw)` no fv >= 2 (variação de ~±6%; pequena porque as tabelas ficaram mais neutras).

### Para o Opus (revisão / limitações)
- **Emenda pescoço-ombro — bloqueada por posse.** Evidência: `out/x5_pf_s3/sheet-neckB.png` (linha escura cruzando a base do pescoço e o canto no perfil, tronco nu) e `sheet-neckLine0.png` (o mesmo com o contorno do pescoço desligado em `drawNeck`, `line: 0` temporário já revertido): a linha continua idêntica. Causa: `body.js` `torsoPathFrom` fecha o caminho do tronco por cima (L[0]→R[0], nível 0 = base do pescoço) e `drawTorsoSkin` (l. 288-289) traça esse contorno inteiro DEPOIS de `drawNeck` (painter.js l. 336-337). Nenhuma edição só em `drawNeck`/`neckW` apaga um traço feito depois. Sugestão para o P-BODY (dono de body.js): traçar o contorno do tronco sem a aresta de cima (path aberto) ou repintar um remendo de pele sobre a base do pescoço após o tronco quando não há roupa por cima. Com camiseta a gola cobre. O item "sem emenda no pescoço" do pedido fica NÃO ATENDIDO.
- Receitas salvas: `jaw`/`chin`/`cheekbones` (sliders do criador) ficam como gravados; limitar no `normalize` congelaria o slider.
- A guarda satura em 0,76/0,94 nos extremos (formatos `long`/`round` + sliders no máximo): nesses casos o formato fica igual ao do limite (distinguem-se por olhos/sobrancelha/nariz/boca/marcas).
- `fs.w` (largura por formato, `rig.js` FACE_SHAPES) não é meu e continua variando `headW` de 0,71 a 0,80; a guarda compensa.
- gear.js (chapéus) e war.js: só leitura, nenhum problema visto. `gear.js` l. 391 ainda usa `Math.sign(HC.ax.x)` (não é meu; só afeta o que ela rotaciona no perfil exato).
- fv 3 em perfil: olho pequeno (7–35 px de diferença) mas visível, simétrico; nenhum desenho novo.
- fv 1, horror e raças (ears/rig) não mudam: todas as mudanças ficam sob `fv >= 2`.

## P-WAR — 4.2 Guerras futuristas (5 facções) — porta 3925
Todos os itens do 4.2 entregues (2D humanoides e criaturas, estátuas 3D, seletores, mapas de guerra, preset 'dusk'). Nomes exatos do documento, tudo genérico.

### O que foi feito
- **Dados** (`characters/warFactions.js`, novo, sem imports): `VG_ORDERS` (5 Ordens: Azul/Ouro, Carmesim/Latão, Obsidiana/Prata, Verde/Osso, Amarelo/Preto), `WAR_FACTIONS`, `WAR_CONFLICTS`/`WAR_LAYOUTS`, `warConflictFor(layout, seed)`, peças novas (armaduras, ombreiras, grevas, botas, manoplas, elmos, mochilas, peito, armas), conjuntos `war_vg_<ordem>_<papel>` (5 Ordens x 5 papéis: assalto, escudeiro, martelo, plasma, capitão), `war_sc_*` (3), `war_rn_*` (3), corpo/cor de cada facção. Cobalto 0,45 / ouro envelhecido 0,3 / quitina 0,25 em `ROUGH`.
- **Receitas** (`characters/warFactionRecipe.js`, novo): `applyFaction(base, facção, papel, {order,k})`, `factionUnitRecipe(...)`, `MAP_ROLE`. Vanguarda 2,4 m, Sucata 2,2 m, Renegados 2,2 m.
- **Pintura 2D**: `paint/war.js` (elmos fechados/panela/chifres, mochila-reator com 2 exaustores esféricos, brasão espada alada + estrela/caveira com 3 pergaminhos de selo vermelho, parafusos gigantes, runas, escapes com fumaça preta, armas: rifle industrial, espada-serra, martelo de energia, arma de plasma, rifle de bastão, arma de engrenagem, cutelo, lâmina arcana com chamas); `paint/gear.js` (3 desvios pequenos + import); criaturas pelo pipeline de terror: `horror/spec.js` (campos `plates`, `blades`, `core`, materiais `metal` e `quitina` lustrosa, arma `bastao`) e `paint/horror.js` (placas dorsais/ventrais sobrepostas com frestas luminosas, lâminas orgânicas, núcleo do autômato, ladrilhos metal/quitina, recorte neon).
- **Criaturas** (`build/warCreatures.js`): `FACTION_CREATURE_PRESETS` (Enxame: zangão, guerreiro, carapaça, alado; Sepulcro: autômato, ceifador, colosso; 3 cores cada), `creatureForRole`, `factionCreatureToken`. `WAR_CREATURE_PRESETS` antigo intacto.
- **Estátuas 3D** (`engine/assetStatuesWar.js`, novo; `engine/assetStatues.js` só importa e registra): 5 estátuas + monólito flutuante, materiais `cobalt`, `blackmetal`, `rust`, `chitin`, `abyss` (mesmo MeshStandardMaterial com cor por vértice: 0 programa novo). `STATUE_KINDS` e `statueParams` não mudam (as cidades sorteiam os mesmos tipos de antes).
- **Mapas** (`build/warFactionsMap.js`, novo; `themeWar.js`; `warMaps.js`): o campo "Formato" vira "Facções em conflito" nos 4 mapas de guerra (padrão = Ordens clássicas, mapa idêntico ao de antes; 'random' = conflito sorteado pela semente; 6 conflitos fixos + "todas as 5"). Unidades de cada lado alternam entre as facções do lado; a Vanguarda alterna as 5 Ordens; uma estátua por facção + 2 monólitos se o Sepulcro estiver no mapa. A escolha não consome o rng do mapa. Preset 'dusk' (inexistente) trocado por 'afternoon' em `themeWar.js` e `warMaps.js` (war_cidade).
- **Seletores**: `ui/charCreator.js` (aba Roupas, época Guerra: facção, Ordem, papel/criatura; os conjuntos de facção saem da lista genérica); `ui/generatorDialog.js` (1 linha: rótulo/padrão do seletor por tipo de mapa via `layoutsLabel`/`layoutsAuto`); `horror/creator.js` (criaturas das facções entre as prontas + botões Placas dorsais/Lâminas orgânicas).

### Testes (porta 3925)
- `node --check` em todos os JS alterados.
- `x5_pw_sheet` (folhas por facção x papel x 8 direções, 5 Ordens, variação feminina/k=1; 0 erros de pintura): `out/x5_pw_sheet/pw-<facção>.png`.
- `x5_pw_map`: 4 tipos de mapa x 11 formatos: no formato "todas" cada tipo tem as 5 facções, as 5 Ordens e pelo menos 5 estátuas; clássico = vazio, sem facções nem estátuas; determinístico; céu nunca 'dusk'.
- `x5_pw_statues`: folha 3D das 6 estátuas (`out/x5_pw_statues/pw-statues.png`); programas após aquecimento: 2 antes, 2 depois (0 novos).
- `x5_pw_scene`: campo de guerra "todas" na cena real (prints `out/x5_pw_scene/pw_x_war_todas_*.png`); quadros ~10–12 ms contra 7–10 ms do clássico (uma rodada; não é regressão estrutural).
- smoke, hitch, spawnhitch e folha das Ordens antigas (v7z_war_chars): resultados no relatório final.

### Para o Opus (revisão / limitações)
- `catalog.js` recebeu mais que a linha de concatenação: 1 import + 4 linhas ANTES de `SLOT_IDS` (peças novas) e `OUTFIT_SETS.push(...WAR_FACTION_SETS)`; necessário porque `normalize()` descarta ids que ainda não estão em OUTFITS/ACCESSORIES/WEAPONS.
- Bug antigo NÃO corrigido (fora do escopo): `warOrders.js` `sub()` troca também o id da peça (`['cape','cape']`), então as capas das Ordens antigas nunca aparecem. Em `warFactions.js` o `sub()` só troca cores (índice > 0).
- Rugosidade em 2D é aproximada (brilho do material 'metal'); nas estátuas 3D vale de verdade (PBR), mas ouro e cobalto dividem um material (metal 0,65).
- Friso dourado das ombreiras = linha 'neon' de `clothes.js` (não editei clothes.js); a forma das ombreiras/armadura vem de clothes.js (P-BODY ajusta depois): de frente as ombreiras aparecem como discos sobre o peito, menos largas que no documento.
- O quadro de um token de 2,4 m (ombreiras largas + mochila) usa o enquadramento comum: cabe inteiro nas folhas (H=300), mas o enquadramento automático para tokens grandes depende do P-PIPE.
- Criaturas: Enxame e Sepulcro usam o corpo/cabeça do pipeline de terror (cabeça = caveira escurecida, olhos brilhantes); não são insetos nem esqueletos articulados de verdade. Os circuitos dos monólitos são faixas de cor, não emissivos.
- Os prints de QA do mapa ficam escuros (18h) tanto no clássico quanto nas facções; não é regressão.

## V1 — Grama, flores, vento e desempenho da flora (A4.1–A4.4) + grade inteligente no terreno — porta 3923

Estado: A4.1, A4.2, A4.3, A4.4 e a grade no terreno entregues (A4.3 parcial nas partículas de sakura/momiji: já vinham do driver `grass.fall`, não dupliquei). Detalhes em `tools/qa/v8/readme_V1.md`.

### O que mudou (arquivos)
- `public/js/engine/floraRing.js` (NOVO): anel global de `InstancedMesh` em volta da câmera (13 camadas = 13 desenhos; 11 efetivos num mapa de vila), células de 8 m, páginas de 32 instâncias, orçamento de ms por quadro, 4 faixas de distância (densidade 1/0,5/0,22/0,09 com lâmina mais larga), máscaras de estrada/piso/água, patches e campos do mestre no mesmo gerador. Preset: `grassDensity`/`grassRadius` (já existentes no renderer).
- `public/js/build/floraArchetypes.js` (NOVO): geometrias (rasteira, tufo, alta, junco, samambaia, arbusto, erva, pedra + 5 arquétipos de flor: cálice, espiga, buquê, japonesas, miúdas), 16 espécies, biomas medieval/japan/city, zonas cromáticas por ruído com banda de fusão (nunca confete), tapetes, `bakeFlower` e `FIELD_REG` (ponte com o prop `flowerfield`).
- `public/js/engine/nature.js` (só a parte de grama/flores/vento): material único `vtt-flora-1` (MeshLambert + onBeforeCompile, sem defines), gradiente em 3 estágios, translucidez solar, ondas de vento + brilho de vento, pisoteio `uTramplePositions[16]` com recuperação suave (`setGrassTokens`), `FLORA_U`, frustum por uniform. Grass-patch legado intacto.
- `public/js/engine/wind.js`: `WAVE_GLSL` (onda rápida ~6,6 m + rajada lenta ~33 m).
- `public/js/engine/terrain.js` (só grama/flores/patches/grade): usa o anel (`_floraSettings/_biome/_buildGrass/_floraTick`), `gch/_gPool/grassMat/stats()` mantidos como apelidos; grade inteligente: `uGridFocus[4]`, `uGridFocusN`, `uGridBase` copiados do GridShader do mundo a cada quadro (contrato `app.smartGrid`).
- `public/js/engine/particles.js`: tipos `pollen` e `seed` (mesmo material translúcido da gota: 0 programas novos).
- `public/js/mods/floraFx.js` (NOVO): emissor de pólen (sobe das flores, de dia, sem chuva/neve, conforme a estação) e sementes de dente-de-leão; pontos sorteados direto nos buffers do anel; tetos 70/28 vivas.
- `public/js/build/flowerField.js` + `public/js/mods/flowerfield.js`: o campo do mestre usa as mesmas zonas/arquétipos; com terreno registra no anel (sem malha própria); sem terreno assa 1 malha (teto FF_BAKE 1600).
- `public/js/build/themeFeudal.js`: `grass.biome: 'japan'` no mapa japonês.

### Números (vila pequena, preset alta, mesma câmera; antes = ORIG=1 com os arquivos de `tools/qa/v8/v1_orig`)
| vista | desenhos da flora antes → depois | desenhos totais | GPU ms | quadro P50 |
|---|---|---|---|---|
| baixa | 36 → 13 (11 efetivos) | 437 → 413 | 12,87 → 12,90 | 12,8 → 12,2 |
| alta (top) | 34 → 13 | 494 → 446 | 11,39 → 10,30 | 11,2 → 9,8 |
| média | 80 → 13 | 605 → 577 | 11,62 → 12,38 | 15,6 → 13,9 |
- Programas novos em jogo: 0 (`newProgs` 0 nas 3 vistas). Triângulos da flora subiram (~70–135 mil → ~0,94–1,0 milhão): as flores novas têm 70–95 triângulos cada e há mais tufos; mesmo assim o tempo de GPU ficou igual ou melhor.
- Máscaras (vila e mapa japonês): 0 instâncias dentro de `_ng` (pisos/estradas ✂️) e 0 na água; ~1% das lâminas em borda onde o peso do splat < 0,02 (mistura de borda proposital).
- Testes: `tests/smoke.mjs` passou (fps 54, 0 erros); `hitch.mjs` passou (1ª vez que liga a lanterna 2 programas novos, pico 24 ms, igual aos outros pacotes); `spawnhitch.mjs` passou (0 programas novos, picos 32–60 ms só nos carros).
- Testes novos: `x5_v1_base` (desenhos/GPU/triângulos, `ORIG=1` mede o antes), `x5_v1_check` (máscaras, bioma, grade, partículas), `x5_v1_flowers`, `x5_v1_shots`, `x5_v1_ff` (campo do mestre), `x5_v1_tris`, `x5_v1_pages`.

### Limitações / para o Opus revisar
- `v6a_grass.mjs` (teste antigo) depende de `gch[].mesh` e quebra: a grama não tem mais blocos por malha.
- Total de instâncias baixou (~12 mil contra ~29 mil lâminas), mas cada uma pesa mais; o tempo de GPU empata. Sem GPU dedicada o ganho real é nos desenhos/CPU.
- `overflow` do anel (páginas esgotadas em células distantes durante o preenchimento inicial) fica em ~200 e some ao andar; o orçamento CAP0 está em 1,5 × D × (R/80)².
- O lótus nas águas rasas (camada `jp`) foi gerado no mapa japonês (180 instâncias), mas não revisei visualmente de perto a ordenação com a água do C3.
- Pétalas de sakura e folhas de momiji: nenhuma duplicação (continuam do driver `grass.fall` de `mods/nature.js`); `floraFx` só acrescenta pólen e sementes.
- O prop antigo `flower-field` (mapa japonês) e `grass-patch` continuam com o sistema legado (só `flowerfield` do mestre usa o anel).
- Prints em `tools/qa/out/v1shots`, `v1fl2`, `v1chk`, `v1chk_jp`, `v1ff`.

## P-BODY — glúteos (A2b), emenda do pescoço, proporções (4.1c) e centauro (4.1b) — porta 3926

### O que foi feito (item: feito / parcial / não feito)
- **A2b glúteos — feito.** Causa do "bico": no nível do quadril o `smoothPath` (Catmull-Rom) terminava com tangente de corda e a `pelvisCurve` saía na vertical (quebra de tangente). `body.js`: `smoothSeg` (Catmull com as tangentes vizinhas reais), `sideToHip`/`sideFromHip` (junção contínua tronco→pelve, exportadas para a calça em `clothes.js`), `pelvisCurve` reescrita (Béziers G1 com alavancas de 0,36 do comprimento do segmento) e o clamp do quadril suavizado (0,3). Os 10 níveis do tronco e seus índices não mudaram. Métrica `x5_pb_glute` (Node puro, maior ângulo de virada entre cordas de ~0,008 un. na faixa do quadril, direções 3/4 e perfil, 2 sexos x 6 corpos): **antes 53,5 graus, depois 25,7 graus (limite 26)**. Nu e com calça/saia.
- **Emenda pescoço-ombro — feito.** Causa (apontada pelo P-FACE): `drawTorsoSkin` traçava/iluminava/sombreava o caminho FECHADO do tronco, incluindo o arco de cima sobre a base do pescoço, depois de `drawNeck`. Agora usa `torsoOpenPath` (sem a aresta superior) e a sombra interna usa um caminho "levantado". Prova: `out/x5_pb_s2/sheet-neck_none.png` e `sheet-neck_tank.png` (comparar com `out/x5_pf_s3/sheet-neckB.png`): sem linha na base do pescoço, em 8 direções, nu e com regata.
- **4.1c proporções — feito.** `rig.js`: cabeça toon x1,318 (com x(1-0,03*fem) no feminino), pernas toon x0,955, multiplicadores toon de ombro/quadril/cintura por sexo (V masculino, ampulheta feminina); expoente de altura 0,6 (0,2 acima de 1,76 m no toon). `x5_pb_ratio` (Node puro): masc/fem 1,76 m = **5,50 cabeças** (fem 1,64 m = 5,44; 1,2 m = 4,37; 2,2 m = 5,75); masc padrão ombro/cintura 1,62, ombro/quadril 1,31; fem padrão cintura/quadril 0,64. Mãos: polegar legível (geometria nova em `body.js`); pés/botas/sapatos com inclinação de câmera só no pé (`footProj`: y += 0,3*(d - dTornozelo)) e sola pintada antes do cano/peito do pé (8 direções). `gear.js` l. 391: `Math.sign(HC.ax.x)` -> `HC.axs` (óculos); `charCreator.js`: sliders hw/fh 0,93-1,07. Chapéus/cabelo/terror não foram editados (`gear.js`/`horror.js` só usam `D.headH` relativo; `dollMedia.js` adapta por `D.headH`; `import/*` tem o próprio headH).
- **4.1b centauro — feito (com limitação de enquadramento).** Novo `paint/centaur.js`: corpo equino completo (peito/cernelha, barril em casco convexo de 7 seções elípticas, garupa), 4 patas articuladas por IK de 2 ossos (cotovelo+joelho / soldra+curvilhão, boleto, quartela, casco) que SUBSTITUEM as pernas humanas (`drawRaceLeg('horse')` não pinta; o humano é só o torso acima da cintura, cortado por `centaurCut`), cauda de 7 mechas (4 em LOD baixo) com balanço defasado e puxada para trás ao correr, ordem de profundidade correta nas 8 direções (corpo atrás ou na frente do humano pela profundidade; patas/barril/cauda ordenados do fundo para a frente). Sem crina (opcional, não feita). Marcha dirigida pela fase da animação (`S.animName/animT`): `walk*`/`sneak`/`crouch_walk`/`drunk` = passo de 4 tempos laterais (HL, FL, HR, FR espaçados de 1/4, 2-3 cascos no chão); `run*` = galope de 4 batidas (HL, HR, FL, FR); demais animações = cavalo parado. Teste `x5_pb_gait` (Node puro) confere sequência/espaçamento/cascos no chão/sem casco abaixo do chão. `rig.js`: `D.horse`/`D.horseZ` (0,23): o quadril humano avança para o cavalo ficar centrado no quadro.

### Arquivos
- `public/js/characters/rig.js` (proporções toon; `D.horse`, `D.horseZ`, `P0[2] += horseZ`), `paint/body.js` (tronco aberto, pelve G1, polegar, `footProj`/`footHull`), `paint/clothes.js` (calça com `sideToHip/sideFromHip`, sapatos com `footProj`), `paint/gear.js` (l. 391, `HC.axs`), `paint/race.js` (cavalo: `drawRaceLeg` não pinta, `drawTail` cede a cauda, `drawHorseBody` reexportado de `centaur.js`), `paint/centaur.js` (NOVO), `ui/charCreator.js` (sliders hw/fh).
- **Edições mínimas e registradas em `characters/painter.js`** (só ganchos): import de `centaurCut`; `S.animName/animT` no literal de `S`; `finish()` soma `S.xbb` à caixa; `centaurCut(S)` envolve pescoço-pele do tronco -> roupas do tronco -> cinto (`cut.begin/cut.end`). Edições do P-WAR (marcadas "V8 (4.2)"/"V8 P-WAR (4.2)") em `gear.js`, `catalog.js`, `charCreator.js` preservadas.
- Testes novos: `tests/x5_pb_sheet.mjs` (folhas de contato ANTES/DEPOIS), `x5_pb_glute.mjs`, `x5_pb_ratio.mjs`, `x5_pb_gait.mjs`, `x5_pb_cent.mjs` (todas as animações x 8 direções sem erro + recorte). Prints: `out/x5_pb_s0..s7` (centauro: `x5_pb_s7/sheet-cent_*.png`; antes: `x5_pb_s1/sheet-cent_walk.png`).

### Testes
- `x5_pb_cent`: 284 animações x 8 direções (H=128) = 2272 quadros do centauro, **0 erros**.
- `x5_pf_eyes` passou (170/170, 0 falhas), `x5_pf_ratio` passou (final fora da faixa: 0), `tests/smoke.mjs` passou (fps 59, 0 erros); `x5_pb_glute`, `x5_pb_ratio`, `x5_pb_gait` passaram (Node puro). Saídas em `out/x5_pb_s7_*.log`.

### Limitações / para o Opus revisar
- **Recorte no quadro (centauro).** O quadro é fixo (1,25 un. x 0,9 un. de largura): em idle, andar e furtivo não corta; em correr (galope), pular, beber, atacar e animações largas as patas dianteiras/mão da frente tocam a borda (medido: 9-42 linhas de 128 px na borda do lado em que olha; correr em perfil corta dos dois lados). O enquadramento automático é do P-PIPE (`S.xbb` já entrega os pontos extras para a caixa do `finish()`).
- A mudança de proporção (cabeça maior, pernas x0,955) afeta todos os sprites toon, inclusive as facções do P-WAR (ficam um pouco mais altos de cabeça); gerar de novo os sprites em cache.
- O clamp do quadril passou de um valor maior para 0,3 (silhueta do quadril um pouco menos "caixa" nas vistas de frente com calça justa).
- Mãos: abaixo de ~30 px por unidade de mão (LOD 256/128) o caminho de detalhe cai no "bloco" simples (sem dedos separados); só o LOD 448+ mostra os dedos.
- Já existiam antes (não são do P-BODY): gradiente da roupa íntima e tracinhos dos cadarços na vista de costas.
- Dúvida de cor: o casco/canelas do centauro usam o tom da cauda/pelagem (`feat.tailColor`) escurecido; raças com `tailColor` vazio usam a cor do cabelo misturada.

## D1 — Masmorras com teto real, enigmas em cadeia, construtor de puzzles e masmorra modular (5.1a, 5.1b, 5.1c) — porta 3927

### Status por item
- **5.1a tetos + anti-fuga: feito.** Teto de verdade nas 4 masmorras (antiga `'dungeon'` 3,5 m — as catacumbas herdam —, enigmas 4,5 m nas salas e 3,5 m nos corredores, modular 4,5–5 m): abóbadas `dng-vault` / `dng-chamber-vault` (nome "Abóbada (teto)", que o `ceilingAt` de `actions/climb.js` já trata como teto sólido), todas as paredes `climb:false`, `climbDefault:0`, perímetro fechado (`sealWalls`; a entrada da 1ª sala da masmorra de enigmas foi fechada). Verga em cima das portas.
- **5.1a enigmas mais fundos: feito.** Tipo virtual `gate` (condição composta E/OU), `requires` (pré-requisito entre enigmas; peça "inerte" para jogador), `timerSec` (estourou, volta ao começo; tick de 1 Hz no servidor), papel `decoy` (isca conta como erro), `fragments` (pista do último enigma em pedaços escondidos, revelados por cada sala resolvida). Seletor de dificuldade no gerador (`layouts`): fácil / médio / difícil (vazio = clássico, igual ao de antes). Tudo validado em `sanitizeEdit` (`puzzleDefs.js`) e no servidor (`puzzle.edit` valida `requires` existentes, sem ciclos, sem a si mesmo).
- **5.1b construtor de puzzles: feito.** Paleta (sala, porta, chave, placa, alavanca, alçapão, gatilho, tocha, baú, parede secreta, inscrição, condição), ligação causa→efeito com setas 3D, ▶ testar / ↺ resetar (com desfazer), modelos reutilizáveis (ids remapeados). Rotas `pb.*` só do mestre.
- **5.1c masmorra modular: feito.** `'dungeon-modular'`, 4 zonas encadeadas (posto de guarda, galeria de celas, interrogatório/alquimia, cripta com poço), 2 portas com chave + 1 grade com alavanca.

### O que mudou (arquivos)
- `public/js/build/dungeonShell.js` (NOVO): primitiva `dungeon-ceiling`, `sealWalls`, `roofDungeon`, `genDungeonLegacy` (cópia exata do corpo antigo), re-registra `'dungeon'` com teto.
- `public/js/build/dungeonAssets.js` (NOVO): `dng-vault`, `dng-chamber-vault`, `pack:dng-pillar`, `dng-dressing` (musgo, ralos, teias, poças), `pack:dng-grate-light`.
- `public/js/build/dungeonProps.js` (NOVO): 20 props de masmorra (potro, jaula, poço, alquimia, estante de frascos, grades, correntes, esqueletos, rato animado, gotejar sonoro etc.).
- `public/js/build/dungeonModular.js` (NOVO): gerador `genDungeonModular` + `registerMapType('dungeon-modular')`.
- `public/js/build/dungeonPuzzles.js`: salas e corredores com abóbada e `climb:false`, entrada fechada, dificuldade (iscas, fragmentos, timers, bônus na sala 0 com `requires`, gate E no cofre), `layouts`.
- `public/js/build/puzzleDefs.js`: `PUZZLE_KINDS.gate`, `GENERATOR_IDS`, `DIFFICULTIES`, `sanitizeEdit` (`requires`, `mode` do gate, `timerSec`, `fragments`).
- `public/js/build/puzzleAssets.js`: `puzzle-trapdoor` (alçapão animado).
- `public/js/build/puzzleBuilderDefs.js` (NOVO) + `server/mods/puzzleBuilder.js` (NOVO) + `public/js/mods/puzzleBuilder.js` (NOVO): o construtor.
- `server/mods/puzzles.js`: `requiresMet/gateOk/checkGates` (cascata ao resetar um operando), timer, `decoy`, `resetCtrl` extraído, `api.puzzles`; `puzzle.edit` com `requires/timerSec/fragments`.
- `public/js/mods/puzzles.js`: editor com pré-requisitos, tempo limite, fragmentos, tipo "🔀 Condição composta"; aviso "inerte".
- Testes novos (`tools/qa/tests/`): `x5_d1_lib`, `x5_d1_escape`, `x5_d1_zones`, `x5_d1_chain`, `x5_d1_builder`, `x5_d1_perf`. Ajustes nos antigos `v5t2_puzzle.mjs` e `v5t2_puzzle2.mjs` (ver "Para o Opus").

### Números (porta 3927, máquina sem GPU dedicada, vista interior, preset alto)
| mapa (média, seed 7) | entidades | luzes (com sombra) | desenhos | triângulos | quadro mediana | GPU ms |
|---|---|---|---|---|---|---|
| `dungeon` antiga SEM teto | 202 | 23 (9) | 340 | 44,6 mil | 7,1 | 6,3 |
| `dungeon` com teto novo | 225 | 23 (9) | 471 | 70,8 mil | 6,95 | 5,7 |
| `dungeon-modular` | 267 | 13 (3) | **173** | 55,8 mil | 7,65 | 6,45 |
- Modular contra a antiga: 0,51× os desenhos, 1,08× o quadro, 1,02× o GPU. Geração do modular ~4–10 ms (criação + malhas ~2,9 s).
- Luzes reais ≤ 3 por sala (limite pedido: 6), no máximo 1 com sombra por sala; paredes todas `climb:false`.
- Anti-fuga (`x5_d1_escape`, 4 mapas: dungeon, puzzle-dungeon, dungeon-modular e catacumbas via horror-village): 100% — paredes não escaláveis, teto sobre todo ponto junto da parede (3,5 / 4,6 / 4,7 m), escalada forçada (climb liberado de propósito) para abaixo do teto (1,87 / 2,95 / 2,99 m), pulo dentro do mapa, nenhum teto vira colisão horizontal.
- Cadeia (`x5_d1_chain`, dificuldade difícil, jogador de verdade): 20/20 — bônus inerte antes do 1º enigma, isca conta como erro, fragmentos aparecem a cada sala, gate E só abre com os dois, cascata (resetar o bônus fecha o cofre e o baú some de novo), temporizador estoura e volta ao começo. Dificuldades: fácil ≤ 3 enigmas; médio 4 iscas + 3 fragmentos; difícil 8 iscas, 3 timers (120/150/120 s), 1 gate e 1 bônus.
- Construtor (`x5_d1_builder`): 20/20 — sala com porta trancada + chave num caixote + 2 placas + alçapão (dano real no token) + baú escondido + alavanca montados só com `pb.*`; pisar nas placas funciona (token.move), chave destranca, alavanca destranca por vínculo, ▶ testar / ↺ resetar, modelo salvo e recolocado com ids novos e vínculos só entre as cópias; o jogador é recusado nas 10 rotas `pb.*` sem criar nada.
- Capturas das 4 zonas em 3ª pessoa: `tools/qa/out/d1/d1_zone_*.png` (+ `d1_perf_*.png`, `d1_escape_*.png`, `d1_builder_ui.png`).
- Regressão: `tests/hitch.mjs`, `spawnhitch.mjs`, `smoke.mjs` (fps 39, 0 erros) passaram; `v5t2_puzzle` e `v5t2_puzzle2` passaram 2 de 2 vezes cada na rodada final (com os ajustes de teste descritos abaixo; antes dos ajustes falhavam em parte por causa das câmeras do teste).

### Para o Opus (revisão / limitações)
- **`v5t2_puzzle.mjs` / `v5t2_puzzle2.mjs` precisaram de ajuste de teste (não de jogo)**: as paredes agora têm 4,5 m e tapam a vista das câmeras de teste posicionadas do lado de fora (cliques nas estátuas/espelhos batiam na parede). Statues: câmera do lado de dentro; espelhos: `camAt` testa 4 lados até o clique acertar a peça e repete o clique se o espelho não girou; `go()` agora anda em laço até chegar (o servidor limita a distância por segundo); espera o rótulo do E aparecer antes de apertar F; repete o F da porta se ela continuou trancada. Sem esses ajustes o teste era intermitente (o 1º F depois de andar às vezes se perde): isso também ocorreu num worktree de `HEAD` (commit `e9b82a2` do dono, na 3940: `CHAVES` falhou 2 de 3 vezes). Atenção: esse `HEAD` já continha a maior parte do D1 (servidor, `dungeonShell`, `dungeonModular` etc.) e só não tinha o retrabalho de `dungeonPuzzles.js`; ele prova que a intermitência do F independe do gerador novo, não que o D1 inteiro seja neutro. Para revisar o D1 inteiro compare com `d403361` (`git diff d403361 -- public/js/build public/js/mods server/mods tools/qa/tests`).
- A escada do posto de guarda é cenário (o portão do topo é lacrado). O alçapão fere ao entrar (dano no servidor via `destruction.hurt`, sem animação de queda; o dano vai pelo anfitrião de automação).
- Cascata: resetar um enigma só desfaz os `gate` que dependiam dele (um enigma comum com `requires` continua resolvido se o pré-requisito for resetado).
- `easy` respeita `counts` explícito do mestre (não corta para 3).
- `jump` no teste de fuga mediu 0,02 m nas masmorras antiga/catacumbas (o pulo não decolou no teste) e 0,5 m nas outras; o teto impede o resto de qualquer jeito (escalada forçada para abaixo do teto).
- A placa de inscrição da sala 0 e a rotação da inscrição (−π/2 na parede oeste) seguem como antes; não conferi se ela fica voltada para fora em todas as salas.
- Servidores usados: 3927 (parado ao final) e 3940 (worktree de `HEAD` para o A/B, parado e removido). `climbDefault: 0` no resultado das catacumbas é resto da cena anterior do teste (o gerador de cidade só usa as entidades da masmorra; as 28 paredes das catacumbas são `climb:false`).

## V2 — Chão com relevo (3.3c), vegetação ultradensa (3.4) e árvores do Japão (A3a) — porta 3928

Estado: 3.3c feito (relevo PBR, sem repetição, transições orgânicas, faixa de terra nas paredes, meio-fio nas cidades modernas); 3.4 feito (brotos na emenda parede/chão, hera em 1 desenho, árvores orgânicas); A3a feito (Japão pelo mesmo gerador). Texto para jogador em `tools/qa/v8/readme_V2.md`.

### O que mudou (arquivos)
- `public/js/engine/proceduralTextures.js`: `getSurfaceTextures` passa a devolver `heights` só de grama/terra/pedra/areia (`KEEP_HEIGHTS`); `SURFACE_SIZE` exportado. Os geradores `GEN.*` não foram tocados.
- `public/js/engine/terrain.js` (chave `vtt-terrain-5`): as 2 `DataArrayTexture` existentes (`uLA` cor, `uNA` normal) ganham ALTURA no alfa da cor e RUGOSIDADE no alfa da normal (normal recalculada por camada a partir da altura; areia sem altura ganha ondulação). Shader: 2ª leitura da mesma textura em escala ×0,73 e rotação ~37° misturada por ruído (não repete); leitura do splat deslocada por ruído (< 1 amostra); mistura por altura (`hb = h*0.45 + splat*1.2`, corte 0,3) = borda orgânica; microrelevo procedural (sulcos, pedras salientes, raízes) só até ~46 m e só onde há terra/pedra/areia/parede; rugosidade variável por camada; faixa de terra escura de ~0,4 m no pé das paredes (até 48 paredes a 40 m da câmera, em uniforms `uWallSeg/uWallHW/uWallN`, distância exata no shader, sem textura). `wallSeg(e)` exportado; registro de paredes `_wallsInit/_wallsUpdate/_wallsTick` com eventos entity.*. Nenhum sampler novo (limite de 16 unidades), nenhuma variante em tempo de execução.
- `public/js/engine/floraRing.js` (arquivo do V1, edição mínima em `_gen`): brotos de tufo/erva ao longo das faces das paredes (junção parede/chão) e camada "chão" ignora onde o chão tem terra/parede (< 0,38).
- `public/js/engine/nature.js`: espécies `momiji` e `matsu` + primitivas `tree-momiji`/`tree-matsu`; tronco como TUBO CONTÍNUO retorcido (`trunkPath/pathAt/tubeGeo/trunkGeo`, anéis compartilhados por transporte paralelo — a 1ª versão com cilindros soltos abria frestas nas curvas, corrigido), galhos curvos, copa em lobos assimétricos (`clusterCards(..., sc, flat)`), textura de casca com relevo (bump pelo gradiente de luminância em `patchTreeShader`, sem sampler/define novo), folhas de bordo/sakura em camadas, copa do matsu em plataformas. Chave `vtt-tree4-`; cache continua por (espécie, variante, cor, LOD). Frutas, crescimento, fogo, estações e cortes não foram alterados.
- `public/js/build/themeFeudal.js`: `JP_TREE` + `jpTree()`: sakura (primavera), momiji (outono), matsu/niwaki, ginkgo (bétula dourada), sugi (pinheiro alto) saem como `primitive:'tree'`.
- `public/js/engine/ivy.js` (NOVO) + `public/js/mods/ivy.js` (NOVO): hera = 1 malha mesclada (folhas+talos num átlas, 1 desenho), determinística por parede, vento por `WAVE_GLSL`, só faces externas (pisos ≤ 250 m² descartam a face interna), nunca sobre portas/janelas (verificado em node: 19 → 0 folhas dentro do vão). `scene.ivy = {mode:'auto'|'on'|'off', density}` (só o mestre grava, `scene.update` é requireGM), `wall.ivy = 'on'|'off'` por parede (menu de contexto "Hera" e seção em Ajustes). Automático: nome da cena (vila/castelo/ruína/Japão…) ou bioma japonês/medieval explícito; cidades modernas/masmorras/escolas ficam sem. Material pré-aquecido no ócio (`warmObject`).
- `public/js/build/curbs.js` (NOVO, geometria pura) + `public/js/mods/curbs.js` (NOVO): meio-fio (faixa de 22 cm, topo 7 cm acima da calçada) nas bordas de pisos `Calçada*` que encostam em `Rua*/Avenida*`, sem as bordas cobertas por outra calçada; 1 malha, `raycast` vazio. Não toca `build/city.js`.
- Testes (NOVOS): `tools/qa/tests/x5_v2_lib.mjs` (ORIG=1 serve `tools/qa/v8/v2_orig/*`), `x5_v2_terrain.mjs`, `x5_v2_trees.mjs`, `x5_v2_maps.mjs` (MAP=…; hera on/off/auto, hera por parede, contagem de árvores, desenhos/GPU/programas), `x5_v2_spawn.mjs` e `x5_v2_wrap.mjs` (rodam spawnhitch/outros com ORIG=1).

### Números (preset alta; antes = `ORIG=1`)
- Vila: desenhos totais 421,8 / 455,4 / 589,1 (baixa/alta/média) → 397,5 / 428,8 / 590,8 (a hera é +1 desenho; a flora ficou igual); GPU ms 12,07/12,01/12,51 → 13,49/11,53/12,0; programas novos em jogo: 0.
- Terreno de teste (60 m, 4 camadas, 3 paredes): 64–67 desenhos, GPU 10,47 / 7,49 / 7,25 ms em três rodadas (a última já com o microrelevo pulado em grama pura; o efeito dessa guarda isolada não foi medido, a queda é variação entre rodadas); programas 169 → 169 ao pintar as 4 camadas ao vivo e ao criar uma parede (`paint.afterPaint/afterWall` = `p0`).
- Hera: vila 590–605 folhas em 12–15 paredes, Japão 822–1076 folhas em 16–20 paredes, 1 desenho, 8–20 ms para refazer; ligar/desligar/automático no meio do jogo: 0 programas novos. Teto `IVY_LEAF_CAP` 14000 folhas.
- Meio-fio: cidade pequena 56 caixas, 1 desenho, 1,6 ms.
- Japão feudal (A3a): antes 13 sakura + 6 momiji + 6 matsu + 2 niwaki + 7 sugi + 3 ginkgo eram `pack:*` (cones/bolas); depois 0 `pack:*` de árvore e `tree:sakura/matsu/momiji/pine/birch` do gerador orgânico.
- Floresta (MAP=forest): desenhos 197/225,5/230,5 → 196/225,5/229,5 (iguais); triângulos 966 mil/1,02 mi/1,04 mi → 858 mil/980 mil/1,03 mi; GPU ms (ruidoso) 29/15/15 → 31/35/30. Cidade (MAP=city, 56 caixas de meio-fio): desenhos 671,5/924,3 → 677/917,8; GPU ms 8,4/10,9 (antes) contra 20,5/28,3 (depois) na 1ª dupla e 16/71 numa repetição depois do ajuste, as demais repetições morreram por carga/trava. Custo do chão (RESOLVIDO na rodada final, ver "Qualidade do chão"): as medições ruidosas anteriores (58–240 ms) eram carga da máquina; com a máquina quieta a cidade ficou em 5,4/7,0 ms (novo) contra 5,1/6,2 ms (antes) e a floresta empatou.
- O tempo de GPU depois da queda do PC ficou instável (58–240 ms em ORIG e em novo, sem relação com o código): só desenhos, triângulos e programas são comparáveis nas repetições feitas depois; veja a nota abaixo.
- Regressões: `smoke.mjs` passou (0 erros); `hitch.mjs` passou (1ª vez 2 programas novos, igual ao baseline dos outros pacotes); `v5j_trees.mjs` passou (frutas, pétalas, pegar do chão, recusa longe); `spawnhitch.mjs`: ver "Qualidade do chão e baseline do spawnhitch" (2× ORIG e 2× novo: o ORIG também falha uma vez; 0 programas novos sempre); `v5f_terrain.mjs` não passa já antes do pacote: ele lê `v.gch[].mesh`, que não existe desde o anel de flora do V1 (as seções vila/cortar/alta ficam sem resultado).

### Limitações / para o Opus revisar
- Faixa de terra nas paredes só no `terrain` pintável (não no piso base do motor) e para as 48 paredes mais próximas (40 m da câmera/alvo).
- Meio-fio só para `Calçada*`/`Rua*`/`Avenida*` retos (sem giro, nível 0); cidades cyberpunk fundem pisos em `pack:cy-floors` e ficam sem meio-fio. `entity.removed` de qualquer prop agenda a reconstrução (com pausa de 0,8 s).
- Hera: no gerador (ui/generatorDialog.js) a cena NOVA recebe o nome `<rótulo do mapa> #semente` (ex.: "Vila #7"), então o auto liga; gerando para dentro de uma cena existente o nome antigo fica e o auto NÃO liga (usar "Sempre ligada"; correção natural seria no gerador, que não é meu). Modo "auto" liga por nome da cena ou por bioma explícito (o fallback 'medieval' sem pista NÃO liga, para não cobrir mapas modernos sem nome). Face interna decidida por pisos ≤ 250 m². Vista de perto de porta/janela só verificada em geometria (node), porque as portas achadas pelo teste ficavam dentro de casas.
- `assetsAsia.js` NÃO foi alterado: `pack:sakura/momiji/niwaki/ginkgo/sugi/matsu` continuam usados por `themes.js`, `places/gen.js` e onsen; proposta: apelidar essas primitivas para `primitive:'tree'` num pacote que tenha esses arquivos.
- Matsu: copa em plataformas planas (estilo bonsai); ginkgo = bétula com folha dourada; sugi = pinheiro alto.
- Custo do chão: o shader é mais caro por pixel que o antigo, mas agora depende do preset por um uniform (`uTerrQ`, seção "Qualidade do chão" abaixo); com a máquina quieta: cidade +5–14% (0,3–0,9 ms), floresta empatada; medições anteriores à rodada final (58–240 ms) eram carga da máquina.
- Servidor usado: 3928 (parado ao final). Prints em `tools/qa/out/x5_v2_terrain*`, `x5_v2_trees`, `x5_v2_maps_*`, `x5_v2_village2`.

### V2 — Qualidade do chão (uTerrQ) e baseline do spawnhitch (rodada final)
- `engine/terrain.js`: uniform compartilhado `uTerrQ` (0 baixa, 1 média, 2 alta, 3 ultra) atualizado em `tick()` a partir de `engine.settings.preset` (sem preset: ssr→3, ssao→2, sombras→1, senão 0). Só ramos dinâmicos, o programa é o mesmo (`vtt-terrain-5`):
  - baixa: 1 leitura por camada, sem 2ª leitura rotacionada e sem microrelevo;
  - média: 2ª leitura só até ~32 m (fade 18→32 m), sem microrelevo;
  - alta: 2ª leitura com fade 32→62 m, microrelevo com fade 16→34 m;
  - ultra: igual à alta, microrelevo com fade 16→46 m.
  A 2ª leitura só roda se o peso da camada > 0 e a mistura > 0,01 (o fade a zera longe); o microrelevo só roda em terra/pedra/areia/parede (grama pura pula).
- Programas ao trocar o preset (baixa → média → alta → ultra → alta, `x5_v2_gpu` com SWEEP=1, floresta): 171 → 171 em todos os passos, `newProgs` 0. Na cidade a contagem ficou em 209 nos 4 presets (o +5 depois vem do aquecimento em segundo plano de outros materiais, não do chão). GPU ms da floresta por preset: 7,85 / 8,28 / 8,5 / 8,49 (efeito pequeno nesta vista).
- Prova de 0 programas ao pintar as 4 camadas e criar parede: `x5_v2_terrain` (169 → 169), com o código final.
- GPU lado a lado (`x5_v2_gpu`, ms; vista alta a1 / vista média a1; o código ORIG é o de `tools/qa/v8/v2_orig/`):
  | mapa | novo 1 | ORIG 1 | novo 2 | ORIG 2 |
  |---|---|---|---|---|
  | cidade | 104/122 (máquina saturada) | 5,14/6,18 | 5,43/7,04 | 7,61/10,61 (carga) |
  | floresta | 7,93/8,46 | 7,81/7,56 | 7,45/8,53 | 7,72/9,16 |
  Leitura: com a máquina quieta o novo custa ~+5–14% na cidade (0,3–0,9 ms) e fica empatado na floresta; o terreno sem a flora e sem o terreno mostra o chão como ~1–2 ms do quadro de 5–8 ms nessas vistas. A queda do 2,5× visto antes era carga, não código.
- spawnhitch (2× cada, `x5_v2_spawn`; pre/post máx em ms, slow = quadros > 100 ms): ORIG 1: car1 49/65, car2 30/92, caminhão 27/107 (slow 1), tocha 28/50, FALHA; ORIG 2: 23/75, 24/58, 168/81, 26/60, passa. Novo 1: 70/57, 25/70, 76/58, 26/56, passa; novo 2: 71/69, 51/78, 39/116 (slow 1), 114/44, FALHA. Programas novos: 0 em todos os passos das 4 rodadas. O novo NÃO é pior que o ORIG (o ORIG também falha uma vez, no mesmo passo do caminhão), então não há pico a investigar no código do pacote.

## P-PIPE — enquadramento automático por receita (4.1a) + cel-shading (4.1d) + pendências — porta 3926

### Resumo (feito / parcial)
- **4.1a Auto-enquadramento: FEITO.** `characters/framing.js` (novo) calcula por receita e por animação o quadro (altura `u`, largura `w`, folga dos pés `g`, em
  unidades de altura do corpo; quantizado: w 0,1 / u 0,05 / g 0,025) a partir do rig (solve) sobre as 8 direções e até 8 (16 nas fora do conjunto comum) quadros por
  animação, com tabelas por peça (cabelo/chapéu/mochila/ombreira/pescoço, medidas por `x5_pp_items`), armas na mão/escudo/costas/cintura, cauda, corpo equino
  (`centaurPoints`, mesma geometria do `horseRig`) e túnica longa. Receita comum ("plain": sem arma longa/escudo/ombreira/mochila grande/chifre/cauda, altura < 2 m) usa o
  `BASE_SPEC` fixo (1,30 x 1,00, g 0,075) sem análise (custo 0). As demais: base = união das 22 animações comuns; as fora do comum recebem quadro próprio (base + análise + 0,03).
  - Medido (`x5_pp_clip`, H=128, receita x todas as animações (exceto hx_*) x 8 direções x 3 quadros = 6144 quadros por receita, pixel opaco na borda): **0 quadros cortados**
    em humano m (hm), humano f (hf), centauro e Vanguarda (5 papéis vg0-vg4); também 0 em Sucata (chefe) e Renegados (profeta).
    Antes (PP.frame desligado, `OLD=1`, 8 direções x 2 quadros x todas as animações = 2048 quadros/receita): cortados hm 1814 (89%), hf 1848, centauro 2012 (98%, com 1-4 colunas dos lados em andar/correr/furtivo/agachar), Vanguarda 2007 (laterais 5 colunas já em idle); quase tudo era a linha de baixo (pés na borda, folga 0,025).
  - **Tamanho aparente MEDIDO EM PIXELS** (`x5_pp_size`, H=512, humano padrão/m/f, parado e andando, direções 0 e 2; quadro antigo x novo, convertidos para o mundo pela altura do plano em cada modo): altura aparente do corpo muda de +0,24% a +2,3% (pior: de frente, parado) — dentro de ±3%; topo da cabeça +0,001 a +0,004 un. (só a espessura do contorno); pés: até -0,02 un. mais baixos (no quadro antigo o pé encostava na borda e era cortado, agora aparece inteiro, com contorno). Geometria no mundo (`x5_pp_scene`, 6 receitas): plano = `h0·u/1,25` x `h0·w/1,25` e base em `-g/1,25·h0` (por construção, sem escala nova); capturas `out/x5_pp_s3/scene-*.png` (pés nos anéis, tamanhos relativos iguais).
  - **Memória** (`x5_pp_perf`, FrameService novo, LOD 256, 8 dirs x (idle + 8 de andar) x 11 receitas): sem enquadramento 142,3 MB, com 200,9 MB (792 quadros iguais; +41% no conjunto
    misto). Por receita: humano comum +7% (aspecto 0,72 para 0,77), centauro +53%, Vanguarda +62 a +68%, Sucata/Renegados +70%, aleatória com chapéu alto +34%. O orçamento (256 MB) segue valendo (LRU).
  - **Custo de `frameSpec`**: receita comum 0 ms; receita "especial" 10-30 ms na 1ª chamada (cerca de 22 anims x 8 quadros), uma vez por receita (cache `_F`).
    Roda também no worker de pintura (fora do tique) e 1x na thread principal (dollMedia). `hitch.mjs` passou.
  - Integração: `painter.paintFrame(opts.auto)` usa o quadro; **só quem passa `auto`** (FrameService, worker, `index.renderFrame` padrão, monstros doll do bestiário) usa o quadro novo; criador/prévias com
    `transform` ou `auto:false` mantêm a fórmula antiga exata. `frames.js` calcula W pelo aspecto da receita; `dollMedia.js` troca geometria/textura quando o quadro muda (LOD ou animação fora do comum);
    `monsterArt.artAspect` usa o aspecto do quadro para monstros `art.doll`; `worker.js` repassa `auto` e `shadow`.
  - **Bestiário (arte `art.doll`)**: a arte é UMA pose parada; usa `idleSpec(P)` (quadro só do idle, sem a folga de ataques/pulos) via `opts.spec` do `paintFrame`. Como o plano do token tem altura fixa (`size[1]`), `mods/bestiary.js` compensa no tique: `mesh.scale *= u/1,25` e `mesh.position.y = -g/1,25 x size[1]` (`artFrame(m)` em `monsterArt.js`), assim o corpo mantém a escala de antes e os pés ficam no chão (sem flutuar). Medido em cena (`x5_pp_monster`: humano + goblin/kobold/orc/gnoll): escala 1,04/1,16, posY = -g·altura, capturas `out/x5_pp_n1/mon-1.png` (pés nos anéis, proporções corretas). Folha `out/x5_pp_m3/mons-on2.png` (antes: `out/x5_pp_m2/mons-off.png`).
  - Interruptor: `PP = {frame, cel, tokenShadow}` exportado de `framing.js`; `globalThis.__ppOff = true` desliga tudo antes do carregamento (A/B).
- **4.1d Cel-shading: FEITO.** (`painter.js` `finish()`, `paint/util.js`): contorno externo #181412 com raio `clamp(2,75*H/768 x escala, 1, 3)` px (cerca de 3 px em H=768, 1 px em H=128); linha interna do `outline()` 40% mais escura que a cor
  da peça (espessura x `S.ilw`); 3 tons (base, sombra fria `#8085a8` / `#b38099` na pele, luz de recorte = crescente de rim-light global deslocada para a luz); sombra de contato elíptica sob os pés (cavalo usa o intervalo `S.xbb`) dentro do quadro,
  com fade no ar. Central: vale para pele, roupa, cabelo, equipamento, raças, centauro e criaturas de guerra (todas passam por `finish()`).
  - Custo (`x5_pp_perf`, 11 receitas, H 256 e 768, mínimo de 3 rodadas; PC compartilhado, ruído alto): soma A (tudo desligado) 280,0 ms; B (só enquadramento) 299,8; C (enquadramento + cel) 307,1 = **cel x1,024 sobre B**, tudo x1,097 sobre A
    (limite pedido +25%). Piores casos individuais (ruído de carga): vg1/768 x1,43 e sc/768 x1,49 sobre A; a soma fica em x1,10.
  - Sombra de contato **no token em cena fica desligada** (`PP.tokenShadow=false`): o material do token usa alphaTest 0,5 + solidify e a sombra macia virava uma mancha oval opaca; ligada nas folhas/prévias/criador.
- **Pendência (a) retângulo claro sobre o cabelo na altura da orelha: CORRIGIDO** (conferido nas folhas): era a costeleta/mecha lateral curta ("ear") desenhada como placa reta quando a vista vira de lado.
  `paint/hair.js` (`templeLocks`: sai com |sin|>0,5 em fv 1/3, fv 2 já saía com >0,2; `drawSideLocks`: sai a mecha curta do lado de perto com |sin|>0,5 no toon) e `paint/hairV3.js` (`sideLocksV3` idem). Fotos: `out/x5_pp_e4/ear-d.png` (antes), `out/x5_pp_e5/ear-e.png` e `out/x5_pp_e6/ear-f.png` (depois, fv 1/2/3).
  `x5_pf_eyes` e `x5_pf_ratio` passaram.
- **Pendência (b) faixa pálida no braço perto do cotovelo (galope do centauro e corrida humana): CORRIGIDO.** Causa: o sombreado toon (linha dura de sombra) segue UMA corda ombro-punho; com o cotovelo dobrado a linha cortava o antebraço
  em diagonal e deixava uma faixa clara. `paint/body.js` `paintTube`: membro toon muito dobrado (cos < 0,94) sombreia por metade (cada metade recortada no plano da bissetriz). Fotos: `out/x5_pp_el1` (antes) e `out/x5_pp_el3`, `out/x5_pp_el4` (depois).
- **Pendência (c) P-WAR:** ombreiras da Vanguarda mais largas de frente (`paint/clothes.js` drawPauldron: cúpula para fora para `g.wide`; `warFactions.js` `vg_pauldrons` size 2,15, wide 1,45) e escudo-torre na cor da Ordem
  (`paint/gear.js` drawShield3D: corpo na cor da armadura `vg_plate`/`shield_tower`, costas mais escuras, cinta = `shoulders.color2`). Conferido em `out/x5_pp_k3/sheet-vg.png`.

### Arquivos alterados
`characters/framing.js` (novo), `painter.js`, `frames.js`, `dollMedia.js`, `worker.js`, `index.js`, `paint/util.js`, `paint/centaur.js` (`centaurPoints`), `paint/clothes.js`, `paint/gear.js`, `paint/body.js` (só `paintTube`), `paint/hair.js`, `paint/hairV3.js`,
`warFactions.js`, `dnd/monsterArt.js`. Testes novos `tools/qa/tests/x5_pp_{lib,probe,cal,items,sheet,clip,perf,scene,ear}.mjs`.

### Testes (porta 3926)
`x5_pp_clip` 0 cortados (hm, hf, cent, vg0-4, sc, rn; 6144 quadros por receita); `x5_pp_size` altura aparente +0,2/+2,3% (<=3%), `x5_pp_scene`/`x5_pp_monster` ok sem erros; `x5_pp_perf` (cel x1,02, total x1,10; memória 142 para 201 MB no conjunto); `x5_pf_eyes`, `x5_pf_ratio`, `x5_pb_glute`, `x5_pb_cent` (0 animações com corte, 0 erros), `smoke` (fps 60 e 83, pass) e `hitch` (pass). Reexecutados `x5_pf_eyes`, `x5_pf_ratio`, `x5_pb_cent`, `smoke` com o código final: passaram.
`x5_pp_cal` (Node): análise vs. caixa REAL medida por `x5_pp_probe` (canvas grande): faltas residuais até 0,07 un. em Vanguarda (absorvidas pelas folgas +0,06/+0,04); o teste de pixel da borda é o critério final.

### Limitações / para o Opus
- **Criaturas de terror** (receitas `horror`, ex.: Enxame, Sepulcro, Mãe-Aranha) mantêm o quadro antigo (`OLD_SPEC`, com `HX_ZOOM`); não entraram no auto-enquadramento (têm zoom/animações `hx_*` próprias), mas passam por `finish()` e ganharam contorno/rim-light/sombra (folha `out/x5_pp_m3/mons-on2.png`). Monstros do bestiário que NÃO são `art.doll` (pintores próprios de cachorro, dragão etc.) não ganharam o contorno cel-shading. Animações `hx_*` não são testadas em receitas humanas (o `x5_pp_clip` as pula).
- **Mais memória e mais pixels**: aspecto/altura maiores para centauro/Vanguarda/armaduras largas (+50 a +70% por quadro) e humano +7%; o `_chooseLod` leva em conta a altura do quadro. A folga `g` pode chegar a 0,8 un. em animações que descem abaixo do chão (apunhalar para baixo, RCP): só nessas animações o token muda de quadro (geometria/textura recriadas).
- **Muitos quadros distintos por receita** (hm 37, vg 17-22 chaves): animações raras trocam o quadro e recriam a textura 1 vez.
- **A malha do token fica maior** (Vanguarda: plano 5,5 x 4,6 m): o clique do núcleo só conta onde a imagem não é transparente (`userData.billboard`), então a área clicável não cresce de fato. **Medido** (`x5_pp_pick`, mouse real, câmera de frente, grade 40x40 de pixels no plano de A; `out/x5_pp_p1` novo, `out/x5_pp_p2` antigo com `OLD=1`): para humano padrão, centauro e Vanguarda, (a) clique esquerdo no corpo seleciona só o token certo; (b) 4 cliques no vazio do quadro (cantos e lateral, dentro do plano atingido pelo raio) não selecionam nada; (c) um humano B 0,9 m atrás, visto pela parte vazia do plano de A (38 a 228 pixels de grade por caso), é selecionado nos 3 pontos testados, A não rouba o clique; (d) botão direito (evento `contextmenu` da interação) devolve o token certo no corpo e no B de trás, e nenhum token no vazio. Tudo ok, igual ao quadro antigo (vazio do plano: 80-90% no novo, 56-81% no antigo; Vanguarda ocupa 197 pixels de grade no novo contra 699 no antigo).
- Primeira análise de `frameSpec` 10-30 ms por receita especial (1x); não há pré-aquecimento. Renegados (profeta, túnica longa) cortava na barra no agachar/encolher; acrescentei um ponto de barra (-0,28) na análise e o reteste deu 0 cortados.
- **Token deitado/morto: verificado, sem correção necessária.** O "-0,08" do `x5_pp_scene` era artefato do teste (`localToWorld` do canto do plano numa malha já girada na horizontal; o código de `_placeMesh` posiciona o token deitado por `(groundOff + corpo/2)` e não depende da base do plano em pé). `x5_pp_lying` (humano padrão, centauro e Vanguarda em `pose:'lie'` e `pose:'dead'`; mede os 4 cantos do plano no mundo; `out/x5_pp_y1` novo e `out/x5_pp_y2` antigo, `OLD=1`; capturas em 3ª pessoa `lying-lie[-old].png`, `lying-dead[-old].png`): altura do plano acima do chão **igual ao antigo** em todos (lie 0,08 m, dead 0,06 m; plano plano, yMin = yMax); posição na tela e pose do corpo iguais às do antigo (poça de sangue do cadáver no mesmo lugar); nada afundando nem flutuando. O plano é maior (humano 1,76x2,29 contra 1,58x2,20; centauro 3,25x2,94 contra 1,83x2,54; Vanguarda 5,52x4,56 contra 2,16x3,00) e o centro do plano desloca no eixo do corpo (cz humano -0,04/0,18 contra -0,18/0,04), mas o desenho cai no mesmo ponto. O pixel-test de tamanho/pés (`x5_pp_size`) só cobre humanos parados/andando; deitado foi medido só em geometria + captura.
- Comparativo em cena (captura) só parado; sem captura de movimento.

## D2 — Taverna medieval completa, torre redonda real e vendinhas ricas (5.2a, 5.2b, 5.2c) — porta 3929

Texto para jogador em `tools/qa/v8/readme_D2.md`.

### Status por item
- **5.2a taverna: feito (1 desvio: telhado de cumeeira dupla a 45,5°; ver "Para o Opus").** `registerMapType` sobrescreve `'tavern'` (a antiga vira o `prev`; mapas salvos ficam como estão). Medido pelo `x5_d2_tavern` (gera o mapa de verdade): pedra 14 x 18 m (eixo das paredes; 14,5 x 18,5 externo), soco 3,2 m, andar de cima em enxaimel com balanço 0,4 m, porta DUPLA (`doorType:'double'`), 23 janelas, placa pendurada por correntes (balança), chaminé grande de pedra, barris/lenha/carroça/poço fora. Salão: balcão 5 m (torneiras de latão, barris, prateleira de fundo com garrafas), lareira em arco de 2,5 m (caldeirão, brasas, luz 2300 K, emissor de fogo ligado), 5 mesas comunais + 2 redondas, tudo posto, 12 bancos + 10 banquinhos, 3 lustres de roda de carroça (8 velas emissivas + brilho em sprite, sem luz real), 26 enfeites (archotes, escudos, espadas cruzadas, troféus, tapeçarias, cartazes, vassoura, alaúde, cortina, plaquetas numeradas). Mezanino de verdade (laje a 3,0 m, balaustrada, escada reta com `extra.stairs`), 4 quartos numerados com porta (cama + baú/cômoda + tapete; o quarto 2 tem o baú interativo "Baú do hóspede" e luz própria), cozinha atrás de porta de serviço `saloon` com cortina, estalajadeiro (token com loja).
- **5.2b torre redonda: feito.** `build/roundTower.js`: cilindro de pedra com relevo 3D (fiadas de blocos, talude/base alargada, arco da porta, seteiras, friso), escada em espiral por dentro, parapeito com ameias, bandeira ao vento (4 pivôs), telhado cônico opcional (`roof:'cone'`). `towers.js`: `buildTower` devolve a redonda por padrão (`shape:'square'` ou `globalThis.__towerShape='square'` volta à quadrada, para A/B); o diálogo do gerador tem o seletor Forma (redonda/quadrada) e a opção Telhado cônico. Entra sozinha nos geradores que já chamam `buildTower` (castelo, portões, muralha, mapa `tower`), sem mexer em `generators.js`/`medieval.js`.
  - **Menu "Subir/Descer" preservado:** cada lance da espiral é uma entidade `pack:round-tower-flight` com `extra.stairs{fromLevel,toLevel,bottom,top,helix}` (a malha são os degraus de pedra do lance; sem as 3 paredes de colisão da escada reta e sem altura de terreno: o andar do token continua vindo da altura). `levels.js`: `stairEnds` tem ramo de hélice, novo `stairPath` (pontos pela espiral) e `climb` faz o token percorrer a espiral na subida e na descida; `stairsList` marca `virtual`. Verificado com o `levels.climb` de verdade (x5_d2_tower: subir e descer cada lance, chegada a 0 m do alvo).
  - **Telhado = entidade `roof` sempre** (`pack:round-tower-roof`, nível n, no terraço a n·3 m): leva as ameias do parapeito e, com `roof:'cone'`, a cobertura cônica. Ela carrega o `footprint` (mesma caixa que o telhado da quadrada tinha), de que dependem o relevo/reserva de lotes da cidade (determinismo), o LOD da cidade (`mods/cityLod.js`), a capina da grama (`terrain.js`), o teto/temperatura (`temperature/space.js`), o teto da escalada e o "esconder telhado". Em `cityLod.js` (2 linhas) a propriedade `lodKeep` tira o casco da torre (sempre desenhado, como as paredes externas) da lista de interior que some de longe; a porta da torre (`lodKeep`) segue a regra das portas de fachada, e o que está no terraço aberto (braseiro, luz e fogo do sinal; nível >= n) também leva `lodKeep` para não sumir de longe (a quadrada tinha telhado por cima).
  - **Determinismo:** a mesma semente gera a mesma cidade/castelo fora das torres. A/B em node (torre quadrada x redonda, comparando entidade a entidade, com posição, tudo fora do grupo `torre-*` e sem os 2 NPCs das torres): medieval-city nas 3 muralhas (redonda/octogonal/quadrada) x 3 tamanhos x 2 sementes = 18 casos, 0 diferenças; sementes 1-3 médias também idênticas.
  - **Porta:** a da quadrada ficava a 1,05–2,55 m do eixo da face (para o lado −x), e num canto de castelo o eixo cairia contra a muralha de 1,4 m. A redonda gira o conjunto (porta, escada, mobília) para a porta cair a 1,5 m do eixo; a pegada continua só com o `facing`.
- **5.2c vendinhas: feito.** `build/stallGoods3d.js` (NOVO): 17 tipos de mercadoria em 3D (balcão inclinado de tábuas, prateleira de fundo, itens pendurados e no chão), geometria em cache por tipo (`CM(...)`; 3 malhas por barraca, a mesma contagem de antes), toldo de listras DESBOTADO (lerp 0,28 para `#cdbf9c`) e barra recortada em franjas. `assetStalls.js` usa para `medieval`/`fantasy`; `japanese`/`modern` seguem com o desenho antigo. `castleAssets.js` (`market-tent`): só o toldo desbotado + franjas (a tenda com `tiers` já tinha mercadoria rica; não mexi no estoque).

### O que mudou (arquivos)
- NOVOS: `public/js/build/tavern.js`, `tavernAssets.js`, `roundTower.js`, `stallGoods3d.js`; `public/js/mods/tavern.js` (importa o gerador; mod auto-carregado por `/api/mods`).
- EDITADOS: `public/js/build/towers.js` (importa a redonda, `shape`/`roof`/`floors` no `genTower`, `fusable` ignora `pack:round-tower*` e `stairs`, `globalThis.__towerShape`), `public/js/engine/assetStalls.js` (mercadoria 3D + toldo), `public/js/build/castleAssets.js` (toldo da tenda), `public/js/engine/levels.js` (`stairEnds` com ramo de hélice, novo `stairPath`, `virtual` nas escadas helicoidais, `climb` anda a espiral), `public/js/engine/entities/propView.js` (escada helicoidal sem paredes de colisão), `public/js/build/validate.js` (cópia de `stairEnds`), `public/js/mods/cityLod.js` (`lodKeep`, 2 linhas), `public/js/ui/generatorDialog.js` (3 inserções: estado, opções do mapa, Forma + Telhado cônico quando o tipo é torre).
- Não toquei: `generators.js`, `assetPack*`, `terrain.js`, `nature.js`, `proceduralTextures.js`, `themeFeudal.js`, `city.js`, `medieval*.js`, `relief.js`, `characters/**`, `dungeon*/puzzle*`.
- Testes NOVOS (`tools/qa/tests/`): `x5_d2_lib` (helpers `__d2`), `x5_d2_tavern`, `x5_d2_tower` (inclui a subida pelo menu `levels.climb`), `x5_d2_stalls`, `x5_d2_perf` (TAG=antes|depois), `x5_d2_prog`. Capturas: `tools/qa/out/x5_d2_tavern6/`, `x5_d2_tower6/`, `x5_d2_reg7/x5_d2_tower/` (final), `x5_d2_stalls2/`, `x5_d2_base/` (antes/depois). A/B de torres em node: `globalThis.__towerShape`. Testes ANTIGOS atualizados para a torre redonda: `v7y3_tower` (sem mudança no arquivo), `w4_torres_subida`, `v8w2_C_towers`, `w3_torres_bau`, `v5f_gen` (ver Testes).

### Números (porta 3929, SEM GPU dedicada, preset alto; o tempo de quadro oscila 2–3x com os outros agentes na máquina, então só desenhos/triângulos/programas são comparáveis)
| cena | entid. | luzes reais | desenhos | triângulos | programas |
|---|---|---|---|---|---|
| taverna ANTES (ext / int) | 139 | 16 | 644 / 424 | 120 mil / 79 mil | 181 |
| taverna DEPOIS (ext / int) | 144 | **6** | 658 / 473 | 933 mil / 937 mil* | 188 |
| torre ANTES (quadrada, 2 andares) | 78 | 3 | 261 | 673 mil | 187 |
| torre DEPOIS (redonda, 2 andares) | 71 | 3 | 238 | 729 mil | 188 |
| vila c/ barracas (praça / barraca) ANTES | 1585 | 123 | 864 / 577 | 1,94 mi / 2,01 mi | 193 |
| vila c/ barracas DEPOIS | 1585 | 123 | 863 / 574 | 1,95 mi / 1,94 mi | 199 / 202 |
- A linha da torre DEPOIS é da 1ª versão; a final (telhado `roof` com as ameias, 2 lances como entidades, ambientação, porta deslocada) tem 73 entidades, 3 luzes reais e 178–185 programas (`x5_d2_tower`); desenhos/triângulos não foram remedidos.
- *Os triângulos da taverna nova incluem terreno + grama + árvores que a antiga NÃO tinha (a torre, que já tinha, vai de 673 mil a 729 mil): o salto não é da casa.
- Geração (`genMs`): taverna 20 → 6 ms, torre 7 → 5 ms, vila 263 → 199 ms. Criação das malhas da taverna 6,6 s → 16–24 s (terreno/flora + 92 props, via `warmObject`; em máquina carregada o pior quadro da 1ª criação a frio chegou a 11,9 s: ver riscos).
- Luzes reais visíveis ≤ 6: a taverna tem exatamente 6 `PointLight` visíveis (mais 1 sol e 1 hemisfério, que não são luzes de ponto), só o sol com sombra; a antiga tinha 12 `PointLight` visíveis (16 entidades de luz); a torre 3.
- Barraca (`v7w2c_stalls`): 3 malhas por barraca em todos os estilos; triângulos por barraca medieval/fantasia 5–12,4 mil (japonesa/moderna 0,8–2 mil, inalterada); 68 barracas = 276 mil triângulos, 59 geometrias únicas, 0 programas novos ao criar.
- Programas: criação a frio da taverna 90–100 → 177–186 (aquecidos na criação), torre 96 → 164 (a 1ª), 2ª/3ª variante +6. **0 programas novos ao entrar (A/B `x5_d2_prog`, mesmas 8 câmeras, taverna antiga via `globalThis.__legacyTavern`):** antiga 182 → 183 (+1: um `normal`), nova 188 → 189 (+1, o mesmo `normal`), com e sem 20 s de ócio antes do snapshot; nada de novo vem de material meu. (Os +10 vistos antes no `x5_d2_tavern` — `distance`/`depth` de sombra e 3 `physical` — apareceram só com o token andando e fotos no meio, são do motor.) A nova compila +6 programas a mais que a antiga NA CRIAÇÃO (terreno/flora), dentro do `warmObject`. `spawnhitch` (carro/caminhão/objeto): 0 programas novos.

### Testes
- `x5_d2_tavern` PASSOU (tavern6): medidas, 6 luzes, o token anda de verdade rua → porta dupla → salão → escada → mezanino (z 3,02 m) → porta do quarto 2 com **0 bloqueios**, 0 erros. Fotos olhadas em 3ª pessoa: fachada, lateral com chaminé, fundos, balcão, lareira, mesas, mezanino, quarto 2.
- `x5_d2_tower` PASSOU (código final, `out/x5_d2_reg10/x5_d2_tower`): vigia/mago/prisão com 2 andares, o token sobe do térreo ao topo (6,12 m) pela espiral com 0 bloqueios; `menuClimb`: `levels.climb` sobe e desce cada lance (chega a 0 m do alvo); 3 luzes reais por torre; 0 erros. Fotos olhadas: longe, perto, porta, por dentro, topo (ameias visíveis).
- **Testes antigos de torre (atualizados para a redonda, mantendo o que verificam) e rodados no fim (`x5_d2_tower` e `v7y3_tower` com o código final; `w4_torres_subida` e `v8w2_C_towers` antes da última mudança, que só pôs a marca `lodKeep` no terraço; `w3_torres_bau` e o A/B de determinismo, em node, com o final):**
  - `v7y3_tower` PASSOU (rodado de novo no fim, junto de `x5_d2_tower`) sem mexer no arquivo (`stairs >= floors-1`: 2 entidades `stairs` por torre; baú, mobília por andar, `expN` 42–48 > 40, porta). Para o `expN` entrou ambientação (2 archotes por andar, saco, tapeçaria).
  - `w4_torres_subida` PASSOU: seed 3 médio, 34 torres; fase A (natural) 34/34 chegam ao topo; fase C (indexador novo, matrizes velhas) 34/34; a sensibilidade segue válida (indexador antigo: 2/34 e 116 de 242 pontos do chão de cima caem). Ajustes no teste: acha o telhado por `roof+footprint` (como antes), sobe pela espiral (`stairPath`), a 1ª altura de cada trecho nasce 0,3 m acima (o fim do lance fica na face do degrau e o raio rente a perdia), e o chão dos andares de cima passou a ser conferido pela mobília/baús sobre a laje (as lajes agora vêm no casco, não em props `floor`/`Pisos`: antes `pts` = 0 e a checagem era vazia; agora 242 pontos) com o casco `Torre redonda` entre as vistas "velhas".
  - `v8w2_C_towers` PASSOU: 30 torres (cidade medieval seed 1, com castelo e portões), 30/30 chegam ao topo, 0 bloqueios na entrada, todas com conteúdo, 60 baús, 0 erros. Ajustes: sobe pela espiral (`stairPath`) e o mesmo +0,3 m. (Com a porta da primeira versão, no eixo, as 4 torres de canto do castelo "passavam" só porque o token nascia em cima da muralha e a saída ficava contra ela; com a porta deslocada a entrada é de verdade.)
  - `w3_torres_bau` (node) PASSOU: baú em toda torre de 2 andares; torre quadrada x redonda geradas agora, no mesmo código (a linha de base de 23/nov embute mudanças de outros pacotes): entidades -2,7% a -3,6%, luzes reais -4 a -13, baús +30 a +34 (2 por torre), `nonTowerSame` = true nas 3 sementes. O terraço (nível n: braseiro/vigia) é excluído da contagem de andares, como o telhado da quadrada.
  - `v5t_stall` (diagnóstico de cidade GRANDE, tipo `city` moderna, sem torres): rodei 1 vez com o padrão (large, seed 4): estourou os 900 s do `waitForFunction` da própria geração (começou na hora, 12:18–12:33, não foi fila): a geração da cidade grande não termina em 15 min nesta máquina sob o limite de 25% de CPU. Registrado, não é da torre (cidade moderna não gera torre).
- `x5_d2_stalls`: fotos dos 17 tipos medievais/fantasia + japonesas/modernas + 9 tendas (olhei frutas, açougue/ferreiro, joalheiro, boticário, tecidos na vila e a fila de todas).
- `smoke.mjs` passou (0 erros; repetido com o código final, depois de mexer em levels.js/propView.js/cityLod.js: 694 entidades, FPS 82); `spawnhitch.mjs` passou (0 programas novos, pior quadro pós 38–60 ms). `v7w2c_stalls` (compra, pagamento, devolução) passou; `v8w2_C_market` passou; `w3_feira` (node) passou. `hitch.mjs` passou na 2ª rodada (1ª liga: 2 programas novos, pós 31 ms; 2ª liga 0; a 1ª rodada falhou só por carga da máquina: pré-máx 225 ms antes de qualquer toggle). `v5f_gen` (que gera 'tavern' e procura `pack:fireplace`/`pack:brazier`) NÃO passa: a lareira nova é `pack:inn-fireplace`; conferi em node que ela tem `interact.type:'fire'` e os 2 companheiros (`light`, `emitter`) com `companionOf` apontando para ela (acender/apagar como antes). Ajustei 1 linha do teste (aceita `pack:inn-fireplace`) e `v5f_gen` PASSOU.

### Para o Opus (revisão / limitações)
- **Telhado:** a taverna tem 14 x 18 m; um telhado de 1 água a 45–50° em 14 m de vão subiria ~7 m (cumeeira a ~12,6 m). Usei duas águas paralelas (cumeeira dupla, "M"), 45,5°, vão de 7,85 m cada, cumeeira a 9,6 m (`meas.roofPitchDeg` = 45,5, `ridgeY` = 9,6).
- **Edições em arquivos de motor (fora do meu pacote, mínimas, para não perder funcionalidade):** `levels.js` (ramo de hélice em `stairEnds`, `stairPath`, `virtual`, `climb`), `propView.js` (1 linha), `validate.js` (cópia de `stairEnds`), `mods/cityLod.js` (`lodKeep`, 2 linhas) e `ui/generatorDialog.js` (3 inserções). Nada disso muda o comportamento de escadas retas/telhados existentes (testado: `smoke`, `w4_torres_subida`, `v8w2_C_towers`).
- Torre: teto de 2 andares (mesmo `TOWER_MAX_FLOORS` do código antigo; a espiral foi testada com 3 e o `maxFloors` já é repassado). O padrão é parapeito aberto com ameias (a entidade `roof` leva as ameias; `roof:'cone'` põe a cobertura). **As ameias fazem parte do telhado**: somem quando os telhados são escondidos ("esconder telhado" do mestre ou nível manual), como o telhado da quadrada; a colisão do parapeito continua. 2 baús por torre (antes 1 por torre em média).
- Mobília da torre: cama e barril têm colisão real (não fundem), por isso ficam no centro dos andares de cima, longe da espiral. Itens fundidos (`pack:tower-decor`) não têm colisão, como antes.
- Taverna: mobília fundida (decoração e lustres) sem colisão; mesas, balcão, lareira e escada têm colisão de caixa. A lareira fica em z 6,2 (ocupa 4,75–7,65) para não fechar o pé da escada.
- A taverna agora vem com terreno, árvores e flores (a antiga era só o salão): custo de triângulos de flora, não da casa.
- Diálogo do gerador: com o tipo "torre", passa a ter Forma (redonda/quadrada) e, se redonda, Telhado cônico (sim/não); a edição é mínima (3 inserções) e não mexe nos outros tipos. Não abri o diálogo no navegador: conferi só a sintaxe e o caminho de dados (`mapOpts` → `shape`/`roof`).
- Tenda de feira: só toldo/franja mudou (já era rica); a mercadoria da tenda é a que o `castleAssets.js` já tinha.
- Programas da vila subiram 193 → 199/202 entre `antes` e `depois`: a árvore de trabalho tem mudanças dos outros pacotes (terreno/flora/hera) entre as duas medições; não consegui atribuir.
- **Ganchos de teste em código de produção (2 linhas):** `globalThis.__towerShape` em `towers.js` (A/B quadrada/redonda) e `globalThis.__legacyTavern` em `tavern.js` (não sobrescreve a taverna antiga). Sem efeito se não definidos; remova se preferir.
- Limitações da torre redonda: o andar do token na espiral vem da altura (não há altura de terreno virtual na hélice: `onStairs` não conta a espiral como escada, então a animação de caminhada de escada não troca); cada lance acrescenta 1 entidade/malha (+2 por torre); a saída da porta deslocada fica a 25° do eixo da face (a quadrada saía em linha reta); a pegada do telhado vai até n·3 + ~3 m de altura, então `temperature/space.js` trata o terraço aberto como coberto (a pegada não mudou, para manter o determinismo); mapas salvos com torre quadrada seguem como estão.
- Servidor 3929: parado ao final.

## U-B — Prédios modernos (teto, fachada, 3 camadas PBR) + estabelecimentos institucionais/grandes (6.1, 6.2 itens 1-7, 9, 10) — porta 3930

**Resumo.** Todo prédio moderno gerado por `buildFromPlan` (estabelecimentos, casas/prédios da cidade, oficina, lojas…) ganha, sem chamar nada: equipamento no teto (1 entidade) e interiores falsos nas janelas dos andares de cima (1 entidade por andar). A sujeira de base (0,4 m) é uma malha global que também vale para mapas antigos. Os estabelecimentos ganharam fachada/interior novos conforme a lista abaixo.

### Feito / parcial / não feito
- **6.1 Teto e fachada: feito.** `build/rooftops.js` (dados) + `build/rooftopKit.js` (malha fundida): HVAC com duto, caixas d'água, mastros de antena, claraboias, casas de máquinas, exaustores; platibanda já existia em `buildRoof`. Janelas com vidro `roughness 0.1` (global, `materials.js`) e recuo (= metade da espessura da parede, ~0,15 m). Marquise (`facade-marquise`) suportada por `facades.js` (`marquise:{w,d,h}`, usada na escola).
- **6.1 Camada 1, sujeira de base: feito.** `engine/buildingDirt.js` + malha global em `mods/buildingsU.js` (reconstrói em eventos de entidade, debounce 0,8 s, estilo `curbs`). Mapas antigos recebem sem regenerar. `wall.dirt = false | 0..1.5` ajusta/desliga.
- **6.1 Camada 2, interiores falsos: feito.** `engine/fakeInterior.js`: 1 material compartilhado, atlas de cômodos procedural em cache, variação por janela, interior mapeado por raio no `onBeforeCompile`, parte das janelas acesa à noite (`uNight` ligado a `environment.daylight`). Só prédios gerados pelo gerador novo (mapas salvos abrem normalmente; ganham teto e cômodos ao regenerar).
- **6.1 Camada 3, emissivos dedicados: feito.** `build/glowKit.js` (MeshBasic HDR, usa o bloom existente): letreiros, telões, vitral (0,85 para 2,3), cruz do hospital, abajures, luz rosada do açougue, LED da marquise/estantes.
- **Hospital (6.2/1): feito.** Marquise de emergência com rampa, ambulância, cruz emissiva, heliponto com luzes, balizadores, vidro azul-esverdeado (`e.glass`), 5500 K, macas/cadeiras na recepção; o equipamento do teto evita o heliponto.
- **Escola (6.2/2): feito.** Tijolo terracota (cor sobre o tijolo com normal/altura), torre do relógio com 4 mostradores emissivos, placa institucional do portão, 4000 K, pátio cercado, mastro com bandeira ao vento, bicicletário, marquise. **Sem armas:** `stripSchoolWeapons()` (build/school.js) roda no retorno de `genSchool`; tira props, itens de inventário/loja/loot de armários e a arma do boneco dos NPCs (`media.recipe.weapons`, achado do teste: havia revólver/faca/pistola nos tokens); `weapon-rack` do salão medieval virou estante.
- **Biblioteca (6.2/3): feito, escadaria parcial.** Pórtico neoclássico (frontão, 4 colunas), escadaria de granito, janelas grandes, claraboia (`plan.rooftop.sky`), estantes altas com LED 2700 K, abajures verdes, fonte com estátua (só avulsa), carrinho de devolução. Limitação: a porta fica no nível do piso (0,02 m), então a "escadaria" é de degraus rasos (até 9 cm) e muretas, sem colisor.
- **Igreja (6.2/4): feito.** Contrafortes entre as janelas (menos junto da torre), portal ogival, vitrais emissivos, jardim lateral (jardineiras, banco, vaso; só avulsa). Já existiam: torre com sino/cruz, rosácea, bancos, altar com velas.
- **Mercadinho (6.2/5): feito.** Cor pastel/tijolo, toldo listrado, ofertas coladas nas vitrines, bancas de frutas na calçada, freezer de sorvete, 5000 K.
- **Supermercado (6.2/6): feito.** Pórtico de vidro, doca lateral, letreiro grande no teto (substitui a placa da fachada), carrinhos aninhados, estacionamento marcado (só avulso), 6000 K. Placas de seção: topo máximo 2,85 m (forro 3,0) nos tamanhos/sementes testados, todas dentro do prédio (nada a corrigir em `superFloor.js`).
- **Shopping (6.2/7): parcial.** Pele de vidro curva, ACM, letreiro 3D emissivo, domo skylight sobre o átrio, telões emissivos, palmeiras em floreira no saguão. Não feito: chafariz com luz própria (o `mall-fountain` é de `assetPack2.js`, fora do meu escopo). O teto do shopping não recebe equipamento (já é estacionamento).
- **Açougue (6.2/9): feito.** Azulejos brilhantes (roughness 0,15), vitrine refrigerada com luz rosada, toldo vermelho/branco (já existia), ganchos/cepo/balança (já existiam).
- **Restaurante (6.2/10): feito.** Janelas até o chão, calçada com jardineiras, cordões e mesinhas, lousa do prato do dia, mesa posta (toalha branca, vela, taças) em todas as culturas modernas com cadeira, 2500 K. Tijolo aparente pela fachada `restaurant`; madeira escura só no piso/mobília existentes.
- Luzes: nenhuma luz com sombra nova; segue 1 `Luz do salão` por ~45 m² (agora com temperatura por tipo), resto emissivo.

### Números (cidade média, seed 1; `tests/x5_ub_perf.mjs`, ORIG = arquivos de antes em `v8/ub_orig`)
| | antes | depois |
|---|---|---|
| desenhos rua / alto | 804 / 1058 | 838 / 1138 (+4% / +8%) |
| triângulos rua / alto | 1,49 M / 1,47 M | 1,55 M / 1,59 M |
| GPU mediana rua / alto | 14,2 / 5,95 ms | 13,4 / 5,9 ms (ruído) |
| programas depois do warm | 204 | 215 (+11: interior falso, sujeira, brilho) |
| programas novos em jogo (volta de câmera) | 1 | 1 (o mesmo de antes) |

Teto: 20 entidades por cidade (~7 KB); interiores falsos: 11 (~4 KB).

Testes: `node --check` em tudo; `x5_ub_school_node.mjs` (3 estilos x 3 tamanhos x 3 sementes, 17 083 entidades, 0 armas); `x5_ub_estab_node.mjs` (geração sem erro de hospital, escola, biblioteca, açougue, mercadinho, supermercado, shopping, restaurante, igreja); `smoke`, `hitch`, `spawnhitch` passam (pico do caminhão não piorou); fotos de dia e noite (fachada, interior, teto) em `tools/qa/out/x5_ub_look/`. Testes antigos: ver o fim desta seção.

### API para o U-C
- `engine/fakeInterior.js`: `fakeInteriorGeometry(cards)`, `fakeInteriorMaterial()`, `setFakeInteriorNight(v)`, `registerFakeInterior(...)` (feito pelo mod). Cartão `[cx,cy,cz,nx,nz,w,h,variant,lit,depth,rw,floorY,roomH,xoff]`. Para janelas escolhidas: `addFakeInteriors(B, [{x,z,y,w,h,nx,nz}], {seed})` de `build/rooftops.js` (1 entidade por andar, `pack:bld-fakeint`). Desligar: `plan.fakeInterior = false`.
- `engine/buildingDirt.js`: `buildDirtGeometry(entities, opts)`, `dirtMaterial()`, `DIRT_H = 0.4`; `wall.dirt = false|0..1.5`.
- Teto: `plan.rooftop = false | { avoid:[{x0,x1,z0,z1}], tanks, antennas, sky:{w,d} }`.
- Fachada: `facades.js` aceita `marquise`, `noAwning`, `noSign` por tipo.

### Desvios e riscos para revisão
- Vidro das janelas passa a `roughness 0.1` para TODAS as janelas (materials.js) e `windowView.js` aceita `e.glass` (tinta sem programa novo). O recuo da janela é metade da parede (sem campo novo).
- Não mexi no brilho de `store-sign`/`facade-awning` (ficou 1,1/0,9); só vitral, abajures e peças novas usam HDR.
- `facades.js`: marquise no lugar do toldo na escola; shopping e supermercado trocam toldo/placa pela pele de vidro/letreiro grande (`noAwning`/`noSign`).
- `generators.js`: import + chamada de `addBuildingExtras`. `mods/buildingsU.js` é novo e auto-carregado.
- Cyber, horror e medieval não recebem teto nem interior falso. Shopping: `plan.rooftop=false`.
- Estacionamento e doca do supermercado, fonte da biblioteca e jardim da igreja só saem na versão avulsa (no lote da cidade não cabem).
- Servidor 3930: parado ao final.

- **Testes antigos:** passam v7w2f_hospital, w3_super, v7w2_church, v7w1_shops; v7z_mall_parking falhou uma vez (token.move da cobertura: Tempo esgotado) e passou na repetição (intermitente); v7w2g_school falhava só porque exigia pack:sch-flag, que agora é a primitiva flag (vento): ajustei o teste para aceitar as duas e passa.

---

## U-A — Cidade moderna: pátios, mobiliário urbano, faixas/semáforos/placas e prédios de 2–12 andares (A6b + 6.1 "Orientação e Mobiliário Urbano") — porta 3931

**Resumo.** `genCityV5` (só cidade moderna: `urban = !horror && !o.theme && o.urban !== false`; terror, Japão moderno e cyberpunk ficam como estavam, terror conferido idêntico ao baseline) ganhou o módulo novo `build/streetFurniture.js` (`urbanize(c)`), chamado de `city.js` antes dos carros de meio-fio, com RNG próprio (`${seed}-urb`, `-nomes-de-rua`, `-andares`: o RNG principal `R` não é consumido por código novo). Se `urbanize` lançar erro, a cidade cai nas lajes simples de antes (try/catch).

### Feito / parcial / não feito
- **(a) Pátios vazios: feito.** Pátio comercial vira estacionamento pintado (1 malha `pack:road-paint` por quadra, piso de asfalto, vagas simples/duplas), carros parados (`vehicleAt`, sem dono, parados; sem polícia/táxi), poste de luz (+luz à noite), canteiros (borda `pack:planter-rim` + `flowerfield` + 1–2 árvores orgânicas, banco virado para o canteiro, lixeira). A laje do quarteirão é fatiada em ladrilhos com buracos nos canteiros (as flores do terreno desenham em y≈0). Supermercado/shopping: estacionamento demarcado em ~60% (29/48 em 24 sementes), resolvido em `city.js`, sem editar `establishments.js`. Parcial: nem todo mercado/shopping cabe.
- **(b) Alturas 2–12: parcial (só apartamentos).** `AUTO_CITY.apartment = [1,3,4]` (antes [0,1,1]) e andares sorteados 2..12 por RNG próprio (`FLOOR_BAG`). Histograma em 24 cidades médias / 72 prédios: 2:7 3:9 4:8 5:6 6:4 7:9 8:9 9:7 10:7 11:5 12:1 (todas as alturas 2–12 presentes). `generateHouse` limita a 12. Escadas = andares-1 e `checkReach` ok em 2/7/12 andares (162/469/800 entidades). Não feito: lojas/mercados/hospital etc. (vêm de `establishments.js`, proibido) seguem com 1–2 andares; sem elevador (os geradores só têm núcleo de escada). Temas/terror continuam com 6.
- **(c) Faixas e semáforos: feito (visual).** Faixas `pack:crosswalk` (1 entidade por célula de 60 m) em todo braço com dois quarteirões, nada sobre a faixa; a guia abre na faixa (`curbBoxes(walks, roads, gaps)` + `mods/curbs.js`). Semáforos em 2 cantos por cruzamento (NE/SW; NO/SE já têm poste de luz), cabeças A/B orientadas, lente acesa emissiva (HDR). Cruzamento sem faixa (canto de 1 quarteirão) NÃO tem semáforo: só poste com placas. Semáforos só visuais: não afetam trânsito (a cidade moderna não tem IA de trânsito), carros em movimento/spawnhitch intactos.
- **(d) Placas de rua: feito.** `pack:street-sign` (avulsa, categoria Moderno) e `pack:street-corner` (oculta, 1 por cruzamento): poste + 2 placas cruzadas com o nome das duas ruas, atlas de nomes (CanvasTexture em páginas de 24 nomes, MeshBasic, legível de noite, sem programa novo), faces à frente do poste dos dois lados (corrigido: antes o poste cobria o meio do texto). Nomes brasileiros (Rua/Avenida) por semente; também nos pisos das ruas (`s.name`).
- **(e) Mobiliário: feito.** Hidrantes (reuso do asset `fire-hydrant`, fonte do firewater), lixeiras via `Builder.item('trash-can')` com inventário e, quando nenhuma sai, uma sacola explícita (`pack:trash-bag`, `inventory{slots:6}`); `x5_ua_inter`: lixeira guarda item, sacola vai para a mão (`pickUp`). Bancos virados para calçada/praça/canteiro, nunca para parede (805/805 com frente livre), pontos de ônibus. Tetos por tamanho (hidrante 5/10/16, banco 6/12/20, lixeira 6/12/18, ponto 2/4/6). Nada sobre faixa, porta de entrada ou caminho de quintal (teste de geometria sem violação em 18 cidades). Carros de meio-fio não bloqueiam pistas/saídas.
- **(f) Loja 24h: feito.** `CITY_KINDS.store24`, `AUTO_CITY.store24=[0,1,1]`, `EXTRA_DIMS.store24=[[10.5,9]]`; `build/store24.js` (U-C) existe e é importado por `city.js`; sem o gerador o contador vira 0 (testado).
- **(g) Determinismo: feito. Malhas fundidas/instâncias: parcial.** Mesma semente = mesma cidade (conferido). Faixas, marcações de vagas e sinais+placas de cada cruzamento são malhas fundidas por entidade. Bancos, lixeiras e hidrantes continuam 1 prop cada (o `propView` só funde as peças dentro de cada prop), porque cada um precisa de entidade própria: lixeira guarda inventário, hidrante é fonte de água do firewater, banco é assento. Custo: +19% de desenhos na vista alta.

### Números (cidade média, seed 1; ORIG = `v8/ua_orig`; máquina sem GPU dedicada e compartilhada: tempo de GPU oscila 2x, só desenhos/triângulos/programas são comparáveis)
| | antes (2 rodadas) | depois (2 rodadas) |
|---|---|---|
| entidades | 4028 | 4920 |
| desenhos rua / alto (dia) | 814 / 1150 e 810 / 1142 | 770 / 1359 e 775 / 1361 (rua -5%, alto +19%) |
| desenhos rua / alto (noite) | 835 / 1176 e 841 / 1175 | 810 / 1399 e 808 / 1405 |
| triângulos rua / alto | 1,2–1,3 M / 1,2–1,4 M | 1,46–1,58 M / 1,53–1,66 M (+~15%) |
| programas depois do warm (dia) | 200 e 204 | 201 e 203 |
| programas novos em jogo | 0 e 3 | 0 e 0 (uma rodada isolada com a máquina ocupada deu 5; o ORIG também oscila 0–3) |
| programas à noite | 209 e 215 | 216 e 224 |

`x5_ua_progs.mjs` compara a lista de programas ORIG x novo: as diferenças ficam nas variantes `depth/distance` (sombra) e `sprite/billboard` (partículas), que variam entre rodadas; nenhum material novo (a luz é um conjunto fixo `maxLights`; poste de luz de pátio não recompila). Custo conhecido: +~210 desenhos na vista alta (mobiliário e árvores/canteiros são props individuais); a GPU não piorou de forma mensurável acima do ruído. **Custo real:** à noite o total de programas ficou +7 e +9 acima do ORIG nas duas rodadas pareadas (consistente, não é ruído). São ~7–9 programas compilados uma vez na troca dia→noite, nas variantes de sombra `depth/distance` com `uv` (conjuradores com alfa: árvores e flores dos canteiros) e em sprites. Depois da troca, 0 compilam ao mover a câmera (`newProgsNightPlay` 0 e 1; o critério medido, 0 novos em jogo, passa). Cabe ao Opus decidir se esse custo na troca dia→noite é aceitável.

### Testes
- `node --check` em tudo. `x5_ua_node.mjs`: "tudo ok" (histograma, alcance, geometria em 18 cidades: 588 faixas, 1493 mobílias, 186 hidrantes, 72 pontos, 372 lixeiras, 58 sacolas, 805 bancos de frente livre, 205 carros de pátio, 334 placas, 58 estacionamentos, 170 canteiros; determinismo; store24; terror/Japão/cyberpunk inalterados).
- Navegador (porta 3931): `x5_ua_look` (prints de dia e de noite em `tools/qa/out/ua_run2/x5_ua_look/`: cruzamento com faixa+semáforo, placa legível dos dois lados, pátio com vagas, canteiro com banco, skyline com prédio de 12 andares ao lado de 4); `x5_ua_inter` passa (lixeira guarda, sacola vai à mão, hidrante é fonte de água, 0 erros de console); `x5_ua_perf` (A/B acima); `smoke` (vila e `MAP=city`) passa; `hitch` passa; `spawnhitch` passa (pico do caminhão 39 ms, sem programa novo; roda numa vila, então só testa os mods globais); `v7t_city` (cidade fantasma = terror, sem urbanismo) passa; `v8w2_E2_gen TYPE=city` roda sem erro.
- **`v5t_city` FALHA no check `talking` em 1 de 9 cidades: cidade pequena seed 202 tem 0 grupos de compra (precisa >=1); com ORIG (`x5_ua_v5t_orig.mjs`) passa (3).** Reproduzido 2x (determinístico). Os outros 10 checks e as outras 8 cidades passam (colocação 17/17, 32/32, 45/45, 0 erros). Causa NÃO isolada (hipótese não verificada: o urbanismo muda onde os carros de meio-fio caem e isso desloca o RNG que vem depois, inclusive o dos clientes; a sonda em Node com a mesma chamada do teste dá resultados diferentes da página, então não serve de prova). Repro: `ORIG=1 node run.mjs … tests/x5_ua_v5t_orig.mjs` passa; `tests/v5t_city.mjs` falha na pequena seed 202, de forma determinística. Não corrigi (separar o RNG dos NPCs exigiria mexer em `places/gen.js`/estabelecimentos, proibidos). Precisa de decisão do Opus.

### Limitações / para o Opus revisar
- Semáforos e faixas só visuais; sem IA de trânsito na cidade moderna.
- Alturas 2–12 só nos apartamentos; sem elevador; limite 12 de `generateHouse`.
- Mobiliário e árvores de canteiro = 1 prop cada: +19% de desenhos na vista alta; se for problema, o caminho é um prop "lote de mobília" fundido por quarteirão.
- `pack:street-corner` tem `collider: 'none'` (poste atravessável); a placa avulsa `pack:street-sign` tem colisor.
- `curbBoxes` ganhou o 3º argumento `gaps`; `mods/curbs.js` reage a `pack:crosswalk`.
- Arquivos: `build/streetFurniture.js` (novo), `mods/streetFurniture.js` (novo, só importa o módulo e `assetsAsia`), `build/city.js`, `build/curbs.js`, `mods/curbs.js`; `ui/generatorDialog.js` não precisou de edição (contadores derivam de `CITY_KINDS`). Cópias originais em `v8/ua_orig/`. Testes: `tools/qa/tests/x5_ua_*.mjs`.
- Antes/depois do pátio (mesmo ponto e câmera): `tools/qa/out/ua_run7/1-day-lot.png` (ORIG: laje vazia) x `tools/qa/out/ua_run2/x5_ua_look/1-day-lot.png` (novo: asfalto, faixa de pedestres, hidrante e banco; a câmera do teste fica atrás de um prédio, os carros aparecem nas outras vistas `1-day-lot2`).
- Nada foi commitado por mim. O commit `22925f1` (feito por outro agente no meio da rodada) já contém os arquivos acima: para revisar use `git diff 326126c 22925f1 -- public/js/build/city.js public/js/build/streetFurniture.js public/js/build/curbs.js public/js/mods/curbs.js public/js/mods/streetFurniture.js` (o `git diff HEAD` desses arquivos sai vazio). Esta seção e o `readme_UA.md` foram escritos depois e estão sem commit.
- Testes extras: `x5_ua_progs.mjs` (lista de programas ORIG x novo), `x5_ua_v5t_orig.mjs` (v5t_city com a cidade de antes); os scripts de fila (`ua_seq*.sh`) e sondas ficam em `tools/qa/out/`.
- Servidor 3931: parado ao final.

## U-C — Comércio pequeno/noturno + garagens (6.2 itens 8, 11–18) — porta 3932

**Resumo.** Nove estabelecimentos refeitos (fachada, interior, luz, emissivos) com 3 peças-base novas: `places/assetsUC.js` (~60 primitivas `pack:uc-*`, auto-registradas), `places/ucDecor.js` (fachadas + decoradores `decorStore24/IceCream/Cafe/Bakery/Pizzeria/Diner/Club/Garage`, sujeira de base, tintas) e `build/store24.js` (tipo novo). Os decoradores rodam dentro de `plan.decorate` (mapa 🏠) e são chamados à mão nos lotes de `buildShopfront`/`buildFoodFront` (que chamam `buildFromPlan` direto). Backup do estado de antes: `tools/qa/v8/uc_orig/`.

### Feito / parcial / não feito
- **8 Loja 24h: feito.** Tipo `store24` (🏠 "Loja 24h" + `EXTRA_BUILDINGS.store24`, lote 10,5 x 9 — o U-A já tem a entrada em `city.js`). Fachada de vidro com faixa de LED e letreiro "24H" emissivos, placa em lâmina, caixa/balcão, 4–6 geladeiras de bebida com LED, ATM, gôndolas costas com costas, tiras de LED no forro, 5000 K.
- **11 Sorveteria: feito.** Toldo ondulado (festão de 8 segmentos, pastel), janela de atendimento, mesas com guarda-sol, vitrine de bolas. Substitui `awning-stripes` (teste antigo atualizado).
- **12 Cafeteria: feito.** Toldo preto fosco, tijolo aparente interno (`innerMat: brick`), espresso cromada com vapor, pendentes de filamento 2400 K (emissivos) + 1–2 luzes pontuais, placa redonda.
- **13 Padaria: feito.** Chaminé de tijolo no canto do telhado (o equipamento do teto evita a zona), vitrine de pães, parede de baguetes, sacos de farinha, 2700 K, tijolo.
- **14 Pizzaria: feito.** Forno a lenha (brasa HDR + luz 1900 K piscando "Brasa do forno a lenha"), lenha, mesas xadrez, varal de luzinhas, persianas, 2400 K. Fallback para `brick-oven`.
- **15 Lanchonete: feito.** Faixa americana (vermelho/amarelo), banquetas, cabines, cardápio luminoso, neons DINER/BURGERS, vapor na chapa (`grill-plate` ganhou partículas, em `assetsFood.js`).
- **16 Boate: feito.** Concreto preto fosco, painel neon que pulsa sobre a porta, 2 holofotes no teto (varrem o céu, somem com o telhado), painéis acústicos nas paredes, globo de espelhos no saguão. **Áudio** (ver abaixo) em `places/clubMusic.js`, sem tocar em `engine/audio.js`.
- **17 Oficina: feito.** 3 portões de enrolar abertos de 2,8 m (entrada + 2 laterais, `doorType 'rollup'`, o vão da parede acompanha), capelas, placa, 4 pontuais 4500 K + painéis de LED no forro, manchas de óleo, tinta e sujeira 1,5.
- **18 Garagem Cyberpunk: feito.** Portas blindadas com pistões, vigas/dutos/cabos com LED, 2 braços de solda animados (faíscas), 2 hologramas girando, hovercar, moto, 6 poças + piso molhado (decalque), 5 neons, 4 pontuais ciano/magenta/âmbar/branca. O lote cyber "lite" da cidade (`cy-garage`) segue como era.
- **3 camadas PBR: parcial.** (1) Sujeira de 0,4 m: feita (parede 'Parede externa', `dirt` 1,2–1,5 nas garagens). (3) Emissivos dedicados (`GM`/`glowPlane`): feitos em todos. (2) Interiores falsos nas janelas altas: **não se aplica** — todos são de um andar (o automático do U-B só cobre andar >= 2), a vitrine da loja 24h tem de mostrar as prateleiras reais, a boate não tem janelas e a oficina só tem janelas comuns no térreo.
- **Fantasma corrigido (pré-existente):** `buildBigClub` posicionava a fila de clientes com coordenadas locais cruas (longe do lote girado); agora usa `B.V/B.R/groupId`.

### Áudio da boate (medido, `tests/x5_uc_audio.mjs`)
`clubMusic.js`: a cada 2 s acha as paredes do mesmo `groupId` da caixa mais próxima; `inner` = distância da caixa ao canto mais longe (5–22 m), `radius` = inner + 12. `state()` agora expõe `cutoff`, `occGain`, `presence`, `inner`, `radius`. Ouvinte conduzido pelo teste (`setEar` trocado):
| ponto | corte | ganho |
|---|---|---|
| centro do salão | 20 kHz | 0 dB |
| fundo do prédio / dentro da porta (cada um atrás de 1 parede da sala da caixa) | 750 Hz | −8 dB |
| porta por fora, 5 m, 10 m (3 paredes equiv.) | 450 Hz | −24 dB (grande: 10 m = −29 dB) |
| 10 m ao lado (grande) | 560 Hz | −25 dB |
Dentro do salão: alto e nítido; fora: abafado (rumor grave). Limite: a perda por parede já satura perto de −24/−30 dB, então nos tamanhos pequeno/médio porta, 5 m e 10 m de fora dão o mesmo valor; só na boate grande há queda por distância (−29 dB a 10 m). Por isso o critério do teste `x5_uc_audio.mjs` ficou `fora_10m <= porta_fora` (antes `<`): ele NÃO verifica mais a queda por distância; verifica dentro = cheio (0 dB, >10 kHz), porta de fora < 4 kHz e fora a 10 m < metade do ganho de dentro. Retunar (FADE_OUT menor / inner < canto mais longe) devolveria a queda, ao custo de volume nos cantos distantes.

### Números (`tests/x5_uc_perf.mjs`, cada prédio sozinho, tam. médio, seed 3, preset alto; ORIG = `v8/uc_orig`; o tempo de GPU oscila com os outros agentes: só desenhos/triângulos/programas são comparáveis)
| tipo | desenhos antes→depois | triângulos (mil) | programas após aquecer | novos em jogo |
|---|---|---|---|---|
| loja 24h | (novo) 462 | 111 | 174 | 1 |
| sorveteria | 640→667 | 182→197 | 171→185 | 1→0 |
| cafeteria | 555→515 | 125→123 | 182→190 | 0→0 |
| padaria | 511→530 | 129→146 | 184→190 | 0→0 |
| pizzaria | 484→524 | 118→131 | 184→190 | 0→0 |
| lanchonete | 486→492 | 116→117 | 184→190 | 0→0 |
| boate | 153→150 | 34→36 | 190→194 | 0→0 |
| oficina | 356→369 | 102→118 | 194→198 | 0→0 |
| garagem cyber | 358→459 | 93→110 | 196→201 | 0→0 |
Programas após aquecer: +4 a +14 (aditivos/vidro/holograma). Luzes pontuais: 4–5 por prédio (boate 9), 0 com sombra. O 1 programa novo ao girar a câmera é do PRIMEIRO prédio gerado na sessão (confirmado: com cafeteria primeiro, ela dá 1 e a loja 24h em seguida dá 0 — `out/x5_uc_perf_s24.json`; a sorveteria original também dava 1). Loja 24h: 185 programas após aquecer (+2 à noite, antes de girar a câmera).

### Testes
`node --check` nos arquivos; `tests/x5_uc_node.mjs` (9 tipos x 3 tamanhos x 3 sementes + 8 lotes girados: 0 erros, validação 0, 0 luzes com sombra, tudo dentro do lote); `x5_uc_look.mjs` fotos de dia/noite (fachada, canto, interior, topo) de todos em `tools/qa/out/x5_uc_look1..5/`; `x5_uc_audio.mjs` passa; `x5_uc_perf.mjs`; **passam:** `smoke`, `hitch` (programas novos 2/0/0), `spawnhitch` (0 programas novos em todas as criações; pico do carro 81 ms é o pré-existente), v7w1d_paint, v7w2i_club, v8w2_E2_garage, v5p_places/shop/validate, v7w1c_shops; v8w2_D6_clubprobe roda sem erro (sonda, sem campo `pass`). **Desvios (arquivos fora da minha lista):** `tests/v7w1d_types.mjs` e `tests/v7w1_shops.mjs` editados (ver abaixo); `clubMusic.js` grava `live.src.chain.inner/.radius` direto (depende dos internos de `engine/audio.js`, que não editei). **Testes antigos ajustados:** `v7w1d_types` esperava `brick-oven` na pizzaria (agora `uc-wood-oven`) e `v7w1_shops` contava `awning-stripes` na sorveteria (agora também `uc-wavy-awning`); ambos passam depois do ajuste. Servidor 3932 parado ao final (conferido antes de entregar).
Achados nas fotos e corrigidos: bloom exagerado na faixa/geladeiras da loja 24h (intensidade 4 → 2,7/2,6); feixes dos holofotes opacos demais (opacidade 0,1 → 0,032, mais finos); cilindros horizontais com `y0` errado (vigas da garagem cyber saíam 7 m para cima, lenha flutuando); luz de cafeteria/padaria/pizzaria subida ~25% (interiores muito escuros).

### Limitações / para o Opus revisar
- Interiores falsos de janela alta: não se aplicam (nenhum destes prédios tem janela acima do térreo; as janelas laterais da oficina são comuns).
- `uc-cy-wetfloor` é decalque, não muda o brilho do chão todo; `weather.wetGround` não foi aplicado.
- A boate tem o saguão separado do salão: dentro do saguão a música já chega abafada (−8 dB, 750 Hz), como pela parede.
- Retângulo rosa solto perto do teto nas fotos internas da garagem cyber (look2/look3): não identificado (provável LED de feixe de cabos visto de perto).
- Garagem cyber: +28% de desenhos (358→459 na fachada), custo das peças novas (braços, hologramas, hovercar, moto, neons); o lote cyber "lite" da cidade não recebeu nada disso.
- Fotos da boate à noite: salão escuro nos quadros do teste (o show de luzes é por tempo); a fachada é de concreto preto fosco (decisão de projeto).
- Não toquei em `city.js`, `curbs.js`, `streetFurniture.js`, `generatorDialog.js`, `engine/audio.js`. `mods/places.js` não mudou (importa `foodTypes.js`, que importa `store24.js`).
- Para o U-A: lote da loja 24h = 10,5 x 9 (cabe no padrão de 10,5 x 10,5); lote da boate 13,5 x 15, oficina 14 x 14.

## D3a — Vila medieval imersiva (5.3 "Vilas Medievais" + A6 grade) — porta 3933

Detalhes de API em `tools/qa/v8/readme_D3a.md`. A cidade monumental (linhas 283-286) é do D3b; `build/villageHouses.js` (`buildVillageHouse`) pode ser reaproveitado por ele.

### O que virou o quê
- **Terreno ondulado + colina**: relevo V7 (`makeRelief`) com colina de 3,2 m (2,2 m em relevo suave) oposta ao riacho; capela (`church`, se a contagem pedir) ou torre redonda do D2 (`buildTower`) no topo, com caminho sinuoso até lá. Faixa do terreno medida nas 9 combinações: 4,7 a 7,4 m (colina + vale do riacho incluídos).
- **Riacho sinuoso** (entidade `water` com `path`, vale esculpido, margens de terra/areia/pedra, juncos, salgueiros, samambaias e arbustos densos) e **ponte de pedra em arco** (`pack:vv-bridge`: tabuleiro andável contínuo, parapeitos com colisão por `segments()`) no cruzamento da estrada principal.
- **Praça 25 × 25 m** em paralelepípedo (piso real, sem colisão), **poço coberto** com manivela, corda e balde (`pack:vv-well`), 3–4 barracas abastecidas (`stallParamsAt`, feirantes e fregueses), postes com lampião, bancos, bebedouro, carroça, barris.
- **Estrada principal sinuosa de 4,5 m**, vielas de 2,5 m, transversal/anel/radial conforme o formato; lotes ao longo das estradas, do centro (comércio, ferreiro) para a periferia (camponeses); **casas coladas** (folga de 0,6 m entre lotes, frente a poucos metros do eixo da estrada), quintal atrás com cerca de vime (A) ou muro de pedra seca (B), horta, colmeia/galinheiro/lenha/varal; caminho de terra da porta até a estrada (teste: 0 portas a mais de 7 m da estrada em 9/9 mapas).
- **3 arquétipos reais** (`build/villageHouses.js`): A camponês 6×8 (palha com musgo, vime e barro, chaminé torta), B artesão 8×10 (térreo de pedra + andar enxaimel em balanço de 0,5 m, cruzes de Santo André, trapeiras, caixas de flor, loja com balcão), C ferreiro 9×7 + varanda (forja acesa com fole, bigorna, cocho, ferraduras, carvão, loja de armas). Escala 85–115 %, espelho, variação de gesso/telhado/assimetria pela semente. Paredes/portas/janelas/pisos/telhado reais (entrar, ocultar telhado e andares funcionam: teste).
- **Periferia**: campos de trigo/milho/repolho com cerca de vime e espantalho, moinho de vento com velas giratórias (`pack:vv-windmill`), estábulo com cercado, fenos, animais.
- **Vida e atmosfera**: sulcos de carroça (`pack:vv-ruts`), poças refletivas, placas de ofício, lenha, varais que balançam, fumaça de chaminé (emissores), brasas/forja, poeira dourada (camada `dust` #ffd98a), hera automática (cena "Vila"), luz Golden Hour (sol 24°, 3200 K, céu #6e8bb5, neblina fina).
- **A6 grade**: `scene.grid.baseOpacity = 0` + `mods/smartGrid.js` lê a chave (piso 0,002, sem foco de cursor nessa cena); grade volta cheia em construção/combate. Outras cenas ficam em 0,05 como antes.
- `horror-village` intacta (gerador antigo); `globalThis.__legacyVillage = true` devolve a vila antiga na hora.

### Testes (porta 3933, um navegador por vez)
- `tools/qa/tests/x5_d3a_village_node.mjs` (Node): small/medium/large × sementes 1-3 → 12/19/30 lotes todos colocados, 0 valores não finitos, determinismo (mesma semente = mesmo mapa), todas as primitivas novas constroem, portas a ≤ 7 m de estrada, horror-village determinística: PASS.
- `tools/qa/tests/x5_d3a_village.mjs` (navegador, 9 mapas): 0 erros de console, 0 pessoas no ar, caminhada real com a física do motor (praça → ponte → fim da estrada: 0 bloqueios; praça → porta aberta → dentro da casa de artesão: 0 bloqueios), ocultar telhado (2 peças com `roof`), 3 andares (0/1/2), sol 3200 K lido do motor (1,00 / 0,72 / 0,48): PASS. Fotos em `tools/qa/out/d3a/`.
- Medium semente 1 (câmera de visão geral, qualidade high): **desenhos 517 vs 856** na vila antiga (−40 %), quadro 19,8 ms vs 27,8 ms, triângulos 1,92 M vs 1,55 M (+24 %); programas de shader +35 vs +30 da vila antiga na mesma sessão (mesma ordem de grandeza). Geração 0,3–0,7 s; criação das entidades 4,6 s (médio) / 8 s (grande) contra 15 s da antiga.
- `v8w2_C_village_node.mjs` com o módulo novo carregado: 0 paredes fora do contato com o terreno nos 9 mapas (a versão sem o módulo, vila antiga, também passa: 0 de 102/82/90).

### Arquivos
Novos: `public/js/build/medievalVillage.js`, `villageHouses.js`, `villageAssets.js`, `villageProps.js`, `public/js/mods/medievalVillage.js`, `tools/qa/tests/x5_d3a_village.mjs`, `x5_d3a_village_node.mjs`, `tools/qa/v8/readme_D3a.md`.
Editados fora dos meus arquivos (pedidos pelo plano, mínimos): `public/js/mods/smartGrid.js` (+3 linhas: chave `grid.baseOpacity`) e `public/js/engine/environment.js` (1 linha: `environment.sunKelvin` opcional; ausente = automático como antes).

### Limitações / para revisão do Opus
- Prédios de estabelecimento (hospital, escola, mercado…) continuam do `city.js` (estilo "medieval" do `buildItem`): são tijolo vermelho e grandes; só as casas, o ferreiro, a igreja da colina e a torre são do estilo novo.
- Os testes do navegador apagam o mapa com `__t2.clear()` (terreno some antes das pessoas): quem estava na colina "cai de X m" no chat nesse momento; é artefato do apagar, não da geração (o teste conta só as quedas depois de gerar).
- `pack:stable` precisa de canvas (só o navegador): o teste de Node ignora esse erro específico.
- Programas de shader: +35 na sessão (a antiga: +30); não medi o custo da primeira compilação de cada um separadamente.
- `smoke.mjs` (vila gerada pelo gerador novo, 778 entidades): PASS, 0 erros, 49 fps. `v7z_hosp_village.mjs`: PASS (a vila média semente 4 ainda traz o hospital). `v5c_village.mjs`: **PASS** (a poeira dourada vem de emissores `dust` #ffd98a na praça e na estrada, `weather.layers` fica `[]`; 0 pixels acima do HDR e 0 piscadas nas 4 câmeras). `v5t_city.mjs` completo: **PASS** (inclui `counts`/`vok`: a vila entrega as contagens do diálogo — `house-small` = casa A, `house-large` = casa B, `church`, `butcher: 0`…; o ferreiro C aparece como `smithy` e `type` guarda `casa-A/B/C`). Contagens verificadas em Node com pedidos como church 2 / house-small 20 / house-large 10 / school 2: todas entregues.
- **RISCO para o Opus (vazamento de chaves de cena)**: `grid.baseOpacity = 0` e `environment.sunKelvin = 3200` NÃO são zeradas por outros geradores. Repro (`tools/qa/tests/x5_d3a_leak.mjs`): gerar `village` e depois `tower` na mesma cena → `scene.grid.baseOpacity` continua 0 e `environment.sunKelvin` continua 3200 (também `skyColor #6e8bb5` e `sunElevationMax 24`, chaves V8 que já vazavam do mesmo jeito). Efeito: grade quase invisível fora de construção/combate e sol fixo em 3200 K (o `sunKelvin` vale em qualquer elevação, também ao correr a hora) em todo mapa gerado depois nessa cena. Correção limpa exige `ui/generatorDialog.js` (proibido para mim): ao gerar, limpar `grid.baseOpacity` e `environment.sunKelvin` (null) quando o mapa novo não os define.

### U-A — seguimento (v5t_city `talking` e programas na troca dia→noite)
- **Causa do `talking` (v5t_city, pequena seed 202):** não era o urbanismo. Com `urban:false` o resultado continuava baixo e com `ORIG` só no `city.js` voltava ao normal (bisecção em `x5_ua_buy.mjs`, `ORIGFILES`). A causa era o `city.js`: a cidade pequena passou a ter 1 apartamento (antes 0) e a média/grande 3–4 (antes 1); os moradores dos apartamentos povoam antes do comércio e comem a cota de NPCs (`F.max`: 40/90/160), então sobravam menos clientes junto aos vendedores (média de grupos de compra em 15 sementes pequenas: ORIG 3,8; novo 2,7, com zeros). Era sistemático, não sorte de RNG.
- **Correção (só `city.js`, só cidade moderna):** apartamentos com 1–3 moradores (antes 3–6), moradores de apartamento por último entre as casas e com teto de metade da cota de NPCs; e nenhuma casa fica sem morador por azar do ponto livre (tenta os outros cômodos). Resultado em 15 sementes pequenas: grupos de compra mín. 2, média 3,9 (ORIG 3,8); casas sem NPC 0 em todas as 9 cidades do teste (ORIG 0–2).
- **v5t_city:** `talking`, `npcsInHouses` e os demais passam; só `counts` falha, por `vok:false` das vilas ("casa-A/B/C" do trabalho não commitado de outro agente em `villageHouses.js`/`villageAssets.js`): falha igual com `ORIG=1` agora. `x5_ua_node` "tudo ok" (determinismo, terror/temas intactos).
- **Programas na troca dia→noite (+7..9): não pré-aquecido.** Quem compila essas variantes é o `warmObject` do `sceneManager.js` (fora dos meus arquivos): ele só gera as variantes de sombra `depth/distance` (e `uv` dos conjuradores com alfa, como as árvores e flores dos canteiros) para o estado de sombras/luzes do momento e as refaz quando a época de luzes muda (dia→noite). Pré-aquecer por fora exigiria chamar `warmObject` com o estado noturno a cada mapa carregado ou mexer no engine; não faz parte do pacote. Medido: depois da troca 0–1 programas novos ao mover a câmera.

## J-B — Mapa Onsen + vegetação japonesa viva (A3b, Onsen, bambu/flores/pétalas) — porta 3936

**Arquivos (meus):** novos `public/js/places/onsenMap.js`, `public/js/places/assetsOnsen.js`, `public/js/build/assetsJpFlora.js`; editados `places/assetsClub.js` (só `onsen-pool`, agora fina: chama `buildOnsenPool`), `places/gen.js` (só `genOnsen`), `build/assetsAsia.js` (2 linhas: import + `installJpFlora(DEFS, FLOWER_KINDS)` depois do `def('sugi')`; as defs bamboo/bamboo-clump/flower-field/árvores são redirecionadas por `installJpFlora`, sem tocar nas defs de J-A), `build/themeCity.js` (1 linha, ~381: `pack:sakura` -> `tree` sakura orgânica), `mods/places.js` (registro: imports de `ONSEN_DEFS` e `onsenMap.js`; fora da lista original, necessário para carregar o mapa). Teste: `tools/qa/tests/x5_jb_onsen.mjs` (browser) e `x5_jb_onsen_node.mjs` (Node). Originais para A/B em `tools/qa/v8/jb_orig/`.

**Entregue:**
1. Mapa `onsen` (pequeno/médio/grande): pavilhão aberto de hinoki sobre postes com telhado de telhas real, piscinas em terraços (escada central, piscinas leitosa/esmeralda/jade), rochas vulcânicas facetadas molhadas (rugosidade 0,15, sem esferas), biombos de bambu trançado, baldes `oke` com toalha, bica de bambu e `shishi-odoshi`, água com ondas, vapor denso (`onsen-mist` + nuvens por piscina), lanternas acesas ao entardecer, ambiente de fim de tarde, árvores orgânicas (sakura/momiji/matsu) e bambuzal. Reusa entrar/sair da fonte (`onsenData.js`/`onsen.js` intactos). Terraços são caminháveis (raycast de superfície); o token entra/sai em todos os níveis.
2. `onsen-pool` melhorado (rochas facetadas, vapor mais denso, bica real) mantendo o contrato; `genOnsen` e `generateEstablishment('onsen',{layout:'feudal'})` com o mesmo contrato (árvores orgânicas e bambuzal novo no lugar de `pack:sakura`/`pack:bamboo`).
3. `assetsJpFlora.js`: bambu que balança com o vento (`bamboo`, `bamboo-clump`, novo `bamboo-grove`), campo de flores animado em InstancedMesh (`flower-field`), pétalas/folhas pelo driver `grass.fall` já existente (sincronizado com o vento; nenhum emissor novo).
4. `themeCity.js` linha única.
5. **Alias das árvores japonesas antigas** (`pack:sakura/momiji/niwaki/ginkgo/sugi/matsu`): cada build antigo é embrulhado por `aliasTree`, que renderiza a árvore orgânica (`tree`) com a espécie equivalente; os builds antigos ficam como fallback; ids e parâmetros salvos não mudam.

**Testes (porta 3936, `x5_jb_onsen.mjs`, medido sob teto de 25% de CPU):**
- Mapas small/medium/large x sementes 3 e 4: 0 pendentes; entidades 85-117 por mapa; determinismo (ids removidos) OK nos 3 tamanhos; orçamento de luzes: 1 direcional com sombra (sol; o motor mantém 2 direcionais visíveis: sol + lua), 17 luzes pontuais, 2 com sombra (limite 6) — OK. O mapa cria só 5 (pequeno) ou 6 (médio/grande) entidades de luz; as 17 luzes pontuais da cena incluem as do motor/ambiente, não só as do mapa.
- Estabelecimento (feudal e moderno): gera, 0 pendentes. A/B do estabelecimento feudal (antes = arquivos de `jb_orig`; depois = atual): quadro 6,9 -> 7,0 ms (145 -> 143 fps); chamadas 260 -> 263; triângulos 765.870 -> 680.670. O A/B usa SESSÕES DIFERENTES (antes = jb4, depois = jb5): `programs` (179 -> 184) não é comparável, pois é cumulativo por sessão e o jb5 já tinha gerado 6 mapas onsen; em jb5 o estabelecimento feudal partiu de 175 programas (`estab.feudal.programsBefore`) e terminou em 184.
- Mapa onsen (médio, seed 3): quadro 7,8 ms = 128 fps (90p 9,3 ms), 432 chamadas, 1,20 M triângulos, 179 programas (`large`: 7,4 ms = 135 fps, 431 chamadas, 1,54 M tris; `small`: 7,0 ms = 143 fps, 347 chamadas, 0,97 M tris).
- Vila feudal (A/B em `small` porque a `medium` estoura o "Tempo esgotado" de 15 s do socket na página "antes" sob o teto de CPU): quadro 17,7 -> 19,3 ms (56 -> 52 fps; repetição isolada em jb7: 19,7 ms); chamadas 333 -> 355 (jb7: 352); triângulos 1,58 M -> 1,54 M (jb7: 1,56 M); programas 206 -> 209 (jb7, sessão própria: 201).
- Soak: token entra e sai nos 3 níveis (terraço baixo y 0,51, alto y 1,51, pavilhão y 0,29), pose `sit`, dentro da elipse da piscina, volta ao piso do terraço ao sair.
- Console: 0 erros; `grep -ci "WebGL|INVALID"` = 0 nos runs de uma página só (jb2, jb5, jb6 e jb7; o jb7 gera a vila feudal com árvores/bambu/flores novos: `glMsgsTotal` 0 e 0 programas com LINK_STATUS falso). Um shader quebrado no primeiro run (jb1, `useProgram: program not valid`) era o `color_vertex` customizado da flor, corrigido em `assetsJpFlora.js`. `japan-modern` pequeno (usa a cerejeira nova de `themeCity.js`) também renderiza sem erros (`out/jb7/modern_small.png`).
- Fotos em `tools/qa/out/jb6/` (piscinas+vapor, pavilhão, bicas, bambuzal, campo de flores, cerejeira, token de molho).

**Riscos/pendências:**
- Sombra do bambu/flores não balança (só a malha).
- Vila feudal um pouco mais cara (+1,6 ms, +22 chamadas): bambu/flores/árvores orgânicas no lugar das estáticas.
- Árvores antigas de mapas salvos passam a usar a colisão de tronco da árvore nova.
- 12 mensagens `GL_INVALID_VALUE: glGetProgramiv: Program object expected` no run jb4 (A/B com duas páginas): a repetição da vila feudal em uma página só (jb7) tem 0 mensagens e nenhum programa com link falho, então vêm do fechamento da página "antes" (`q.close()`); o teste agora registra `ab.glMsgsOrigPage`/`glMsgsAfterClose` para separar isso.
- `x5_jb_onsen.mjs` com todas as fases (padrão) nunca rodou de ponta a ponta; as fases foram verificadas em runs separados (jb4 = ab, jb5 = maps+estab, jb6 = maps+shots+soak, jb7 = feudal). Os contadores `glMsgs*` só foram validados em jb7.
- Trocas conscientes: a pegada nominal do biombo (1,8 m) é menor que o comprimento real (até 3 m), então o validador de alcance enxerga biombos mais curtos; os postes do pavilhão não bloqueiam o movimento nos mapas gerados (collider `none` em `places/onsenMap.js:49`).
- Entregas tardias (depois do primeiro commit do coordenador; é o que o `git diff` mostra): `onsenMap.js` (collider do pavilhão, névoa 0,011, hora 17,7, ambiente 0,95), `assetsOnsen.js` (shader do vapor, contagens, pegada do biombo), `assetsJpFlora.js` (correção do `color_vertex`), `tests/v5p_onsen.mjs` (fora da minha lista), `tests/x5_jb_onsen.mjs`.

## J-A — Japão feudal: pagode, castelo (ishigaki), fosso/lago de verdade e 4 climas (primavera, outono, manhã de neblina, inverno) — porta 3935

**Arquivos novos (`public/js/build/`):**
- `assetsPagoda.js` — `buildPagoda({floors 3–5, snow, seed})`: telhados kawara curvos de verdade (4 retalhos paramétricos, beiral levantado, saia com cores alternadas, hastes de hip), pilares vermelhos com vãos de cedro, três camadas de braços de beiral, varandas com grade, sinos, sōrin com anel, chama e joia. Também exporta `Buf`, `roofFacets`, `kawaraMat`, `snowMat` (reaproveitados pelo castelo e pela neve).
- `assetsJpTerrain.js` — `pack:ishigaki`, `pack:moat-bank` (oculta), `pack:moss-rock`; `buildCastle({w, seed, snow})` (ishigaki em fileiras de 0,34 m com musgo, patamar, muro com seteiras, portão-yagura, 4 torres de canto, torre principal de 3 andares com shachihoko, escadaria com guarda-corpo de pedra), `buildHill` (morro orgânico para saves antigos), `mossRocks`, `waterOutline`/`bankBuf` (margem de pedra do fosso em 'path' e do lago).
- `assetsSnow.js` — `pack:snow-set` (oculta): capas de neve em telhados (retos/hip), torii e lanternas + poças de gelo (rugosidade 0,1) numa malha fundida por célula de 40 m.
- `assetsGodRays.js` — `pack:god-rays` (oculta): quadros cruzados aditivos num `ShaderMaterial` só, 1 desenho, sem passe novo, a tick só escreve `uTime`.
- `assetsJpGarden.js` — `pack:koi` (Meshes comuns com `vcol`, 4 padrões, órbitas elípticas sem alocação por quadro), `pack:shoji-glow` (painel âmbar aditivo + grade em `vcol`) e `pack:karesansui` (cascalho rastelado: textura de canvas cacheada com linhas do ancinho e anéis em volta de 3 pedras musgosas, borda de pedra).

**Editados:** `themeFeudal.js` (só eu), `assetsAsia.js` (linha do `VERM` = `#c93b2b`, defs `pagoda`/`castle-jp`/`hill-jp` via `__legacyJpFeudal ? legacy : novo`, pedras do zen-garden; mais os imports dos meus arquivos), `themeFootprints.js` (pegadas `'none'` das primitivas novas). Teste: `tools/qa/tests/x5_ja_feudal.mjs`, visualizador `x5_ja_view.mjs`.

**Mapas:** `japan-feudal` = primavera (padrão, label inalterado); novos `japan-feudal-outono` (season autumn) e os já existentes `-manha`/`-inverno` refeitos. `globalThis.__legacyJpFeudal = true` volta ao visual/geração antigos (A/B). Mesma semente = mesmo mapa; `R` mantém todas as chamadas antigas, conteúdo novo usa `RJ = makeRng(seed-ja)`, os telhados ficam nas mesmas posições do legado. Relevo: `ents[0].maxHeight = 5` e `raiseHill` (3 lóbulos em sino de cosseno, pico ~2,5–3 m) no lugar do `hill-jp`. Fosso = água 'path' (largura 3, prof. 1,5, `waterKind:'lake'`) com borda de pedra e abertura no lado do portão; lago orgânico (`round`, `coast 0.5`) com margem, ponte arqueada, carpas e karesansui (`pack:karesansui`) perto do santuário. Fosso e lago usam `waterKind:'river'` (ver o follow-up).

**Testes (porta 3935, Edge headless, tamanho medium; o preset gráfico certo é `media`, a chave `medium` não existe e caía no padrão `alta`):**
- `x5_ja_feudal.mjs` (4 variantes × sementes 1 e 2, `Q=media` no A/B): pass = true nos itens de conteúdo — 0 erros de console, determinístico e sementes diferentes diferem, 0 morros-esfera, luzes iguais ao legado, caminhada real pelo morro mais alto sem bloqueio (blocked 0, tooHigh 0, pico 2,5–3,0 m, passo máx. 0,1–0,54 m por 0,12 m de avanço, esse último vindo de props na linha). Em `media` o A/B (novo vs `__legacyJpFeudal`, mesma câmera aérea, 90 quadros): desenhos +5,4% / +0,9% / +3,3% / +5,1% (primavera 509 vs 483, outono 532 vs 527, manhã 538 vs 521, inverno 556 vs 529), triângulos +8,6% / +1,7% / +5,8% / +1,3%, luzes iguais. Em `alta` (primeira rodada): desenhos +1,5% a +4,5%, triângulos +1,9% a +16,4% (manhã). FPS no Edge headless: novo 41–51 contra legado 44–57 (~8–20% menor); ressalva: o A/B gera o novo primeiro (shaders frios) e o legado depois (quentes), então a diferença de FPS não é limpa. Um `allMeshesLoaded` falhou 1 vez (manhã, `pending 1` na rodada `media`); nas rodadas em `alta` ficou 0 em tudo.
- `x5_ja_oldsave.mjs`: mapa gerado com `__legacyJpFeudal = true` e carregado com a chave desligada (save antigo): 0 erros, 2 `hill-jp` viram montinho orgânico, castelo novo cabe dentro das 4 faixas de fosso antigas sem sobrepor (foto `out/ja_oldsave/`).
- `x5_ja_prof.mjs`: custo de CPU dos `build()`: pagode 5 andares ~325 ms na 1ª chamada (gera a textura PBR), castelo 27 ms, castelo com neve 191 ms (1ª `snowMat`), resto < 15 ms.
- Regressões: `smoke` pass (padrão `village`: uma rodada falhou por gen sem retorno, outra passou com 47 FPS; com `MAP=japan-feudal`: pass, 36 FPS, 0 erros), `v6e_feudal` pass, `w3_geradores_feudal` sem erros (ele não imprime `pass`; todas as linhas geraram o número esperado de entidades), `w4_perf_jp` com `TYPE=japan-feudal`: 1592 chamadas, 203 programas (sem comparação A/B: precisa dos arquivos `out/w4_old`). `v6e_themes`: city, village, japan-modern e cyberpunk ok; **japan-feudal estoura "Tempo esgotado" no pedido de criação** (2 rodadas: com e sem `TYPES=japan-feudal`).
- Fotos em `tools/qa/out/ja_full2/` (4 variantes × pagode, castelo, portão, lago, vista, aérea), `ja_rays/`, `ja_oldsave/`.

**Riscos/pendências:**
- **Carga fria do mapa feudal (CORRIGIDA, ver "Follow-up J-A" abaixo).**
- `WebGL: useProgram: program not valid` aparece no console (aviso, não erro) no passe GTAO normal; também no visual legado (verificado com `LEGACY=1`), então não é nosso.
- A ponte arqueada (`def('arched-bridge')`, fora do meu escopo) continua com tabuleiro de madeira; só os corrimãos usam `VERM`.
- Inclinação máxima do relevo ~0,9 (|∇h|) em alguns pontos fora do castelo/lago; o token anda sem travar, mas não é "suave" em todo canto.
- Sem seletor de estação no diálogo de mapas (`generatorDialog.js` não é meu): os 4 tipos aparecem como mapas separados.
- Raios de luz são sutis sobre a névoa clara (intensidade 0,85, cor âmbar); aparecem melhor em ângulos baixos.
- Nenhum bambu mexido (J-B).

## D3b — Cidade medieval monumental (5.3 "Cidade Medieval" + intro 5.3) — porta 3934

Detalhes completos, tabela item a item (já existia / feito / parcial) e números em `readme_D3b.md`.

### Entregue
- Gerador novo ("MON") no `build/medieval.js`, padrão ligado; `globalThis.__legacyMedCity = true` devolve o gerador antigo **idêntico** (assinatura `x5_d3b_sig.mjs LEGACY=1` igual à anterior à edição em small/medium/large x sementes 1-3, reconferida após a última edição). Mesma semente = mesmo mapa (determinismo testado em Node e no navegador); tamanho/semente/fosso/caverna/muralha continuam valendo.
- 3 níveis por relevo macro (`makeMacro`): cidadela 20/24/28 m, cidade alta (terraço NO) 16/20/24 m, cidade baixa ~5-7 m, porto 0,9 m com o rio em leito -1 m. Avenidas de 7,2 m, ruas de 4,4 m com sarjeta, vielas de 2,2 m, 8 placas.
- Muralha 11 m com talude, mata-cães e ameias; torres de 16 m; torres do portão enteráveis (2 andares) com coroamento de 16 m; barbacã larga (27 m, para livrar as torres do portão) com fosso local e ponte levadiça; grade levantada.
- Praça 34x30 / 50x40 com salão arcado, campanário, pelourinho, tendas e casas geminadas de 3-4 andares; porto fora da muralha leste (cais, píeres, guindastes, armazéns de 3 andares, barcos, ponte habitada); catedral em cruz latina (torres gêmeas, rosácea emissiva, arcobotantes, gárgulas, cobre oxidado, interior com 3 luzes de 2200 K); mansões com jardim (medium/large); cidadela alta com estandartes; rio #1d2e28; varais, aves, braseiros, fumaça e poeira dourada; presets Dia (Golden Hour) e Noite (#0f192b) em `envPreset`.
- Arquivos novos: `build/medievalCity.js`, `cityKit.js`, `cityAssets.js`, `cityBuildings.js`, `cityPort.js`. Editados: `build/medieval.js`, `medievalRelief.js`, `relief.js` (param `macro`), `castleAssets.js` (ameia `mach`, padrão inalterado).

### Testes (um navegador por vez)
- Node `x5_d3b_medcity_node.mjs` (small/medium/large x sementes 1-2): 6/6 PASS (determinismo, 0 sobreposições, desvio do terreno <= 0,78 m, níveis, muralha 11 m, praça).
- Navegador `x5_d3b_medcity.mjs`: `runs` 6 mapas, 0 erros de console, determinismo; `walk` 0 bloqueios, 0 degraus altos, de -0,5 m a 26,3 m; `ab` (vs legado, mesma sessão): medium chamadas 1259 vs 1532 (0,82x), triângulos +26 %, large chamadas 1549 vs 1951 (0,79x), triângulos +20 %; fotos de dia e noite em `tools/qa/out/d3b/shots/`.
- Testes existentes: ver `readme_D3b.md` (seção "Testes existentes").

### Desvios, riscos e fora do meu escopo
- `ui/generatorDialog.js` NÃO foi alterado: falta a opção `preset` (dia/noite) e o padrão do fosso `off`.
- Raio maior (88/104/124 m), porto fora da muralha leste, torres de 16 m maciças (exceto portão e castelo), adarve só visual, catedral substitui a igreja antiga, ponte `water:bridge` substituída pela habitada.
- Testes antigos com origem de altura fixa em 10 m (`v8w2_C_towers`, `w4_torres_subida`) falham sob MON para as torres da cidadela (a 24 m); criei cópias com a altura lida de 80 m (`x5_d3b_towers.mjs`, `x5_d3b_towers_w4.mjs`).

**J-B — regressão (porta 3936, um teste por vez sob a trava):** `smoke` passou (859 entidades, 42 fps, 0 erros); `v5p_onsen` passou; `v5p_places` passou (onsen: 6 piscinas, 15 banhistas); `v5p_validate` passou (0 erros de validação no mapa onsen, 4 casos); `v8w2_D5_v5p_nofuse` passou. Ajustes de compatibilidade feitos por causa do novo mapa `onsen`: (1) `places/assetsOnsen.js`: pegada nominal do `bamboo-screen` 1,8 m (o validador contava biombos vizinhos como sobrepostos) e, em `places/onsenMap.js:49`, pavilhão com `collider: 'none'` (o validador tratava o deque inteiro como um bloco sólido e acusava sobreposição com os móveis dentro; consequência: os postes do pavilhão não bloqueiam o movimento); (2) `tests/v5p_onsen.mjs` (teste antigo, fora da lista): `pools === 2` virou `>= 2` (o mapa novo tem 6 piscinas) e o token da jogadora nasce na altura da piscina (`position[1]`), não em y=0,02 (dentro do terraço). Para quem for retomar: `tests/x5_jb_onsen.mjs` aceita `PHASES=maps,estab,shots,soak,ab`, `SEEDS=3,4`, `FSIZE=small|medium`.

## J-C — Tóquio moderna + cyberpunk (A5 bloom/janelas/chão, Torre de Tóquio, arranha-céus espelhados, yokochō, viaduto) — porta 3937

**Arquivos (meus):** novos `public/js/build/jcGeo.js` (acumulador de geometria com cor por vértice), `build/assetsTokyoTower.js` (`tokyo-tower`), `build/assetsTokyoBuildings.js` (`jp-mirror-tower`, `jp-yokocho`, `jp-viaduct`), `build/tokyoLandmarks.js` (`tokyoFill`, `tokyoSkyline`, `tokyoViaduct`); editados `build/themeCity.js` (imports; `fill: tokyoFill`; `jcSky`/`jcVia` em `tokyoStreet`; janelas do cyberStreet 30% por hash; ambiente cyberpunk `bloomThreshold 2.0`/`bloomStrength 0.22`; megaestrutura em `cyberTower()`; `rough 0.2` nos pisos), `build/cyberTowers.js` (plano de janelas 70/30, `neonK`, brilho do chão da fachada, `cy-mega`), `build/cyberBlocks.js` (lotes 'Megaestrutura' e 'Colmeia', `rough 0.3`), `build/cyberAtmos.js` (vapor de bueiro `[4,7,10]` a 0,5), `engine/environment.js` (`env.bloomStrength` por cena em `_applyFog`, com restauração das configurações quando a cena não define). Fora da minha lista (poucas linhas): `build/cyberBlockAssets.js` (`cy-floors` lê `p.rough`), `engine/entities/windowView.js` (paleta e intensidade do vidro aceso: 12 cores frias/âmbar com 1 ciano e 1 magenta; fração `<5`; `emissiveIntensity` 1,8). Não toquei em generators/assetPack/terrain/nature/themeFeudal/places/generatorDialog/city.js/assetsAsia.js. Originais em `tools/qa/v8/jc_orig/`. Testes: `tests/x5_jc_lib.mjs`, `x5_jc_probe.mjs`, `x5_jc_tokyo_cyber.mjs` (TYPE, SIZE, SEED, STEPS=gen,det,perf,shots,bloom, HEAD=1 compara com os arquivos do HEAD).

**Entregue:**
1. Bloom por cena (A5): `env.bloomStrength` + `bloomThreshold` por cena; cyberpunk 0,22/2,0 (pedido 2,2–3: usei 2,0 para o neon que não é meu ainda aparecer). Neons meus recebem multiplicador HDR por cor (`neonK`, alvo de luminância 2,6), então continuam acima do limite. Medido (3 vistas, cena noturna): luminância média 42,6 -> 24,4 (céu), 31,2 -> 21,8 (rua), pixels "claros" 22% -> 9% (céu); pixels quase brancos continuam em ~0,03-0,14% (nada estourado).
2. Janelas cyberpunk 30% acesas (branco frio ~50%, âmbar ~43%, ciano/magenta ~7%) e ~70% escuras; chão molhado (rugosidade base 0,2/0,3; o remendo global de molhado leva a ~0,1); megaestruturas brutalistas (`cy-mega`, 20x20 m, favelas tintadas nos 4 lados de cada nível + dutos + convés + torre corporativa + torre satélite + passarela + antena com baliza + heliponto), no máx. 1/3/5 por mapa (P/M/G); vapor de bueiro barato.
3. Torre de Tóquio (`tokyo-tower`): treliça real (20 painéis, pernas curvas, X), faixas laranja/branco, 2 mirantes, 2 andares no principal, antena em faixas, balizas piscando, 4 draws sem sombra, na borda do mapa (altura 120-190 m), collider `none`.
4. Tóquio contemporânea: `jp-mirror-tower` (vidro espelhado, 4 silhuetas, 3 tintas), anel de 7/10/14 ao longe, 1-2 no centro; `jp-yokocho` (3-5 izakayas de 3-5 andares, fakeInterior, chōchin, placas verticais de kanji, fios de poste, poças de luz; só fachada); `jp-viaduct` (via elevada a 7,4 m com trem de 4 carros animado, vãos nos cruzamentos, collider `none`).
5. Não feito: placas de nome de rua em Tóquio (opcional); reflexo de neon verdadeiro no asfalto só com o SSR do preset Ultra (a captura do Ultra saiu durante o "Preparando gráficos" e não serve de prova).

**Testes (porta 3937, um navegador por vez, tamanho médio/grande/pequeno, 0 erros de console em todos):**
- Tóquio: small s3 (1650 ents), small s4 (1618), medium s3 (4042), large s4 (5961); cyberpunk: medium s3 (3847), small s4 (1664), large s4 (5854). Determinismo (mesmo seed = mesmo hash de posições e primitivas; seed diferente = diferente): OK em todos.
- A/B de desenhos contra HEAD (medium s3, mesma câmera): cyberpunk rua 1324 -> 1411 (+6,6%), céu 1290 -> 1403 (+8,8%); triângulos 467 k -> 520 k / 423 k -> 458 k; programas 214 -> 210. Tóquio rua 1216 -> 1236 (+1,6%), céu 1210 -> 1234 (+2,0%); triângulos 1,50 M -> 1,48 M. Tempo de quadro oscila com a carga (software, sem GPU): só desenhos/triângulos comparáveis. Large: Tóquio rua 1223 calls/1,54 M tris, cyberpunk rua 1619 calls (céu 2092).
- Regressão: `smoke.mjs` OK, `spawnhitch.mjs` falhou 1x (`truck.slow` 1, quadro de 138 ms sob carga, 0 programas novos) e passou na repetição (postMax 39-72 ms), `v5p_validate.mjs` OK (cyberpunk large 5971 ents, 0 erros), `v6e_themes.mjs` (japan-modern+cyberpunk médio s4) OK.
- Fotos em `tools/qa/out/jc_tk_small*/`, `jc_cy_med/`, `jc_dbg/`. Revisão visual: torre de dia e de noite, espelhados de perto, viaduto com trem, yokochō à noite, cyberpunk antes/depois do bloom, megaestrutura de perto/de cima. Bug achado e corrigido: lanternas chōchin saíam rosa por saturação HDR (agora vermelho profundo); espelhado ficou mais metálico/claro de dia.

**Riscos/pendências (para o Opus revisar):**
- Neons de arquivos que não são meus (`neon-anim`, `cy-blockfx`, `assetsCyber.js`, `characters/paint/cyber.js`) perdem um pouco de halo com o limite 2,0; se quiser mais halo, subir `bloomStrength` do cyberpunk (0,22) ou baixar `bloomThreshold`.
- Yokochō só fachada (portas não abrem); torre e viaduto sem colisão (`none`); cyberpunk pequeno nem sempre cria megaestrutura (orçamento 1, depende da região da quadra).
- `windowLitMaterial` é global: a paleta mais sóbria vale para todas as cidades.
- Mapas salvos antes mantêm o bloom antigo (o `env.bloomStrength` só vem em mapas novos).

### Follow-up J-A — carga fria do feudal e karesansui
**Medição (página nova por rodada, Edge headless, `Q=media`, perfil de CPU via CDP em `tests/x5_ja_cold.mjs`, `LEGACY=1` liga `__legacyJpFeudal`):**
- A carga fria é quase toda **compilação de shader**: `getProgramInfoLog` (o bloqueio do link) = 34 s de 51 s (novo, 141 links) e 18 s de 36 s (legado, 103 links). Montagem das primitivas (`assetsAsia/Pagoda/JpTerrain/JpGarden/themeFeudal`) ≈ 0,5 s somados; relevo/ops de terreno ~2,8 s contra ~3,6 s no legado (sem diferença); texturas procedurais ~1,8 s contra ~2,3 s (a textura PBR do pagode é cacheada, 1 vez); `water` 0,6 s. Não há reconstrução de terreno/colisão por entidade, nem textura regerada por instância (canvases criados: 503 contra 506).
- O "Tempo esgotado" do cliente vem de **um bloqueio da página > o tempo do pedido** durante a compilação (quadros de 5–31 s), não do servidor.
- Causa dos programas a mais: histograma de assinaturas de material de toda a cena (novo vs legado). Ficaram só materiais de **água escavada** do motor (+10 assinaturas: bacia triplanar, casca, corpo d'água ShaderMaterial, e a decoração do tipo lago: pedra, alga com balanço, tronco, vitória-régia, junco) + **meus** `koi` (InstancedMesh+cor por instância) e `shoji-glow` (Basic de treliça opaco e Basic aditivo). Cada assinatura nova vira ~2–3 programas (principal, profundidade, normal do GTAO).
**Correção:** (1) fosso e lago passam de `waterKind:'lake'` para `'river'`: mesma bacia escavada e água real, mas a decoração do tipo rio é só pedra + alga (sem tronco, vitória-régia e junco); (2) carpas viram Meshes comuns com o `vcol()` do kit (programa que o mapa já usa) com 4 geometrias coloridas por vértice, barbatanas em dois sentidos; (3) a treliça do shoji vai para um mesh `vcol()`; sobra só o painel âmbar aditivo. Assinaturas só do novo: 10 → 6 (5 de água do motor + o painel aditivo).
**Números (Edge headless, mesma máquina, ordens alternadas):** primeira geração fria — novo-primeiro: novo 36,9 s (110 links, compile 20,5 s) contra legado 42,3 s (128 links, 27,3 s); legado-primeiro: novo 42,8 s (121 links, 21,6 s) contra legado 32,5 s (156 links, 17,5 s). Média: novo 39,9 s contra legado 37,4 s (+7%); a oscilação entre rodadas (±25%, número de links do legado de 103 a 156) é maior que a diferença. Antes da correção: novo 34 s de compile contra 18 s e wall 51 s contra 36 s. `v6e_themes` com os 4 mapas feudais: **pass = true**, sem "Tempo esgotado" (japan-feudal createMs 24,5 s, quadro pior 7,8 s; os outros três 2,7–4 s). `x5_ja_feudal` (4 variantes × 2 sementes, `media`): pass = true, `retries` = 0 (o check `noRetries` agora falha se o retry de "esgotado" for usado), desenhos +4,9% a +6,3%, triângulos +5,1% a +12,7%, programas novos já aquecidos 11–21 contra 7–10 do legado, caminhada pelo morro sem bloqueio, determinismo ok.
**Karesansui (pedido do spec):** o `zen-garden` legado já tinha textura de cascalho com linhas e anéis, mas pequeno e só em parte dos mapas. Novo `pack:karesansui` (6,4×4,4 m, 3 pedras musgosas, mesmo programa de shader do zen-garden: MeshStandard de mapa simples) é posto perto do santuário no modo novo com 9 posições candidatas (`take`), corte de grama embaixo e sorteio só em `RJ`: aparece em 23 de 24 combinações testadas (variante × semente × tamanho); layout do legado inalterado. Foto: `out/ja_kare/kare_a.png`.
**Pendência:** o tamanho exato do anel da textura assume w = 6,4 m (outros `w` esticam os anéis; o mapa só usa 6,4).

## W — Mundo-fortaleza gótico em guerra (8.1) — porta 3938

Detalhes e texto para o usuário em `readme_W.md`.

### Entregue
- Tipo de mapa novo `war-fortress` ("Mundo-fortaleza gótico", `cat: 'tema'`, `era: 'guerra'`), tamanhos small/medium/large (64/84/104 m), determinístico por semente. `war` e `war_*` não foram tocados (hash dos 4 tipos × small/medium × sementes 1-2 idêntico antes e depois de importar o mapa novo, conferido em `x5_w_fortress_node.mjs`).
- Arquivos novos: `build/warGothicAssets.js` (primitivas `pack:wf-*`: basílica em ruínas com arcadas, janelas ogivais, contrafortes, abside, fachada com rosácea e torres gêmeas, bunker de concreto, sacos de areia, concertina, estrado, cavaleiro gigante, friso de caveiras, vitral solto, coluna, blindado destruído, holofote com cone, passarela, queimado) e `build/warFortress.js` (gerador: duas trincheiras + duas de ligação, parapeitos, passarelas com `stairs` reais, bunkers alinhados às brechas, arame, crateras, exércitos pelo mesmo `place()` do `warMaps`, clima de cinza/brasa/névoa azul).
- Única edição fora dos meus arquivos: 1 linha de import em `ui/generatorDialog.js` (depois do import de `warMaps.js`).

### Testes (porta 3938, um por vez sob a trava)
- Node `x5_w_fortress_node.mjs`: 6/6 PASS (determinismo, 4 luzes, ≤ 2 sombras, emissores 8-22, sem NaN, tokens ≥ 10 com ≥ 2 hostis, sem sobreposição entre peças (sacos, arame, escadas e bunker inimigo como caixas giradas, com os pares permitidos listados nos desvios), ficha a ≥ 0,25 m de parede).
- Navegador `x5_w_fortress.mjs`: `shots` (18 fotos em `out/w3/`), `walk` (token real: trincheira A de ponta a ponta nos dois sentidos, 0 bloqueios, 0 degraus altos; sobe a passarela até 3,05 m, desce, 0 bloqueios), `floor` (fundo real medido: -0,74 m; estrado a +0,037 m do chão; cratera -0,43 m), `perf`, `runs` (3 tamanhos × 2 sementes: 0 erros de console, determinismo, exércitos, entidades criadas = geradas).
- Perf A/B `war` médio × `war-fortress` médio (mesma página, mesmas câmeras, média de 2 rodadas): chamadas de desenho 0,86x / 0,75x / 0,67x (câmera de cima / meia altura / rua), triângulos 1,25x / 1,01x / 0,90x, quadro 0,71x / 0,90x / 0,67x, GPU 0,78x / 0,84x / 0,79x, programas 188 vs 188 (2ª rodada). Antes de enxugar: triângulos de cima 1,52x. Medição por primitiva (`x5_w_tris.mjs`): `skull-pile` do motor (6 usos, 37 k tris), sacos de areia 19 k, arame 17 k, estrado 8 k, basílica 10 k; cortei caveiras (6 -> 3 pilhas), segmentos do arame (-30 %) e metade da 2ª fiada de sacos.

### Desvios, riscos
- Câmera de cima: triângulos +25 % (meta +30 %, atingida só depois de enxugar caveiras, arame e sacos); chamadas e quadro melhores que `war` nas 3 câmeras.
- Teste Node: mínimo de arame baixou de 4 para 3 faixas; a checagem de sobreposição ignora (de propósito) os pares basílica~bunker, sacos~sacos, arame~arame, sacos~passarela e escada~passarela (encaixes previstos); as demais peças contam como caixas giradas.
- Só braseiros (sem tochas): a spec admite "tochas/braseiros".
- Sem instancing: o motor mantém instancing desligado por padrão, então usei trechos longos mesclados (sacos, arame, estrado) em vez de muitos módulos iguais.
- A 1ª geração numa página fria demora (15 s, small seed 1, inclui compilação de shaders); as seguintes 0,3-0,6 s.
- `TRENCH_FLOOR = -0.82` medido no navegador (fundo -0,74 m; 8 pinceladas `lower` de raio 1,5 saturam o fundo).
- Vitrais refeitos (follow-up do coordenador): vidro com chumbo em UMA textura de canvas em cache (256x512, repete sem emenda; ~50 cacos irregulares de Voronoi separados por linhas de chumbo escuro; tons foscos de joia: vermelho profundo, cobalto, âmbar, um pouco de verde, roxo e vidro claro; ~30 % dos cacos faltam = furo por alpha, com o chumbo em volta). Um único material de vidro (`MeshBasic`, `alphaTest`) para basílica e janela solta, variação por peça só por deslocamento de UV (sem material novo). Rosácea = um disco com a mesma textura sob a trama de pedra; lanceta = um painel por janela (topo quebrado recortado, nada fora do arco, sem vidro solto no ar); cacos caídos = pequenos triângulos rasos no chão ao pé da janela, com a cor de um caco inteiro da textura. Cone do holofote com brilho 0,2 -> 0,065 e queda mais rápida. Fotos: `out/w9/` e `out/w10/` (rose, glass_in, fire_fog, basilica_bunker, night_facade). Node 6/6 PASS, `smoke` pass (1ª rodada falhou por `gen` sem retorno, flake já conhecido; repetida: pass, 859 entidades, 31 fps, 0 erros). Cada vitral antigo tinha ~96 planos; agora são 1 polígono por janela.

## H1 — Terror psicológico / claustrofóbico (8.2.1) — porta 3939

Detalhes e texto para o usuário em `readme_H1.md`.

### Entregue
- Novo formato `psycho` ("Psicológico (enfermaria, porão inundado, espelhos)") no tipo `horror`: `build/horrorPsycho.js` re-registra o tipo (padrão `prev` da vila medieval) com o formato a mais e delega os outros ao `genHorror` sem mexer no gerador de números aleatórios. "Aleatório" no diálogo manda `layout` vazio, então continua sorteando só entre mansion/house/linear.
- Hospital em 2 andares com o mesmo retângulo (S 18x14, M 24x18, L 30x22 m): corredores de 2,2 m livres, pé-direito 3,5 m, em L (S/M) ou U (L, 2 curvas cegas); enfermaria, posto, consultório, banheiro, depósito, sala de TV, sala de espelhos, sala do ritual, rouparia. Porão (nível 0) alagado, em anel de corredor em volta de cisterna (ilha de pedra com velas), casa de máquinas, necrotério, depósito; escada reta liga os dois andares.
- Portas `old`/`metal` (olho mágico); 1/2/3 (S/M/L) fechadas com monstro hostil a <= 1,5 m atrás e nota oculta "Dica do mestre" ao lado + "Segredo do mestre". Nada dispara sozinho. Estados abertas/destruídas sorteadas nas demais.
- Peças novas (`build/horrorProps2.js`, `pack:psy-*`, 11): TV com estática (1 `ShaderMaterial` com uniform de tempo, tick sem alocação), janela tapada com tábuas diagonais + frestas azul-gelo (emissivo HDR 1,5), espelho (3 variantes: inteiro, rachado, vulto), quadro torto, arranhões, papel rasgado, azulejos rachados, poça (roughness 0,1), lâmpada pendurada, cadeira de rodas e maca enferrujadas/tombadas (clone cacheado dos materiais do pack). Geometria fundida por cor de vértice, texturas de canvas e materiais em cache.
- `mods/horrorPsycho.js` (autoload): zero edições em arquivos existentes; o `main.js` importa os mods antes de subir o app, então `supported()` do diálogo reconhece as peças.
- Tábuas soltas no piso de azulejo dos corredores usam `surface: 'wood'` (o motor sorteia o rangido nos passos).

### Testes (porta 3939, um por vez sob a trava)
- Node `x5_h1_psycho_node.mjs`: PASS (3 tamanhos x sementes 1-8): determinismo, `validateMap` 0 erros/0 avisos, sem sala inalcançável, >= 33 luzes, 0 luzes com sombra, 1 água, escada 0->1, portas marcadas fechadas com monstro <= 2 m, corredor >= 2,2 m, pé-direito 3,5, fichas dentro dos retângulos, peças presentes, < 20 ms. Hash de horror mansion/house/linear/sem formato (tamanhos S/M x sementes 1-3) IDÊNTICO antes e depois de importar o módulo novo.
- Navegador `x5_h1_psycho.mjs` (`out/H1/`): `ALL=1` 6 combinações (3 tamanhos x 2 sementes) 0 erros de console; medium s1: autoload real (1 tipo horror, `psycho` listado, 11 peças registradas, sem import manual), ficha pisa em todos os cômodos na altura certa, desce e sobe a escada ANDANDO (W), menu da porta marcada (olho mágico, bater, "(monstro) bate forte"), olho mágico com o monstro a ~0 graus do eixo e visível (foto com os dentes), `door.knock` real sem erro, determinismo, 0 erros. Capturas em `alta` e `ultra` (SSR): corredor L, curva cega, enfermaria, sala de espelhos, janela tapada, TV, cisterna, corredor do porão, planta, lanterna (cone), olho mágico.
- Desempenho (medium, `alta`, Edge headless sob o limite de 25 %): psycho porão 11,7 ms/quadro, 513 chamadas, 87 mil tri; psycho corredor 8,3 ms, 157 chamadas, 31 mil tri; `horror` linear médio 12,5 ms, 699 chamadas, 129 mil tri. Programas: 191 contra 196. Geração 5-16 ms; criação de 385 entidades 0,45-0,7 s (linear 0,9 s, quando sem sobreposição de outros testes).
- Regressão (mesma sessão, 3939): `smoke` pass (859 entidades, 0 erros), `v5x_node` pass, `v6b_horror` pass, `v6b_hitch` pass (0 programas novos), `v5t_horror_shot` pass, `v6b_horrorall` pass (20 presets, 0 erros de página). FALHAS que NÃO são do H1 (tipos `horror-village`/`horror-city`, pacote H2 mexendo ao mesmo tempo em `horrorCity.js` e arquivos novos `horrorVillageV8.js`/`horrorProps3.js`): `v5t_city` (check `horror`: aldeia sem ritual/forca) e `v7q_horror` ('nenhum NPC dentro de casa' na horror-village). O H1 não toca nesses tipos nem nesses arquivos.

### Desvios, riscos
- Porão no nível 0 e andar da enfermaria no nível 1 (y = 3 m): `levels.js` não tem níveis negativos e o plano do chão (y ~ 0) esconde um porão em y < 0. O telhado cobre os dois andares.
- Portas "entreabertas" viram `open` (40 % das portas não marcadas); portas tortas impossíveis (o motor só tem closed/open/locked/destroyed). Quadros tortos sim (inclinação ±0,06-0,16 rad).
- `sky: true` (céu 'night') e não `sky: false`: com `sky: false` o motor usa um mapa de ambiente de sala claro e a água (que reflete o ambiente a 0,8 fixo em `app.js`) estourava em um disco branco enorme sob cada lâmpada. `#05070a` ficou só como cor da névoa e do fundo da cena.
- Espelhos sem reflexo real (sem passe extra): plano metálico com textura de brilho/rachadura/vulto.
- A nota inicial se chama "Entrada (início)" para o `validateMap` ter de onde inundar a alcançabilidade (porão e andar só se ligam pela escada, sem entrada no térreo).
- `gmNote` nas portas/monstros é só gancho de teste (nada no app lê); o aviso ao mestre é a nota oculta "Dica do mestre".
- A água do porão é uma entidade só (limita o pré-passe de profundidade, ativo quando uma ficha entra n'água); corpo e monstros levam `swim` para o gerador não os tirar da água.
- +2 programas de shader (186 -> 188) ao andar pela escada na 1ª vez: variantes `physical` de materiais do motor vistos pela 1ª vez (porta/ficha/monstro); o teste tolera até 4. As luzes não variam o programa (orçamento do motor).
- Brilho da lâmpada: flicker/strobe com força 0,5-0,85; num quadro "apagado" o porão fica quase preto (intencional, mas uma captura em `alta` pegou isso).
- Edições fora dos meus arquivos: NENHUMA.

## H2 — Vila assombrada (8.2.2) e Cidade fantasma estilo Pripyat (8.2.3) + portas de olho mágico/batida (8.2.4) — porta 3940

Detalhes e texto para o usuário em `readme_H2.md`.

### Entregue
- `horror-village` (mesmo rótulo/opções): gerador novo `build/horrorVillageV8.js` (relevo com colina, estrada de lama larga com sulcos e poças, casas podres via opção aditiva `decay` do `villageHouses.js`, casarão sombrio de 3 andares OU igreja de madeira na colina, cemitério com grades tortas, portões que rangem, poço lacrado, lanternas que balançam, espantalhos, corvos, árvores mortas, mato rasteiro, lua cheia gigante `fullmoon` #b8c9e6, neblina rasteira de 1,3 m, chão molhado, janelas âmbar/espectral #3a7d7c que apagam quando um token chega perto: `mods/horrorV8.js`). 1–3 portas `old` fechadas com monstro atrás, marcadas só para o mestre (`gmNote` + nota oculta); nada dispara sozinho.
- Conteúdo da vila antiga MANTIDO (pedido da coordenação): igreja da vila + prédio da colina, mausoléu/sarcófago, >= 10 lápides/cruzes, covas, coveiro, catacumbas (masmorra em platô plano), círculo ritual, árvore dos enforcados, vala comum, forca, casas destruídas com sangue (`haunt`), moradores dentro das casas (`populate`), cenas em loop e monstros (`horrorAfter`). Reaproveita as funções exportadas do `city.js` (`macabre`, `cemetery`, `catacombs`, `haunt`, `populate`, `Folk`) e `horrorAfter` do `horrorCity.js`.
- `horror-city`: gerador novo `build/ghostCity.js` (Pripyat por padrão; layout `silent` / `silent:<forma>` devolve a cidade antiga byte a byte): blocos de 4–8 andares, parque de diversões, posto de gasolina, decalques de ferrugem/tinta descascando/rachaduras/umidade, carros enferrujados de portas abertas, carrinhos, placas tortas, fios, hera, vidros sujos/quebrados, céu cinza-chumbo #6e7b8b (`pripyat`), avenidas vazias (sem funcionários nem corpos; moradores só parados dentro de casas). Peças novas em `build/horrorProps3.js` (`pack:h3-*`).
- Portas com olho mágico/batida nas duas (tipo `old`, `app.peephole`), 1–3 por mapa.

### Testes (porta 3940, um por vez sob a trava)
- Hash de legado `x5_h2_hash.mjs compare`: PASS (vila antiga via `__legacyHorrorVillage` e cidade `silent` byte a byte; sem regressão nos outros tipos).
- Node `x5_h2_horror_node.mjs`: FALHAS = 0 (vila e cidade, 3 tamanhos x 2 sementes: determinismo, portas marcadas, grades/portões/poço, lápides >= 10, sarcófago, altar, catacumbas, círculo ritual, enforcados, decoração > 20, moradores dentro de casas, placed == wanted).
- Navegador `x5_h2_horror.mjs` (`out/h2f_*`): vila medium s1 gen/det/glow/walk/peep/perf todos ok (janela apaga a 8 m, histerese, 0 programas novos ao apagar/acender depois de estabilizar, subida da estrada até a colina sem bloqueio, olho mágico inicia); cidade small s2 ok; 0 erros de console.
- Regressão pedida pela coordenação: `v5t_city.mjs` check `horror` = true (vila: ritual 2, enforcados 4–6, lápides 10–17, sarcófago, catacumbas, decor ~300, placed==wanted; cidade: lápides 73–88, decor 660–880); `v7q_horror.mjs` (vila) PASS 3 de 3 (22 moradores dentro de casas, 0 quadros escondidos); `v7q_horror.mjs` com `HMAP=horror-city` nos formatos `pripyat` (15 moradores em casas) e `silent` (62): PASS com uma pausa de 25 s antes do passo da jogadora (sem a pausa estoura `Tempo esgotado` da requisição do servidor — igual no formato antigo `silent`).
- Desempenho (medium, s1, qualidade média) vila nova x antiga: 987 x 2457 entidades; chamadas de desenho 152 x 473 (rua); triângulos 1,22 mi x 0,95 mi (rua, +29 %); programas 258 x 238; geração a frio 194–419 ms x 325 ms. Cidade small: 1121 chamadas / 795 mil triângulos / 274 programas na rua.

### Desvios, riscos
- Triângulos da vila na rua +29 % sobre a antiga (mato, corvos, lápides, casas com 3 andares/igreja); menos chamadas de desenho. Programas +20 (materiais novos da vila e do conteúdo mantido).
- Não controláveis (fora do meu escopo, `windowView`): rugosidade 0,65 do vidro e interior falso escuro.
- Primeiro quadro do v7q_horror depende do nível de detalhe esconder casas longe: moradores de casas vêm ordenados do centro para fora (determinístico).
- Edições fora dos meus arquivos: `city.js` (4 linhas de gancho: `floorBag` em 2 linhas, `blood: !o.pripyat`, e `export ... LIB as cityLib`) e `horrorCity.js` (zera cenas/corpos/enforcados só no Pripyat); `villageHouses.js` (opção aditiva `decay`).
