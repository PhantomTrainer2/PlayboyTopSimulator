# FASE 7 — Reforma do mapa cyberpunk (Night City): diagnóstico e plano fechado

Caminhos relativos à raiz do projeto. Linhas = árvore de trabalho atual (os arquivos do cyberpunk não têm alteração pendente). Medidas = geradores rodados em Node, sem navegador nem servidor.
Marcas: **[MEDIDO]**, **[LIDO]**, **[CÁLCULO]**, **[HIPÓTESE]**. Classes: **T** = todos os mapas, inclusive salvos; **N** = só mapas novos; **V** = primitiva nova (mapa salvo intacto).

## 0. Resumo

1. **Escuridão.** Só 42 a 49% da rua passa do mínimo de luz para um jogador de visão normal enxergar. **[MEDIDO]** Trocar `globalLight` para `true` não resolve: às 23 h `daylight` vale 0, e `true` dá o mesmo que `false`. **[LIDO + CÁLCULO]** A cena precisa aceitar um número (claridade da rua).
2. **Boate.** Nenhuma parede bloqueia a entrada: ela é alcançável em 6 de 6 mapas com a porta aberta. **[MEDIDO]** O que o jogador vê é um painel quase preto de 3,4 × 3,0 m desenhado na frente da porta. **[LIDO]**
3. **Prédios.** 231 de 247 construções com parede externa já são entráveis. As 16 seladas são todas "prédio de região". **[MEDIDO]** Também são maciços as torres dentro do mapa, os megablocos e os barracos. O pacote de prédios trata só desses.
4. **Quadrados coloridos** são os `air-flyers`: pontos sem textura, que o WebGL desenha quadrados. **[LIDO]**
5. **Veículos falsos** são só os voadores. Os carros de rua já são reais desde a Fase 3. **[LIDO]**
6. **Spinner:** veículo novo, com voo próprio, colisão em cima e embaixo e limites no servidor. Os AVs do trânsito viram entidades reais com motorista, em laços a 18, 23 e 28 m sobre as ruas. Todos os laços testados têm essa altura livre. **[MEDIDO, com a ressalva do §2.6]**
7. **Passarelas:** o gerador planeja até 4, mas o metrô apaga todas. Há 0 nos 9 mapas medidos. **[MEDIDO + LIDO]**
8. São 9 pacotes (P1 a P9). P1, P2 e P3 não dependem das Fases 5 e 6. P8 (geradores) é um só executor.

## 1. Frase do documento → situação → pacote

| Frase | Situação hoje | Classe | Pacote |
|---|---|---|---|
| Remover barracas medievais | `cy-lona` 3/15,7/23,3 por mapa (`cyberBlockAssets.js:132`), `street-stall` 26,7/38/74,7 (`assetsCyber.js:188`, caixa com 4 postes). Nos lotes (`cyberBlocks.js:121-166`): barril, carroça, fogueira, caixote | T+N | P2, P8 |
| Remover "Stick Man" | `mods/cyberPedestrians.js` (até 60 figuras planas), `mods/cyberResidents.js` (até 12 bonecos de caixa e esfera), holograma `dancer` (`cyberAtmos.js:34`), `hologram` tipo 0 (`assetsCyber.js:112`) | T | P2 |
| Só tokens reais com visual cyber | Os tokens gerados já são reais, com 17 arquétipos (`npc/cyberFolk.js`); ficam parados | N | P7, P8 |
| Remover quadrados coloridos | `air-flyers` (`build/cyberAtmos.js`, ~259-292) e `air-swarm` (~192-227) | T+N | P2, P8 |
| Chuva fina, vapor, fumaça | Chuva a 0,65 e névoa já existem; vapor 6/27/31 | N | P3, P8 |
| Remover veículos geométricos atravessáveis | `flyGeo`/`flyMesh` (`mods/cyberTraffic.js:47-96`); `forNear()` devolve vazio, sem colisão | T | P4 |
| Carros reais com colisão e motorista | Pronto na F3: `veh:*` com motorista NPC, pare em semáforo, atropelo | — | só conferir em P9 |
| Spinner pilotável | Não existe; helicóptero (`vehicles/physics.js`, `stepHeli`) atravessa teto ao subir | V | P1 |
| Altitude, propulsores acesos, colisão | Teclas `veh.up`/`veh.down` prontas (`manager.js:643-657`) | V | P1 |
| Lugares sem parede | Nenhum prédio sem parede externa (7 mapas). Lotes abertos: "Cápsulas", "Pátio de fliperama", "Cassino": 5,7/29,3/34,3 peças ao ar livre | V+N | P5, P8 |
| Bloqueio da boate | `places/assetsUC.js`, `uc-club-front` (~443) | T | P2 |
| Prédios entráveis com interior | 12/27/38 por mapa já entráveis; 0,7/3/3 selados; torres 0/2,3/4; megablocos 0/1,7/2,3; barracos 4,7/10,7/19,3 | V+N | P5, P8 |
| Clínica ripperdoc, cibernética, bares | Salas prontas; 2.108 de 3.180 itens à venda são genéricos | N | P6 |
| Boate | 0/1/1: mapa pequeno não tem | N | P8 |
| Estações de metrô | Prontas na F3 (4/4/5,3 por mapa) | — | só conferir em P9 |
| Iluminar as ruas | §2.1 | T+N | P3, P8 |
| Faixas de pedestres | 0 na lista da semente 1; a peça por célula existe (`streetFurniture.js:337-365`) | N | P8 |
| Outdoors holográficos legíveis | `holo-big` 4/9,3/12,7; texto ilegível | V+N | P3, P8 |
| Becos, caçambas, lixo, fios, máquinas | Existem, espalhados: caçamba 2,3/10/17; sacos 4/20/25; máquina 11/23/32 | V+N | P3, P8 |
| Quiosque de lámen | Não existe na rua | V+N | P3, P8 |
| Passarelas elevadas | 0 em 9 mapas | N | P3, P8 |
| Vapor, poças, neon coerente | Poças e vapor existem; todo poste recebe cor de neon pura (`themeCity.js:496-498`) | N | P8 |
| Zero vazios | Traçado "avenida" vira tira: média semente 1 ocupa 13% da cena; grande semente 1, 9% | N | P8 |

