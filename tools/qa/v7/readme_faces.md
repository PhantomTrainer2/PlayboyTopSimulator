# Rostos dos personagens (Anime / Toon)

## O que mudou
- **Personagens novos** saem com rostos mais diferentes entre si: formato do rosto (9 formatos, incluindo pera e em V),
  olhos (10 formatos, do grande ao cansado, com tamanho e distância entre eles mais variados), sobrancelhas
  (12 estilos, com 3 novos: preocupadas, afiadas e marcantes), nariz (8 formatos, com comprimento e largura mais
  visíveis), boca (8 formatos, com 2 novos: beicinho e sorriso largo com dentes).
- **Marcas que aparecem no token pequeno**: covinhas, queixo furado, olheiras, rugas e pintas/cicatrizes no rosto.
- **Sorteio por raça**: elfo tende a rosto em V e olhos puxados, anão a maxilar largo e sobrancelha cerrada,
  halfling a rosto redondo e sorriso largo, draconato a rosto alongado e sobrancelha afiada, tiferino a rosto em
  coração e olhos caídos. A preferência é só um empurrão: a maioria dos sorteios continua variada.
- **Expressões (V9, personagens novos)**: as seis expressões fortes e o deboche ganharam desenho próprio, para se reconhecer no tamanho do token (128 px):
  - **Feliz**: olhos fechados em arco (^ ^), bochechas coradas, boca aberta em D com dentes e língua.
  - **Triste**: olhos grandes e úmidos com brilho, lágrima em cada olho, sobrancelhas de dentro para cima, boca pequena com cantos para baixo, rosto um pouco mais frio.
  - **Com raiva**: sobrancelha grossa em V encostando nos olhos, olhos apertados com a íris no alto, boca em retângulo com dentes cerrados, veia na têmpora, rosto avermelhado.
  - **Surpresa**: sobrancelhas altas e arqueadas, olhos arregalados com íris pequena, boca em O.
  - **Assustada**: sobrancelhas altas e de dentro para cima, olhos arregalados com íris pequena, boca larga e tensa com dentes, gotas de suor, rosto pálido.
  - **Nojo**: olhos semicerrados, vincos no nariz, lábio de cima erguido com dentes e língua para fora, rosto esverdeado.
  - **Deboche (sorriso torto)**: um canto da boca bem alto, uma sobrancelha arqueada e a outra baixa, um olho semicerrado.
  - As demais (neutra, serena, dor, sono etc.) seguem o desenho de antes, com as mesmas opções. Fichas antigas (fv 1) não mudam.
  assustada, nojo) ficaram mais marcadas no rosto de personagens novos.
- **Personagem morto** fica com os olhos fechados (antes ficava uma fenda clara).

## Como usar
- **Criador > aba Rosto**: o botão **🎲 Sortear rosto** troca só o rosto (formato, olhos, sobrancelhas, nariz, boca,
  marcas). Corpo, roupa, cabelo e cores ficam como estão. Os controles abaixo continuam livres.
- **Menu do token (botão direito) > Expressão do rosto…**: escolha a expressão na hora. "Padrão (da ficha)" volta à
  expressão da ficha. Morto e dormindo continuam automáticos.
- Falar mexe a boca e dano mostra dor, como antes.

## Fichas antigas
Fichas e personagens salvos antes desta versão **continuam com o mesmo rosto**. Para ganhar os rostos novos, abra o
criador e use **🎲 Sortear rosto** (ou crie um personagem novo).

## Limitações
- No tamanho do token (128 px), feliz, com raiva, surpresa e nojo se leem à primeira vista. Triste, assustada e deboche dependem das marcas (lágrima, suor, cor do rosto, canto da boca) e são mais fracas no tamanho real.
- O cabelo que cai sobre a testa ou a têmpora esconde a sobrancelha, a veia e o suor. Nesses penteados a expressão fica mais fraca.
- A cabeça não se abaixa na tristeza: isso é postura do corpo (animação), não do rosto.
- A grade de teste das expressões é `tools/qa/tests/v7face8_grid.mjs` (critério visual: olhar as 8 imagens).

