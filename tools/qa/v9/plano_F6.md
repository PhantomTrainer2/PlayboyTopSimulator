# FASE 6 — Reforma dos mapas do Japão: diagnóstico e plano fechado

Caminhos relativos à raiz do projeto. Linhas = árvore de trabalho atual. Medidas = cópia limpa do último commit (6f62a47), geradores rodados em Node, sem navegador nem servidor.
Marcas: **[MEDIDO]**, **[LIDO]**, **[CÁLCULO]**, **[HIPÓTESE]**. Classes: **T** = todos os mapas, inclusive salvos; **N** = só mapas novos; **V** = primitiva nova (mapa salvo intacto).

## 0. Resumo

1. **Falta espaço, não só peças.** Na vila de hoje entram 100 de 180 construções previstas (pequena), 211 de 320 (média) e 372 de 460 (grande). O pagode falta em 28 de 60 mapas. **[MEDIDO]**
2. **Solução de área:** o miolo da vila mantém as coordenadas. O terreno cresce 48 m para oeste (castelo) e 48 m para o sul (mata, acampamento, passo da montanha). A caixa de 46 × 46 m do castelo coube em 60 de 60 mapas, a pelo menos 7 m de tudo que já existe. **[MEDIDO]**
3. **O castelo atual é um bloco maciço** (4 malhas, 13 m de altura, sem porta). O novo tem base de pedra de 4,5 m e torre de 4 andares entráveis, com cerca de 21,7 m no total.
4. **Acampamento:** 94 de 120 ficam a menos de 15 m de uma casa e nenhum tem bandido. O novo fica a pelo menos 40 m, com cabanas entráveis.
5. **Estradas:** as pontas sul, oeste e leste param 11 a 12 m antes da borda, no vazio. Cada uma ganha destino ou fechamento.
6. **Patrulha e lavradores** usam uma função única de posição pelo relógio da sala, com 0 mensagens por segundo.
7. **Lojas quebradas:** ryokan sem dono em 38 de 38, sakaya em 33 de 39, chaya em 31 de 79. **[MEDIDO]**
8. São 9 pacotes (P0 a P8). P4 e P5 podem começar já; P0 espera o P0 da F5; o pacote de geradores (P7) é um só, depois de F4 P7 e F5 P9.

## 1. Frase do documento → situação → pacote

| Frase | Situação hoje | Classe | Pacote |
|---|---|---|---|
| Castelo monumental sobre ishigaki | `pack:castle-jp`: 11,4 × 15,5 m de base, 12,6 m de altura, `collider:'none'` | V+N | P1, P7 |
| Cômodos mobiliados, salão do daimyō, tatames, biombos | Não existe interior | V+N | P1 |
| Portas shoji deslizantes | `doorTypes.js:16-17` já tem shoji e fusuma de correr, com som | reuso | P1, P2 |
| Escadas entre andares | Nenhuma no Japão; `stairs` e `stairSegments` prontos | reuso | P1 |
| Arsenal | Não existe; há `katana-rack`, `armor-stand`, `weapon-rack` | V+N | P1 |
| Samurais patrulhando | 2/2/4 por mapa, 160 de 160 parados conversando | V+N | P4, P7 |
| Pagodes de vários andares curvos | 7/20, 12/20 e 13/20 mapas; maciço, corpo de 2,6 m | V+N | P2, P7 |
| Casas com engawa, porta de correr, lanterna, madeira | 407 casas em 60 mapas, todas com porta, móveis e quase todas com morador; sem engawa | V+N | P2, P7 |
| Acampamento longe, proporcional, cabanas entráveis | 320 triângulos (3 cones, 4 caixas), dentro da vila | V+N | P3, P7 |
| Fogueira, saque, bandidos reais | 0 fogueiras, 0 bandidos em 60 mapas | N | P3 |
| Caminho para o "além" | 3 saídas soltas; faixa externa de 8 m com 0 objetos | V+N | P3, P7 |
| Plantações variadas | F4 P3, P4 e P7 já entregam | — | só conferir em P8 |
| Trabalhadores animados de verdade | `farmer` toca `act_sweep` com a mão vazia; 38 de 107 só conversam | T+N | P5, P7 |
| Poeira e suor sutis | Não existe | T | P5 |
| Grama nos campos floridos | F4 P2b | — | só conferir em P8 |
| Lojas e barracas (armas, armaduras, consumíveis, armadilhas, pesca) | F5 P6/P7 criam os tipos; F5 P9 põe 6/7/8 barracas; faltam lojas em prédio e donos | N | P6, P7 |
| Fogueiras para cozinhar | F5 põe 1 `cookFire` na feira | N | P3 (+1 no acampamento) |

