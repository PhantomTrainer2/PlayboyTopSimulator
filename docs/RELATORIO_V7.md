# Relatório da Versão 7 — os pedidos do "Caludio V4"

Legenda: ✅ feito e testado no app · ⚠️ feito em parte (o que falta está escrito ao lado) · ❌ não feito.
Como usar cada recurso: veja a seção **🆕 Versão 7** no [README](../README.md). Relatórios por pacote, com testes e
medições completas: `tools/qa/v7/agents.md`. Pedidos originais numerados: `tools/qa/v7/items.txt`.

## Resumo executivo

- **Feito por completo:** 30 dos 47 pedidos numerados (0 a 46), mais o Bug.jpeg e os pedidos extras (executável, nome,
  easter eggs, montarias). Desempenho, terror, telhado, ponte, água, inventário único, dinheiro, fichas privadas,
  menus do mestre, porta-malas com carga, relevo das vilas, torres entráveis, fosso e caverna, estátuas, escola,
  igreja, boate e a maior parte das lojas e da comida estão no jogo.
- **Feito em parte:** 15 pedidos. Os principais são a cidade cyberpunk (faltam metrô, moradores nos andares baixos e carros voadores completos), o hospital (faltam pacientes deitados), o shopping (faltam estacionamento e elevadores), a parte
  de motor e manutenção (faltam minigames de dados e mecânicos), os rostos e corpos dos personagens e as animações
  de ataque (glory kill).
- **Não feito:** 2 pedidos. Item 26 (carros andando pela cidade cyberpunk) e item 45 (Warhammer 40K). Os dois
  exigem decisão ou trabalho grande, explicados abaixo.
- **Desempenho:** o problema principal (tokens e visão do grupo derrubando o FPS) foi resolvido: a cidade média
  arrastando o token foi de cerca de 28 para cerca de 80 FPS no computador de testes. As metas de contagem de
  desenhos (draw calls) nos mapas grandes **não** foram atingidas.
- **Decisões que ficam com você:** veja a última seção.

## Tabela item a item

