# Monta a seção "🆕 Versão 7" do README a partir dos rascunhos readme_*.md desta pasta
# (mais readme_mounts.md da V6). Uso: python -X utf8 tools/qa/v7/assemble_readme.py
# Só mexe no trecho da Versão 7 (do título até a próxima "## 🆕 Versão" ou o fim do arquivo);
# as seções V5 e V6 ficam byte a byte iguais. Mantém CRLF. Rodar de novo não muda o arquivo.
# Os rascunhos NÃO são editados: as correções de texto (trechos desatualizados, termos internos)
# ficam nas tabelas LIT e RX abaixo. Cada trecho precisa existir, senão o script para com erro.
import pathlib, re

here = pathlib.Path(__file__).resolve().parent
root = here.parent.parent.parent
readme = root / 'README.md'

ORDER = [
    ('🎯 Câmera de mira, lanterna e combate', ['aim']),
    ('🎒 Inventário, dinheiro, fichas e movimento', ['inv']),
    ('🚀 Desempenho', ['perf']),
    ('🐛 Correções: mapa por imagem, telhado, ponte, água e tokens que sumiam', ['bugs']),
    ('🧍 Personagens: desenho, rosto, cabelo, roupas e corpo', ['chars', 'faces', 'hair', 'clothes', 'body']),
    ('🌆 Cidade Cyberpunk', ['cyber', 'cyberpeople']),
    ('🩸 Mapas de terror', ['horror']),
    ('🏯 Japão e Tóquio', ['japan']),
    ('🏰 Vilas e cidades medievais', ['medieval', 'towers']),
    ('🛒 Feirinhas e estátuas', ['market']),
    ('🏪 Lojas, comida e supermercado', ['shops']),
    ('🏬 Shopping e boate', ['malls', 'club']),
    ('🏫 Escola, igreja e hospital', ['school', 'health']),
    ('🚗 Veículos e montarias', ['vehicles', 'mounts']),
    ('⚔️ Guerra futurista genérica', ['war']),
    ('🧊 Modelo 3D pronto (GLB) para personagens', ['import3d']),
]

EXE = ('#### Dois cliques e a mesa abre\n\n'
       'Dê dois cliques em **PlayboyTop Simulator.exe** (na pasta do jogo). Ele prepara o servidor, abre o navegador '
       'e, se o programa de túnel (cloudflared) estiver instalado, cria o link para convidar jogadores de fora da sua rede. '
       'Para desligar, feche a janela: tudo é encerrado junto. O passo a passo para o mestre e para os jogadores está no '
       '**Guia de uso.txt**.')

