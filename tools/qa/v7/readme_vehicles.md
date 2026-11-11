# Veículos: carga visível (e o que ainda falta)

## O que mudou

**Porta-malas e caçamba mostram o que está dentro.**
- Sedã, esportivo, hatch, SUV, van e picape: quando a tampa do porta-malas (ou a caçamba) está aberta, os itens do
  inventário do veículo aparecem em 3D, no lugar certo. Itens que vieram de objetos do tabuleiro aparecem com o
  próprio modelo; os demais aparecem como caixas, garrafas, sacos ou armas longas, com o ícone por cima.
- A carga se atualiza sozinha quando alguém guarda ou retira um item. Todos os jogadores veem a mesma coisa.
- Porta-malas vazio mostra o fundo vazio.
- Quando há muitos itens, o excedente vira uma caixa com a contagem ("pilha de N"), para o jogo não pesar.
  Na prática, o espaço de um sedã cabe poucas peças antes de virar pilha.
- Para ver a carga: abra o inventário do veículo (a tampa sobe sozinha) ou use "Abrir porta-malas" no menu do carro.
  A tampa desce quando a janela do inventário fecha.

## Como usar
1. Clique no veículo com o botão direito e escolha "Abrir porta-malas", ou abra o inventário dele.
2. Guarde itens arrastando-os para a janela do porta-malas. Eles aparecem em cima do assoalho.
3. Para esvaziar, retire os itens pela janela. Com o porta-malas vazio, o fundo fica vazio.

## Ainda não está pronto
- Motor visível sob o capô, inspeção do motor e minigames de manutenção (óleo, velas, bateria etc.): não feitos nesta
  rodada.
- Mecânicos (oficina tradicional e cyberpunk): não feitos nesta rodada.
- Os modelos de porta-malas são aproximados: o sedã tem pouco espaço, por causa da forma da carroceria.

---

## Motor visível e manutenção (nova rodada)

**O motor aparece quando o capô abre.**
- Sedã, hatch, táxi e viatura: motor de quatro cilindros em linha (viatura: V6).
- Esportivo e picape: V8. SUV e van: V6.
- Cada motor tem peças identificáveis: bloco, cabeçotes, coletor de admissão, velas, correia dentada com polias, alternador, bateria, filtro de ar, filtro de óleo, tampa e vareta de óleo, radiador, ventoinha, reservatório de arrefecimento e mangueiras.
- A cor mostra o estado: peça nova tem a cor de fábrica; peça gasta fica embaçada e enferrujada; peça quebrada fica escura e queimada. Pouco óleo ou pouco líquido de arrefecimento deixa uma mancha embaixo do motor.
- O motor só é desenhado com o capô aberto e a câmera perto, então não pesa no resto da cena.

**Inspecionar o motor.**
- No menu do veículo (botão direito), escolha "Inspecionar motor". O capô sobe e a câmera vai para uma visão orbital presa ao vão do motor.
- Um painel lista as peças por grupo (Motor, Arrefecimento, Elétrica, Rodas), com o estado em porcentagem e uma barra colorida.
- Passe o mouse sobre uma peça no motor, ou sobre a linha dela no painel: a peça é destacada.
- Esc ou o botão X sai da visão.

**As peças têm estado e afetam o carro.**
- Peças gastas ou quebradas reduzem potência, velocidade máxima e frenagem; pneus e amortecedores ruins tiram aderência.
- Radiador ruim, pouco líquido de arrefecimento ou pouco óleo fazem o motor esquentar; com o motor quente a potência cai até esfriar.
- Bateria fraca: o motor não pega.
- Cada viagem gasta um pouco as peças (óleo, pneus, freios, filtros). O consumo de combustível também depende do estado do motor.

**Para o mestre.**
- No painel do motor, o mestre pode trocar, apertar, limpar, completar o óleo ou reparar cada peça, e ajustar quanto as peças afetam o carro (efeito das peças, superaquecimento, falha de partida, consumo).
- Jogadoras podem inspecionar o motor de um veículo que está perto de um dos seus tokens, mas só o mestre mexe nas peças por enquanto. A manutenção com minigame (rolagem de dados por perícia) vem no próximo pacote.