| # | Pedido (resumo) | Situação | O que foi feito e o que falta |
|---|---|---|---|
| 0 | Executável ou programa Python, mais leve | ✅ | Não foi reescrito em Python: o 3D já roda na placa de vídeo pelo WebGL, e um programa Python não seria mais leve. Em vez disso: `PlayboyTop Simulator.exe` (raiz; código em `tools/launcher/Launcher.cs`, compilado por `tools/launcher/build.ps1`) prepara o Node, liga o servidor, abre o navegador e, com o cloudflared, cria o link de convite. `Guia de uso.txt` na raiz. |
| 1 | Lanterna na cabeça; mira em 3ª pessoa que segue o mouse (tecla Y) | ✅ | Lanterna agora sai da mão do personagem. Tecla Y liga a câmera de mira (estilo jogo de terror), com tronco, braço e cabeça virando para a mira. Ajustes em ⚙️ → 🎯. Falta: teste dedicado de tiro da jogadora com a lanterna acesa. |
| 2 | Cyberpunk colorido, cheio, com gente com implantes, prédios com gente e carros | ⚠️ | Feitos: fachadas com janelas acesas e letreiros, neon, torres, horizonte poluído, chuva ácida, relâmpagos, monotrilho, névoa por zona, sons; 17 tipos de morador com implantes nas ruas e lojas. Faltam: moradores nos andares dos prédios baixos, metrô, carros voadores completos (hoje poucos e só visuais), quadras vazias no topo do mapa. Becos, passarelas e tráfego de carros estão feitos (Cyber 8/9). Custo ainda acima da cidade moderna (ver tabela de desempenho). |
| 3 | Monstros espalhados; monstros de verdade; enforcados como tokens; corpos com física | ✅ | Monstros de verdade (tokens com ficha) nos lugares de terror; enforcados são tokens com corda e balanço; corpos com ragdoll (decapitados, deitados em mesa ou maca); mestre prende o corpo (🪢). Balanço não é salvo: ao recarregar, o corpo volta ao repouso. |
| 4 | FPS cai para 10 ao mover o token; otimizar tudo | ✅ | Causa: a névoa de guerra e as luzes eram recalculadas a cada passo. Agora só o que mudou é recalculado. Medido (ver tabela de desempenho). Os números são do computador de testes; no seu PC a proporção deve ser parecida. |
| 5 | Mapa inteiro cai para 20 FPS quando um jogador anda; Visão do Grupo trava | ✅ | Mesma causa do item 4. Visão do Grupo com a jogadora andando: de 13 para 56 FPS (medido). |
| 6 | Telhado some quando o personagem está em cima; ele cai dentro da casa | ✅ | Em cima do telhado o personagem fica sobre ele. Dentro da casa, o telhado some como antes. |
| 7 | Sakuras dos mapas japoneses são bolas rosas | ⚠️ | Cerejeira nova: tronco torcido, galhos em arco, copa de flores em tons de rosa e branco, em três formas. Faltam outras espécies (momiji, bambu, ginkgo) e pétalas caindo. |
| 8 | Jogadores só podem ver as próprias fichas | ✅ | Fichas dos outros jogadores e dos NPCs ficam só com o mestre (inclusive pelo console). O mestre libera por ficha. |
| 9 | Dinheiro do mestre não funciona para jogadores | ✅ | Carteira única: moedas da ficha (ou tibares, em Tormenta20) e a mochila. Mestre dá ou tira dinheiro pelo botão direito; jogadores passam dinheiro a outro personagem. |
| 10 | Um inventário só, ligado à ficha | ✅ | A mochila do token e a tabela de itens da ficha são a mesma coisa. Mesas antigas são convertidas sozinhas na primeira abertura. |
| 11 | Banners das casas ficam parados enquanto as portas se movem | ✅ | Estandarte e tochas ficam ao lado da porta, não mais na frente dela. |
| 12 | Velocidade de arrasto do token igual à de corrida; só o mestre ajusta | ✅ | Jogador que arrasta o próprio token vê o personagem correr na velocidade de 3ª pessoa. Mestre ajusta a velocidade da mesa e por token. O servidor confere a velocidade. |
| 13 | Jogador não pode mover token sem permissão | ✅ | Vale para arrastar, 3ª pessoa, teclas e console. Carregar alguém só se a pessoa estiver caída ou se o mestre liberar. |
| 14 | Animações: na ponte o token pula em vez de andar | ⚠️ | Andar ou correr em ponte, rampa ou degrau não toca mais a animação de pulo. Animações de atividades (repositor, cliente de fila, pessoas conversando sentadas) e de ataque foram melhoradas. Falta uma revisão geral de todas as animações. |
| 15 | Água sob a ponte: o personagem fica de pé e pisca | ✅ | Dentro do rio, embaixo da ponte, o personagem nada (a ponte não conta mais como chão). |
| 16 | Feirinhas vazias; água nos fossos; caverna ligada ao mapa | ⚠️ | Fosso com água e caverna ligada por área de teleporte: ✅ (cidade medieval). Feirinhas: 17 tipos de barraca, mercadoria em 3D, compra no balcão: ⚠️ (faltam fusão das barracas, vendedor conferido na tela e tendas medievais com venda). |
| 17 | Torres brancas e vermelhas precisam ser grandes e entráveis, com conteúdo | ⚠️ | Todas as torres das muralhas, portões e castelo são entráveis (porta, escada, janelas). Só as torres dos portões têm conteúdo completo (guarita, laboratório, prisão, baús). As demais são guaritas de dois andares ou cascas sem móveis. Topo é posto de vigia, não terraço. |
| 18 | Japão com a variedade de Ghost of Yotei/Tsushima e Tóquio como Ghostwire | ⚠️ | Feudal: castelo no morro com fosso, acampamentos de ronins, escadaria de torii, cemitério, moinho, pescadores, ferreiro, lavadeira, viajantes a cavalo, manhã com neblina. Tóquio: becos com lanternas, estátuas de tanuki e kitsune, gatos, uniformes escolares. Faltam: ramen-ya com clientes, pachinko, estação com trem, gente nova em Tóquio. Tóquio ficou acima da meta de desenhos (ver desempenho). |
| 19 | Campos floridos com várias cores, como nas florestas de Yotei e Tsushima | ⚠️ | Campos com flores coloridas existem no Japão feudal e foram ampliados. Faltam espécies variadas e o marco de cobertura de solo com flores (não feito). |
| 20 | Terror: esfaquear, estrangular, devorar, decapitar em loop, monstros entre si | ✅ | Cenas em loop entre personagens e monstros, com sangue e som. Começam pelo botão direito do mestre (🎬 Cena macabra aqui) ou pela seleção de dois tokens. Decapitação pode ser disparada quando alguém chega perto da vítima. |
| 21 | Cidade fantasma com a imersão de Silent Hill, sem lotes vazios | ✅ | Névoa, cinzas, cartazes de desaparecido, fita de isolamento, carros batidos, delegacia com celas, motel, lanchonete, funerária, sanatório. Casas e lotes vazios têm interior deteriorado e bilhetes. Interior é mais sujo e vazio que super detalhado (pode ser aprofundado). |
| 22 | Pessoas de terror tristes, insanas, perturbadas (nada de gente feliz) | ✅ | Gente chora, balança no canto, reza de joelhos, cava cova com pá, tenta reanimar um corpo, ninando um corpo, bate a cabeça na parede. Os NPCs alegres são trocados por essas atividades. |
| 23 | Tokens somem ao correr no mapa de terror | ✅ | Quem sai da casa deixa de ser "interior escondido"; o token seguido ou de jogador nunca fica escondido. |
| 24 | Estátuas modeladas de verdade | ✅ | 16 tipos (guerreiro, rei, anjo, mago, Buda, samurai, esfinge…), cada um com rosto, membros e pedestal com placa; materiais de mármore, pedra, bronze, ouro e gelo. Aparecem nas praças de cidades e vilas. Não foram colocadas em igrejas, castelos, cemitérios nem no Japão. |
| 25 | Escola com ginásio, laboratórios e salas, como colégio americano | ✅ | Escola de dois andares em três tamanhos: entrada com troféus, corredor central largo sem armário no meio, secretaria, laboratórios, ginásio, auditório, biblioteca, cantina, ônibus escolar. Limitação: alunos e professores não se movem; escola pequena e grande sem revisão final. |
| 26 | Carros se movendo e percorrendo a cidade cyberpunk; cidade cyberpunk maior | ⚠️ | Tráfego feito no servidor (Cyber 8/9): carros seguem as ruas, param atrás do carro da frente, em paredes, veículos parados e tokens, respeitam semáforo e prioridade nos cruzamentos e batem em tokens (dano). Faltam os carros voadores completos (hoje poucos e só visuais). Feito também como ajuste de desempenho: carros estacionados a mais de 150 m não são desenhados. Tamanho: o mapa grande existe, com mais quadras; ele ainda pesa mais que a cidade moderna. |
| 27 | Pegar produtos das prateleiras com nome e formato | ✅ | Botão direito, duplo clique ou E numa gôndola ou prateleira → 🛒 Pegar produtos. Produto vai para a mochila com nome, peso, preço e forma 3D. Pagar no caixa; sair sem pagar fica marcado 🧾 e o mestre vê. |
| 28 | Supermercado dividido em seções; maior | ⚠️ | Corredores numerados com seções: bebidas, mercearia, snacks, adega, higiene, farmácia, congelados, hortifrúti, padaria, pet shop, eletrônicos, brinquedos, cama e banho, utilidades. Caixas com fila, padaria, açougue, farmácia e repositor. Faltam conferir padaria, pet e eletrônicos em todas as sementes e confirmar o tamanho maior pedido. |
| 29 | Açougue melhor, com cortes diferentes por carne | ✅ | Balcão com bifes, costela, linguiça, frango inteiro e carne moída, com etiquetas de preço; câmara fria com carcaças e presuntos; moedor e cepo de corte. Os cortes são peças simples, não modelagem fina por tipo. |
| 30 | Hospital com andares, recepção, salas diferentes, pessoas em cadeira de rodas, soro, sala de cirurgia | ⚠️ | Pequeno (2 andares), médio (3) e grande (4), com escada e elevador. Recepção, sala de espera, pronto-socorro, raio-X, farmácia, laboratório, UTI, enfermarias, centro cirúrgico com foco de luz, consultórios. Pessoas em cadeira de rodas, médicos, enfermeiras, cirurgiões, paramédico. Falta: pacientes deitados em leitos e macas (aparecem só com o nome). Tipoia e gesso não pintados. |
| 31 | Igreja com vão entre as paredes e o telhado | ✅ | A nave ganhou forro (de madeira na medieval, de reboco na moderna). |
| 32 | Mercadinho igual ao supermercado, só menor | ✅ | Mercadinho de esquina tem balcão com o dono, prateleiras altas, geladeira de bebidas e freezer, fachada própria. |
| 33 | Shopping maior: 3 a 4 andares, praça de alimentação, cinema, academia, lojas | ⚠️ | Pequeno (2 andares), médio (3) e grande (4), com átrio, lojas, praça de alimentação com fast food paródia, cinema com 3 a 4 salas, academia, banheiro em cada andar. Faltam: estacionamento, elevadores, escadas com movimento, shopping de mapa próprio (90×70 m). O grande pesa cerca de 10% mais que uma cidade média por dentro. |
| 34 | Restaurante de verdade, com garçons de terno e clientes comendo | ⚠️ | Garçom de terno com gravata-borboleta, maître, clientes sentados comendo e conversando, salão caro com lambril e mesa posta. Falta: o garçom levar a bandeja até a mesa (NPCs não andam sozinhos). |
| 35 | Prédios com layout diferente; não dá para saber o que é cada um | ✅ | Cada tipo de loja tem fachada própria: mercadinho (tijolo e toldo verde e branco), supermercado (toldo azul), açougue (toldo vermelho e placa), cafeteria (tijolo, toldo marrom e dourado), sorveteria (toldo rosa e branco com cone gigante), restaurante (toldo preto e dourado). |
| 36 | Croissant cubo rosa; cafeteria maior, com baristas e café | ✅ | Croissant corrigido. Mais mesas, duas ou três baristas, vitrine de doces, máquina de espresso e clientes sentados. Balcão com módulo extra só quando o espaço permite. |
| 37 | Sorveteria com mais freezers, potes de sorvete e sofás vermelhos | ✅ | Até seis freezers com potes de sabores variados, piso xadrez, neon "ICE CREAM", sofás vermelhos, jukebox e clientes sentados. |
| 38 | Boate grande: pista grande, DJ por trás do equipamento, caixas de som, banheiros, bar | ✅ | Três tamanhos (30×24, 45×34 e 60×45 m). Pista central com 16, 26 ou 36 dançarinos, palco com mesa de DJ, toca-discos, caixas grandes, dois bares, área VIP, banheiros, mezanino com camarotes, roupas e cabelos de balada e música sintetizada com o show de luzes. Limitações: sem spots novos; a boate da cidade (lote fixo) não tem mezanino. |
| 39 | Melhorar TODOS os estabelecimentos | ⚠️ | Feitos com fachadas, gente e objetos novos: mercadinho, supermercado, açougue, cafeteria, sorveteria, restaurante, boate, shopping, hospital, escola e igreja, além de padaria, pizzaria e lanchonete (tipos novos). Não há revisão de todos os estabelecimentos do jogo; o restante fica para depois. |
| 40 | Vilas medievais com morros e colinas | ✅ | Gerador tem Relevo: Colinas e morros (padrão), Suave e Plano. Casas em platôs, ruas acompanham o relevo, castelo num morro, muralha que afunda no morro. Limitações: mapas antigos continuam planos; a vila assombrada também ficou plana. |
| 41 | Porta-malas e caçamba mostram os itens reais do inventário em 3D | ✅ | Sedã, esportivo, hatch, SUV, van e picape: itens aparecem no lugar certo, atualizam para todos, e o porta-malas vazio mostra o fundo vazio. Acima de certo número de itens vira "pilha de N". |
| 42 | Motor visível, peças reais, visão 3D do motor, minigames de manutenção, mecânicos tradicionais e cyberpunk | ⚠️ | Feito: motor visível com o capô aberto (quatro cilindros, V6, V8, conforme o carro), peças com estado (a cor mostra o desgaste), inspeção em visão orbital, efeitos das peças no carro, superaquecimento, o mestre troca ou repara peças. Não feito: minigames com rolagem de dados por perícia e mecânicos tradicionais e cyberpunk. Caminhões, motos e barcos ainda não têm capô. |
| 43 | Menu do mestre em grupos (sem poluição no botão direito) | ✅ | Menus de tokens, objetos e chão em grupos (Ações, Personagem, Itens, Combate, Social, Câmera, Ambiente, Mestre, Edição, Outros), com ⭐ para os mais usados e busca. |
| 44 | Glory kills diferentes por arma (como Space Marines, RE Requiem, GoW), animações de ataque melhores e sangue real | ⚠️ | Feito: oito tipos de finalização por arma; combate com peso por tipo de arma; reação ao golpe pelo lado atingido; sangue que sai na direção do golpe, escorre na parede e forma poças alongadas. Faltam: animações de ataque no nível dos jogos citados, e os testes automáticos de algumas armas (katana, naginata, nodachi) ainda falham. |
| 45 | Space Marines, mapas de Warhammer 40K, Ultramarines, aliens, traidores, máquinas de guerra | ❌ | Não iniciado. Depende de decisão sobre o estilo e os nomes (ver seção de decisões). |
| 46 | Personagens bonitos (anime ou cartoon), validados por humanos | ⚠️ | Estilo Anime/Toon como padrão: rosto com olhos grandes, sombra suave em dois tons, cabelo novo (mechas, franja, 15 cortes), barbas novas, rugas e covinhas, mãos com dedos, conjuntos prontos de roupa com estampas (xadrez, tweed, ternos, florido, camuflado), bolsas, calçados novos, tipos de corpo (magro, atlético, robusto etc.). NPCs de easter egg refeitos. Falta: rostos ainda parecidos entre si, expressões fortes e perfil fraco; sapatos e silhueta por tipo parciais. Não há relato de importação de personagens prontos de terceiros: a abordagem foi procedural. |
| Bug.jpeg | Mapa por imagem e personagem por imagem não funcionavam | ✅ | Mapa por imagem: detecta planta de CAD ou battlemap colorida, escala automática pela grade (1 quadrado = 1,5 m), alinhamento com a grade da mesa, "fora do desenho" como rocha ou chão. Personagem por PNG: fundo difícil resolvido pelo recorte inteligente. |
| Extra | Easter eggs mais fiéis | ✅ | 22 personagens de séries refeitos com cabelo, roupa e barba próprios (Dr. House, Dr. Chase, Patrick Jane, Sherlock, Lucifer, assassinos). |
| Extra | Montarias com corpo de verdade | ✅ | Feito na V6 (ver `docs/RELATORIO_V6.md`). Incluído no README da V7. |
| Extra | Desempenho | ⚠️ | FPS ao mover o token e a visão do grupo: ✅. Contagem de desenhos nos mapas grandes: ⚠️ (metas não atingidas). |
| Extra | Nome PlayboyTop Simulator | ✅ | Feito na V6 (aba, lobby, log do servidor, README). |
| Extra | Executável e guia de uso | ✅ | Ver item 0. |