## 2. Diagnóstico

### 2.1 Luz
- `vision.js:71-79`: visão normal só revela onde `luz ≥ 0,15`. `postfx.js:473` multiplica o que se vê por essa mesma luz. **[LIDO]**
- `themeCity.js:678`: `globalLight:false`. `vision.js:231-235`: fora disso o valor é `environment.daylight`. `environment.js:112-150`: às 23 h o sol está a −43°, `daylight` = 0. **[LIDO + CÁLCULO]**
- 52 a 63% dos pontos de faixa quase não recebem luz de poste. Distância até o poste mais próximo: mediana 11 a 13 m, p90 21 a 25 m, máxima 44 a 46 m. **[MEDIDO]**

| Rua visível (luz ≥ 0,15, sem sombra de parede) **[MEDIDO]** | |
|---|---|
| Hoje, todas as luzes | 42 a 49% |
| Só postes, hoje | 36 a 44% |
| Postes com alcance de 20 m | 64 a 76% |
| Postes com alcance de 26 m | 79 a 93% |

### 2.2 Tamanho do mapa **[MEDIDO]** (3 a 4 sementes por tamanho)

| | Pequena | Média | Grande |
|---|---|---|---|
| Entidades | 1.711–1.772 | 4.353–4.615 | 6.115–6.328 |
| JSON (KB) | 931–970 | 2.399–2.575 | 3.373–3.512 |
| Entidades `light` | 63–67 | 170–173 | 242–245 |
| Tokens | 60–66 | 223–238 | 284–301 |
| Tokens na rua, a pé | 42–50 | 129–145 | 179–198 |
| Emissores de partículas | 5–8 | 8–14 | 11–16 |
| Lado da cena (m) | 197–209 | 344–457 (653 na semente 1) | 411–460 (956 na semente 1) |

A tira vem de `cityGrid` (`city.js:649`): traçado `avenue` usa sempre 2 quadras de fundo, sem limite de proporção. Numa cena de 956 m, a máscara de luz de 1.024 px cai para cerca de 0,93 m por ponto. **[CÁLCULO]**

### 2.3 Prédios
- Porta aberta: 231 de 247 alcançáveis da rua; 16 seladas, 100% "prédio de região" (`cyberBlocks.js:280-312`): 4 paredes de até 70 m, telhado, fachada e nada dentro. **[MEDIDO]**
- `cyberBlocks.js:294` põe a `cyber-facade` sem `collider:'none'` explícito. O padrão da primitiva hoje já é `none` (`cyberTowers.js:352`), mas é o mesmo tipo de peça que bloqueava calçadas. **[LIDO]**
- Andares altos: em cyber, `generators.js:355-356` não põe luz real do 1º andar para cima. **[LIDO]**

### 2.4 Boate **[LIDO]**
- `k.box(dw + 1.0, 3.0, 0.1, '#111116', dx, 0, 0.05, …)`: painel cheio cobrindo o vão. Na frente há ainda um plano pulsante de `dw + 2,6` × 3,6 m em z 0,22.
- O clique na porta provavelmente acerta o painel (o raio do mouse testa todos os objetos). **[HIPÓTESE]**
- Mapa salvo antigo pode guardar a fachada com `collider:'box'` de 0,8 m; o comentário em `themeCity.js:435` diz que ela bloqueava a calçada. **[LIDO]** Se há mapa do dono nesse estado: **[HIPÓTESE]**.
- O painel é o mesmo da boate moderna: o conserto vale para as duas.

### 2.5 Trânsito existente **[LIDO]**
- Servidor `server/mods/cyberTraffic.js`, 10 Hz, só na cena ativa com alguém conectado. Teto de 16 carros e 6 voadores.
- Terra: entidades `veh:*` com motorista. Mensagem `traffic.v` = `[id, x, z, giro, v, volante, bits]`, **sem altura**.
- Filtro por altura: carro só considera veículo ou pessoa a até 2,2 m da sua altura (`:457`, `:487-490`) e parede entre 0,3 e 1,4 m (`:476`). Um AV acima de 2,2 m não para o trânsito; pousado na pista, para.
- Voadores (`:733-814`, `:929-936`): sem entidade, altura = topo mais alto + 8 m, corredor reto, mensagem de 9 números a 10 Hz. A conta de topos só conhece `cyber-tower`: eles podem cruzar `cy-mega`.
- `scan`/`enroll` tratam qualquer `vehicle.traffic` verdadeiro como carro de rua e o puxam para a faixa mais próxima (a mais de 6 m, tiram do trânsito).
- Metrô: tabuleiro de 6,2 a 7,15 m; trem varre 5,2 a 10 m; cobertura da estação até 10,35 m (`shared/metroLine.js`, contrato da F3B).

### 2.6 Espaço aéreo **[MEDIDO]**
Laços retangulares sobre o eixo das ruas, cantos com raio de 10 m, faixa de ±2 m:

| | Pequena | Média | Grande |
|---|---|---|---|
| Laços possíveis | 12–18 | 180–234 | 366–513 |
| Livres a 14 m | 5 a 18 (semente 2: 5 de 12) | 174–214 | 338–495 |
| **Livres a 18 m** | **todos** | **todos** | **todos** |
| Obstáculo mais alto | 14,5 m | 14,7 m | 14,7 m (`holo-big`) |

Ressalvas: (a) `cyber-facade` foi excluída da conta porque a caixa padrão dela exagera a projeção; a pele fica a 0,2 m da parede, mas o letreiro vertical não foi medido **[HIPÓTESE: não chega ao eixo da rua]**; (b) as peças do metrô não apareceram na conta, mas o topo delas (10,35 m) fica abaixo de 18 m **[CÁLCULO]**.

