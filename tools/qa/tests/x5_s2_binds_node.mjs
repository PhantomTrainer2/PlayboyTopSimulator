// V8 S2 (1.4a/1.4b) — teste NODE (sem navegador): os padrões de teclas não têm duplicados nem teclas reservadas,
// os aliases apontam para ações que existem, o casamento de modificadores (Ctrl+Z não é o Z da habilidade) e a
// validação rígida do rebind. Uso: node tools/qa/tests/x5_s2_binds_node.mjs   (sai com código 1 se falhar)
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// Dois modos: `node x5_s2_binds_node.mjs` (imprime e sai com 0/1) ou import (default export async () => resultado; serve ao run.mjs).
// stubs mínimos do navegador (keys.js só toca em window/document/localStorage dentro do construtor); só se não houver DOM
const store = {};
if (typeof window === 'undefined') {
  globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const winL = {};
  globalThis.window = { addEventListener: (t, f) => { (winL[t] ||= []).push(f); } };
  globalThis.document = { addEventListener() { }, activeElement: null, hidden: false };
}

async function run() {
const root = path.resolve(import.meta.dirname, '..', '..', '..');
const K = await import(pathToFileURL(path.join(root, 'public/js/engine/keys.js')).href);
const out = { checks: {} };
const ck = (n, v) => { out.checks[n] = !!v; };

// 1) tabela de padrões
const problems = K.auditBinds(K.DEFAULT_BINDS);
out.problems = problems;
ck('zero_duplicados_zero_reservados', problems.length === 0);
const D = K.DEFAULT_BINDS;
ck('cameras_1234', ['orbit', 'iso', 'follow', 'free'].every((m, i) => D['camera.' + m]?.[0] === 'Digit' + (i + 1)));
ck('classes_QEZXCV', ['KeyQ', 'KeyE', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'].every((c, i) => D['class.slot' + (i + 1)]?.[0] === c));
ck('classes_7a9_sem_tecla', [7, 8, 9].every(i => D['class.slot' + i]?.length === 0));
ck('animal_R', D['animal.attack']?.[0] === 'KeyR');
ck('interagir_F', D['interact']?.[0] === 'KeyF');
ck('pulo_espaco_correr_shift', D['move.jump']?.[0] === 'Space' && D['move.run']?.[0] === 'ShiftLeft');
ck('flip_ctrl_espaco', D['move.flip']?.[0] === 'Ctrl+Space' && D['move.crouch'].join() === 'ControlLeft');
ck('undo_ctrl_z', D['undo']?.[0] === 'Ctrl+KeyZ');
ck('aliases_validos', Object.entries(K.ALIASES).every(([a, t]) => t in D && !(a in D)));
ck('digitos_5_a_0_sem_classe', !Object.entries(D).some(([id, ks]) => id.startsWith('class.') && ks.some(k => /^Digit[1-4]$/.test(k))));
// reservados: o validador reconhece os atalhos do navegador da lista do pedido
const R = ['Ctrl+KeyW', 'Ctrl+KeyT', 'Ctrl+KeyN', 'Ctrl+KeyR', 'F5', 'F11', 'F12', 'Alt+F4', 'Alt+Tab', 'Ctrl+Shift+KeyI', 'Ctrl+Shift+KeyJ', 'Ctrl+Tab', 'Ctrl+Digit1'];
out.reservadosFalha = R.filter(s => !K.isBrowserReserved(s));
ck('navegador_reservado', out.reservadosFalha.length === 0);
ck('mesa_fixa', ['Escape', 'F1', 'F2', 'Backquote', 'Delete', 'Backspace'].every(c => !!K.fixedOf(c)));
ck('uso_legitimo_nao_reservado', ['Ctrl+KeyZ', 'Ctrl+Shift+KeyZ', 'Ctrl+KeyY', 'Ctrl+KeyD', 'Ctrl+KeyC', 'Ctrl+KeyV', 'Ctrl+KeyX', 'F4', 'F7', 'F8', 'F9'].every(s => !K.isBrowserReserved(s)));

// 2) o registro de verdade (todas as ações da tabela + aliases)
const kb = new K.KeyBindings();
K.registerDefaultKeys(kb);
for (const id of Object.keys(D)) if (!kb.actions.has(id)) kb.register(id, { label: id });
for (const id of Object.keys(K.ALIASES)) if (!kb.actions.has(id)) kb.register(id, { label: id });
await Promise.resolve(); // auditoria agendada
{
  const seen = new Map(), dups = [];
  for (const a of kb.actions.values()) { if (a.alias) continue; for (const k of a.keys) { const c = K.conflictKey(k); if (seen.has(c)) dups.push([a.id, seen.get(c), k]); else seen.set(c, a.id); } }
  out.dupsRegistro = dups;
  ck('registro_sem_duplicados', dups.length === 0);
}
ck('alias_segue_alvo', kb.label('veh.enter') === kb.label('interact') && kb.label('veh.up') === kb.label('move.jump') && kb.label('veh.fire') === kb.label('animal.attack'));

// 3) casamento de modificadores
const ev = (code, o = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false, preventDefault() { }, ...o });
ck('Z_simples_casa_slot3', kb.matches(ev('KeyZ'), 'class.slot3') && !kb.matches(ev('KeyZ'), 'undo'));
ck('CtrlZ_nao_casa_slot3', !kb.matches(ev('KeyZ', { ctrlKey: true }), 'class.slot3') && kb.matches(ev('KeyZ', { ctrlKey: true }), 'undo') && !kb.matches(ev('KeyZ', { ctrlKey: true, shiftKey: true }), 'undo') && kb.matches(ev('KeyZ', { ctrlKey: true, shiftKey: true }), 'redo'));
ck('Shift_ignorado_em_tecla_simples', kb.matches(ev('KeyQ', { shiftKey: true }), 'class.slot1'));
ck('CtrlC_nao_dispara_habilidade_C', !kb.matches(ev('KeyC', { ctrlKey: true }), 'class.slot5') && kb.matches(ev('KeyC', { ctrlKey: true }), 'edit.copy'));
ck('Digit1_so_camera', kb.matches(ev('Digit1'), 'camera.orbit') && !Object.values(Object.fromEntries([...kb.actions.keys()].filter(i => i.startsWith('class.')).map(i => [i, kb.matches(ev('Digit1'), i)]))).some(Boolean));

// 4) despacho: a tecla 1 dispara só a câmera; Q a habilidade 1; Ctrl+Z desfaz sem habilidade; flip no ar
const hit = [];
for (const id of ['camera.orbit', 'class.slot1', 'class.slot3', 'undo', 'move.flip', 'move.crouch', 'interact', 'veh.enter', 'animal.attack', 'veh.fire']) kb.on(id, () => { hit.push(id); return true; });
const press = (code, o = {}) => { hit.length = 0; kb._key(ev(code, o), true); const r = [...hit]; kb._key(ev(code, o), false); return r; };
out.disparos = { Digit1: press('Digit1'), KeyQ: press('KeyQ'), KeyZ: press('KeyZ'), CtrlZ: press('KeyZ', { ctrlKey: true }), KeyF: press('KeyF'), KeyR: press('KeyR') };
ck('tecla1_so_camera', out.disparos.Digit1.join() === 'camera.orbit');
ck('Q_slot1', out.disparos.KeyQ.join() === 'class.slot1');
ck('Z_slot3_CtrlZ_undo', out.disparos.KeyZ.join() === 'class.slot3' && out.disparos.CtrlZ.join() === 'undo');
ck('F_interage_e_entra', out.disparos.KeyF.includes('interact') && out.disparos.KeyF.includes('veh.enter'));
ck('R_animal_e_laser', out.disparos.KeyR.includes('animal.attack') && out.disparos.KeyR.includes('veh.fire'));
// flip: Ctrl no ar (gancho airborne) e Ctrl+Espaço
let air = false; kb.airborne = () => air;
hit.length = 0; kb.down.clear();
kb.down.add('ControlLeft'); kb._key(ev('ControlLeft', { ctrlKey: true }), true);
out.flipChao = [...hit]; hit.length = 0;
air = true; kb._key(ev('ControlLeft', { ctrlKey: true }), true);
out.flipAr = [...hit]; hit.length = 0; air = false;
kb.down.clear(); kb.down.add('Space'); kb.down.add('ControlLeft'); kb._key(ev('ControlLeft', { ctrlKey: true }), true);
out.flipEspacoSegurado = [...hit]; hit.length = 0;
kb.down.clear(); kb._key(ev('Space', { ctrlKey: true }), true); out.flipCtrlEspaco = [...hit];
ck('ctrl_no_chao_agacha_sem_flip', out.flipChao.includes('move.crouch') && !out.flipChao.includes('move.flip'));
ck('ctrl_no_ar_flip', out.flipAr.includes('move.flip'));
ck('ctrl_com_espaco_segurado_flip', out.flipEspacoSegurado.includes('move.flip'));
ck('ctrl_espaco_flip', out.flipCtrlEspaco.includes('move.flip'));

// 5) rebind com validação rígida: nada é trocado sozinho
const tryBind = (id, key) => { const before = kb.keysOf(id).join(); const r = kb.rebind(id, [key]); return { ok: r.ok, why: r.why, msg: r.msg, unchanged: kb.keysOf(id).join() === before }; };
out.rebind = {
  dup: tryBind('class.slot1', 'KeyF'),           // F = Interagir
  dupCamera: tryBind('class.slot2', 'Digit1'),    // 1 = câmera
  navegador: tryBind('class.slot1', 'Ctrl+KeyW'),
  f5: tryBind('class.slot1', 'F5'),
  f11: tryBind('class.slot1', 'F11'),
  mesa: tryBind('class.slot1', 'Escape'),
  f1: tryBind('class.slot1', 'F1'),
  ptt: tryBind('class.slot1', 'Backquote'),
  alias: tryBind('veh.up', 'KeyP'),
  shift: tryBind('class.slot1', 'Shift+KeyK'),
  livre: tryBind('class.slot7', 'Numpad5'),
};
ck('rebind_recusa_duplicada', !out.rebind.dup.ok && out.rebind.dup.why === 'dup' && out.rebind.dup.unchanged && !out.rebind.dupCamera.ok && out.rebind.dupCamera.unchanged);
ck('rebind_recusa_navegador', ['navegador', 'f5', 'f11'].every(k => !out.rebind[k].ok && out.rebind[k].why === 'browser' && out.rebind[k].unchanged));
ck('rebind_recusa_mesa', ['mesa', 'f1', 'ptt'].every(k => !out.rebind[k].ok && out.rebind[k].why === 'fixed' && out.rebind[k].unchanged));
ck('rebind_recusa_alias_e_shift', !out.rebind.alias.ok && !out.rebind.shift.ok);
ck('rebind_aceita_livre', out.rebind.livre.ok && kb.keysOf('class.slot7')[0] === 'Numpad5');
// liberar a tecla antiga permite reusar (trocar é manual)
kb.rebind('class.slot7', []);
ck('rebind_limpa_e_reutiliza', kb.rebind('class.slot8', ['Numpad5']).ok);
// PTT escolhido em Ajustes também é reservado
kb.setReserved('KeyP', 'Falar no microfone (push-to-talk)');
ck('ptt_dinamico_reservado', kb.validate('class.slot9', 'KeyP').why === 'ptt');
// customizações salvas antigas que brigam voltam ao padrão (o bug da tecla 1 não ressuscita)
{
  for (const k of Object.keys(store)) delete store[k];
  store['vtt:keys'] = JSON.stringify({ 'class.slot1': ['Digit1'], 'class.slot9': ['KeyJ'], 'move.gait': ['KeyP'] });
  const kb2 = new K.KeyBindings();
  K.registerDefaultKeys(kb2);
  for (const id of Object.keys(D)) if (!kb2.actions.has(id)) kb2.register(id, { label: id });
  await Promise.resolve(); await Promise.resolve();
  out.migracao = { slot1: kb2.keysOf('class.slot1'), slot9: kb2.keysOf('class.slot9'), gait: kb2.keysOf('move.gait') };
  ck('migracao_descarta_conflitos', kb2.keysOf('class.slot1')[0] === 'KeyQ' && kb2.keysOf('class.slot9').length === 0);
}

out.pass = Object.values(out.checks).every(Boolean);
return out;
}

export default async () => run();
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = await run();
  console.log(JSON.stringify(out, null, 1));
  process.exit(out.pass ? 0 : 1);
}
