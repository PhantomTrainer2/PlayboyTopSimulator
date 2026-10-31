# Relatório da Versão 4 — os 87 pedidos ("Caludio pt2")

Legenda: ✅ feito e testado no app · ⚠️ feito, com limitação importante (explicada no fim).
Como usar cada recurso: veja a seção **🆕 Versão 4** no [README](../README.md).

| # | Pedido | Situação | Onde / observação |
|---|---|---|---|
| 1 | Dirigibilidade e pilotagem (carro derrapa, avião puxa) | ✅ | Perícia da ficha ou valor 0–10 do mestre no token |
| 2 | Chaves de carros, motos e aviões | ✅ | Item "chave" ligado ao veículo; sem ela o motor não liga |
| 3 | Elefante psíquico de guerra (flutua, lasers) | ✅ | Catálogo → montarias; R atira |
| 4 | Bugs de performance que travam | ✅ | Ver "Desempenho" abaixo |
| 5 | Virar a mesa quando o mestre liberar | ✅ | 🎲 Regras → Mesa para o alto |
| 6 | Rolar a perícia certa ao agir (todos os sistemas) | ✅ | D&D, T20, Ordem, CoC e sistemas próprios; mestre configura por ação |
| 7 | Altura do pulo pela acrobacia | ✅ | Maior entre Atletismo e Acrobacia |
| 8 | Presets de mapa: Japão feudal, Japão moderno, cyberpunk | ✅ | Gerador → 🌏 Temas |
| 9 | Presets de personagens samurai e cyberpunk | ✅ | Criador: épocas novas + 14 conjuntos |
| 10 | Telhado sumindo e luz entrando na casa | ✅ | Telhado fica; bolha transparente (ou modo antigo que mantém a sombra) |
| 11 | Escada sem câmera; interações em 3ª pessoa | ✅ | Sobe andando com a câmera; E / segurar E para tudo |
| 12 | Luz ambiente e sombras afetando tokens e objetos | ✅ | Tokens escurecem e recebem sombra |
| 13 | Transparência das montarias; rosto do elefante | ✅ | |
| 14 | Montarias sem farol e seta | ✅ | |
| 15 | Água no gerador (mar, rio, piscina) | ✅ | Também lago e ilha; pontes onde o rio cruza a rua |
| 16 | Luzes piscando na vila; chão branco | ✅ | Luzes entram/saem suavemente; terreno com texturas-array |
| 17 | Cores nas flores de primavera | ✅ | 11 cores, por espécie, variadas ou escolhidas |
| 18 | Frutas: mostrar, colher, comer, semente, plantar | ✅ | Muda cresce com o tempo |
| 19 | Folhas caindo em montinhos pela estação | ✅ | |
| 20 | Profundidade da água com bacia real e visão submersa | ⚠️ | Bacia, fundo e vida submersa reais; vista de cima, a decoração do fundo aparece só pelo shader da água |
| 21 | Mãos, braços, ombros, rosto e corpo mais realistas | ⚠️ | Muito melhor (camadas, dedos, rosto), mas continua pintura procedural estilizada |
| 22 | Rosto e corpo fiéis, sem partes soltas | ⚠️ | Idem |
| 23 | Agachar com pescoço deformado | ✅ | |
| 24 | Pulo que não voltava ao normal | ✅ | Máquina de estados do pulo + verificação por quadro |
| 25 | Pulo por atletismo ou acrobacia | ✅ | |
| 26 | Corrida com pescoço e roupa colidindo | ✅ | |
| 27 | Animação dos pés | ✅ | Pés plantados (IK), calcanhar → ponta |
| 28 | Arrastar no chão + slider de levitação 1–10 | ✅ | |
| 29 | Régua automática só no combate por turnos | ✅ | |
| 30 | Animação de corrida ao arrastar | ✅ | |
| 31 | ~20 sons de passos por piso, passos calmos, molhado ≠ poça ≠ encharcado | ✅ | Sintetizados (não gravados) |
| 32 | Poças reais, respingos, roupa molhada e tempo de secagem | ✅ | |
| 33 | Sombras direcionais nos jogadores | ✅ | |
| 34 | Guidão da moto; empinar com Shift | ✅ | |
| 35 | Sons de motor, chave como objeto, janelas quebráveis, porta-malas | ✅ | |
| 36 | Buzinas e motores realistas; ligar e desligar | ✅ | Validado por análise do áudio gerado |
| 37 | Caminhões com ré e buzina de caminhão | ✅ | |
| 38 | Buzinas personalizadas por veículo | ✅ | 14 opções |
| 39 | Importar áudio para a buzina | ✅ | |
| 40 | Ctrl X / C / V | ✅ | Mantém vínculos internos (luzes, circuitos, gerador) |
| 41 | Pulo e agachar bugados em veículos | ✅ | |
| 42 | Lista de todos os tokens para o mestre | ✅ | Aba ♟️ Tokens |
| 43 | Menu do botão direito sumindo no canto | ✅ | |
| 44 | Voltar ao normal ao excluir o objeto da interação | ✅ | |
| 45 | Animações de subir em veículos e montarias | ✅ | |
| 46 | Toda ação tem uma saída | ✅ | Menu + tecla U |
| 47 | Importar PNG de personagem, animado e jogável | ⚠️ | Frente fiel ao pixel; costas, lados e ¾ são reconstruídos (envie imagem de lado para perfis fiéis) |
| 48 | Pular janelas | ✅ | |
| 49 | Desmembramento (o mestre liga por token) | ✅ | |
| 50 | Importar mapas em PNG | ✅ | Paredes curvas viram retas |
| 51 | Tipos de portas, sons e animações | ✅ | 13 modelos, automáticas de shopping |
| 52 | Mobiliar tudo; inventários com slots; animações e sons de abrir | ✅ | |
| 53 | Caminhão caçamba com carga visível | ✅ | |
| 54 | Inflamável e explosivo (mestre) | ✅ | |
| 55 | Granadas, molotovs, bazucas | ✅ | Também dinamite, C4, fumaça, lança-foguetes |
| 56 | Slider de precisão por token | ✅ | |
| 57 | Sons de armas e recarga; munição | ✅ | Pentes e caixas pelo inventário |
| 58 | Interface do jogador: Chat, Ficha, Microfone, Diário, Inventário; esconder o painel | ✅ | Inventário vinculado: vê de longe, usa a até 2 m |
| 59 | Travadas na destruição, veículos e montarias | ✅ | |
| 60 | Sangue mais gore | ✅ | |
| 61 | Terror mais macabro, botão de decorar, vinheta forte | ✅ | |
| 62 | Bolha transparente em todos os mapas | ✅ | |
| 63 | Texto de sangue editável com fontes; spray | ✅ | |
| 64 | Janelas destrutíveis junto com as paredes | ✅ | |
| 65 | Só o mestre move tokens mortos | ✅ | |
| 66 | Permissões de controle e de personalização | ✅ | |
| 67 | Andar, andar sem barulho, correr; atalho | ✅ | Tecla O |
| 68 | Disjuntor controlado pelo mestre, 2 cilindros, gerador com som 3D | ✅ | |
| 69 | Lanterna em várias posições, bateria, durabilidade, cor | ✅ | Tecla L |
| 70 | Óculos de visão noturna com bateria | ✅ | Tecla N |
| 71 | Cenários muito mais escuros, até o breu | ✅ | Controle "Escuridão" |
| 72 | Faróis que falham (slider do mestre) | ✅ | Também zonas de interferência |
| 73 | Rádio com áudio 3D | ✅ | Tecla G (segure) |
| 74 | Paredes e portas abafam a voz | ✅ | |
| 75 | Eco e voz por cenário, zonas de áudio | ✅ | 15 ambientes |
| 76 | Celular com mensagens e ligações | ✅ | |
| 77 | Zonas sem sinal / interferência | ✅ | |
| 78 | Minigame de pesca | ✅ | Tecla P |
| 79 | Skate | ✅ | |
| 80 | Escalada estilo Breath of the Wild com fôlego | ⚠️ | Só em faces planas (não contorna quinas) |
| 81 | Bebidas, bêbados, teor alcoólico e resistência | ✅ | |
| 82 | Levar a câmera dos jogadores sem controlar o token | ✅ | |
| 83 | Poções | ✅ | |
| 84 | Receitas estilo BOTW | ✅ | |
| 85 | Filtros por cena | ✅ | Cel-shading, Ghibli, BOTW, P&B, noir, VHS e outros |
| 86 | Aba de classes (5 estilos), magias com animações, sliders do mestre | ✅ | 32 classes, 143 habilidades |
| 87 | Efeitos de classe (ex.: fúria do bárbaro) | ✅ | |

