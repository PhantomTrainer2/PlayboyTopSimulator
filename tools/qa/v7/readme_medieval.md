# Vilas e cidades medievais com morros e colinas

## O que mudou
- Ao gerar uma **Vila** ou uma **Cidade medieval**, o diálogo do gerador tem a opção **Relevo**:
  - **Colinas e morros** (padrão): o terreno ondula, com colinas, morros suaves e vales rasos.
  - **Suave**: o mesmo, com menos altura.
  - **Plano**: como era antes.
- **Casas, lojas e a igreja** ficam em platôs: o chão é nivelado sob o prédio (as paredes de um mesmo prédio ficam na
  mesma altura) e o terreno cai suavemente ao redor. Os prédios são girados como estão no mapa, e o platô acompanha essa
  rotação, então um prédio não invade o chão do vizinho.
- **Cidade medieval**: o **castelo** fica num morro baixo, com a fortaleza em cima. A **muralha** acompanha o relevo: ela
  afunda no morro quando precisa, mas não fica flutuando. As **ameias** ficam no topo da muralha.
- **Torres da muralha e do castelo**: agora podem ser **entradas**. Têm porta de madeira, escada por dentro e
  três tipos de conteúdo: guarita de vigia (com guarda no alto), torre de mago (laboratório e biblioteca) e
  torre-prisão (com um prisioneiro numa cela trancada). Os baús têm itens.
- As **ruas** acompanham o relevo, sem degraus. O **rio** corre num vale plano, e a **praça** (com poço e barracas)
  fica nivelada.
- **Árvores, carroças, barracas, cercas, o poço e as pessoas da rua** assentam no chão do lugar onde estão. Tochas
  presas na parede acompanham a altura do prédio (não ficam penduradas no ar).
- Um personagem anda normalmente sobre os morros: sobe e desce, com os pés no chão.

## Como usar
1. Abra o gerador de mapas e escolha **Vila** ou **Cidade medieval**.
2. Em **Relevo**, escolha Colinas e morros (padrão), Suave ou Plano.
3. Gere o mapa. Para um mapa sem morros, use **Plano**.
4. Para entrar numa torre, ande até a porta de madeira (algumas torres-prisão têm porta trancada).

## Limitações conhecidas
- Mapas gerados antes desta versão continuam planos: é preciso gerar de novo.
- Algumas casas da cidade ficam encostadas umas nas outras e, em alguns pontos, uma delas pode ficar com um degrau
  de até cerca de 0,7 m no canto em que as duas se tocam.
- A **cidade medieval** ainda não tem **fosso com água** ao redor do castelo e da muralha, nem **ponte levadiça**.
- A **caverna** ligada à cidade por uma passagem (área de teleporte do mestre) ainda não existe.
- A **vila assombrada** continua plana.

## Atualização (V7-Y, passagem 5)
- **Casa de cura** da cidade medieval agora ocupa o espaço que realmente usa (30 × 24 m): deixou de ficar sobreposta a casas vizinhas
  nos mapas grandes.
- **Torres da muralha**: só as torres ao lado dos portões têm mobília, guardas e baús. As outras torres da muralha são guaritas
  pequenas (2 andares) e as de canto são cascas: continuam entráveis, com porta e escada, mas sem móveis. O mapa carrega mais rápido.
- Ainda não tem fosso com água, ponte levadiça nem caverna ligada por passagem.

## Atualização (V7-Y, passagem 6): fosso, caverna e luz da vila
- **Fosso com água**: a cidade medieval pode ter um fosso em volta da muralha, com pontes de pedra nos portões e onde as
  estradas de fora cruzam. No gerador, em **Fosso**: Desligado (padrão desde a V8-Y), Automático (só cidade grande e
  com qualidade alta/ultra) ou Ligado. Nada nasce dentro da água; o terreno sob o fosso fica nivelado.
- **Caverna**: no morro fora da muralha há uma **boca de caverna** de pedra. Quando a cidade é gerada (opção **Caverna
  ligada (ATP)**, ligada por padrão), a caverna é criada numa cena nova. Quem entra na área da boca cai na caverna; a
  saída da caverna leva de volta à cidade (são duas áreas de teleporte, ATP).
- **Vila**: as luzes dos cômodos com candelabro agora têm lustre de velas no teto (antes eram luzes no ar).

Limitações: a caverna é uma cena separada (não é escavada no morro); o fosso ainda não tem ponte levadiça; mapas
gerados antes desta versão não têm fosso nem caverna.

## Atualização (V7-Y, passagem 7): galinhas, torre no platô, caverna no lugar
- **Fazendas voltam com o fosso**: com o fosso ligado (cidade grande), o anel do fosso tirava as três fazendas do mapa
  (nenhuma nascia, portanto nenhuma galinha). Agora, se o primeiro raio da fazenda está bloqueado, o gerador tenta raios
  fixos mais afastados (sem sorteio extra, então o resto da cidade não sai do lugar). Galinhas: 0 → 10 a 15 por cidade grande.
- **Torre entrável no platô do castelo**: a torre de canto do castelo sobe ao nível do platô do castelo (não há degrau entre os
  dois). Torres isoladas ganham margem plana de 2,5 m, para que a grade do terreno não misture a borda com a encosta.
- **Caverna**: a boca e as pedras da entrada estavam com a altura do chão somada duas vezes (a boca flutuava 2,5 m; a "Pedra do
  topo" ficava 3,6–6 m no ar). Agora assentam no terreno. A boca fica com o centro no chão e o dobro da altura (2,7 m aparecem).
- Limitação: alguns prédios encostados (casa com loja, loja com casa) ainda passam de 0,15 m de desvio no piso, porque os
  platôs se sobrepõem na borda; é preciso espaçar esses prédios no posicionamento. Também há torre da muralha que pode
  encostar numa loja. A "Boca da caverna" lê como um monólito escuro na encosta, não como uma escavação.

## Atualização (V7-Y, passagem 8): prédios sem sobreposição, entrada de caverna com arco
- **Prédios e torres sem sobreposição**: a folga mínima entre pegadas de prédios passou a 1,8 m, as torres da muralha ficam
  reservadas (nada nasce sobre elas) e a parede é cortada pela pegada real da torre (antes 0,4–0,6 m entravam na torre).
- **Platôs**: o referencial de cada prédio usava o ângulo com o sinal trocado; a caixa do platô sobrava e vizinhos
  ficavam com alturas misturadas. Corrigido em `build/medievalRelief.js` (e no teste `v7y2_city`, que media a mesma caixa).
  Desvio do piso sob os prédios: até 0,58 m → ≤ 0,05 m nas 72 combinações do verificador.
- **Caverna**: a boca fica num morro (topo plano de ~11 m, 2,6 m acima do entorno) com arco de pedra (dois pés-direitos
  de parede e lintel), abertura escura recuada, pedras de desmoronamento e uma tocha presa no pé-direito. A ATP fica dentro
  da abertura. A estrutura é um grupo `caverna-…` (não entra na conta de objetos de rua).
- Limitações: o morro é aterrado no relevo (não é uma escavação na encosta); a tocha tem uma luz real, do mesmo tipo das
  tochas de portão. A caminhada até a boca foi confirmada andando com a tecla W (`v8y_cavewalk`, 4,2 s, pass). A altura
  real do morro não foi medida de forma confiável (ver fechamento, Y8b).