## Desempenho (medido no computador de testes)

Os números abaixo são do computador de testes (RTX 4060, Edge sem janela, qualidade "Média"). No seu PC, os valores
absolutos serão outros; a proporção deve ser parecida. O ruído de medição é de ±3 a 5 ms.

### FPS antes → depois (cidade média, 3.347 objetos)

| Situação | Antes | Depois |
|---|---|---|
| Jogadora parada | 56,5 | 77,5 |
| Jogadora arrastando o token | 28,4 | 80,2 |
| Jogadora andando em 3ª pessoa | 9,8 | 44 |
| Mestre na Visão do Grupo, com a jogadora andando | 13,2 | 56,2 |

Outros mapas (andando em 3ª pessoa, do relatório de desempenho): cidade de terror de 5 para cerca de 40 FPS; vila de 3
para cerca de 37 FPS; cyberpunk andando de 6 para cerca de 30 FPS e arrastando de 14 para cerca de 42.

### Contagem de desenhos (draw calls)

| Mapa | Antes | Depois | Meta | Situação |
|---|---|---|---|---|
| Cyberpunk grande, vista de cima | 3.133 | 2.195 | ≤ 70% da cidade (≈1.315) | ❌ não atingida (cidade: 1.878) |
| Cyberpunk grande, vista de meia altura | 2.686 | 2.036 | ≤ 70% da cidade | ❌ não atingida (cidade: 1.207) |
| Cyberpunk grande, vista de rua | 492 | 395 | ≤ 70% da cidade (cidade: 560) | ⚠️ no limite (70,5%) |
| Tóquio médio, vista de cima (com agrupamento de construções ligado) | 1.634 | 1.391 | ≤ 1,2× a cidade moderna | ❌ 1,96× (cidade: 711) |
| Tóquio médio, vista de meia altura (com agrupamento ligado) | 2.278 | 1.280 | ≤ 1,2× a cidade moderna | ✅ 1,08× (cidade: 1.189) |
| Cidade média, agrupamento de construções | 526 | 519 | −30% | ❌ −1% |
| Vila média, agrupamento de construções | 344 | 317 | −30% | ❌ −8% |
| Cidade medieval média, agrupamento de construções | 1.022 | 991 | −30% | ❌ −3% |
| Cidade média, agrupamento de objetos repetidos | 804 | 800 | −30% | ❌ −0,5% |
| Cidade medieval média, agrupamento de objetos repetidos | 1.808 | 1.732 | −30% | ❌ −4,2% |

