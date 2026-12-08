# Personagens 2D: enquadramento automático e acabamento "desenho animado"

## O que mudou
- **Nada mais é cortado na borda.** Cada personagem agora tem o seu próprio "quadro": o tamanho é calculado olhando as oito direções
  e todas as animações do personagem (andar, correr, atacar, pular, cair, agachar…). O centauro correndo e atacando, o Vanguarda
  de 2,4 m com escudo e martelo, e personagens com armas grandes aparecem inteiros, sem a ponta da arma ou da cauda sumindo.
- **O tamanho na mesa continua o mesmo.** Um humano padrão tem a mesma altura de antes; os pés continuam no mesmo ponto do token.
  Quem ganhou espaço extra são só os personagens largos ou muito altos (centauro, Vanguarda, criaturas com armas longas).
- **Visual mais limpo e uniforme** (pele, roupa, cabelo, equipamento, raças, centauro, criaturas de guerra):
  - contorno externo escuro (#181412), mais grosso nos quadros grandes e proporcionalmente mais fino nos pequenos;
  - linha interna fina, 40% mais escura que a cor da peça;
  - três tons: cor base, sombra fria e um brilho de luz de recorte na borda;
  - sombra de contato elíptica sob os pés, dentro do quadro (aparece nas folhas e prévias; no token solto na mesa ela fica desligada
    para não virar uma mancha opaca sobre o chão).
- **Retratos e monstros do bestiário** que usam o boneco pintado usam o mesmo enquadramento.

## Correções incluídas
- Some o **retângulo claro** que aparecia sobre o cabelo na altura da orelha, de perfil e de três-quartos (costeletas curtas viravam uma placa).
- Some a **faixa pálida no braço** perto do cotovelo quando o braço está dobrado (corrida, galope do centauro).
- **Vanguarda:** ombreiras mais largas vistas de frente (cúpula para fora) e o **escudo-torre** agora usa a cor da Ordem do soldado.

## Como usar / ajustar
Não há nada para configurar: o enquadramento e o acabamento valem para todo personagem pintado, novo ou antigo.
Se algo parecer errado em algum personagem, avise qual receita/animação é, que o quadro dele se ajusta sozinho depois da correção.

## Limitações
- Criaturas de terror (Enxame, Sepulcro etc.) mantêm o quadro de antes (têm ampliação própria).
- A primeira vez que um personagem "especial" (centauro, Vanguarda, armadura larga) aparece custa de 10 a 30 ms de cálculo, uma só vez
  por personagem; humanos comuns não têm esse custo.
- Frames de personagens largos ocupam mais memória (+50% a +70% por quadro para centauro/Vanguarda; +7% para humanos comuns), dentro do
  orçamento de memória já existente.