## 2. Diagnóstico

### 2.1 Vila **[MEDIDO]** (20 sementes × 3 tamanhos)

| | Pequena | Média | Grande |
|---|---|---|---|
| Lado do terreno (m) | 104 | 128 | 156 |
| Entidades mín/mediana/máx | 300 / 426 / 601 | 552 / 740 / 951 | 972 / 1.247 / 1.419 |
| Luzes mediana/máx | 21 / 34 | 40 / 55 | 67 / 80 |
| Bonecos mediana/máx | 43 / 46 | 62 / 72 | 102 / 122 |
| Árvores mín/mediana/máx | 39 / 45 / 47 | 66 / 71 / 75 | 102 / 110 / 114 |
| Sem arrozal (e sem lavrador) | 10/20 | 11/20 | 1/20 |
| Onsen embutido | 0/20 | 1/20 | 0/20 |
| Peso do JSON (semente 3) | 260 KB | 436 KB | 728 KB |

- Toda construção tem porta e móveis. Uma casa tem em média 47,6 entidades e 3,6 luzes.
- Distância do acampamento à parede mais próxima, mín/mediana/máx: 4,4/10,7/31,9 (pequena), 4,5/8,4/28,7 (média), 2,4/5,5/30,3 (grande).

### 2.2 Estradas **[MEDIDO]**

| | Sul | Oeste / leste | Borda do terreno |
|---|---|---|---|
| Pequena | z = 41 | x = ±40 | ±52 |
| Média | z = 53 | x = ±52; 2ª transversal ±42 em z = 25,2 | ±64 |
| Grande | z = 67 | x = ±66; 2ª ±52,5 em z = 31,5; verticais x = ±42, z de −31,5 a 29,4 | ±78 |

O norte termina no santuário. `shared/mapEdge.js` já segura o personagem na borda (limites da cena ∪ terreno). O que falta é fechamento visual e barreira antes dela.

### 2.3 Lojas e papéis **[MEDIDO]**

- O balcão falha em `F.place` e `if (c)` pula o dono junto (`themeFeudal.js:51-94`). Causa provável: ele é pedido em `i.z0 + 1.3`, junto à parede das portas dos fundos **[HIPÓTESE]**.
- `themeFeudal.js:74`: a forja vende katana, wakizashi, tantō e yari sem `item:{kind,data}`, logo o comprador recebe item genérico **[LIDO]**.
- A biblioteca de itens não tem presets de katana, yari ou naginata (só `x:dnd-kabuto`). As bases existem em `engine/weapons.js:50, 96`, e os preços em `items/values.js:112`. Yari não tem base própria: usar `lanca`.
- `mods/activities.js` só anima quem não tem `social`. Quem é posto em `F.talk` nunca trabalha nem treina.

### 2.4 Regras do motor que decidem o castelo **[LIDO]**

- `levels.js:45`: `levelOf` usa `e.level` quando existe; no boneco sem `level`, `floor((y+0,6)/3)`. Com piso em 4,5 m, os quatro andares dão nível 1, 2, 3 e 4 **[MEDIDO]**.
- `Builder` grava `level` local (0), que erraria o corte. Por isso o nível tem de ser explícito, `1 + k`.
- `cityLod.js:250` mede o andar a partir de `footprint.bottom`. Com `bottom: 0` os dois sistemas concordam, sem editar `levels.js`.
- `levels.js:145`: `roofY` é o **mínimo** entre as entidades `roof:true`. Só o telhado do topo pode ter `roof:true`.
- `shared/reach.js:71`: o servidor só enxerga `wall`, `door` e `window` como estrutura. A casca bonita não bloqueia nada sozinha.
- `plan.shape` não serve: no meu teste os andares só recuaram do lado direito, porque o núcleo da escada ocupa toda a profundidade à esquerda **[MEDIDO]**.
- `ubDecor.js:54` é o precedente de barreira invisível (`render:false`, sem bloquear visão, luz ou som).

### 2.5 Leitura de posição no servidor **[LIDO]**

`api.livePos` é usado em 10 arquivos. Muitos outros leem `tok.position` direto: `classes.js:86, 111, 144`, `gore.js:159, 177, 209`, `destruction.js:942, 964`, `containers.js:80`, `knock.js:64`, `needs.js:483`. Uma patrulha só em `livePos` faria magia e sangue errarem o alvo.

## 3. Opções e escolhas

