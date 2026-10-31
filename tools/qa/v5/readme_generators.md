### 🏗️ Geradores, terreno, grama, clima dentro de casa, igreja, fogueiras e veículos

**Escolas.** As salas de aula agora são montadas a partir da lousa: ela fica na parede de frente para os alunos, a
mesa do professor na frente dela e todas as carteiras olham para a lousa — nunca mais quadro atrás das cadeiras.

**Terreno sem o limite de 240 m.** O terreno pintável vai até ~1 km de lado com a mesma precisão (0,5 m), ou maior
com amostras maiores (até 4 km).
- 🖌️ Pincel → **"Ampliar ao pintar fora"** (ligado): pintar além da borda aumenta o terreno sozinho, sem apagar nada.
- **📐 Área**: digite o tamanho (20–4096 m); a pintura e o relevo ficam (o que sair da área nova é cortado).
- Gerar um mapa **na cena atual** que já tem terreno amplia o terreno e pinta nele as estradas/trilhas do mapa novo —
  dá para montar uma região grande juntando vila, floresta, cemitério, cidade…
- Desempenho: a malha é dividida em blocos com menos detalhe longe da câmera, a grama só existe perto da câmera e só
  as linhas pintadas sobem para a placa de vídeo. Medido (qualidade alta): cidade grande + terreno de 240 m igual ao
  terreno antigo; com 1 km, +0–1,5 ms por quadro.

**Grama nos mapas gerados (e editável depois).**
- Aba 🏗️ → **🌾 Grama**: Nenhuma / Pouca / Normal / Muita / Densa e **Altura** (vale para vila, floresta, cemitério,
  acampamento, Japão feudal).
- Seção **🌾 Grama desta cena** (aba 🏗️): liga/desliga, quantidade e altura da grama do mapa já gerado, e atalhos
  do pincel.
- 🖌️ Pincel: **✂️ Cortar grama** (Shift repõe), **🌱 Repor grama**, **📏 Grama alta** (Shift: mais baixa) — mexem
  só na grama, não no chão. Mais opções (cor, flores, vento, largura) em 🖌️ → 🌾 Grama e flores.
- Pisos, ruas, calçadas e casas **nunca têm grama** — também nos mapas antigos, ao abrir.

**Chuva e neve não entram nas casas.** Telhados, lajes e marquises protegem: a chuva, a neve, as folhas e as cinzas
caindo somem embaixo deles (vê-se a chuva lá fora pela janela), os respingos não aparecem no chão de dentro, e a neve
acumulada e as poças ficam só do lado de fora. Vale também com o telhado **oculto pelo mestre** para ver dentro.
(Emissores de chuva/neve que o mestre põe de propósito — uma goteira — continuam livres.)

**Igreja** (aba 🏗️ → Estabelecimentos → ⛪ Igreja, moderna ou medieval). Nave com bancos dos dois lados do corredor
com tapete, altar virado para a entrada com crucifixo e velas, púlpito, confessionários, velas votivas, pia batismal,
lustres, vitrais nas janelas e rosácea na fachada, sacristia (e capela lateral nas maiores), padre junto ao altar e
**torre do sino** — o sino toca para todos (E / duplo clique / menu "🔔 Tocar o sino") e balança. Vilas médias e
grandes ganham uma igreja (as pequenas, às vezes) e toda cidade moderna tem uma quadra com a igreja do bairro.
Os objetos estão no catálogo, categoria **Igreja**.

**Fogueiras e lareiras** (catálogo, categoria **Fogo**): lareira de pedra, lareira moderna, fogueira grande, fogueira
de quintal — além da fogueira e do braseiro antigos. Todas **acendem e apagam** (E / duplo clique / menu, inclusive
jogadores): luz, chamas, brasas e o crepitar 3D (volume no mixer "Fogo"). O mestre acende ou apaga todos os fogos da
cena de uma vez pelo menu. Salões e tavernas medievais ganham lareira de pedra; salas modernas às vezes uma lareira
moderna; o acampamento tem a fogueira ligada à luz. Fogueiras e lareiras servem para cozinhar.

**Veículos de verdade em todo lugar.** Os carros, motos, bicicletas e carroças "de enfeite" saíram do catálogo e
dos geradores: cidades, Tóquio, estabelecimentos, vilas (carroça/carruagem), taverna, acampamento e terror vêm com
veículos do sistema de veículos — dá para entrar, dirigir, abastecer, abrir o porta-malas. O carro abandonado do
terror vem sem gasolina e com um vidro trincado. Cenas antigas: ao abrir, os veículos de enfeite viram veículos de
verdade no mesmo lugar e com a mesma cor.