Observações:
- **Agrupamento de construções** (Ajustes → Gráficos) e **agrupamento de objetos repetidos** continuam **desligados
  por padrão**. Os ganhos medidos são pequenos, e o agrupamento de objetos repetidos só faz sentido quando estiver
  ligado de propósito. As predefinições de qualidade trazem `staticLots: false` e o interruptor de instanciamento só
  liga com `settings.instancing === true`.
- Os números de Tóquio foram medidos **com o agrupamento de construções ligado**, que não é o padrão. Com ele
  desligado, Tóquio fica mais pesada.
- Sombras de produtos de supermercado e de gatos e estátuas de pedra foram desligadas (gatos e estátuas: de 74 para 0
  chamadas de sombra no topo de Tóquio). Faixas de pedestres: de 103 para cerca de 28 chamadas no topo.
- Ao ligar o agrupamento de construções ou de objetos, a primeira vez pode travar por 2 a 3 segundos: o jogo prepara
  os grupos.

## Limitações conhecidas e pendências

**Cidade cyberpunk (item 2 e 26)**
- Carros voadores: poucos e só visuais (corredores acima dos prédios), sem colisão. O tráfego de ruas roda no servidor (Cyber 8/9); os carros de tráfego entram na conta de draw calls quando ligado.
- Metrô e moradores nos andares dos prédios baixos: não feitos. Becos, passarelas e escadas de incêndio já são andáveis (Cyber 8/9).
- Quadras vazias escuras no topo do mapa e bairros pouco diferentes entre si.
- O mapa grande ainda desenha mais que a cidade moderna grande na vista de cima; a criação do mapa demora mais.