| Tema | Opções | Escolha e motivo |
|---|---|---|
| Área | (A) apertar no tamanho atual; (B) dobrar o lado; (C) faixas a oeste e ao sul | **C**. A não cabe. B quadruplica a área. C dá 1,7 a 2,1× e mantém a vila no lugar |
| Castelo | (A) `buildFromPlan`; (B) `Builder` direto, casca por cima, mobília fundida; (C) só casca com `segments` | **B**. A não recua por igual e deu 216 entidades (111 fundidas) sem casca. C deixa o servidor sem paredes |
| Escada | espiral da F5 ou reta | **Reta**. Não depende da F5; cabe no menor andar |
| Patrulha | (A) mover no cliente; (B) mensagens do servidor; (C) função pura do relógio | **C**, com a posição gravada em memória a cada 500 ms (motivo em 2.5) |
| Casas | (A) refazer; (B) vestido por cima | **B**, igual ao `dressHouse` da F5. Interior e portas já funcionam |
| Borda | (A) só parede invisível; (B) relevo, mata e portão, com parede dentro da mata | **B**. O jogador vê por que não passa |

## 4. Contratos (fixos; quem precisar mudar para e reporta)

### 4.1 Área — `build/jpLayout.js` (P0, função pura)
`jpLayout(size) → { half, E:48, terrain:{center, size}, bounds:{minX, minZ, size}, castle:{cx, cz, rot:90, hx:23, hz:23}, camp:{r:12}, exits:[…] }`
- `x0 = −half − 56`; `x1 = half + 8`; `z0 = −half − 8`; `z1 = half + 56`. Lado: 152 / 176 / 204 m.
- Castelo: `cx = x0 + 28`, `cz = −half × 0,05` (eixo da estrada transversal). Rotação de 90° deixa a frente (+z local) voltada para leste, para a vila **[MEDIDO]**.
- `roadEnds(roads)`: pontas a mais de 4 m de outra estrada. Cada uma exige destino ou fechamento a até 6 m.
- Acampamento: canto sudoeste ou sudeste da faixa sul, por semente. No protótipo, a borda do acampamento ficou no pior caso a 69 m da parede mais próxima (melhor canto) **[MEDIDO]**. Aceite: ≥ 40 m.

### 4.2 Prédio japonês entrável (P1, P2, P3)
- Paredes, portas e janelas são entidades `Builder` com `level` explícito. Parede sob a casca: `render:false`.
- Casca: prop `pack:jp-*`, `collider:'none'`, `lodKeep:true`. Portas: `lodKeep:true, hostProp:true`.
- Beirais intermediários: `level` do andar de cima, `lodKeep:true`, **sem** `roof`.
- Telhado do topo: `extra:{roof:true, roofHidden:false}` e `footprint {minX,maxX,minZ,maxZ,bottom:0,top}`.
- Um `groupId` por prédio (torre, portão, cada yagura, cada cabana). Rotação só em múltiplos de 90°.
- Mobília sem interação: `fuseDecor(ents, groupId)` (`towers.js:155`). Baús, suportes com estoque e lojas ficam fora da fusão.
- Material: `PBR` e `metricUV` do `pbrKit.js` da F5. Proibido `vcol` liso em face maior que 0,5 m².

### 4.3 Patrulha — `shared/patrol.js`, `mods/patrol.js`, `server/mods/patrol.js` (P4)
```
token.patrol = { pts:[[x,y,z],…], loop:true|false, v:1.1, ph:0, stops:[{ i, ms, anim?, face? }], hold:null | { p:[x,y,z], f } }
patrolAt(P, nowMs, out) → { x, y, z, heading, moving, anim }   // pura; tabela de trechos em WeakMap
```
- Tempo: `(nowMs + ph) mod período`. Servidor usa `Date.now()`; cliente usa `app.socket.serverNow()`.
- Cliente: igual a `mods/npcReact.js` (`displayPos`, `targetPos`, `lastMoveTime`, `v.e.facing`; `v.e.position` a cada 0,25 s). Nas paradas, `anim` entra na cadeia `app.social.animFor`.
- Servidor: um temporizador de 500 ms, ligado só quando a cena ativa tem patrulha. Ele grava `tok.position` **em memória**, sem mensagem e sem salvar. `livePos` ganha um ramo com o valor exato.
- `api.patrolHold(room, sid, tok)`: grava o ponto atual, publica `hold` uma vez. Chamado em combate, dano, `npc.provoke` (antes de calcular a rota), mover pelo mestre, captura, morte.
- `api.patrolResume`: ajusta `ph` para continuar do mesmo ponto. Boneco movido mais de 0,6 m fica parado até o mestre usar "Voltar à patrulha".
- Reação, combate e `hold` sempre vencem a patrulha. A rota não cruza porta fechada nem muda de andar.

