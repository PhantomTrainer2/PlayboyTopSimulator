### 🌲 Pinheiros e arbustos novos

**Pinheiros** agora têm galhos em andares (verticilos): cada galho é um leque de ramos de agulhas com textura e
transparência, galhinhos de madeira, broto no topo e um miolo escuro (não ficam "ocos" de longe). Balançam com o vento
como as outras árvores (inclusive o vento aleatório), cada árvore tem um tom um pouco diferente, e as folhas ganham
**translucidez** (o sol atrás da copa acende as folhas) e uma borda levemente clara — vale para todas as árvores.
No **inverno** (estação da cena) os pinheiros ficam com geada nas agulhas viradas para cima, mesmo sem nevar; com neve
caindo eles acumulam neve por cima dos galhos. Pinheiro morto perde as agulhas.

**Arbustos** (🌳 Arbusto do catálogo e os dos mapas gerados) deixaram de ser bolhas: hastes saindo do chão e cachos de
folhas num domo, desenhados junto com as árvores (milhares cabem na tela com poucas chamadas de desenho). Há dois tipos:
**caducifólio** (floresce na primavera com cores variadas, fica laranja/vermelho no outono e sobra um emaranhado de
galhos no inverno) e **perene** (folhinhas miúdas, sempre verde). Nos mapas gerados o tipo, o tamanho e a cor variam
sozinhos; no objeto o mestre escolhe em params: `kind` (`auto` | `deciduous` | `evergreen`), `color` (cor das folhas)
e `size` (multiplicador da altura). Balançam com o vento, levam neve e pegam fogo.

### 🔥 Fogo que se espalha na vegetação

Grama, arbustos e árvores pegam fogo e **o fogo se espalha sozinho** — decidido pelo servidor, todos veem o mesmo:
- **Grama:** o terreno vira uma grade de ~1 m. Célula queimando acende as vizinhas; o **vento** empurra o fogo para a
  frente (e quase não deixa voltar contra ele), com vento forte saltam **fagulhas** alguns metros adiante. A
  **estação seca** (fim do verão/outono) acelera; primavera e inverno seguram. **Chuva** apaga aos poucos (e as brasas
  esfriam rápido), **chão molhado** e **neve** quase não deixam queimar. Onde o fogo passou o chão fica **preto com
  manchas de cinza**, com brasas piscando enquanto esfria, e a grama vira **toco preto baixo**. Só queima onde há grama
  (não em terra, estrada, pedra, areia, água, nem dentro de casas).
- **Arbustos e árvores:** o fogo da grama acende o que está em cima; árvore queimando acende a grama embaixo e passa o
  fogo **de copa em copa** (a favor do vento). Enquanto queima, a parte por onde o fogo passou fica **preta** — o
  carvão sobe do pé até o topo, as folhas acima chamuscam e as de baixo somem; no fim sobra o **tronco preto sem
  folhas** (o arbusto vira galhos pretos). Se a chuva (ou o mestre) apaga no meio, a árvore fica **meio queimada**.
- Objetos inflamáveis (móveis, barris, caixotes…) na grama também pegam fogo, e quem fica no meio do fogo se queima
  (1–3 de dano a cada 2 s, se "Fogo fere quem está perto" estiver ligado).
- **Mestre:** botão direito no chão → 🔥 **Atear fogo na grama aqui** (ou numa área de 4 m), 🧯 **Apagar todo o fogo
  da cena**, 🌱 **Limpar o queimado** (a grama volta e as árvores/arbustos carbonizados voltam ao normal). Na aba
  💥 Destruição → 🔥 Fogo: **Fogo se espalha** (liga/desliga a propagação), **Velocidade do fogo** e **Umidade da
  vegetação** (seca espalha mais); 🧯 Apagar todos os incêndios também apaga a grama (o carvão fica) e 🔧 Reparar tudo
  limpa o queimado. Molotov, explosões e "Incendiar" num arbusto/árvore começam o incêndio do mesmo jeito.
- **Limites (desempenho):** no máximo 2500 células de grama queimando e 350 novas por segundo; chamas, fagulhas e
  fumaça usam as mesmas malhas do fogo dos objetos (as mais perto da câmera primeiro), os focos são agrupados em blocos
  de 8 m que dividem as 2 luzes fixas do fogo (sem sombra) e os sons de crepitar; nada de material novo durante o fogo.