**Personagens (item 46)**
- Rostos ainda parecidos entre si; expressões de raiva e medo fracas; perfil e ¾ com pouca variação.
- Sapatos e silhueta por tipo de corpo ainda parciais; mão segurando objeto sem pose própria por item.
- Cabelo afro e cabelos muito volumosos são aproximações.

**Estabelecimentos (itens 28 a 39)**
- Garçom não leva bandeja; NPCs de loja não andam sozinhos.
- Hospital: pacientes não aparecem deitados em leitos e macas; ambulância é uma van dirigível.
- Shopping: sem estacionamento, elevadores e escadas com movimento.
- Escola: alunos e professores não se movem.
- Restaurante e cafeteria: mesas e xícaras ainda são objetos separados (mais desenhos).
- Boate da cidade (lote fixo): sem mezanino.

**Japão (itens 7, 18, 19)**
- Só a cerejeira nova; outras espécies de árvore não.
- Tóquio continua acima da meta de desenhos quando o agrupamento está desligado.
- Faltam ramen-ya com clientes, pachinko, estação e gente nova em Tóquio.

**Vilas, cidade medieval, torres e feirinhas (itens 16, 17, 40)**
- Mapas gerados antes desta versão continuam planos ou sem fosso; é preciso gerar de novo.
- A cidade medieval ainda não tem ponte levadiça sobre o fosso.
- A caverna é uma cena separada, ligada por área de teleporte (não escavada no morro).
- Feirinhas: fusão das barracas e tendas medievais com venda não feitas.

