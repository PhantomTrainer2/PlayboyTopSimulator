# Correções da V7 — mapas e personagens por imagem, telhado, ponte, água e terror

## 🖼️ Mapa a partir de uma imagem (aba 🏗️ Construir → "Planta de imagem")
Antes a escala automática se perdia (o mapa saía com 3 a 6 metros e uma parede só) e uma battlemap colorida virava
paredes espalhadas pelo mapa. Agora:
- **Dois tipos de imagem**, escolhidos sozinhos (ou no campo **Tipo**):
  - **Planta (traços no papel)** — paredes cheias, hachuradas ou contornadas viram paredes; texto, cotas, pontinhos da
    grade e arcos de porta são ignorados; janelas no meio da parede não abrem buraco; vãos viram portas e os cômodos
    fechados ganham piso e mobília.
  - **Battlemap (mapa colorido visto de cima)** — o fundo preto/pergaminho de fora vira rocha (inclusive pilares e
    pedras da mesma cor no meio do mapa), a grama em volta continua chão, as paredes desenhadas escuras viram paredes,
    o azul vira água (dá para nadar). A própria imagem vira o chão e os móveis desenhados ficam (não entra mobília
    gerada por cima).
- **Escala automática de verdade**: se a imagem tem grade, 1 quadrado = 1,5 m e o mapa é **alinhado com a grade da
  mesa**; sem grade, a escala sai do tamanho do desenho e da espessura das paredes. O número aparece em
  "Escala (px/m)" — mude se quiser; ✨ volta ao automático.
- **Fora do desenho**: "Automático", "Rocha / vazio (parede)" ou "Chão (terreno)" — para quando a imagem tem terra ou
  areia em volta e você quer andar por ela (ou o contrário).
- As paredes de caverna/rocha seguem a borda do chão (laço fechado, sem buracos) e não aparecem muros na borda da
  imagem.

## 🧍 Personagem a partir de uma imagem (assistente "Personagem a partir de PNG")
- **Fundos difíceis agora funcionam**: foto com cenário, degradê com manchas, desenho com outra arte atrás, imagem com
  moldura branca e foto antiga em moldura oval. Quando o recorte simples falha (comia o personagem inteiro ou deixava
  o fundo todo), o assistente usa sozinho o **recorte inteligente** (separa as cores do personagem das do fundo e
  segue os contornos). Também há o botão **✂️ Recorte inteligente (fundo difícil)** na aba Imagem.
- Fundos lisos e PNG já recortado continuam como antes.
- Se sobrar um pedaço do fundo, a borracha e o "restaurar" da aba Imagem corrigem; depois confira o esqueleto.

## 🏠 Telhado
- Em cima do telhado o personagem **não cai mais dentro da casa**: o telhado continua aparecendo e é chão. Ao entrar
  na casa (no modo 🏠 "esconder telhado") ele some como antes.

## 🌉 Pontes, rampas e degraus (animação)
- Andar ou correr em ponte, rampa ou pisar num degrau **não toca mais a animação de pulo/queda** — nem para quem anda,
  nem para quem está vendo outro jogador passar. Pular de verdade e cair continuam animando.

## 🌊 Água embaixo da ponte
- Dentro do rio, embaixo da ponte, o personagem **nada** (a ponte em cima não conta mais como chão). Antes ele ficava
  de pé no fundo com o tronco embaixo d'água, piscando entre nadar e andar — ou "subia" no tabuleiro por baixo.

## 👻 Mapas de terror — tokens que sumiam
- Um NPC/monstro que estava dentro de uma casa e saía correndo (ou era levado para longe) **sumia** quando a câmera se
  afastava da casa (ele continuava "fazendo parte" do interior escondido). Agora quem sai da casa deixa de ser
  interior, e o token seguido/selecionado ou de jogador nunca é escondido.

## 🐘 Câmera de veículos e montarias
- Ao montar/entrar num veículo e voltar para a 3ª pessoa, a câmera às vezes ficava virada de lado (~90°) e não voltava
  com o veículo parado. Agora ela fica atrás do veículo; arrastar o mouse continua girando a câmera.