### 2.7 Veículos **[LIDO]**
- `veh.sync` (`server/mods/vehicles.js:210-252`) só confere números finitos e dono: sem borda, teto nem velocidade.
- `enter` (`:258-288`) não confere distância no servidor. `hijack` mede só x e z: quem está embaixo de um AV passaria.
- `exit` põe o token na superfície abaixo (`controls.js:143-161`): sair a 60 m seria teleporte grátis ao chão.
- Morte do motorista limpa `driverCid` (`deathState.js:40`) e ninguém mais simula o veículo: um AV ficaria parado no ar.
- `_ground` (`manager.js:525`) ignora objeto invisível: telhado cortado ou escondido por distância deixa de ser chão.
- `_simulate` já colide com outros veículos a até 3 m de diferença de altura: AVs como entidades entram nessa conta sem caminho novo.
- A visão é filtrada pela altura dos olhos (`vision.js:419`): um piloto a 40 m enxerga por cima das paredes. O alcance padrão de 40 m limita o que ele vê.

### 2.8 Desenhos por quadro (referência antiga, `tools/qa/v7/readme_perf.md`, grande, semente 4)
Rua 414, meia altura 2.240, topo 2.420. **Voar leva o jogador da primeira para as outras duas.** É o maior risco de desempenho da fase.

## 3. Opções e escolhas

| Tema | Opções | Escolha e motivo |
|---|---|---|
| Claridade | (a) mais luzes; (b) `globalLight:true`; (c) número na cena | **(c) + postes melhores.** (a) muda a contagem de luzes; (b) não tem efeito à noite |
| AVs do trânsito | (a) manter malha instanciada e somar colisão; (b) função do relógio, como o metrô; (c) entidade real em laço, simulada no servidor | **(c).** (a) mantém o modelo falso; (b) não freia para ninguém. O estado é uma posição no laço (`s`) e uma velocidade: barato |
| Cruzamento de AVs | Prioridade ou alturas diferentes | **Uma altura por laço** (18, 23, 28 m): não há cruzamento a resolver |
| Física do spinner | Reusar `stepHeli` ou função nova | **Função nova.** O helicóptero leva ~3,8 s para subir, desliza muito e atravessa teto |
| Pedestres | Tokens novos ou converter os da rua | **Converter.** 0 tokens a mais; já há 42 a 198 na rua |
| Prédios altos | Interior em todos os andares ou base entrável + corpo | **Base de 2 andares + corpo com janelas.** Interior até 70 m estouraria entidades |
| Barracas em mapa salvo | Converter entidades ou redesenhar no lugar | **Redesenhar `street-stall` e `cy-lona`** (só existem no cyber). Barril, carroça, fogueira e caixote são de uso geral: só saem dos geradores |

## 4. Contratos (fixos; quem precisar mudar para e reporta)

### 4.1 Spinner — `public/js/vehicles/spinner.js` (P1)
```js
SPINNER = { len: 4.9, wid: 2.1, hgt: 1.75, vMax: 28, accel: 9, climb: 6, sink: 5, ceiling: 120, spool: 1.5, drag: 0.9 }
stepSpinner(sim, inp, meta, P, env, dt, canDrive) → null | { impact, land?, ceil? }   // pura: roda em Node
env.solidGround(x, z, fromY) → y      // inclui telhado e tabuleiro invisíveis (corte de andar, distância)
env.solidCeil(x, z, fromY, max) → y | Infinity
buildSpinner({ variant, color }) → modelo no formato de vehicles/models.js, com meta.type = 'spinner'
```
Ids: `veh:spinner` (4 cores fechadas), `veh:spinner-taxi`, `veh:spinner-police`. No máximo 6 modelos distantes.

### 4.2 Servidor do spinner (P1)
- `veh.sync`, **só para tipo spinner e cliente que não é mestre**: posição dentro de `walkRect` (guardado por cena), y entre −5 e 125, deslocamento ≤ 45 m/s × tempo + 3 m. Fora disso: ignora e responde ao motorista `veh.fix { id, p, r }`.
- O cliente já manda `x.alt` (altura sobre a superfície). O servidor guarda em memória `alt` e `gndY = y − alt`.
- `enter` e `hijack`: distância 3D ≤ 4 m e |dy| ≤ 1,5 m. `exit`: recusado com `alt > 1,2` (`result: 'midair'`); mestre e veículo em chamas passam, e a posição de saída é a do veículo (a queda da F2 cuida do resto).
- **Sem motorista no ar** (morte, desconexão, troca de lugar): o servidor desce o AV a 3 m/s até `gndY`, 5 Hz, e grava uma vez no fim. Destruído no ar: 14 m/s, com dano de queda da F2. O temporizador só existe enquanto houver AV nesse estado.

### 4.3 Trânsito aéreo — `public/js/shared/airLanes.js` (P4; puro, igual no servidor e no cliente)
```js
scene.traffic.air = { v: 1, loops: [{ x0, z0, x1, z1, R: 10, y, turn }] }
planAirLoops(graph, boxes, { size, seed }) → loops    // 1/2/3 laços; alturas 18, 23, 28
airPose(loop, s, out) → { x, y, z, yaw }              // reusa buildPath e pieceLength de metroLine.js
entidade.vehicle.traffic = { air: k }                  // k = índice do laço
mensagem traffic.air { sceneId, ts, c: [id, s, v, …] } // 2 Hz, e na hora quando a velocidade-alvo muda
```
- `eligible`, `scan`, `enroll`, `trim`, `respawn`, modelo de reposição, `purgeLeftovers` e `trafficPanel.js` separam ar de terra por `traffic.air`.
- O servidor escreve `position` e `rotation` em memória a cada tique, sem salvar, como faz com os carros.
- **Regra do espaço aéreo: nada novo acima de 15 m sobre a pista.** Vale para P3, P5 e P8.