# Trechos a trocar antes de tudo. Chave = nome do rascunho. Cada um tem que existir (senão erro).
LIT = {
    'cyber': [
        ('## Atualização (desempenho, U-perf)', '## Desempenho (atualização)'),
        ('## Atmosfera (novidades desta rodada, parcial)', '## Atmosfera'),
        ('## Sons e intensidade (nesta rodada)', '## Sons e intensidade'),
        ('## Limitações desta rodada', '## Limitações da atmosfera'),
        ('## Rodada de bairros (U-bairros, parcial — o que não mudou)', '## Bairros (em andamento)'),
        ('## Atualização (desempenho, rodada 3)', '## Desempenho: quadras e pisos'),
        ('Isso fica para a próxima rodada.', 'Isso fica para depois.'),
        ('continuam os da rodada anterior.', 'continuam os mesmos.'),
        ('- Hologramas grandes, blimps de propaganda, gente com implantes e carros andando **ainda não foram feitos**.',
         '- Carros andando pela cidade (tráfego) **ainda não foram feitos**. Hologramas e blimps de propaganda existem em versão simples.'),
    ],
    'body': [
        ('## Tipos de corpo (novo)', '## Tipos de corpo'),
    ],
    'perf': [
        ('## Desempenho, segunda rodada (o que mudou para você)', '## Desempenho: mais melhorias'),
        ('## Desempenho, terceira rodada (o que mudou para você)', '## Desempenho: objetos fora da vista'),
        ('## Agrupamento de objetos repetidos (P5) — NÃO LIGADO POR PADRÃO',
         '## Agrupamento de objetos repetidos (desligado por padrão)'),
        ('## P4 — Tabela antes → depois (chamadas de desenho, mesma sessão, qualidade "média")',
         '## Chamadas de desenho: antes e depois (qualidade média)'),
        ('Meta da V7 (30% menos na cidade, vila e medieval): NÃO atingida.',
         'Meta (30% menos na cidade, vila e medieval): NÃO atingida.'),
        ('e uma rodada de 5 disparou a proteção por erro de WebGL.',
         'e uma sequência de 5 medições disparou a proteção por erro de WebGL.'),
        ('Observação: uma rodada inicial mostrou', 'Observação: uma primeira medição mostrou'),
        ('Fica para uma rodada própria.', 'Fica para depois, em separado.'),
    ],
    'bugs': [
        ('# Correções da V7 — mapas e personagens por imagem, telhado, ponte, água e terror',
         '# Mapas, personagens, telhado, ponte, água e terror'),
    ],
    'japan': [
        ('**Japão feudal (nesta passagem)**', '**Japão feudal: mais novidades**'),
        ('**Nesta passagem (V4)**', '**Mais novidades (Tóquio e Japão feudal)**'),
        ('**Tóquio: mais leve (segunda passagem da V4)**', '**Tóquio: mais leve**'),
        # CORREÇÃO: o rascunho dizia que o agrupamento vem ligado; o código (QUALITY_PRESETS, staticLots: false) diz desligado.
        ('Vem ligado nos níveis média, alta e ultra (no baixa continua desligado). Quem já tinha ajustes salvos recebe o valor do nível dele uma única vez. Pode ser desligado em Ajustes → Gráficos → "Agrupar construções".',
         'Fica desligado por padrão (é experimental). Para ligar: Ajustes → Gráficos → "Agrupar construções (experimental)".'),
        ('- O cavaleiro do Japão feudal ainda aparece como um disco sobre o cavalo, não sentado.\n', ''),
        ('- Neblina da manhã e trilhas extras no Japão feudal.', '- Trilhas extras no Japão feudal.'),
        ('- Becos com neon vertical, ramen-ya com clientes novos e bicicletas extras em Tóquio.',
         '- Ramen-ya com clientes novos e bicicletas extras em Tóquio.'),
        # Item 7 (cerejeiras) não estava nos rascunhos; o relatório V confirma a árvore nova.
        ('**Japão feudal**\n- **Castelo no morro**',
         '**Japão feudal**\n- **Cerejeiras (sakura)**: as árvores rosas agora têm tronco torcido, galhos em arco e copa de flores em tons de rosa e branco, em três formas (jovem, velha e chorão). Antes eram bolas rosas.\n- **Castelo no morro**'),
    ],
    'vehicles': [
        ('## Motor visível e manutenção (nova rodada)', '## Motor visível e manutenção'),
        ('vem no próximo pacote.', 'ainda não está pronta.'),
        ('Minigames de manutenção e mecânicos tradicionais e cyberpunk: próximo pacote.',
         'Minigames de manutenção e mecânicos tradicionais e cyberpunk: ainda não feitos.'),
    ],
    'health': [
        ('- **Igreja (item 31): o teto não fica mais vazio.**', '- **Igreja: o teto não fica mais vazio.**'),
    ],
    'school': [
        ('# Escola americana (rascunho)', '# Escola americana'),
        ('- Escolas pequenas e grandes com as fotos de conferência não foram refeitas depois dos últimos ajustes (só a média).',
         '- As escolas pequena e grande ainda não foram revisadas depois dos últimos ajustes (só a média foi conferida).'),
    ],
    'towers': [
        ('- Cada torre tem uma **função** e um **conteúdo** por andar:',
         '- As torres dos **portões** e as torres avulsas têm uma **função** e um **conteúdo** por andar:'),
        ('as torres já saem prontas nas muralhas e no castelo.',
         'as torres dos portões já saem prontas, com conteúdo. As demais torres da muralha e do castelo são guaritas de dois andares ou cascas entráveis, sem móveis.'),
    ],
    'market': [
        ('## Estátuas (item 24) — feito nesta passagem', '## Estátuas'),
        ('## Feirinhas (item 16) — feito em parte nesta passagem', '## Feirinhas (feitas em parte)'),
        ('(a meta era 300 a 1.500; o rei fica um pouco acima)', '(o rei fica um pouco acima)'),
    ],
    'medieval': [
        ('## Atualização (V7-Y, passagem 5)', '## Atualização: casa de cura e torres'),
        ('## Atualização (V7-Y, passagem 6): fosso, caverna e luz da vila', '## Fosso, caverna e luz da vila'),
        ('agora podem ser **entradas**. Têm porta de madeira, escada por dentro e\n  três tipos de conteúdo:',
         'agora podem ser **entradas**, com porta de madeira e escada por dentro. Nas torres dos portões há três tipos de conteúdo:'),
        ('- A **cidade medieval** ainda não tem **fosso com água** ao redor do castelo e da muralha, nem **ponte levadiça**.',
         '- A **cidade medieval** ainda não tem **ponte levadiça** sobre o fosso.'),
        ('- Ainda não tem fosso com água, ponte levadiça nem caverna ligada por passagem.',
         '- Ainda não tem ponte levadiça.'),
    ],
}