## Desempenho (pedido 4 e as travadas relatadas durante o trabalho)

| Problema | Antes | Depois |
|---|---|---|
| Mestre cria um objeto → todos travam | ~5 s (tocha: ~3 s recompilando tudo) | Tocha/estante: nenhum quadro acima de 50 ms. Modelo novo na sessão: aparece 1–2 s depois, com no máximo um soluço de ~0,1 s |
| Mestre olhando para a água (qualidade ultra) | Navegador travava com erros a cada quadro | Sem erros; ~7 ms por quadro no teste |
| Token molhado aparecendo na tela | até 2,7 s | 0 shaders novos |
| Esconder token no guarda-roupa | ~1,4 s | 0 shaders novos |
| Destruição (explosão / fogo / desabamento) | 0,5 / 3,3 / 2,9 s | ~0,1 s no pior quadro |
| Cidade média com rio, olhando a água | ultra 32 ms, alta 24 ms por quadro | ultra 19 ms, alta 14 ms |

Medido em Edge sem janela, nesta máquina, com outros testes rodando ao mesmo tempo; os números variam conforme o
computador e a placa de vídeo.

## Limitações honestas

- **Personagens pintados (21/22):** bem mais anatômicos, mas ainda ilustração procedural; cabelo cacheado claro
  parece "contas" e o rosto em ¾ é um pouco chapado.
- **PNG → personagem (47):** a frente é a sua imagem; o resto é reconstruído a partir de uma vista só. Mãos da cor
  da roupa, braços cruzados ou poses que não são de frente pedem ajuste manual (o assistente avisa). Sem
  expressões faciais.
- **Água (20):** vista de cima, o chão padrão cobre a decoração do fundo (o fundo aparece pelo shader da água).
- **Escalada (80):** só em faces planas; queda não dá dano automático.
- **Voz:** ponto a ponto (cada um recebe o áudio de todos e o próprio navegador decide o que tocar); andares são
  estimados pela altura.
- **Inventário:** os dados do inventário de um token chegam ao navegador de quem vê o token (a interface não
  mostra, mas um jogador técnico conseguiria ler).
- **Sons** de motores, armas e passos são sintetizados e foram validados por análise do áudio, não por audição.
- **Primeira vez** que um modelo novo aparece numa sessão ele surge 1–2 s depois do clique (é o tempo de a placa
  de vídeo compilar, sem travar ninguém).

## Testes

Bateria automática de regressão (t2–t43 + senhas) passando, mais os testes de cada pacote (scripts e prints no
diretório temporário de testes desta sessão).