### 4.4 Trabalho no campo (P5)
- Gestos novos em `activityAnims.js`: `act_hoe` (enxada: sobe, bate, puxa), `act_plant` (curvado, muda na mão), `act_harvest` (agachado, foice), `act_wipe` (limpa a testa).
- Itens novos em `HAND_PROPS`: `hoe` e `basket` (`two:true`), `sickle`, `seedling`. `SVC_HELD` liga gesto e item.
- `WORK_FX = { act_hoe:{ at:0.55, fx:'work-dust' }, act_plant:{ at:0.6, fx:'work-splash' }, act_wipe:{ at:0.5, fx:'work-sweat' } }`.
- `farmer` sem patrulha sorteia o gesto por `hashId`; com patrulha, o gesto vem da parada. Vale também para lavradores medievais e mapas salvos (T).

### 4.5 Sorteio e compatibilidade
- Todo sorteio novo: `makeRng(`${seed}-f6-<assunto>`)`.
- `pack:castle-jp`, `pack:pagoda` e `pack:bandit-camp` não mudam. Tudo novo tem id novo.

## 5. Descrição visual (o executor não inventa)

### 5.1 Castelo (`build/jpCastle.js`, `build/jpCastleAssets.js`)
- **Fosso**: anel de 5 m, água e `pack:moat-bank` como hoje. Caixa total 46 × 46 m.
- **Ishigaki**: topo de 32 × 32 m a 4,5 m; pé 1,6 m para fora por lado, com curva (`ishigakiBuf`). Pedras irregulares, cantos em blocos alternados, musgo no pé. Oito paredes invisíveis no perímetro, até 4,4 m.
- **Acesso**: ponte de madeira de 3,2 m de largura; portão yagura-mon com porta dupla real; escada de pedra de 3,2 m de largura, 24 degraus, 4,5 m de altura em 7,5 m, num recorte da base.
- **Pátio**: muro branco (dobei) de 1,6 m com capa de telha e seteiras; 2 yagura de canto de 5 × 5 m, entráveis; poço, alvos de arco, suporte de lanças, 2 pinheiros podados.
- **Torre (tenshu)**, altura total ≈ 4,5 + 12 + 4,2 + 1 = 21,7 m **[CÁLCULO]**:

| Andar | Medida (m) | Piso y | Nível | Cômodos |
|---|---|---|---|---|
| 1 | 18 × 15 | 4,5 | 1 | Corredor de 1,8 m em volta; genkan com guardas; **arsenal**; depósito e cozinha |
| 2 | 16,4 × 13,4 | 7,5 | 2 | Corredor; antecâmara; **salão do daimyō** (≈ 8,5 × 10): estrado, biombo dourado, tatames, almofadas |
| 3 | 13,6 × 10,6 | 10,5 | 3 | Aposentos do daimyō (futon, tansu); sala do conselho |
| 4 | 10,8 × 7,8 | 13,5 | 4 | Mirante; varanda de 1,0 m com guarda-corpo; shoji em 2 lados |

- **Escadas**: bloco de 2,4 × 6,9 m em x de −5,2 a −2,8, dois lances alternados de 1,2 m, subida de 3 m em 4,5 m (33,7°). Cabe no 4º andar e deixa sala de 8,0 × 7,4 m **[CÁLCULO]**.
- **Fachada**: madeira escura até 1,2 m, reboco branco acima, vigas aparentes, janelas de grade. Beiral curvo em cada andar (`roofFacets`), frontão chidori no 2º, telhado irimoya no topo com dois shachihoko.
- **Arsenal**: 3 `katana-rack`, 3 `armor-stand`, 2 `weapon-rack`, yumi na parede, 2 baús com estoque real.
- **Gente**: daimyō sentado, 2 conselheiros, 1 criada, 2 guardas no portão, 4 a 6 samurais em patrulha (muro, corredores 1 e 2). Papel `guard`, roupa `samurai_armadura`.

### 5.2 Pagode (`build/jpPagoda.js`, `pack:jp-pagoda-hall`)
- Térreo entrável de 6 × 6 m, porta dupla, altar, Buda, incenso; 5 telhados curvos, ≈ 18 m com sōrin. Base de pedra com 3 degraus.
- 2º andar por escada reta. Do 3º para cima é fechado e sem porta falsa. Parâmetro `snow` para o inverno.