### 4.4 Claridade da cena (P3)
- `scene.vision.globalLight`: `false` = 0; `true` = `daylight`; **número** = `max(daylight, número × lightK)`. Mapa salvo não muda.
- Gancho: `rangeHook(tokenId, range) → range` no sistema de visão. P1 o preenche: piloto ou passageiro com `alt > 8` enxerga até 90 m. O raio global do mestre continua mandando.

### 4.5 Prédio (P5): contrato F5 4.3 e material F5 4.1
```js
buildCyBlock({ rect, side, region, H, seed, uid }) → { ents, rooms, spots }   // troca o "prédio de região"
buildCyPodium({ kind: 'tower'|'mega', x, z, facing, seed, uid }) → { ents, top, rooms, spots }
buildCyPavilion({ theme: 'capsule'|'arcade'|'casino', x, z, facing, w, d, seed, uid }) → { ents, spots }
buildCyShack({ x, z, facing, n, color, seed, uid }) → { ents, spots }
```
### 4.6 Lojas (P6): contrato F5 4.4
`STOCK[kind].cyber` em `places/shopStock.js`, e **as salas passam a chamar `shopData(kind, 'modern', { name, theme: 'cyber' })`**. Preencher só a tabela não muda nada: `cyberShops.js:21` e `themes.js:131-144, 434` montam os itens à mão.

### 4.7 Pedestres (P7): contrato F6 4.3
`cyberWalkers(ents, walks, { size, seed })` recebe os tokens da rua e grava `patrol` nos escolhidos. Não cria token.

### 4.8 Sorteio e compatibilidade
Todo sorteio novo usa `makeRng(`${seed}-f7-<assunto>`)`. Primitiva retirada do gerador continua registrada. Mapa salvo abre sem erro e sem entidade perdida.

## 5. Descrição visual (o executor não inventa)

### 5.1 Spinner (`veh:spinner`)
- Casco em cunha por seções interpoladas (≥ 9 seções, ≥ 14 pontos cada, quinas chanfradas): bico baixo a 0,55 m do chão, cabine no terço da frente, traseira cortada. Frestas de painel, 2 entradas de ar laterais, para-lamas cobrindo os propulsores.
- Cabine de vidro facetada (mesmo vidro dos carros), com moldura. Dentro: 2 bancos na frente, 2 atrás, painel com 3 telas emissivas, manche.
- 2 portas que abrem para cima (70°), ligadas ao `doorPulse` existente.
- 4 propulsores em dutos, com bocal, 6 aletas internas e anel emissivo. Inclinam até 35° conforme a aceleração. Chama curta por trás do anel, comprimento 0,2 a 0,9 m pela potência, azul-claro no civil, âmbar no táxi.
- Frente: 2 faixas brancas de LED. Traseira: 1 barra vermelha. Laterais: pontos âmbar. Trem de pouso: 3 sapatas que recolhem acima de 1,5 m.
- Cores civis: grafite, branco sujo, vinho, azul-petróleo; riscos e fuligem no material. Táxi: amarelo queimado com faixa preta e letreiro. Polícia: preto e branco, barra de luz emissiva que pisca **sem luz real**.
- Até 16 malhas e 12 mil triângulos de perto; de longe, 1 malha e até 1,5 mil.

### 5.2 Luz da rua (`build/cyberStreetKit.js`)
- `pack:cy-lamp`: poste de 6,2 m, mastro de seção oitavada com base parafusada, braço curvo de 1,6 m, luminária achatada com difusor emissivo, caixa de força, adesivos, 1 câmera em cada 3.
- 70% âmbar-claro `#ffe2b8`, 30% branco-frio `#cfe6ff`. Neon colorido fica nos letreiros, não nos postes.
- `pack:cy-lightpool`: manchas de luz no chão fundidas por célula de 60 m (`params.list = [x, z, raio, cor]`), mesmo tipo de material do `uc-pulse`, sem luz real.
- `pack:cy-billboard`: outdoor de 4,0 × 2,2 m com estrutura metálica, base a 5 m, topo ≤ 9 m. Texto com letras ≥ 0,45 m, uma cor de fundo e uma de letra. Uma textura única de 1.024 px com 12 anúncios:
  "NOODLES 24H", "CLÍNICA CROMO", "ALUGUE SEU SPINNER", "HOTEL CÁPSULA — VAGAS", "SINTÉTICOS NEXUS", "SEGURO DE IMPLANTES", "METRÔ: PRÓXIMA ESQUINA", "BANCO KUROGANE", "ÁGUA LIMPA R$ 9", "RECRUTAMOS PILOTOS", "BAR 2077", "NÃO ALIMENTE OS DRONES".

### 5.3 Rua cheia
- `pack:cy-ramen`: quiosque de 3,2 × 2,4 m. Balcão com tampo de aço, 4 banquetas, panela com vapor emissivo, cortina curta de lona técnica, telhado curvo de chapa ondulada, cardápio em LED, 2 botijões, fiação aparente.
- `pack:cy-alley`: conjunto fundido por beco (comprimento variável): dutos, condensadores, escada de incêndio, fios em feixe, caçamba, 3 a 6 sacos, caixas de papelão molhadas, grafite, lâmpada de parede emissiva. Caçamba e dutos baixos com `segments`.
- Vapor: `steam-vent` existente, em bueiros junto ao meio-fio e na saída de becos.
- Passarela: `cy-walkway` existente, 5,4 m, com guarda-corpo e faixa de LED branca no degrau.

### 5.4 Peças refeitas no lugar (P2)
- `street-stall`: mesma área e mesmo colisor. Balcão chanfrado de metal amassado, chapa quente com espetos, toldo de lona técnica com curva e costura, 3 lâmpadas pendentes, painel de LED com preços, cabo até o chão. `params.color` tinge só o LED.
- `cy-lona`: armação metálica dobrável com lona impermeável remendada, tiras refletivas, 2 lâmpadas de LED. Nada de paus de madeira.
- `holo-big` `dancer` e `hologram` 0: viram anúncio com rosto em linhas de varredura (busto, não boneco de traços).
- `air-flyers` e `air-swarm`: grupo vazio.