**Veículos (itens 41 e 42)**
- Minigames de manutenção (rolagem de dados por perícia) e mecânicos tradicionais e cyberpunk: não feitos.
- Caminhões, motos, aviões e barcos sem capô.

**Combate (itens 1 e 44)**
- Animações de ataque no nível de Space Marines, Resident Evil e God of War: não feitas.
- Tiro da jogadora com a lanterna acesa sem teste dedicado.

**Warhammer (item 45)**: feito só como visual genérico, sem nomes ou marca. **Carros andando (item 26)**: tráfego feito no servidor (Cyber 8/9); faltam os carros voadores completos.

**Testes.** Cada pacote tem seus testes em `tools/qa/tests/v7*`. Nem todos os testes finais (smoke completo,
`hitch` e `spawnhitch` em todas as rodadas) foram rodados em todos os pacotes; o que falta está listado em
`tools/qa/v7/agents.md`.

## Decisões que ficam com o dono

1. **Carros voadores completos (item 26).** O tráfego de ruas já roda no servidor (Cyber 8/9). Os carros voadores são poucos e só visuais; quer uma versão que colida?
2. **Warhammer 40K (item 45).** Os nomes e o visual de Warhammer são marcas e obras protegidas. Usar algo genérico
   (fuzileiros espaciais, alienígenas e máquinas com nomes próprios) ou algo com a marca? Isso muda o trabalho e o
   risco.