### 5.3 Casas (`build/jpHouseDress.js`, `pack:jp-dress` e `pack:jp-dress-roof`)
- **Engawa**: tablado de 1,1 m na frente e em um lado, 0,28 m de altura, tábuas separadas, postes de 0,12 m, pedra de degrau; interrompido na porta.
- Treliça de shoji e amado (folha de madeira) ao lado das janelas; ripas verticais; caibros à vista sob o beiral; 2 lanternas de papel emissivas (0 luzes); vaso, vassoura ou lenha por sorteio.
- Porta de entrada: passa de `sliding` para `shoji` em casas novas (`themes.js:176`).

### 5.4 Acampamento (`build/jpBanditCamp.js`)
- Raio de 12 m em clareira de terra batida. 3 cabanas de 4,5 × 4,5 m (tábua torta, telhado de palha, porta velha, 2 camas ou esteiras, baú); a do chefe tem 5,5 × 5 m.
- Paliçada com 2 aberturas, torre de vigia, 1 `cookFire`, 4 troncos de assento, pilha de saque com inventário, jaula, varal.
- 5 / 6 / 8 bandidos de `monsterToken('bandido')` com visual rōnin e ficha; 1 chefe; 1 ou 2 em patrulha.

### 5.5 Bordas (`build/jpBorder.js`)
- **Sul**: a estrada vira trilha na mata; bifurca para o acampamento e termina no **passo da montanha** (`pack:jp-sekisho`): portão de madeira de 5 m fechado, casa de guarda, ombros de rocha, 2 guardas.
- **Leste**: por semente, ponte quebrada sobre ravina curta, deslizamento de pedras ou sekisho.
- **Oeste**: a estrada chega à ponte do castelo. A 2ª transversal termina em roça ou torii com santuário de beira de estrada.
- **Perímetro**: relevo de 2 a 4 m (`raiseHill`) nos últimos 8 m, sugi e bambu em 2 a 3 fileiras, no máximo 120 árvores novas, 8 a 12 paredes invisíveis (`climb:false`) atrás da primeira fileira.

## 6. Ordem e paralelismo (máx. 3 executores somando F4, F5 e F6)

| Onda | Pacotes | Espera |
|---|---|---|
| 1 | P4, P5 | Nada; paralelos a F4 e F5 |
| 2 | P0 | F5 P0 (`pbrKit.js`) |
| 3 | P1, P2, P3 | P0; P3 também F5 P6 (`cookFire`) |
| 4 | P6 | F5 P6 e P7 |
| 5 | **P7 (geradores, um só executor)** | P0 a P6, F4 P7, F5 P9 |
| 6 | P8 (integração) | P7, F4 P8, F5 P10 |

**Arquivos disputados**: `themeFeudal.js` (F4 P7 → F5 P9 → F6 P7); `shared/propBoxes.js` (F4 P8 → F6 P8); `engine/vfx.js` (edição pequena em P5). `assetsAsia.js`, `assetsJpFlora.js`, `levels.js` e `generators.js` não são tocados na F6.

## 7. Pacotes

Regras comuns: comentário com prefixo "V9 (F6)"; nenhum caminho pessoal em arquivo novo; nada de commit, stash ou checkout. O teste reprova no HEAD e passa no novo. Folhas em PNG com `y9_f5_folha_node.mjs`, revistas pelo Opus principal antes de o gerador usar a peça. "Peça que pareça caixa, cano ou cone liso volta."

### P0 — Núcleo
**Arquivos**: novos `build/jpKit.js`, `build/jpLayout.js`, `tools/qa/tests/y9_f6_layout_node.mjs`.
1. `jpKit.js`: `kawaraRoof`, `eave`, `plasterWall`, `timberFrame`, `shojiPanel`, `engawa`, `dobei`, sobre `pbrKit.js`, `roofFacets` (`assetsPagoda.js`) e `ishigakiBuf` (`assetsJpTerrain.js:35`).
2. `jpLayout.js`: contrato 4.1.

**Aceite**: 60 mapas (20 sementes × 3) com castelo, acampamento e saídas sem sobreposição; folha das 7 peças aprovada; 0 materiais fora do `pbrKit` e dos já existentes.
**Navegador**: nenhum.

### P1 — Castelo
**Arquivos**: novos `build/jpCastle.js`, `build/jpCastleAssets.js`; testes `y9_f6_castelo_node.mjs`, `y9_f6_castelo.mjs`.
1. Base, fosso, acesso, paredes invisíveis.
2. Torre pelo contrato 4.2, medidas de 5.1; escadas; guarda-corpo nos vãos.
3. Cômodos, fusão de mobília, arsenal.
4. Portão, yagura, pátio. Exporta `jpCastle(o) → { ents, routes, seats, footprint }`.

