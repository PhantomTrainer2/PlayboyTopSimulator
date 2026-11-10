# Plano V7 ("Caludio V4.txt", itens 0–46 em items.txt) — ondas de ≤3 agentes

Decisão do item 0 (Python/executável): NÃO reescrever em Python (o 3D já roda na placa de vídeo via WebGL; um programa
Python não seria mais leve e jogaria fora tudo). Em vez disso: lançador executável no Windows (abre o servidor e o
navegador) + `Guia de uso.txt` passo a passo (abrir a mesa, convidar, entrar como jogador). Coordenador.

V6 extra: F montarias ✅ (relatório em tools/qa/v6/agents.md seção F; rascunho tools/qa/v6/readme_mounts.md → entra no README da V7).

Onda 1:
- P desempenho ✅: 4 (FPS cai para 10 ao mover token; otimizar tudo — 45 FPS no médio numa 4060), 5 (jogador andando derruba
  o FPS da mesa; Visão do Grupo trava) — porta 3371
- Q bugs ✅: Bug.jpeg (mapa por imagem e personagem importado por imagem "não funcionam"), triagem/conserto das falhas da
  regressão V5+V6 (out/reg/RESUMO.txt), 6 (telhado some em cima e cai dentro), 14 (animação de pulo na ponte), 15 (água sob a
  ponte: fica de pé e pisca), 23 (tokens somem correndo no mapa de terror) — porta 3372

Onda 2 (quando F terminar e depois P/Q):
- R regras/inventário/menus ✅ (porta 3373): 8 (jogador não vê fichas alheias), 9+10 (inventário único ligado à ficha; dinheiro do mestre
  funciona para comprar/negociar), 11 (estandartes com as portas), 12 (velocidade de arrastar = corrida; mestre ajusta),
  13 (não mover tokens sem permissão), 27 (pegar itens das prateleiras), 43 (menus do botão direito em grupos)
- S câmera e combate (EM ANDAMENTO — fechando trava da lanterna, porta 3374): 1 (lanterna na mão + câmera de mira estilo TPS na tecla Y, tronco/braço seguem a mira), 44 (glory
  kills por arma, ataques melhores, sangue de verdade)
- E2 ✅ (porta 3376; possível 2ª rodada de acabamento: roupas com cor/dobras, cabelo sem emendas, presas de orc, naginata) (pedido extra do usuário, 03/11): NPCs easter egg mais fiéis — mais cabelos, rostos e roupas no boneco para
  parecerem os personagens reais (o Dr. Chase ficou ruim); combina com o item 46 (personagens bonitos) — juntar os dois
- T terror ✅ (porta 3375): 3, 20, 21, 22 (monstros espalhados, corpos/ragdoll, cenas de morte em loop, cidade fantasma estilo Silent Hill,
  NPCs perturbados)

Onda 3:
- U Cyberpunk (EM ANDAMENTO, porta 3377): 2, 26 (rework completo, maior, carros andando/voando)
- V Japão: 7, 18, 19 (sakura, Tsushima/Yotei/Ghostwire, campos floridos)
- W1 (EM ANDAMENTO, porta 3378): 28, 29, 32, 34, 35, 36, 37, 39 (mercado, mercadinho, açougue, restaurante, cafeteria, sorveteria, identidade de fachadas)
- W2 (depois do W1): 25, 30, 31, 33, 38, 39, 16, 17, 24 (escola, hospital, igreja, shopping, boate, feirinhas, torres, estátuas)
- (antigo W) estabelecimentos: 25, 28–39, 16, 17, 31, 24 (escola, mercado, açougue, hospital, igreja, mercadinho, shopping,
  restaurante, fachadas diferentes, cafeteria, sorveteria, boate, todos; feirinhas, torres, estátuas)

- P2 desempenho, 2ª rodada: draw calls dos mapas grandes (cidade medieval ~20 FPS parada; 450–2.000 draw calls),
  agrupar geometria estática por material/instâncias, sombra do sol; NPCs "viajantes" parados dentro do rio sob a ponte da
  cidade medieval (achado do P)

Onda 4:
- X veículos: 41, 42 (carga visível, motor + minigame de manutenção, mecânicos)
- Y vilas medievais com morros + fossos com água e caverna: 40, 16b
- Z baixa prioridade: 46 (personagens bonitos — estilo próprio/anime/cartoon, CC0), 45 (fuzileiros espaciais/guerra futurista)