## Criador: miniaturas dos presets (V7 face9)
- As 32 miniaturas da aba Rosto (96 px) usam uma referência neutra por sexo (`faceThumbRef` em `characters/catalog.js`):
  pele fixa, camiseta cinza, sem acessórios e cabelo raspado (masculino) ou penteado para trás (feminino). Só o rosto varia.
- O recorte é de busto (cabeça e ombros) com giro de ¾ suave (`theta -0.15`), para o rosto ficar em primeiro plano.
- Olhar: `tools/qa/tests/v7face9_thumbs.mjs` gera as folhas `thumbs-{masc,fem}-96x2.png` e `thumbs-{masc,fem}-256.png`.
- Limitação: em alguns presets (Redondo, Bobo, Doce) o olho ainda passa da silhueta em ¾, e o maxilar largo de Rude,
  Triângulo largo e Bruto deixa abas estranhas. Isso é do desenho da cabeça (`paint/head.js`, `paint/toonFace.js`), não do criador.

## Cabelo e chapéus em fv 2 (V7 face9)
- `paint/hair.js`: afro em fv 2 tem calota mais justa (0,12) e massa atrás menor (0,70 × 0,60 da largura). fv 1 é igual.
- `paint/club.js` (faixa de LED) sobe 0,06 em fv 2; `paint/health.js` (touca cirúrgica) encaixa com calota mais justa em fv 2.
- Ainda aberto: a borda reta da calota de afro (R6, R12) ainda lembra boina; o capacete tático (`helmet_tactical`) sobre
  cabelo ainda aparece como boina (R25); a touca cirúrgica ainda não cobre o cabelo longo por baixo.
- Compatibilidade fv 1: `tests/v7z_face_compat.mjs` agora inclui `paint/hair.js`, `paint/club.js` e `paint/health.js`.

## Rostos 11a (ajuste de ¾ e maxilar)
- Em ¾, o olho de trás fica dentro da silhueta (recorte por dentro do contorno e olho puxado para dentro conforme o giro). Só fichas novas (fv 2).
- A mandíbula das formas angulosas (Triângulo largo, Bruto, Durão, Rude) tem quinas arredondadas: a aba deixou de ser chapada. Os presets mantêm a mesma identidade.

## Rostos 11b (chapéus em fv 2)
- Os 36 chapéus do catálogo foram olhados com 8 penteados em frente, ¾, perfil e costas. Em fv 2 eles assentam na cabeça maior. Ajustados: elmo de cavaleiro (calota que segue o crânio), elmos abertos (descem até a nuca), panamá e quepe (copa e aba seguem o crânio), touca cirúrgica (calota desce atrás da orelha), capacete de guerra (calota mais alta).
- Fichas antigas (fv 1) não mudam.
- Limitação: o halo do afro ainda aparece acima de alguns capacetes e da touca. Vem do volume do cabelo, não do chapéu.

## Cabelos 3 (fechamento do cabelo em fv 2)
- Dez penteados ficaram mais limpos em fv 2 (personagens novos): longos ondulados e cacheados, chanel ondulado, longo repicado, cacheado curto, undercut com franja longa, coque, messy, textured e topete penteado.
- Longos e chanel: a aba que caía sobre a testa diminuiu em ¾ e de perfil.
- Cacheado curto: a borda da calota virou massa de cachos com lóbulos irregulares. Ainda parece um pouco boina de ¾.
- Undercut com franja longa: laterais mais raspadas e um moicano curto no topo, em vez da calota chapada.
- Coque: topo redondo, sem a forma de pires.
- Topete penteado: o talo na nuca saiu.
- Messy e textured: a emenda entre testa e orelha no perfil ficou suave.
- Fichas antigas (fv 1) não mudam.
- Limitações que continuam: a faixa reta da testa em calvície e entradas (balding, receding_short) ainda lembra viseira; a barba que aparece em alguns cabelos vem do rosto e não do cabelo; o halo do afro sob capacetes ficou pequeno e não foi alterado.