**Aceite (Node)**: ≤ 160 entidades sem bonecos; ≤ 6 luzes; casca ≤ 45 mil triângulos e ≤ 10 malhas; busca em grade com raio de 0,3 m liga ponte → portão → pátio → todos os cômodos dos 4 andares; nível da entidade = nível do boneco em cada piso; só 1 entidade `roof:true` por prédio.
**Navegador (1)**: sobe da ponte ao mirante andando e pelo menu, desce, abre shoji, corte de telhado certo nos modos xray e corte, sem queda maior que 0,35 m.

### P2 — Pagode e casas
**Arquivos**: novos `build/jpPagoda.js`, `build/jpHouseDress.js`; teste `y9_f6_casas_node.mjs`.
1. Pagode de 5.2, com `snow`.
2. `dressJpHouse(res, rng) → ents`, 2 malhas por peça.

**Aceite**: nenhuma peça cruza porta ou janela (3 mapas × 3 sementes); engawa ≤ 0,3 m de degrau; pagode ≤ 25 mil triângulos, ≤ 30 entidades, ≤ 1 luz; 0 luzes nas casas.
**Navegador**: coberto em P7.

### P3 — Acampamento e bordas
**Arquivos**: novos `build/jpBanditCamp.js`, `build/jpBorder.js`; teste `y9_f6_borda_node.mjs`.
1. Acampamento de 5.4, reusando `monsterCamp.js` (`monsterToken`, paliçada, torre, saque, `linkFire`).
2. Bordas de 5.5; barreira no padrão de `ubDecor.js:54`.

**Aceite**: ≤ 70 entidades no acampamento; 3 cabanas com porta que abre e interior alcançável; varredura de 72 direções a partir do centro: ninguém chega a menos de 2 m da borda; toda ponta de estrada resolvida; barreiras com `blocksVision`, `blocksLight` e `blocksSound` falsos.
**Navegador**: coberto em P7.

### P4 — Patrulha
**Arquivos**: novos `shared/patrol.js`, `mods/patrol.js`, `server/mods/patrol.js`; edições em `server/mods/livePos.js` (ramo antes da linha da amostra) e `server/mods/npcReact.js` (`hold` antes de `ask`); testes `y9_f6_patrulha_node.mjs`, `y9_f6_patrulha.mjs`.
1. Função pura e testes de continuidade.
2. Servidor: temporizador, `hold`, `resume`, ganchos.
3. Cliente: desenho, animação nas paradas, menu do mestre.

**Aceite (Node)**: salto ≤ 0,05 m entre quadros de 16 ms; servidor e cliente com diferença ≤ 0,02 m no mesmo instante; 0 mensagens em 60 s de patrulha; 20 bonecos ≤ 0,1 ms por passo; `hold` e `resume` sem salto.
**Navegador (1)**: dois clientes veem o mesmo ponto (≤ 0,3 m); golpe em samurai andando acerta; ele reage e volta à rota; iniciar combate congela.

### P5 — Trabalhadores
**Arquivos**: `characters/activityAnims.js`, `characters/paint/handProps.js`, `mods/activities.js`, novo `mods/workFx.js`, `engine/vfx.js` (3 receitas depois da linha 1129); testes `y9_f6_trabalho_node.mjs`, `y9_f6_trabalho.mjs`.
1. Gestos e itens de 4.4.
2. `workFx.js`: dispara na fase `at`, só a ≤ 25 m da câmera, no máximo 6 efeitos por segundo na cena; 4 a 10 partículas pequenas.
3. `activities.js`: mapa por papel, campo e parada.

**Aceite**: folha com 8 quadros por gesto, mão no cabo (erro ≤ 3 cm) e enxada tocando o chão na fase 0,55; 0 luzes; 0 programas compilados em quadro de jogo.
**Navegador (1)**: 4 lavradores trabalhando, item na mão, poeira na batida, `x5_diag_progs_lib` sem compilação.

### P6 — Lojas em prédio
**Arquivos**: novo `build/jpShops.js`; teste `y9_f6_lojas_node.mjs`.
1. Reescreve `chaya`, `ryokan-lobby`, `jp-forge` e `sakaya`. Balcão tenta 4 posições. Dono é criado mesmo sem balcão.
2. Novos cômodos: `bukuya` (armas e armaduras), `yorozuya` (consumíveis e armadilhas), `tsuriya` (pesca).
3. Estoque por `shopData(kind, 'medieval', { theme:'japanese' })` da F5. Katana, wakizashi, tantō e naginata com `weaponBase`; yari com base `lanca`.

**Aceite**: 60 mapas, 100% das lojas com balcão, dono e estoque; todo item vendido tem `kind` e `data`; katana comprada ataca.
**Navegador**: nenhum (reusar `y9_shop_buy`).

