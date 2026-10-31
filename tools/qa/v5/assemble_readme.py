# Monta a seção "🆕 Versão 5" do README a partir dos rascunhos readme_*.md desta pasta.
# Uso: python -X utf8 tools/qa/v5/assemble_readme.py   (substitui a seção se ela já existir)
import pathlib, re, sys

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

out = ['## 🆕 Versão 5 — o que mudou', '',
       'Tudo o que foi pedido no "Caludio V3". Situação de cada pedido, números de desempenho e limitações em',
       '[`docs/RELATORIO_V5.md`](docs/RELATORIO_V5.md). Testes automáticos em `tools/qa/`.', '']
missing = []
for title, names in ORDER:
    out += [f'### {title}', '']
    for n in names:
        f = here / f'readme_{n}.md'
        if not f.exists():
            missing.append(n); continue
        txt = f.read_text(encoding='utf-8').strip('\n')
        # rascunhos usam "###" para seções: rebaixa para "####" dentro do grupo
        txt = re.sub(r'^(#{1,3}) ', lambda m: '#' * (len(m.group(1)) + 1) + ' ', txt, flags=re.M)
        out += [txt, '']
section = '\n'.join(out).rstrip() + '\n'

s = readme.read_text(encoding='utf-8')
i = s.find('## 🆕 Versão 5')
if i >= 0:
    j = s.find('\n## ', i + 5)
    s = s[:i] + section + (s[j:] if j >= 0 else '')
else:
    s = s.rstrip() + '\n\n' + section
readme.write_text(s, encoding='utf-8')
print('ok', len(section), 'caracteres; faltando:', missing or 'nada')