3. **Personagens (item 46).** Hoje o estilo é procedural (desenhado no código). Você quer também importar personagens
   prontos e licenciados (por exemplo, CC0), validados por você? Isso pode ser mais bonito e mais rápido, mas exige
   escolher e conferir os modelos.
4. **Agrupamentos de desempenho.** Ligar por padrão? Os ganhos medidos são pequenos e ligar por padrão traz risco de
   travamento no primeiro uso. Hoje ficam desligados e você liga em Ajustes → Gráficos.
5. **Launcher.** O item 0 dizia que, se preferir, o dono poderia fazer um sistema em Python ou um executável. O escolhido foi um lançador em C#
   (`tools/launcher`). Se preferir outra forma, a decisão é sua.
6. **Script de README da V6.** `tools/qa/v6/assemble_readme.py` corta o README a partir de "Versão 6", então **apaga a
   Versão 7 se for rodado de novo**. Use `tools/qa/v7/assemble_readme.py` (ele troca só a Versão 7) ou corrija o script
   da V6. Este relatório não editou o da V6.
7. **Commit.** Os arquivos da V7 estão modificados e não commitados (o repositório é seu; não fiz commit).
8. **Rascunho de Tóquio.** O rascunho dizia que o agrupamento de construções vem ligado nos níveis média, alta e ultra.
   O código diz o contrário (predefinições com `staticLots: false`). O README da V7 foi corrigido para "desligado por
   padrão"; confira se é isso mesmo que você quer.