### P7 — Geradores (um executor)
**Arquivos**: `build/themeFeudal.js`, `build/themes.js` (176 e luzes de `jp-storage`/`jp-kitchen`), `build/themeFootprints.js`, `places/onsenMap.js`, `build/themeCity.js` (≈ 686), `ui/generatorDialog.js` (descrição); testes `y9_f6_mapa_node.mjs`, `y9_f6_mapa.mjs`.

| Linhas de `themeFeudal.js` (conferir após F4 e F5) | Mudança |
|---|---|
| 51-94 | Cômodos passam para `jpShops.js` |
| 215-218, 729 | Terreno e limites por `jpLayout` |
| 226-236 | Estradas oeste e sul prolongadas; trilha do acampamento |
| 259-290 | Sai o castelo antigo; entra `jpCastle` na faixa oeste |
| 329-333 | Saem os 2 `bandit-camp`; entra `jpBanditCamp` |
| 376-394 | Pagode reservado **antes** das casas |
| 453-496 | `dressJpHouse`; 1 a 3 lojas novas por tamanho |
| 498-519 | Onsen na faixa sul (média e grande) |
| 521-541 | Lavradores em todo campo, com parada e gesto; sem `F.talk` |
| 621-632 | Dupla de samurais vira patrulha na estrada principal |
| 676-710 | Kawara, neve e raios de luz cobrem as peças novas, nas 4 variantes |

Bonecos: castelo, acampamento e campo usam `Folk` próprio, para não esvaziar as casas. Onsen (mapa): pagode e estrada fechada. Tóquio: pagode na praça do santuário.

**Aceite** (20 sementes × 3 tamanhos × 4 variantes): castelo, acampamento, pagode e campo com lavrador em 100%; acampamento ≥ 40 m; construções postas ≥ HEAD; tetos da seção 8.
**Navegador (1)**: mapa médio; vai da entrada ao castelo e ao acampamento, tenta sair pelos 4 lados, entra em cabana e casa.

### P8 — Integração (um executor)
1. `WRITE=1` em `y9_f3p_boxes.mjs` depois da F4 e da F5.
2. Compatibilidade: mapa salvo no HEAD abre igual (`x5_ja_oldsave`).
3. Atualizar valores em `x5_ja_*`, `w3_geradores_feudal`, `v6e_feudal`, `v7v2_count`, `v7v4_*`.
4. Conferir as entregas da F4 (grama nos campos floridos, culturas) e da F5 (barracas).

**Navegador (1)**: `y9_f6_custo.mjs`, a partir de `y9_f2_vila_custo.mjs` com `GPU=1`, HEAD contra novo na mesma sessão.

**Comando de teste**: `node tools/qa/run.mjs <nome do teste>` para navegador, um por vez; `node tools/qa/tests/<teste>_node.mjs` para Node. Conferir a sintaxe de `run.mjs` no `brief.md`.

## 8. Limites de desempenho

| | Pequena | Média | Grande |
|---|---|---|---|
| Entidades (máx.) | 1.050 | 1.400 | 1.900 |
| Bonecos (máx.) | 66 | 96 | 150 |
| Luzes | ≤ HEAD | ≤ HEAD | ≤ HEAD |
| JSON | ≤ 1,6 × HEAD | ≤ 1,6 × HEAD | ≤ 1,5 × HEAD |
| Geração em Node | ≤ 150 ms | ≤ 200 ms | ≤ 250 ms |

- **Luzes**: castelo 6, acampamento 1, pagode 1. Compensação: casas passam de 3,6 para no máximo 2 luzes, com andon emissivo. O sombreador já usa número fixo de luzes por qualidade.
- **Desenhos**: vista da vila ≤ HEAD + 30; pátio do castelo ≤ 420; dentro de um andar ≤ 12 a mais. Referência antiga, da V8: 333 a 355 desenhos e 1,54 a 1,58 milhão de triângulos na vila pequena. Medir o HEAD de novo antes de comparar.
- **Triângulos**: ≤ HEAD + 20% na pior vista.
- **FPS**: queda ≤ 5% na vila; ≥ 45 no pátio, na máquina de teste.
- **Servidor**: 0 mensagens por segundo de patrulha; ≤ 0,1 ms a cada 500 ms.
- **Programas**: 0 compilados em quadro de jogo.
- **Se passar do teto**: 1º fundir a mobília sem interação das casas; 2º cortar árvores novas para 80; 3º tirar 1 yagura. Nunca cortar andares do castelo.

## 9. Riscos