**Ainda não está pronto.**
- Caminhões, motos, aviões e barcos ainda não têm capô: o motor deles não tem visão própria.
- Minigames de manutenção e mecânicos tradicionais e cyberpunk: próximo pacote.
- Não há ainda uma tela de ajustes globais do mestre para as peças: os ajustes são por veículo, no painel do motor.

## Faróis e desempenho do primeiro carro (ajuste)
- Os faróis dos carros agora usam 2 luzes fixas compartilhadas, dadas aos dois carros ligados mais perto da câmera. Os outros carros ligados mostram a lâmpada acesa e revelam a névoa, mas não iluminam o cenário.
- Modelos de carro são preparados logo que a cena carrega, então o primeiro carro que você coloca na mesa tem muito menos travada. Ainda pode haver uma pequena pausa de 2 a 4 tipos de pintura do corpo.
- O motorista cabe na cabine: a folga sob o teto é de cerca de 2 cm com a cabeça.

---

## Manutenção, mecânicos e garagens (nova rodada)

**Você mexe no motor com minigames.** Abra o motor do carro (menu do veículo → "Inspecionar motor") e, com um dos seus tokens a até 2,5 m do carro, clique em uma peça:
- 🎮 abre um minigame curto (5 a 12 s) na tela: arraste a chave até os parafusos e segure (reparar ou trocar peça); acerte a faixa verde do medidor (trocar óleo, ajustar freio); repita a sequência de setas (recarregar bateria); clique nas sujeiras (limpar filtro).
- 🎲 faz um teste de perícia da ficha no lugar do minigame (d20 contra uma dificuldade).
- Quem ganha ou perde é o servidor: o jogo não aceita resultado que chegue rápido demais ou fora do prazo. Se o serviço der certo, o item usado (peça de reposição ou óleo) sai do inventário do token; se der errado, nada é gasto.
- A peça volta com um estado que depende da qualidade do serviço. O chat conta o que foi feito.
- Precisa de capô aberto e de nenhuma parede entre o token e o carro.

**O mestre controla.** No painel "Ajustes do mestre" do motor: desligar os minigames (a manutenção passa a ser só perícia), dificuldade (0,5 fácil a 2 difícil) e a duração da oficina (100% = tempo cheio; menos = mais rápido). O mestre também pode aplicar qualquer conserto direto, como antes.

**Diagnóstico.** O painel do motor mostra a quilometragem do carro, os códigos de falha em linguagem simples (ex.: "P0300 Falha de ignição: velas gastas") e a previsão de troca da peça que mais desgasta (km até 35%).

**Mecânicos.** Um mecânico (NPC de camisa azul, calça cargo e boné) fica nas oficinas. Com o carro a até 6 m dele e o seu token a até 3 m, o painel do motor lista os serviços e o preço. O preço sai da ficha do personagem (se a ficha tiver dinheiro) e o carro fica na oficina por um tempo; depois o serviço fica pronto sozinho.

**Oficinas.** Em 🏠 aparecem duas novidades:
- **Oficina mecânica**: porta de garagem, elevador de carro, armários de ferramenta, caixas empilhadas e dois mecânicos.
- **Garagem cyberpunk**: mecânicos de visual cyberpunk, holograma de diagnóstico, neon e céu noturno.

**Ainda não está pronto.**
- A oficina ainda não mostra um carro em reparo dentro do galpão (o elevador fica vazio).
- As oficinas ainda não aparecem como lotes nas cidades geradas (só em 🏠).
- Peças de reposição ainda não são vendidas em lojas: entram pelo mestre (inventário) ou vêm no conserto pago.
- A perícia usa o primeiro valor da ficha com nome de mecânica, consertos, tecnologia ou ofício (o nome muda de sistema para sistema; não há tabela por sistema ainda).
- Os cenários com minigame não têm sons próprios.