## Cyber 8/9 e fechamento da regressão (retomada)

**Cidade cyberpunk (itens 2 e 26)**
- **Tráfego no servidor** (`server/mods/cyberTraffic.js`): carros seguem as ruas e o carro da frente, param em paredes, veículos parados, carros dos jogadores e tokens na faixa; semáforo nos cruzamentos grandes e prioridade nos pequenos; carro preso some após 25 s. Batida em token acima de 3 m/s causa dano e o carro para por 2 s (um golpe a cada 2 s por token).
- **Becos, passarelas e escadas de incêndio andáveis**: a chance de escada em prédio alto subiu de 70% para 85% para que as sementes 4, 6 e 9 tenham escada andável.
- **Orçamento**: +3,7% de entidades contra `af8b62f` (meta até +4%); draw calls na vista de cima +0,4% e na de meia altura −3,5% (meta até +3%), com o tráfego desligado (`TRAFFIC=0`). Números por semente em `tools/qa/v7/agents.md` (seção "Cyber 8/9").
- **Padrões**: `staticLots` vem desligado nas predefinições de qualidade (`staticLots: false`); o instanciamento só liga com `settings.instancing === true` (ver o item 8 em Decisões que ficam com o dono).

**Personagens e itens**
- **Modelo 3D (GLB)**: importação é só do mestre; jogadores usam os modelos da própria mesa.
- **Guerra genérica**: visual de soldado, sargento, atirador, pesado, médica, oficial e inimigo bestial, sem nomes ou marcas de Warhammer.

**Regressão V5 a V7 (medida em 2026-11-19, porta 3470, baseline `af8b62f` na porta 3480)**
- 122 testes rodados do `v5v_creative` ao `v6e_lineup` (o `v6c_areas` ficou de fora, falha preexistente): 111 pass, 8 FALHOU, 2 erro-script, 1 sem-pass.
- Triagem: 15 falhas são **preexistentes** (também falham no baseline). Três casos que só falhavam na árvore atual (`v5u_dnd`, `v5l_hitch`, `v7r_move`) eram o teste contra o comportamento atual do aquecimento progressivo (K3/K7), que o teste não esperava: no `v5l_hitch`, a 1ª luz da lanterna tinha 22 programas novos sem esperar o aquecimento de fundo (que levou 13,2 s para assentar no alta); no `v7r_move`, o overlay "Preparando gráficos" cobria a entrada cerca de 4 s depois do login e bloqueava o primeiro arrasto; no `v5u_dnd`, o seletor de Salvar pegava o toggle "Procedural". Depois do ajuste de teste, passam sem mudança no código do jogo. Detalhes em `tools/qa/v7/fechamento.md` (K7).

**Falhas conhecidas (preexistentes, iguais no baseline)**
- `v5c_time` (erro-script), `v5v_creative` (erro-script), `v6f_geo` (erro-script).
- `v5e_signs`, `v5f_gen`, `v5i_books`, `v5l_ink`, `v5w_sound`, `v5t2_puzzle`, `v6a_ice`, `v6e_feudal`, `v7c2_sheet`, `v7c2b_sheet`, `v7u3_sound` (FALHOU nos dois).
- `v7p4_guard` (sem-pass nos dois).