| Risco | Mitigação |
|---|---|
| Alguma tela ou regra ainda usa a posição antiga do patrulheiro | Gravação em memória a cada 500 ms (erro ≤ 0,55 m); teste de golpe em movimento |
| Terreno maior perde definição (malha satura em 256) | Pintura de estrada testada em 204 m; se borrar, a faixa sul cai para 40 m |
| Mata densa pesa em triângulos | Árvores já são instanciadas e viram imagem a partir de 60 m; teto de 120 |
| Câmera em 3ª pessoa encosta em parede invisível | Barreira atrás da 1ª fileira; conferir em P7 |
| F4 e F5 mudam `themeFeudal.js` antes | P7 só começa com as duas fechadas e relê o arquivo |
| Castelo com cara de blocos | Folha revista andar por andar antes de P7 |
| Casas perdem luz demais | Comparar captura noturna do HEAD com o novo |

## 10. Decisões do dono (padrão em negrito; o trabalho não para)

1. Mapas alcançados: **4 variantes feudais completas; onsen com pagode e estrada fechada; Tóquio só com pagode**. Alternativa: só os feudais.
2. Mapa novo com a mesma semente sai diferente do antigo: **sim**; mapas salvos não mudam.
3. Tamanho do mapa: **cresce para 152 / 176 / 204 m**. Alternativa: castelo só em média e grande.
4. Pagode: **entrável no térreo e 2º andar**. Alternativa: até o topo, com a espiral da F5.
5. Bandidos: **parados ou em patrulha até alguém agir**; não atacam sozinhos.
6. Palácio (goten) separado no pátio: **não nesta fase**; o salão fica na torre.
7. Saída leste: **sorteada entre ponte quebrada, deslizamento e portão**.

## 11. O que não foi verificado

Nada foi visto em navegador; não há medida nova de FPS nem de desenhos. Hipóteses a confirmar antes de codar:

| Hipótese | Quem confirma |
|---|---|
| Falha do balcão vem da reserva das portas dos fundos | P6, imprimindo a recusa de `F.place` |
| Barreira `render:false` não atrapalha a câmera em 3ª pessoa | P3, lendo `thirdPerson.js`; P7 no navegador |
| Grama e terreno aguentam 204 m sem perda visível | P7, captura |
| Gravar `tok.position` em memória não dispara salvamento nem confunde visão no servidor | P4, antes do cliente |
| Gestos novos não travam na primeira pintura | P5; aquecer na fila existente |
| Onsen pequeno cabe na faixa sul | P0, no teste de caixas |
| `cityLod` aceita os prédios novos como construção | P1, lendo o filtro de casca |
| Montaria e veículo respeitam a barreira | P7 |
| Contagens finais de entidades e triângulos do castelo (estimativa minha) | P1, no teste Node |

**Confiança**: alta no diagnóstico e na área; alta na regra de níveis; média nos orçamentos do castelo e da mata; média na patrulha até o teste com dois clientes.

# Revisão do Opus principal (23/12): vale sobre o texto acima
- ACEITO: diagnóstico, área em faixas (o miolo da vila não muda de lugar), castelo por `Builder` + casca, patrulha pelo relógio, pacotes, ondas e tetos. Decisões 1 a 7: segue o padrão em negrito.
- Comando de navegador correto: em `tools/qa`, `GPU=1 node run.mjs http://localhost:<porta> tests/<teste>.mjs out/<dir> > out/<dir>.json 2>out/<dir>.err` (código de saída 0 mesmo com falha: ler o JSON). O comando do fim do P8 está errado.
- P4: provar em Node, ANTES do cliente, que gravar `tok.position` em memória a cada 500 ms (a) não gera mensagem, (b) não marca a sala para salvar, (c) não muda quem vê quem de forma diferente da posição real, (d) não faz o Ctrl+Z do mestre desfazer passo de patrulha. Se algum falhar, parar e relatar.
- P4: patrulheiro morto, preso, dormindo ou montado não anda; troca de cena e recarga continuam do ponto certo.
- P5: vale para todas as fazendas (medievais também); suor e poeira discretos, como pede o texto.
- P1, P2 e P3 só entram no gerador depois de eu ver as folhas (4 lados, 3/4, perto, noite, e cada andar por dentro). O castelo é a peça principal da fase: silhueta larga na base e estreita no topo, telhados com curva visível e telha em relevo.
- Barreira da borda: o jogador precisa VER o motivo (rocha, mata fechada, portão). Parede invisível em campo aberto reprova.
- Portas `lodKeep:true`: conferir que continuam funcionando de longe e que não somem quando o prédio vira versão distante.
- Se o orçamento de luzes não fechar com andon emissivo, relatar antes de tirar luz de casa existente (o dono gosta das noites iluminadas).