### 5.5 Prédios (P5)
- **Prédio residencial** (8–11 × 7–10 m). Térreo: hall com caixas de correio, porteiro eletrônico, painel de avisos, porta de elevador com aviso "EM MANUTENÇÃO", escada. 1º andar: corredor e 2 apartamentos (cama embutida, cozinha compacta, mesa, tela de parede, armário, janela para a rua, roupa e lixo). Acima de 6,6 m: corpo maciço `pack:cy-upper` com janelas, sacadas, condensadores, dutos, sem porta pintada.
- **Base da torre** (14 × 14 m, 2 andares): hall de pé-direito duplo, recepção em pedra escura, catracas, 2 poltronas, planta, painel com nome da empresa, segurança real. Mezanino com clínica ripperdoc (maca articulada, braço cirúrgico, vitrine de próteses, tela de exames). A `cyber-tower` começa em y = 6,6.
- **Base do megabloco** (20 × 20 m): galeria coberta de 4 m atravessando a base, com 4 portas: 2 apartamentos, 1 bar, 1 loja de cibernética. O megabloco começa em y = 6,6.
- **Pavilhão**: 3 paredes, teto e frente. Cápsulas: 2 fileiras de cápsulas, armários, balcão. Fliperama: 6 a 8 máquinas, balcão de fichas. Cassino: porta, 2 mesas de carta, 4 caça-níqueis, crupiê real.
- **Barraco**: cômodo térreo de 4 × 4 m com porta (colchão, fogareiro, prateleira, fio com lâmpada); unidades empilhadas acima são corpo com janela e escada externa.

### 5.6 Regra comum
Peça que pareça caixa, cano ou cone liso volta. Folha com 4 lados, 3/4, perto, noite e cada andar por dentro, vista pelo Opus principal **antes** de o gerador usar.

## 6. Ondas e paralelismo (máx. 3 executores somando F4, F5, F6 e F7)

| Onda | Pacotes | Espera |
|---|---|---|
| 1 | P1, P2, P3 | Nada da F5 ou F6 |
| 2 | P4 | P1 |
| 2 | P5 | F5 P0 e P2 |
| 2 | P6 | F5 P7 |
| 3 | P7 | F6 P4 (com a prova em Node aceita) |
| 4 | **P8 (um executor)** | P1 a P7, F5 P9, F6 P7 |
| 5 | P9 (integração) | P8, F6 P8 |

**Donos de arquivo**

| Pacote | Arquivos |
|---|---|
| P1 | novo `vehicles/spinner.js`, `server/mods/airDrop.js`; `vehicles/{catalog,physics,manager,controls,handling}.js`; `server/mods/vehicles.js`; `mods/metro.js` (1 função exposta) |
| P2 | `build/cyberAtmos.js`, `build/assetsCyber.js`, `build/cyberTowers.js`, `build/cyberBlockAssets.js`; `mods/{cyberAtmos,cyberPedestrians,cyberResidents}.js`; `places/assetsUC.js` |
| P3 | novo `build/cyberStreetKit.js`; `engine/vision.js`; `ui/panels/fowPanel.js`; `build/metroPlan.js` |
| P4 | novo `shared/airLanes.js`; `server/mods/cyberTraffic.js`; `build/trafficSetup.js`; `mods/cyberTraffic.js`; `mods/trafficPanel.js` |
| P5 | novos `build/cyberHalls.js`, `build/cyberHallAssets.js` |
| P6 | `places/shopStock.js`, `build/cyberShops.js`, `build/themes.js`, `items/library.js` (só entradas novas) |
| P7 | novo `build/cyberWalkers.js` |
| P8 | `build/themeCity.js`, `build/cyberBlocks.js`, `build/city.js` |
| P9 | `shared/propBoxes.js`, README, testes de conjunto |

Disputados com outras fases: `themeCity.js` (F6 P7 → F7 P8), `propBoxes.js` (F4 P8 → F6 P8 → F7 P9), `shopStock.js` (F5 P7 → F7 P6). Conferir se F5 ou F6 tocam `themes.js` antes de soltar P6.

## 7. Pacotes

Regras comuns: comentário com prefixo "V9 (F7)"; nenhum caminho pessoal em arquivo novo; nada de commit, stash, reset ou checkout. O teste reprova no HEAD (`routeSwap` de `tests/v6d_lib.mjs`) e passa no novo. No máximo 2 arquivos de navegador por pacote; o resto em Node. `physics.near()` reusa a lista: copiar antes de guardar.
Navegador, em `tools/qa`: `GPU=1 node run.mjs http://localhost:<porta> tests/<teste>.mjs out/<dir> > out/<dir>.json 2>out/<dir>.err` (código de saída 0 mesmo com falha: ler o JSON).

### P1 — Spinner
1. `stepSpinner` conforme 4.1: sem comando, mantém altura e freia; `up`/`down` controlam a subida; nivela sozinho; não gira nem anda antes de 0,15 m do chão.
2. `physics.js`: despachar `meta.type === 'spinner'` antes de `'heli'`.
3. `manager.js`: `solidGround`/`solidCeil` com a mesma lista de `_surfaces`, sem filtrar por visível, atualizada também quando y muda mais de 3 m. Só o spinner usa.
4. `manager.js` `_simulate`: para o spinner, outros veículos contam se as caixas se tocam em altura (soma das meias alturas + 0,2 m), não a 3 m. Trem do metrô entra como obstáculo por uma função `carsNear(x, z, y)` exposta em `mods/metro.js`. Incluir `spinner` em `moving` e nos testes de tipo de `controls.js` (50-51, 129-130, 320, 427, 477, 480) e `handling.js:6`.
5. Borda: parar em `walkRect` com velocidade zero e aviso "Limite do mapa".
6. HUD: altitude em metros e velocidade. Sair no ar: aviso "Pouse antes de sair".
7. Servidor conforme 4.2. `airDrop.js` registrado como os mods vizinhos.
8. NPC no AV não ocupa farol real do conjunto existente; só o AV pilotado por jogador concorre.

