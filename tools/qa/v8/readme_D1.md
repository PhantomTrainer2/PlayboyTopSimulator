# Masmorras com teto de verdade, enigmas em cadeia e construtor de puzzles

## Tetos altos e masmorras sem fuga
- **Todas as masmorras agora têm teto de verdade**: a masmorra antiga (e as catacumbas das vilas, que herdam dela), a masmorra de enigmas e a nova masmorra modular.
  Salas de 4,5 m (as grandes, 5 m), corredores abobadados de 3,5 m, com pilares que sobem até a abóbada.
- **Ninguém foge subindo ou pulando**: todas as paredes de masmorra são "não escaláveis", o perímetro é fechado (a entrada da primeira sala da masmorra de enigmas também) e o teto
  para qualquer subida forçada. As portas continuam livres para passar (o teto não vira parede).
- A masmorra antiga continua igual por dentro; só ganhou o teto.

## Masmorra de enigmas: dificuldade e cadeia
No gerador da masmorra de enigmas há o seletor **"Dificuldade"**:
- **Clássico (sem extras)**: igual ao de antes (só com os tetos novos).
- **Fácil**: no máximo 3 enigmas e errar só devolve tudo ao começo, sem dano.
- **Médio**: a pista do último enigma vem **em pedaços escondidos** nas salas anteriores (cada pedaço aparece quando a sala é resolvida), e cada sala tem **iscas**: alavancas parecidas
  com as certas que, se puxadas, contam como erro.
- **Difícil**: o médio, com mais iscas, **tempo limite** (alavancas 120 s, placas 150 s, runas 120 s, balança 240 s; estourou, volta ao começo), erro com armadilha, um **enigma
  bônus na sala da entrada** que só funciona depois do primeiro enigma ("inerte" antes disso) e uma **condição composta E**: o cofre só acende e revela o baú quando o último enigma **e** o bônus estão resolvidos.

Para o mestre, na janela "🧩 Enigma": campo **"Só funciona depois de"** (liga um enigma a outros), **"Tempo limite (s)"**, edição dos fragmentos da pista e o novo tipo
**"🔀 Condição composta (E / OU)"** (sem peças: abre quando todos, ou qualquer um, dos enigmas ligados estiverem resolvidos). Resetar um enigma desfaz a condição que dependia dele.
Um jogador que mexe numa peça de enigma ainda bloqueado vê "O mecanismo está inerte: resolva antes o enigma anterior.".

## Masmorra modular (novo tipo de mapa "Masmorra modular")
Quatro zonas encadeadas, com muita atmosfera e peso leve:
1. **Posto de guarda** com a escada para fora (lacrada) e a primeira chave num caixote.
2. **Galeria de celas** com celas de grade, correntes, esqueletos e a segunda chave.
3. **Interrogatório e alquimia** com potro, jaula suspensa, bancada de alquimia e uma alavanca que abre a cripta.
4. **Cripta e poço** com sarcófagos, o poço fundo e o baú.
Duas portas trancadas (chaves em caixotes) e uma grade selada pela alavanca. Gotejar, ratos, teias, musgo, grades de teto com facho frio. No máximo 2 tochas com luz real por sala e,
no máximo, 1 luz com sombra por sala.

## Construtor de puzzles (só mestre)
Ferramenta **"Construtor de puzzles"** (barra de ferramentas, ou botão direito no chão › "Construtor de puzzles…"):
- **Paleta**: sala abobadada (já com porta trancada e a chave num caixote), porta, chave, placa de pressão, alavanca, **alçapão** (fere quem cai, dano configurável), zona-gatilho,
  tocha, baú, parede secreta, inscrição, condição E/OU. Escolha e clique no chão para colocar.
- **Ligação visual causa → efeito**: escolha a causa (alavanca, placa, baú, zona ou enigma), o efeito, a ação e quando; setas 3D aparecem no mapa enquanto a janela está aberta.
- **▶ Testar** uma causa (com desfazer) e **↺ Resetar tudo ao início**.
- **Modelos reutilizáveis**: selecione objetos, salve com um nome e coloque de novo em qualquer cena (os ids são trocados por completo, os vínculos seguem só entre as cópias).
- As rotas do servidor são só do mestre; um jogador que tente usá-las recebe recusa em todas.

## Limitações
- A escada do posto de guarda é cenário (o portão no topo é lacrado). O alçapão fere ao entrar (dano no servidor, sem animação de queda). O bônus da masmorra difícil sempre fica na sala da entrada.
- Os pedaços da pista (médio/difícil) mudam de lugar com a semente; pedir contagem de enigmas pelo diálogo vale por cima do "máximo 3" do fácil.