# Trechos por expressão regular (flags DOTALL quando precisar). Cada um tem que casar.
RX = {
    'body': [(r'## O que ainda não mudou\n.*?(?=## Como usar\n)', '')],
    'perf': [(r'câmera\s+da sonda `v7p3_probe` \(visão geral\)', 'câmera de visão geral')],
    'vehicles': [(r'- Motor visível sob o capô[^\n]*\n  rodada\.\n- Mecânicos[^\n]*\n', '')],
    'health': [(r'- Escola com ginásio[^\n]*\n', '')],
    'medieval': [(r'- A \*\*caverna\*\*[^\n]*\n', '')],
}

# Parênteses com termos internos do trabalho (rodada, passagem, pacote, siglas de etapa, itens, arquivos).
PAREN = re.compile(
    r'\s*\((?=[^()\n]*(?:rodada|passagem|pacote|\bU-|\bW\d|\bP\d|\bX\d|\bY\d|\bC\d|\bE\d|\bS\d|V7|Versão 7'
    r'|\bit(?:em|ens)\b|porta \d|rascunho|`|\.mjs|\.md|tests/|tools/))[^()\n]*\)')
HEAD = re.compile(r'^(#{1,6}) ', re.M)


def apply_fixes(name, txt):
    for old, new in LIT.get(name, []):
        if txt.count(old) < 1:
            raise SystemExit(f'[{name}] trecho não encontrado: {old[:70]!r}')
        txt = txt.replace(old, new)
    for pat, new in RX.get(name, []):
        txt, n = re.subn(pat, new, txt, flags=re.S)
        if n < 1:
            raise SystemExit(f'[{name}] regex não casou: {pat[:70]!r}')
    return txt


def clean(name, txt):
    txt = apply_fixes(name, txt)
    txt = '\n'.join(l for l in txt.split('\n') if not re.match(r'^\s*(\*\*)?Rascunho', l, re.I))
    txt = PAREN.sub('', txt)
    txt = re.sub(r'\s+—\s*(?:pacote|rascunho|feito nesta etapa|feito nesta passagem)[^\n]*', '', txt, flags=re.I)
    txt = re.sub(r'\brodadas\b', 'etapas', txt)
    txt = re.sub(r'\brodada\b', 'etapa', txt)
    # "nesta etapa" é linguagem de processo: sai do texto (o sentido já fica claro sem ela)
    txt = re.sub(r'\b[Nn]esta etapa não houve', lambda m: 'Não houve' if m.group(0)[0] == 'N' else 'não houve', txt)
    txt = re.sub(r'\s+(?:nesta|desta) etapa\b', '', txt)
    txt = re.sub(r'\s+nesta passagem\b', '', txt)
    txt = re.sub(r'\n{3,}', '\n\n', txt)
    # títulos: o nível mais alto do rascunho vira "####" (o grupo é "###")
    levels = [len(m.group(1)) for m in HEAD.finditer(txt)]
    if levels:
        shift = 4 - min(levels)
        txt = HEAD.sub(lambda m: '#' * min(6, len(m.group(1)) + shift) + ' ', txt)
    return txt.strip('\n')


def load(n):
    f = here.parent / 'v6' / 'readme_mounts.md' if n == 'mounts' else here / f'readme_{n}.md'
    if not f.exists():
        raise SystemExit(f'rascunho faltando: {f}')
    return clean(n, f.read_text(encoding='utf-8').replace('\r\n', '\n'))


out = ['## 🆕 Versão 7 — o que mudou', '',
       'Os pedidos da V7 (arquivo "Caludio V4.txt"): mapas, personagens, desempenho, lojas, Japão, cidade cyberpunk, '
       'terror, veículos e mais. Em cada seção, o que já está pronto e o que ainda não está. Situação de cada pedido, '
       'números medidos e limitações em [`docs/RELATORIO_V7.md`](docs/RELATORIO_V7.md).', '',
       '### 🖥️ Abrir pelo executável', '', EXE, '']
for title, names in ORDER:
    out += [f'### {title}', '']
    for n in names:
        out += [load(n), '']
section = '\n'.join(out).rstrip() + '\n'

raw = readme.read_bytes().decode('utf-8')
s = raw.replace('\r\n', '\n')
V7 = '## 🆕 Versão 7'
if '## 🆕 Versão 6' not in s:
    raise SystemExit('seção V6 não encontrada no README: nada foi alterado')
i = s.find(V7)
if i >= 0:
    j = s.find('\n## 🆕 Versão ', i + 1)
    new = s[:i] + section + (s[j:] if j >= 0 else '')
else:
    new = s.rstrip('\n') + '\n\n' + section
readme.write_bytes(new.replace('\n', '\r\n').encode('utf-8'))
missing = [n for _, ns in ORDER for n in ns if n != 'mounts' and not (here / f'readme_{n}.md').exists()]
print('ok', len(section), 'caracteres; faltando:', missing or 'nada')