Aceite (Node, `y9_f7_spinner_node.mjs`):
- decola em ≤ 1,6 s; 0 a 25 m/s em ≤ 4,5 s; para em ≤ 3,5 s; varia ≤ 0,05 m de altura em 10 s sem comando;
- sob um tabuleiro a 6,2 m, o topo do AV para a ≥ 0,1 m dele; 5.000 passos aleatórios sem atravessar chão, teto ou parede;
- servidor: teleporte de 200 m, y = 400 e saída da borda recusados; `exit` a 30 m recusado; roubo de baixo para cima recusado; motorista desconectado a 40 m: AV no chão em ≤ 15 s, com 1 gravação;
- carro, helicóptero e avião: mesma trajetória do HEAD, número por número, em 600 passos.

Navegador (`y9_f7_spinner.mjs`): entrar, subir a 40 m, bater numa torre, pousar num telhado, sair. 0 programas compilados depois do aquecimento, contagem de luzes constante.

### P2 — Limpeza (classe T)
1. `air-flyers` e `air-swarm` devolvem grupo vazio; tirar do gerador é do P8. Em `mods/cyberAtmos.js`, a categoria "air" passa a cuidar só do dirigível.
2. Remover o desenho de `cyberPedestrians.js` e `cyberResidents.js`. As configurações salvas (`cyberAtmos.walk`) são lidas e ignoradas sem erro.
3. Refazer as peças do §5.4 com a mesma área, o mesmo colisor e o mesmo `params`.
4. `uc-club-front`: trocar o painel cheio por verga (0,5 m, a partir de 2,5 m) e 2 laterais de 0,5 m. Plano pulsante fora do raio do mouse e opacidade máxima de 0,25 sobre o vão.
5. `cyber-facade`: `ownBox: true` com `segments: () => []`, para limpar o bloqueio em mapa salvo com `collider:'box'` (`propView.js:383-387`).

Aceite:
- Node (`y9_f7_limpeza_node.mjs`): 0 `THREE.Points` sem textura nas primitivas cyber; vão da boate livre na malha (raio na altura 1,2 m, em 5 posições do vão, nas 3 larguras); fachada antiga com `box` = 0 segmentos; caixas de `street-stall` e `cy-lona` iguais às do HEAD (±2 cm).
- Navegador (`y9_f7_boate.mjs`): clicar no centro da porta abre a porta e o token entra andando, no cyber e na boate moderna; abrir um mapa salvo gerado no HEAD sem erro.

### P3 — Rua e luz
1. `vision.js` conforme 4.4 (número e `rangeHook`). `fowPanel.js`: trocar a caixa "Luz do dia ilumina tudo" por ela mesma + controle "Claridade noturna" de 0 a 1.
2. Peças dos §5.2 e §5.3, com material dos tipos que já existem (0 programas novos).
3. `metroPlan.js:22`: tirar `cy-walkway` de `GONE`. Em `clearVolume`, remover a passarela só se a caixa dela ficar a menos de 2,4 m do eixo da linha ou tocar uma estação. A ocupação das estações passa a contar as escadas das passarelas.

Aceite:
- Node (`y9_f7_rua_node.mjs`): `false`, `true` e números devolvem o esperado às 12 h e às 23 h; peças até o limite do §8; nada acima de 15 m; passarela que cruza a linha removida, passarela livre mantida; Tóquio e cidade moderna com resultado idêntico ao HEAD em 10 sementes.
- Folhas de todas as peças.

### P4 — Trânsito aéreo
1. `airLanes.js` e `planAirLoops`: usar os `params` reais de cada peça, inclusive a projeção do letreiro da fachada. Preferir laços longos que não repitam rua.
2. Servidor: por AV, avançar `s`; frear se houver veículo, token ou AV à frente em até 14 m, com sobreposição em altura; manter 12 m do AV da frente no mesmo laço; 12 a 18 m/s, 7 nas curvas. Remover `flyNeedAlt`, `spawnFly`, `flyBlocked`, `stepFly` e a mensagem `traffic.frame`.
3. Cliente: remover `flyGeo`/`flyMesh`. Posição por `airPose` com `s += v·dt` e correção suave do erro.
4. Quantidade: 2/4/6 (teto 6, ajustável no painel do mestre). Motorista NPC cyber real; sem reposição automática. AV sequestrado ou destruído sai do trânsito.
5. **Mapa salvo:** estende a conversão existente (um mestre só, com trava). Mapa com `traffic.fly` ou v1 e sem `traffic.air` ganha laços, AVs e motoristas quando o mestre abre. Sem mestre, o céu fica vazio e nada quebra.

Aceite (Node, `y9_f7_ar_node.mjs`):
- 60 mapas (20 sementes × 3): 1/2/3 laços sempre que houver rua; folga ≥ 2 m para toda caixa; alturas distintas;
- 10 min simulados: 0 sobreposição entre AVs, 0 com spinner parado na faixa, 0 atravessando token;
- carros de rua: mesmas posições do HEAD com o mesmo sorteio; AV a 18 m não freia carro, AV pousado na pista freia;
- tique: média ≤ HEAD + 0,1 ms e máximo ≤ HEAD + 0,5 ms com 14 carros e 6 AVs; rede ≤ 1 KB/s por cliente;
- salvar e reabrir não duplica AV.

Navegador (`y9_f7_ar.mjs`): spinner do jogador bate num AV e os dois param, sem atravessar.

