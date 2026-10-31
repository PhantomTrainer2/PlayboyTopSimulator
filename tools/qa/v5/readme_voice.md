
### 🎙️ Microfone: agora todo mundo se escuta

**O problema:** a voz ia direto de navegador para navegador (P2P/WebRTC) e o servidor só apresentava um ao outro.
Pela internet (link do `npm run share`), muitas redes — 4G, roteadores com NAT "simétrico", redes de faculdade
ou empresa — não deixam essa conexão direta fechar. Sem um servidor de retransmissão, ninguém se ouvia, embora o
resto do jogo funcionasse (ele usa a conexão com o servidor).

**A correção:** a voz continua tentando o caminho direto (menor atraso). Se em ~6 s a conexão direta com alguém
não fechar (ou cair), a voz dessa pessoa passa **automaticamente pelo servidor da mesa** — só enquanto ela fala,
em pacotes pequenos (~16 KB/s por pessoa falando). Tudo continua valendo: proximidade, paredes, eco, rádio,
celular, volume de cada um.

- **👥 Jogadores** (mestre) mostra como a voz de cada um está chegando: 🟢 P2P · 🟠 servidor · ⏳ conectando.
- **⚙️ Ajustes → 🎙️ Voz e microfone** (todos, inclusive jogadores com a interface simples):
  - **Medidor** do seu microfone e **🎧 Ouvir minha voz** (use fone) para testar.
  - **Conexão da voz:** Automática (padrão) · Sempre pelo servidor · Só direta.
  - **Mixer só para você:** geral, música, ambiência, efeitos, fogo, vozes **e o volume de cada pessoa**.
- Diagnóstico ao vivo também na aba **📡 Comunicação** (mestre).

### 🎛️ Filtros de voz

O microfone passa pelo filtro **antes** de sair, então todos ouvem o efeito (voz direta, rádio, celular e relé).

- **📡 Comunicação → 🎛️ Filtros de voz** (mestre): um filtro para cada pessoa — Grave, Agudo, Robô, Demônio,
  Monstro, Gigante, Fantasma, Fada, Alienígena, Rádio, Telefone, Megafone, Caverna, Eco, Debaixo d'água.
- **⚙️** ajusta tudo na hora: tom (−12 a +12 semitons), robô, distorção, abafar, cortar graves, eco, reverberação,
  tremor, volume.
- **🔒** trava o filtro de um jogador. A caixa "Jogadores podem escolher o próprio filtro" libera cada um a
  escolher o seu em ⚙️ Ajustes → Voz.
