# Monta a seção "🆕 Versão 5" do README a partir dos rascunhos readme_*.md desta pasta.
# Uso: python -X utf8 tools/qa/v5/assemble_readme.py   (substitui a seção se ela já existir)
import pathlib, re

here = pathlib.Path(__file__).parent
root = here.parent.parent.parent
readme = root / 'README.md'

ORDER = [
    ('🎙️ Voz, músicas e sons', ['voice', 'audio', 'sounds']),
    ('🛠️ Mestre: ferramentas, interface e modo Criativo', ['gmui', 'edit']),
    ('🛡️ Regras, movimento e animação', ['rules', 'motion', 'social']),
    ('🎨 Visual', ['visualfix', 'visual', 'vegetation']),
    ('🗺️ Mapas e lugares', ['generators', 'cities', 'medieval', 'draw', 'places']),
    ('🌊 Água, fogo e bombeiros', ['water', 'firewater']),
    ('🧺 Itens, fichas, D&D, livros e calendário', ['items', 'dnd', 'books']),
    ('🍖 Necessidades, temperatura e higiene', ['needs', 'temperature', 'bathroom']),
    ('🩸 Combate, gore, terror e portas', ['gore', 'horror', 'doors']),
    ('⚡ Desempenho', ['perf']),
]

HEAD = re.compile(r'^(#{1,6}) ', re.M)


def clean(txt):
    # linhas de bastidor dos rascunhos ("Rascunho para a seção…") não vão para o README
    txt = '\n'.join(l for l in txt.split('\n') if not re.match(r'^\s*(\*\*)?Rascunho', l, re.I))
    # jargão interno ("pacote X", "V5", "pedido N") sai dos títulos e dos parênteses
    txt = re.sub(r'\s*\((?:[^()\n]*?)(?:pacote|V5)[^()\n]*\)', '', txt)
    txt = re.sub(r'\s+—\s*(?:pacote [A-Z0-9]+|rascunho[^\n]*)', '', txt, flags=re.I)
    txt = re.sub(r'\s+(?:do|no|pelo) pacote [A-Z][0-9]?\b', '', txt)
    txt = re.sub(r'\s*\(pedidos? [0-9, e]+\)', '', txt)
    # o menor título de cada rascunho vira "####" (abaixo do "###" do grupo)
    levels = [len(m.group(1)) for m in HEAD.finditer(txt)]
    if levels:
        shift = 4 - min(levels)
        txt = HEAD.sub(lambda m: '#' * min(6, len(m.group(1)) + shift) + ' ', txt)
    return txt.strip('\n')


out = ['## 🆕 Versão 5 — o que mudou', '',
       'Tudo o que foi pedido no "Caludio V3". Situação de cada pedido, números de desempenho e limitações em',
       '[`docs/RELATORIO_V5.md`](docs/RELATORIO_V5.md). Testes automáticos em `tools/qa/`.', '']
missing = []
for title, names in ORDER:
    out += [f'### {title}', '']
    for n in names:
        f = here / f'readme_{n}.md'
        if not f.exists():
            missing.append(n)
            continue
        out += [clean(f.read_text(encoding='utf-8')), '']
section = '\n'.join(out).rstrip() + '\n'

s = readme.read_text(encoding='utf-8')
i = s.find('## 🆕 Versão 5')
j = s.find('## 🆕 Versão 6')  # a V6 vem depois da V5 (tools/qa/v6/assemble_readme.py) e fica intacta
if i >= 0:
    s = s[:i] + section + ('\n' + s[j:] if j > i else '')
else:
    s = s.rstrip() + '\n\n' + section
readme.write_text(s, encoding='utf-8')
print('ok', len(section), 'caracteres; faltando:', missing or 'nada')