### P5 — Prédios
1. Os 4 construtores do 4.5, com `level` explícito, `fuseDecor` (1 por andar) e lâmpadas emissivas. Cada um devolve as luzes que cria; o P8 fecha a conta.
2. Antes de desenhar, provar em Node que `cyber-tower` e `cy-mega` em y = 6,6 têm segmentos só a partir de 6,6 m. Se não tiverem, parar e relatar.

Aceite (Node, `y9_f7_predios_node.mjs`, 40 sementes por tipo): 100% com caminho da rua até todos os cômodos, pela escada; 0 fresta no perímetro de cada andar; 0 móvel tampando porta (0,9 m livres); ≥ 1 porta por prédio; entidades: residencial ≤ 26, base da torre ≤ 34, megabloco ≤ 48, pavilhão ≤ 8, barraco ≤ 4.

### P6 — Lojas
1. `STOCK[kind].cyber` com 8 a 14 itens para: `weapons`, `clothes`, `pharmacy`, `restaurant`, `general` e o tipo novo `implants`. Id tem de existir na biblioteca; faltando implante, criar até 12 entradas em `items/library.js` no formato das vizinhas.
2. As salas de `cyberShops.js` e as salas cyber de `themes.js` passam por `shopData(…, { theme: 'cyber' })`. Nomes, vendedor e balcão continuam.

Aceite (`y9_f7_lojas_node.mjs`): em 18 mapas cyber, itens genéricos de 66% para ≤ 5%; todo vendedor com loja a até 3 m; lojas de Tóquio e da cidade moderna idênticas às do HEAD.

### P7 — Pedestres
1. Escolher entre os tokens de rua sem função (fora: vendedor, freguês em conversa, fila da boate, polícia parada, loja) 12/24/36.
2. Rota por `traffic.walks`: laço da quadra, com desvio de postes, barracas, quiosques e escadas do metrô e das passarelas. Rota sem folga de 0,35 m é descartada. 1 a 3 paradas (olhar vitrine, celular, máquina).
3. Botão do mestre "Pôr pedestres para andar" para mapa salvo, desfeito com Ctrl+Z.

Aceite (`y9_f7_pedestres_node.mjs`): 20 sementes × 3, 0 ponto de rota a menos de 0,35 m de segmento sólido; 0 token a mais que o HEAD; 0 mensagem por segundo com ninguém mexendo; carro freia para pedestre de patrulha que atravessa.

### P8 — Geradores (um executor)
1. `city.js:649` e `:694`: para `theme === 'cyber'`, traçado `avenue` com fundo de 2, 3 ou 4 quadras até a proporção ficar ≤ 2,0; avenida larga na linha do meio. Outros temas: resultado idêntico.
2. `genCyberV6`: `vision.globalLight = 0.4`; postes viram `pack:cy-lamp`; luz "Poste" com as 2 cores do §5.2, intensidade 9, alcance 24 m. **Mesmo número de entidades `light` ou menos.**
3. `cy-lamp` sem luz real entre os postes existentes: vão máximo de 18 m por calçada; `cy-lightpool` por célula.
4. Faixas de pedestres em todos os cruzamentos com semáforo, pela peça por célula.
5. Trocar em `LOTS`/`LEFT`: barril, carroça, fogueira e caixote por `cy-container`, `cy-pipes`, `vending-jp`, `trash-bags`; "Cápsulas", "Fliperama" e "Cassino" por `buildCyPavilion`; `cy-shack` por `buildCyShack`. `street-stall` repetido no mesmo lote: 1 em cada 3 vira `cy-ramen`.
6. "Prédio de região" por `buildCyBlock`; `cyberTower` e `cy-mega` dentro do mapa por `buildCyPodium`. Torres de fundo ficam.
7. Boate também no mapa pequeno (`AUTO_CYBER`, índice 0), com a porta aberta e o segurança ao lado, fora do vão.
8. Becos com `cy-alley`; outdoors 3/8/12; passarelas; spinners estacionados 1/2/3 em `cy-heli` ou vaga (destrancados, chave no contato).
9. Tirar `air-flyers`, `air-swarm` e o holograma `dancer`. Emissores ≤ 8/14/16. Chamar `cyberWalkers` e `planAirLoops` no fim.
10. Neon: no máximo 2 cores por quadra, da paleta do bairro (`CY_DISTRICT`).

Aceite (`y9_f7_gerador_node.mjs`, 20 sementes × 3):
- lado maior ÷ lado menor ≤ 2,0; 0 prédio com 4 paredes e sem porta; boate em ≥ 18 de 20 mapas pequenos e em todos os outros;
- 0 `cart`, `barrel-wine`, `campfire`, `crate-wood` e `cy-lona` na rua; 0 peça de fliperama ou cápsula sem teto;
- passarelas ≥ 2 na média e ≥ 3 na grande em 90% das sementes; 0 cruzando o metrô;
- 100% da faixa com luz ≥ 0,15 e ≥ 70% com luz ≥ 0,5; vão entre postes ≤ 18 m;
- nenhuma área pública livre maior que 8 × 8 m sem objeto;
- metrô, trânsito e lojas válidos em 60 de 60; limites do §8; Tóquio e cidade moderna idênticos ao HEAD.

### P9 — Integração (um executor)
1. `propBoxes.js` com as peças novas. Conferir importação das primitivas novas no cliente e no servidor.
2. Repetir: `y9_f3b_transito_node`, `y9_f3b_metro_node`, `x5_jc_tokyo_cyber`, `w5_cyber_borda_print`, `x6_cyber_tokyo` e todos os `y9_f7_*`. `w5_cyber_voadores` e `v7z_cyber_walk` testam o que sai: adaptar ou aposentar, dizendo qual.
3. Navegador `y9_f7_custo.mjs` (cópia de `y9_f2_vila_custo.mjs`): mesma câmera e semente, HEAD × novo, alternando versões, 2 rodadas: rua, meia altura, topo e **voo a 40 m em linha reta por 20 s**.
4. Navegador `y9_f7_noite.mjs`: 6 pontos de faixa. Luminância mediana ≥ 2× a do HEAD, entre 0,10 e 0,35; pixels estourados (canal ≥ 250) ≤ 3%.
5. Conferir na tela o que F3, F5 e F6 já entregam: carros com motorista, estação de metrô, mercado.
6. Relatório ao dono: o que mudou, o que ficou decorativo (andares altos), o que não foi medido.

