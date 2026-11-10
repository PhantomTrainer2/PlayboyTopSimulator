# Monta a seção "🆕 Versão 6" do README a partir dos rascunhos readme_*.md desta pasta (vai no FIM do README,
# depois da Versão 5). Uso: python -X utf8 tools/qa/v6/assemble_readme.py   (substitui a seção se ela já existir)
import pathlib, re

here = pathlib.Path(__file__).parent
root = here.parent.parent.parent
readme = root / 'README.md'

ORDER = [
    ('🎮 Ajustes rápidos', ['coord']),
    ('🌊 Água, gelo e pontes', ['water']),
    ('🧍 Personagens e animações', ['chars']),
    ('🛠️ Mestre e interação', ['gm']),
    ('🗺️ Geradores e desempenho', ['gen']),
    ('🏯 Mapas temáticos e NPCs especiais', ['themes']),
]

HEAD = re.compile(r'^(#{1,6}) ', re.M)


def clean(txt, title=''):
    txt = '\n'.join(l for l in txt.split('\n') if not re.match(r'^\s*(\*\*)?Rascunho', l, re.I))
    txt = re.sub(r'\s*\((?:[^()\n]*?)(?:pacote|V6)[^()\n]*\)', '', txt)
    txt = re.sub(r'\s+—\s*(?:pacote [A-Z0-9]+|rascunho[^\n]*)', '', txt, flags=re.I)
    txt = re.sub(r'\s+(?:do|no|pelo) pacote [A-Z][0-9]?\b', '', txt)
    txt = re.sub(r'\s*\(itens? [0-9, e]+\)', '', txt)
    # o 1º título do rascunho, se repetir o título do grupo, sai; os demais viram "####"
    lines = txt.strip('\n').split('\n')
    if lines and HEAD.match(lines[0]) and HEAD.sub('', lines[0]).strip() == title:
        lines = lines[1:]
    txt = '\n'.join(lines)
    levels = [len(m.group(1)) for m in HEAD.finditer(txt)]
    if levels:
        shift = 4 - min(levels)
        txt = HEAD.sub(lambda m: '#' * min(6, len(m.group(1)) + shift) + ' ', txt)
    return txt.strip('\n')


out = ['## 🆕 Versão 6 — o que mudou', '',
       'Tudo o que foi pedido no "Claudio4". Situação de cada pedido, números e limitações em',
       '[`docs/RELATORIO_V6.md`](docs/RELATORIO_V6.md). Testes automáticos em `tools/qa/tests/v6*`.', '']
missing = []
for title, names in ORDER:
    out += [f'### {title}', '']
    for n in names:
        f = here / f'readme_{n}.md'
        if not f.exists():
            missing.append(n)
            continue
        out += [clean(f.read_text(encoding='utf-8'), title), '']
section = '\n'.join(out).rstrip() + '\n'

s = readme.read_text(encoding='utf-8')
i = s.find('## 🆕 Versão 6')
if i >= 0:
    s = s[:i] + section  # a Versão 6 é a última seção do README
else:
    s = s.rstrip() + '\n\n' + section
readme.write_text(s, encoding='utf-8')
print('ok', len(section), 'caracteres; faltando:', missing or 'nada')
