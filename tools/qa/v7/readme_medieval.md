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
  estradas de fora cruzam. No gerador, em **Fosso**: Automático (padrão, só cidade grande), Ligado ou Desligado. Nada
  nasce dentro da água; o terreno sob o fosso fica nivelado.
- **Caverna**: no morro fora da muralha há uma **boca de caverna** de pedra. Quando a cidade é gerada (opção **Caverna
  ligada (ATP)**, ligada por padrão), a caverna é criada numa cena nova. Quem entra na área da boca cai na caverna; a
  saída da caverna leva de volta à cidade (são duas áreas de teleporte, ATP).
- **Vila**: as luzes dos cômodos com candelabro agora têm lustre de velas no teto (antes eram luzes no ar).

Limitações: a caverna é uma cena separada (não é escavada no morro); o fosso ainda não tem ponte levadiça; mapas
gerados antes desta versão não têm fosso nem caverna.