## 8. Limites de desempenho

| | Limite |
|---|---|
| Programas de shader compilados em jogo | 0 |
| Contagem de luzes no shader | constante; entidades `light` ≤ HEAD por semente |
| Desenhos na rua | ≤ HEAD + 5% |
| Desenhos em meia altura, topo e voo a 40 m | ≤ HEAD na mesma câmera |
| JS por quadro | ≤ HEAD + 0,5 ms |
| Entidades / JSON | ≤ HEAD + 3% / + 5% |
| Tokens | ≤ HEAD + 2/4/6 (motoristas dos AVs) |
| Geração | ≤ HEAD + 100 ms |
| Tique do trânsito | média ≤ HEAD + 0,1 ms |
| Memória | ≤ 6 modelos distantes de spinner; 1 textura de anúncios de 1.024 px |
| `cy-lamp` / `cy-ramen` / `cy-billboard` | 3 / 5 / 3 malhas; 1,5 / 5 / 1,5 mil triângulos |

Quem paga: saem a malha dos voadores, o enxame, os pedestres planos e os moradores de janela; becos, manchas de luz e faixas são fundidos por célula. **Se o voo a 40 m passar do HEAD, baixar o teto de voo e relatar; não tirar luz nem gente da rua.**

## 9. Riscos

| Risco | Tratamento |
|---|---|
| Voar mostra a cidade inteira e o FPS cai | Medida obrigatória em P9; teto de voo ajustável; decisão 1 |
| Claridade deixa a noite lavada | Número, não luz do dia; faixa de luminância do P9; controle do mestre |
| Névoa: o piloto vê o que o grupo ainda não explorou | Alcance de 90 m limitado pelo raio global do mestre; decisão 4 |
| `solidGround` considera telhado que o jogador não vê | É o comportamento certo para o voo; só o spinner usa |
| `cyber-tower` elevada bloqueia desde o chão | Prova em Node antes do desenho (P5, passo 2) |
| Mudar `metroPlan.js` mexe em Tóquio | Teste de igualdade em 10 sementes |
| Limitar a proporção muda todos os mapas "avenida" novos | Só cyber; mapa salvo não é gerado de novo |
| Conversão de mapa salvo cria AV em dobro | Trava existente, marca `traffic.air` e teste de reabertura |
| Fases 5 e 6 mudam os contratos | P5, P6 e P7 releem os arquivos entregues antes de começar |

## 10. Decisões do dono (padrão em negrito; o trabalho não para)

1. Teto de voo: **120 m, reduzido se o FPS cair**; ou 60 m fixo.
2. Quem pode voar: **qualquer jogador com um spinner destrancado ou com a chave**; ou só com permissão do mestre.
3. Roubar AV do trânsito: **só parado e à mesma altura** (na prática, quase nunca); ou AVs que pousam em pontos fixos (trabalho a mais, fora desta fase).
4. Alcance de visão de quem voa: **90 m, respeitando o limite do mestre**; ou o normal do token.
5. Andares altos das torres: **2 andares entráveis e o resto decorativo**. Interior completo não cabe no orçamento.
6. Mapas salvos: **ganham barracas novas, boate corrigida, AVs reais e perdem quadrados e bonecos planos**. Prédios selados e escuridão só mudam em mapa novo; o mestre pode clarear pelo controle da névoa.
7. Claridade da rua à noite: **0,4**, ajustável por cena.
8. Dano de queda de AV destruído em voo: **regra de queda da Fase 2**.

## 11. O que não foi verificado

- Nada foi visto no navegador: aparência, FPS, desenhos por quadro atuais e o clique na porta da boate. Os números do §2.8 são antigos (V7).
- Projeção real do letreiro da `cyber-facade` sobre a rua e colisão de `cyber-tower`/`cy-mega` com a base elevada.
- Se todas as telas do metrô e da visão aceitam os ganchos propostos (`carsNear`, `rangeHook`) sem outra mudança.
- Quantas passarelas sobram por semente depois do ajuste no metrô. O alvo do P8 é estimativa; se não fechar, relatar.
- Se a boate de 13,5 × 15 m cabe em todo mapa pequeno.
- Quais implantes já existem em `items/library.js`.
- Som de motor: reaproveitar um dos existentes em `ENGINES`; qual combina não foi avaliado.
- Alcançabilidade e luz foram medidas com caixas aproximadas e sem sombra de paredes: valem para comparar, não como valor exato em jogo.
- Achado à parte, fora do escopo: `enter` não confere distância no servidor para **nenhum** veículo. Este plano corrige só o spinner.

## Revisão do Opus principal (30/12): vale sobre o texto acima
- Plano, contratos, ondas e donos de arquivo ACEITOS. Decisões do §10: segue o padrão em negrito; o dono pode mudar depois.
- P1, P2 e P3 podem começar antes das Fases 5 e 6. Todo teste de navegador passa pelo `run.mjs` (fila; espera sozinho se houver jogo aberto).
- P1: `enter` sem conferir distância vale para todos os veículos; além do spinner, aplicar aos demais um limite folgado (≤ 6 m em x/z e |dy| ≤ 3 m) SÓ se nenhum teste existente quebrar; senão relatar.
- P2: a boate é o defeito que o dono vê primeiro: provar com clique real na porta, no cyber e na moderna, antes de qualquer peça nova.
- P3: claridade 0,4 é ponto de partida; o valor final sai de imagem noturna vista por mim (precisa continuar parecendo noite).
- P4: o tique do servidor é limite duro. Medir com a máquina livre (sob carga o número triplica).
- P5: folhas de cada andar por dentro vistas por mim antes do P8.
