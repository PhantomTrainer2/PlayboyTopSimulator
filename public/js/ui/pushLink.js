// Envio direto do Blender/Unity para a mesa: o mestre gera um "link de envio" (com chave) e cola no
// add-on do Blender ou no menu VTT do Unity. Quando um arquivo chega, o mestre escolhe como importar.
import { h, modal, toast } from './dom.js';

export async function pushLinkDialog(app) {
  const st = app.store;
  let key = (await app.socket.request('push.key', {})).key;
  const link = () => `${location.origin}/api/rooms/${st.state.id}/push?key=${key}`;
  const input = h('input', { type: 'text', readOnly: true, value: link(), style: { width: '100%', fontFamily: 'monospace', fontSize: '12px' }, onclick: e => e.target.select() });
  const status = h('div.hint', '');
  const copy = async () => { try { await navigator.clipboard.writeText(input.value); status.textContent = '✔ Link copiado.'; } catch { input.select(); status.textContent = 'Selecione e copie (Ctrl+C).'; } };
  const regen = async () => { key = (await app.socket.request('push.key', { regenerate: true })).key; input.value = link(); status.textContent = '🔄 Novo link gerado — o antigo deixou de funcionar.'; };
  const test = async () => { try { const r = await fetch(link()).then(r => r.json()); status.textContent = r.ok ? `✔ Conectado à mesa "${r.room}".` : '✖ ' + (r.error || 'falhou'); } catch (e) { status.textContent = '✖ ' + e.message; } };
  const local = /localhost|127\.0\.0\.1/.test(location.host);
  await modal({
    title: '🔌 Enviar do Blender / Unity direto para a mesa',
    width: 560,
    content: h('div.form',
      h('p', 'Cole este link no add-on do Blender (painel VTT → "Enviar para o VTT") ou no Unity (menu VTT → Configurar envio). Depois é só clicar em "Enviar" lá: a cena aparece aqui para você importar.'),
      input,
      h('div.panel-toolbar', h('button.primary', { onclick: copy }, '📋 Copiar link'), h('button', { onclick: test }, '🔎 Testar'), h('button', { onclick: regen }, '🔄 Gerar outro link')),
      status,
      local ? h('p.hint', '💡 O link usa "localhost": funciona se o Blender/Unity estiver no mesmo computador do servidor. De outro computador, abra a mesa pelo link compartilhado (npm run share) e gere o link de lá.') : null,
      h('details', h('summary', 'Como instalar'),
        h('p', h('b', 'Blender: '), 'Edit → Preferences → Add-ons → Install… → tools/blender/vtt_exporter.py. No painel lateral (N) aba "VTT": cole o link em "Link de envio", escolha "Nova cena", "Na cena atual" ou "Como objeto" e clique "Enviar para o VTT".'),
        h('p', h('b', 'Unity: '), 'copie tools/unity para Assets/VTT (com UnityGLTF ou glTFast instalado). Menu VTT → Configurar envio… (cole o link) → VTT → Enviar cena para o VTT (ou "Enviar selecionados como objeto").')),
      h('p.hint', 'Guarde o link como uma senha: quem tiver o link consegue mandar arquivos para a mesa (mas não altera nada sem você aceitar).'),
    ),
    buttons: [{ label: 'Fechar', value: true, primary: true }],
  });
}

/** Chegou um arquivo do Blender/Unity → pergunta como importar. */
export async function onPushed(app, m) {
  const a = m.asset;
  if (!a) return;
  app.audio?.playOneShot('notify');
  const isModel = a.type === 'model';
  const choice = await modal({
    title: `📥 ${m.from || 'Editor'} enviou "${a.name}"`,
    content: h('p', isModel ? 'Como você quer trazer para a mesa?' : 'O arquivo foi salvo na biblioteca.'),
    buttons: isModel ? [
      { label: 'Ignorar (fica na biblioteca)', value: null },
      { label: '📦 Como objeto aqui', value: 'object' },
      { label: '🗺️ Na cena atual', value: 'map' },
      { label: '🎬 Nova cena', value: 'scene', primary: m.mode === 'scene' },
    ] : [{ label: 'OK', value: null, primary: true }],
  });
  if (!choice) return;
  try {
    const pos = app.cameras.target.toArray();
    if (choice === 'object') await app.spawnModel(a, pos, false);
    else if (choice === 'map') await app.spawnModel(a, pos, true);
    else await app.importSceneDialog([a]);
  } catch (e) { toast(e.message, 'error'); }
}
