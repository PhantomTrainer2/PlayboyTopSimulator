// V7 (pacote W2g, item 25) — escola americana (estilo moderno). Formação completa, em 1 ou 2 andares:
//  - saguão de entrada (vitrine de troféus, mural, bebedouro) ligado ao corredor central largo (4,5 m) com armários
//    SÓ nas paredes compridas (portas e vãos livres: o planejador de portas e as folgas do Furnisher cuidam disso);
//  - térreo: secretaria, diretoria, orientação, enfermaria, sala dos professores, laboratório de ciências, sala de
//    música, salas de aula, cantina (refeitório + cozinha), vestiários, ginásio com quadra marcada, auditório com palco
//    e biblioteca; banheiros; escada (núcleo de escada à esquerda, nos dois andares);
//  - andar de cima: salas de aula, laboratório de informática, sala de artes, sala de estudo e banheiros;
//  - área externa (plan.decorate): calçada com ponto de ônibus e bicicletário, ônibus escolar amarelo na rua,
//    estacionamento, campo com arquibancada e traves, quadra de basquete ao ar livre e a bandeira ao lado da entrada.
// Usa os tipos existentes 'classroom', 'teachers', 'restroom' e 'library-hall' (establishments.js) e só registra os seus
// próprios tipos aqui. O estilo medieval continua com genSchool antiga (establishments.js).
import { registerRoomType, registerFootprints, defaultLights, stairCore, bySize, snapTo, r3, pickCar, FLOOR_H } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { serviceRecipe } from '../characters/serviceOutfits.js';
import { uid } from '../core/util.js';
import { uniqueName } from './npcNames.js'; // W5: nomes únicos por mapa
import './schoolAssets.js'; // W4 (estabelecimentos): cortina do palco

// todo cômodo da escola sai com pelo menos um objeto (o validador acusa cômodo vazio): sem parede livre, um vaso no centro
// V7 (W2g): a faixa da porta (0,3 m de folga de cada lado e 1,2 m para dentro) fica reservada antes da mobília. Sem
// isso, o reparo de passagem (ensurePassable) tirava TODA a mobília de salas estreitas (sala dos professores, 2,6 m),
// e o vaso de fallback não entrava (ele só roda se o cômodo ainda estiver vazio).
function reserveDoors(ctx) {
  const { F, room } = ctx, i = F.inner;
  for (const op of room.openings || []) {
    if (!op.door) continue;
    const a = op.t0 - 0.3, b = op.t1 + 0.3, D = 1.2;
    let box;
    if (op.side === 'back') box = { x0: a, x1: b, z0: i.z0, z1: i.z0 + D };
    else if (op.side === 'front') box = { x0: a, x1: b, z0: i.z1 - D, z1: i.z1 };
    else if (op.side === 'left') box = { x0: i.x0, x1: i.x0 + D, z0: a, z1: b };
    else box = { x0: i.x1 - D, x1: i.x1, z0: a, z1: b };
    F.reserve(box);
  }
}
const T = (type, def) => registerRoomType(type, { ...def, furnish(ctx) {
  reserveDoors(ctx);
  def.furnish?.(ctx);
  // o reparo de passagem roda aqui (e de novo depois, no gerador): numa sala estreita ele tira mesa e estantes do
  // meio e deixa o cômodo vazio; por isso a checagem do vaso vem depois dele
  const F = ctx.F;
  F.ensurePassable(ctx.room.openings.map(op => F.doorPoint(op, op.depth ? Math.min(0.5, op.depth - 0.4) : 0.5)));
  if (!F.items.length && !F.wallItem('potted-plant') && !F.centerItem('potted-plant')) {
    // sala apertada (folgas das portas ocupam as paredes): vaso decorativo sem colisão no canto
    const i = F.inner;
    ctx.B.item('potted-plant', i.x0 + 0.4, ctx.room.y, i.z1 - 0.4, 0, { level: ctx.room.level, collider: 'none' });
  }
} });
const r2 = v => Math.round(v * 100) / 100;

// ocupação dos objetos novos (largura, profundidade, altura/parede alta, rótulo, bloqueio)
registerFootprints({
  'sch-trophy-case': [2.4, 0.5, 1, 'Vitrine de troféus'], 'sch-mural': [3.0, 0.15, 1, 'Mural', 'none'],
  'sch-lab-bench': [2.4, 0.9, 0, 'Bancada de laboratório'], 'sch-skeleton': [0.6, 0.5, 1, 'Esqueleto'],
  'sch-pc': [1.2, 1.2, 0, 'Estação de informática'], 'sch-easel': [0.9, 0.7, 0, 'Cavalete'],
  'sch-piano': [1.5, 0.7, 1, 'Piano'], 'sch-drum-kit': [1.8, 1.6, 0, 'Bateria'],
  'sch-bleachers': [6, 2.8, 1, 'Arquibancada'], 'sch-hoop': [1.2, 1.2, 0, 'Tabela de basquete'],
  'sch-lunch-counter': [4.0, 1.0, 1, 'Balcão de bandejas'], 'sch-lunch-table': [3.2, 1.9, 0, 'Mesa do refeitório'],
  'sch-stage': [8.0, 3.0, 0, 'Palco'], 'sch-scoreboard': [2.2, 0.2, 0, 'Placar', 'none'],
  'sch-water-fountain': [0.5, 0.45, 0, 'Bebedouro'], 'sch-bike-rack': [2.4, 0.6, 0, 'Bicicletário', 'none'],
  'sch-school-bus': [2.5, 9.6, 1, 'Ônibus escolar'],
  'sch-clock-tower': [3.3, 3.3, 7, 'Torre do relógio', 'none'], 'sch-gate-sign': [5.4, 0.7, 3, 'Portão com placa da escola', 'none'],
});

// ------------------------------------------------------------------ utilidades
// (sem NPCs nesta etapa: alunos e professores entram depois, no pacote de pessoas)
const wallMany = (F, ids, n = 99) => { let k = 0; for (const id of ids) { if (k >= n) break; if (F.wallItem(id)) k++; } return k; };
/** Coloca `n` vezes o item encostado nas paredes indicadas (para ao faltar parede). */
const wallRepeat = (F, id, sides, n) => { let k = 0; for (let j = 0; j < n; j++) { if (!F.wallItem(id, { sides })) break; k++; } return k; };
/** Lousa (ou quadro branco) numa parede livre; devolve o ponto e o lado, ou null. */
const boardOn = (F, id, text, sides = ['back', 'left', 'right']) => {
  const s = F.wallSpot(3.0, 0.1, false, sides);
  if (s) F.deco(id, s.x, s.z, s.rot, { params: text ? { text } : {} });
  return s;
};

// pessoa da escola (aluno, professor, secretária, enfermeira, treinador): mesmo formato do npc() de establishments.js,
// com coordenadas e direção locais do cômodo. V7 (W2g, 25): uniforme do papel (look 'school_<papel>' em serviceOutfits.js,
// só peças do catálogo). o.sit = { id, kind, h } senta na carteira/mesa (pose 'sit'); o.anim = clip de atividade
// (clinic.anim: clinicPeople.js toca em pé ou sentado; NPCs da escola não andam).
const SCHOOL_NAMES = ['Ana', 'Bruno', 'Carla', 'Denis', 'Helena', 'Igor', 'Júlia', 'Marcelo', 'Renata', 'Tiago', 'Vanessa', 'Caio', 'Lívia', 'Otávio'];
function schoolNpc(ctx, x, z, rot, name, role, o = {}) {
  const { B, L, by, R } = ctx;
  name = uniqueName(B, name); // W5: sem "Aluno Júlia" repetido no mesmo mapa (não consome R: o layout não muda)
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  const seed = Math.floor(R.next() * 1e9);
  const look = o.look || ('school_' + role);
  const media = { type: 'doll', recipe: serviceRecipe(look, seed, name, { force: true }) };
  return B.push(createEntity('token', {
    name, position: [r3(X), r3(by + B.baseY + (L === 0 ? 0.02 : 0)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L, groupId: B.groupId,
    npc: { role, seed }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, media,
    ...(o.sit ? { pose: 'sit', furniture: o.sit } : {}),
    ...(o.anim ? { clinic: { anim: o.anim } } : {}),
  }));
}

/** V8 (W2 D1): pessoa de pé virada para (tx,tz), com clip fixo (atividade). */
function schoolFacing(ctx, x, z, tx, tz, name, role, anim) {
  return schoolNpc(ctx, x, z, Math.atan2(tx - x, tz - z), name, role, { anim });
}

// W4 (estabelecimentos): luzes de teto ao longo do lado maior do cômodo, uma a cada ~10 m (alcance 8 m). O defaultLights põe só 2 luzes
// em qualquer cômodo > 60 m²: no corredor central de 52 m sobravam as pontas (e o meio) no escuro (print school_obl_c). Mesmo visual do
// defaultLights (luz do teto + luminária), só mais luzes; o orçamento de luzes da cena limita as que renderizam por vez.
function hallLightsLong(ctx, spacing = 11) {
  const { B, modern, detail, L, by, circuit } = ctx;
  if (!modern) return defaultLights(ctx);
  const r = ctx.rect, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, long = (r.x1 - r.x0) >= (r.z1 - r.z0);
  const len = long ? r.x1 - r.x0 : r.z1 - r.z0, n = Math.min(10, Math.max(2, Math.ceil(len / spacing)));
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const x = long ? r.x0 + (r.x1 - r.x0) * f : cx, z = long ? cz : r.z0 + (r.z1 - r.z0) * f;
    B.light(x, by + 2.65, z, { kelvin: 4000, intensity: 3.2, distance: 8, level: L, name: 'Luz do teto', circuit });
    if (detail !== 'none') B.item('ceiling-lamp', x, by + 0.05, z, 0, { level: L, collider: 'none', circuit });
  }
  return ctx.room;
}

// ------------------------------------------------------------------ tipos de cômodo da escola
T('school-lobby', { label: 'Saguão da escola', hub: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  // vitrine de troféus e mural nas paredes laterais e na frente; bebedouro e vasos. Nada no centro do saguão.
  F.wallItem('sch-mural', { sides: ['left', 'right', 'front'] }); // o mural vem primeiro: é o item mais largo
  F.wallItem('sch-trophy-case', { sides: ['left', 'right'] });
  wallMany(F, ['sch-water-fountain', 'potted-plant', 'waiting-chairs'], 3);
} });
// corredor central: armários só nas paredes compridas (costas na parede), bebedouros e lixeira. Sem enchimento central.
T('school-corridor', { label: 'Corredor central', hub: true, noFill: true, floor: { modern: 'tiles' }, lights: hallLightsLong, furnish(ctx) {
  const { F } = ctx;
  wallRepeat(F, 'locker', ['back', 'front'], 16);
  wallMany(F, ['sch-water-fountain', 'trash-can'], 2);
  // V8 (W2 D1): dois alunos abrindo o armário no térreo (de frente para a porta do armário, 0,85 m da parede)
  if (ctx.L === 0) {
    const lk = F.items.filter(r => r.id === 'locker' && r.ents && r.ents[0]);
    for (const k of [1, lk.length - 2]) {
      const l = lk[k];
      if (!l || lk.length < 3) continue;
      const px = l.x + Math.sin(l.rot) * 0.85, pz = l.z + Math.cos(l.rot) * 0.85;
      schoolFacing(ctx, px, pz, l.x, l.z, 'Aluno ' + ctx.R.pick(SCHOOL_NAMES), 'student', 'sch_locker');
    }
  }
  // V7 (W2g, 25): dois alunos em pé conversando (térreo; sem caminhar)
  if (ctx.L === 0) { const i = F.inner, cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2; schoolNpc(ctx, cx - 1.1, cz + 0.2, Math.PI / 2, 'Aluno ' + ctx.R.pick(SCHOOL_NAMES), 'student', { anim: 'svc_chat' }); schoolNpc(ctx, cx + 0.9, cz - 0.2, -Math.PI / 2, 'Aluna ' + ctx.R.pick(SCHOOL_NAMES), 'student', { anim: 'svc_chat' }); }
} });
T('school-office', { label: 'Secretaria', leaf: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('reception-desk', { sides: ['back'] });
  schoolNpc(ctx, (F.inner.x0 + F.inner.x1) / 2, F.inner.z0 + 1.5, Math.PI, 'Secretária Lúcia', 'secretary', { anim: 'svc_host' });
  wallMany(F, ['filing-cabinet', 'filing-cabinet', 'bookshelf-modern'], 3);
  wallMany(F, ['waiting-chairs', 'potted-plant'], 2);
} });
// sala de aula da escola: lousa na parede livre, mesa do professor à frente, carteiras em fileiras voltadas para a lousa
// W4: lousa numa parede livre (mesma busca da sala de aula); devolve a rotação para as carteiras (0 sem parede livre)
function classBoard(ctx, text) {
  const { F } = ctx;
  const s = F.wallSpot(2.0, 0.1, false, ['back', 'front', 'left', 'right']);
  if (!s) return 0;
  F.deco('chalkboard', s.x, s.z, s.rot, { params: { text } });
  return s.rot;
}
T('school-classroom', { label: 'Sala de aula', leaf: true, floor: { modern: 'parquet' }, lights: defaultLights, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const s = F.wallSpot(3.0, 0.1, false, ['back', 'front', 'left', 'right']) || F.wallSpot(2.0, 0.1, false, ['back', 'front', 'left', 'right']);
  if (!s) return;
  F.deco('chalkboard', s.x, s.z, s.rot, { params: { text: R.pick(['Aula de hoje', 'História', 'Matemática', 'Geografia']) } });
  const fx = Math.round(Math.sin(s.rot)), fz = Math.round(Math.cos(s.rot));
  F.place('teacher-desk', s.x + fx * 1.15, s.z + fz * 1.15, s.rot + Math.PI, { pad: 0.2 });
  schoolNpc(ctx, s.x + fx * 1.9, s.z + fz * 1.9, Math.atan2(fx, fz), 'Prof. ' + R.pick(SCHOOL_NAMES), 'teacher', { look: R.chance(0.5) ? 'school_teacher' : 'school_teacher_b', anim: 'sch_point' });
  // W4: faixa de 2,4 m livre na frente da lousa (mesa e professor ficam ali); antes a 1ª fileira ia a 1 m da lousa, de lado para ela
  const g = { x0: i.x0 + 0.5, x1: i.x1 - 0.5, z0: i.z0 + 0.5, z1: i.z1 - 0.5 }, FREE = 2.4;
  if (fx > 0) g.x0 = Math.max(g.x0, s.x + FREE); else if (fx < 0) g.x1 = Math.min(g.x1, s.x - FREE);
  if (fz > 0) g.z0 = Math.max(g.z0, s.z + FREE); else if (fz < 0) g.z1 = Math.min(g.z1, s.z - FREE);
  const desks = F.grid('school-desk', { ...g, rot: s.rot, gapX: 0.6, gapZ: 0.5, max: 20 });
  // V7 (W2g, 25): alunos sentados de frente para a lousa (até 4 por sala, espaçados; carteira a >= 3 m da lousa)
  const seats = desks.filter(d => (d.x - s.x) * fx + (d.z - s.z) * fz >= 3);
  for (const d of seats.filter((_, k) => k % 3 === 1).slice(0, 4)) schoolNpc(ctx, d.x + fx * 0.42, d.z + fz * 0.42, Math.atan2(-fx, -fz), 'Aluno ' + R.pick(SCHOOL_NAMES), 'student', { sit: { id: (d.ents[0].id ||= uid('seat')), slot: 0, kind: 'chair', h: 0.48 }, anim: 'clin_write' });
  wallMany(F, ['bookshelf-modern', 'globe'], 2);
} });
// sala dos professores: mesa de reunião com cadeiras (ou, sem espaço, armários nas paredes)
T('school-teachers', { label: 'Sala dos professores', leaf: true, floor: { modern: 'carpet' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  if (!F.tableSet('dining-table', 'chair-modern', 4, null, { food: ['food-coffee'] })) F.wallItem('filing-cabinet');
  wallMany(F, ['bookshelf-modern', 'fridge', 'filing-cabinet'], 2);
} });
const principalRoom = (label, extra) => ({ label, leaf: true, floor: { modern: 'parquet' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  // mesa na parede do fundo; sem parede livre, mesa no centro (o cômodo nunca fica vazio)
  if (!F.wallItem('desk-office', { sides: ['back'] })) F.centerItem('desk-office');
  F.centerItem('coffee-table');
  wallMany(F, extra, 4);
} });
T('school-principal', principalRoom('Diretoria', ['armchair', 'armchair', 'bookshelf-modern', 'filing-cabinet', 'potted-plant']));
T('school-counsel', principalRoom('Orientação educacional', ['armchair', 'bookshelf-modern', 'potted-plant', 'filing-cabinet']));
T('school-nurse', { label: 'Enfermaria', leaf: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('hospital-bed', { sides: ['back', 'left', 'right'] });
  schoolNpc(ctx, F.inner.x0 + 1.6, F.inner.z0 + 2.2, Math.PI / 2, 'Enfermeira Sônia', 'nurse', { anim: 'clin_wait' });
  wallMany(F, ['medical-cabinet', 'medical-cabinet', 'sink-bathroom', 'heart-monitor'], 3);
} });
T('school-lab', { label: 'Laboratório de ciências', leaf: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  boardOn(F, 'chalkboard', R.pick(['Ciências', 'Célula e tecido', 'Experimento de hoje']));
  // bancadas em fileiras, microscópio em algumas (em cima do tampo, y = 0,95 m)
  const bench = F.grid('sch-lab-bench', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 2.6, z1: i.z1 - 0.8, rot: 0, gapX: 1.0, gapZ: 1.6, max: 14 });
  if (!bench.length) F.centerItem('sch-lab-bench'); // sala estreita: ao menos uma bancada
  // V8 (W2 D1): experimento: dois alunos de pé, de frente para a bancada, com o clip sch_lab
  for (const b of bench.slice(0, 2)) { const px = b.x + Math.sin(b.rot) * 0.75, pz = b.z + Math.cos(b.rot) * 0.75; schoolFacing(ctx, px, pz, b.x, b.z, 'Aluna ' + R.pick(SCHOOL_NAMES), 'student', 'sch_lab'); }
  for (const b of bench) if (R.chance(0.6)) F.deco('sch-microscope', b.x + 0.5, b.z, b.rot, { y: 0.95 });
  wallMany(F, ['commercial-sink', 'globe'], 2);
  F.wallItem('sch-skeleton', { sides: ['left', 'right'] });
} });
T('school-computer', { label: 'Laboratório de informática', leaf: true, floor: { modern: 'carpet' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  const i = F.inner;
  boardOn(F, 'whiteboard', '', ['back']);
  F.grid('sch-pc', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 2.4, z1: i.z1 - 0.6, rot: 0, gapX: 0.6, gapZ: 0.5, max: 24 });
  wallMany(F, ['server-rack', 'potted-plant'], 2);
} });
T('school-art', { label: 'Sala de artes', leaf: true, floor: { modern: 'concrete' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  const i = F.inner, mid = (i.z0 + i.z1) / 2;
  // W4: quadro branco próprio; carteiras viradas para ele (antes rot 0 fixo, de costas ou de lado para a lousa da sala vizinha)
  const rot = classBoard(ctx, 'Artes');
  wallMany(F, ['commercial-sink', 'bookshelf-modern', 'potted-plant'], 3);
  F.grid('sch-easel', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 2.2, z1: mid, rot, gapX: 0.8, gapZ: 0.8, max: 8 });
  F.grid('school-desk', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: mid + 0.4, z1: i.z1 - 0.6, rot, gapX: 0.9, gapZ: 0.8, max: 10 });
} });
T('school-music', { label: 'Sala de música', leaf: true, floor: { modern: 'parquet' }, lights: defaultLights, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const rot = classBoard(ctx, 'Música'); // W4: quadro (pauta) próprio; carteiras viradas para ele
  F.wallItem('sch-piano', { sides: ['back', 'left', 'right'] });
  F.wallItem('sch-drum-kit', { sides: ['left', 'right', 'back'] });
  F.grid('school-desk', { x0: i.x0 + 0.6, x1: i.x1 - 0.6, z0: i.z0 + 2.6, z1: i.z1 - 0.6, rot, gapX: 0.6, gapZ: 0.6, max: 12 });
  wallMany(F, R.chance(0.5) ? ['bookshelf-modern', 'potted-plant'] : ['bookshelf-modern', 'globe'], 2);
} });
T('school-study', { label: 'Sala de estudo', leaf: true, floor: { modern: 'carpet' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  const i = F.inner;
  F.grid('reading-table', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 0.8, z1: i.z1 - 0.8, rot: 0, gapX: 1.6, gapZ: 1.5, max: 6 });
  wallRepeat(F, 'library-shelf', ['left', 'right'], 3);
} });
T('school-kitchen', { label: 'Cozinha da cantina', leaf: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('commercial-stove', { sides: ['left', 'right'] });
  F.wallItem('fridge', { sides: ['left', 'right', 'back'] });
  F.wallItem('commercial-sink', { sides: ['left', 'right'] });
  F.wallItem('prep-table', { sides: ['left', 'right', 'back'] });
} });
T('school-cafeteria', { label: 'Refeitório', hub: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2;
  // balcão de bandejas na parede do fundo (lado da cozinha) e mesas longas no resto do salão
  // W4 (estabelecimentos): balcão 1,75 m da parede (antes 0,65 m: colado, sem lugar para a merendeira), comida nas 3 bandejas
  // (ensopado, pão, sopa, copo d'água, bolo e fruta) e a merendeira atrás do balcão (de avental e touca, servindo)
  const cz0 = i.z0 + 1.75;
  F.place('sch-lunch-counter', cx, cz0, 0, {});
  const TY = 0.99; // topo das bandejas do balcão
  for (const [dx, id, ox] of [[-1.2, 'food-stew', -0.2], [-1.2, 'food-bread', 0.25], [0, 'food-soup', -0.22], [0, 'food-water', 0.25], [1.2, 'food-cake', -0.2], [1.2, 'food-fruit', 0.25]]) F.deco(id, cx + dx + ox, cz0, 0, { y: TY });
  schoolNpc(ctx, cx - 0.6, i.z0 + 0.75, 0, 'Merendeira ' + R.pick(['Cida', 'Rosa', 'Dona Neide', 'Lourdes']), 'cook', { look: 'cook', anim: 'svc_serve' });
  const tables = F.grid('sch-lunch-table', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 3.6, z1: i.z1 - 0.6, rot: 0, gapX: 1.0, gapZ: 0.8, max: 16 });
  // V7 (W2g, 25): quatro alunos comendo na primeira mesa (dois de cada lado, sentados)
  const t0 = tables[0];
  if (t0) { const sid = (t0.ents[0].id ||= uid('seat')); for (const [dx, dz, rot, slot] of [[-0.8, -0.75, 0, 0], [0.8, -0.75, 0, 1], [-0.8, 0.75, Math.PI, 2], [0.8, 0.75, Math.PI, 3]]) { const sit = { id: sid, slot, kind: 'chair', h: 0.48 }; schoolNpc(ctx, t0.x + dx, t0.z + dz, rot, 'Aluno ' + R.pick(SCHOOL_NAMES), 'student', { sit, anim: 'svc_eat' }); } }
  // W4 (estabelecimentos): fora da parede do balcão (a merendeira fica entre o balcão e essa parede)
  for (const id of ['vending-machine', 'trash-can', 'potted-plant']) F.wallItem(id, { sides: ['left', 'right', 'front'] });
} });
T('school-locker-room', { label: 'Vestiário', leaf: true, floor: { modern: 'tiles' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  wallRepeat(F, 'locker', ['left', 'right', 'back'], 10);
  wallMany(F, ['shower', 'shower', 'bench-park', 'sink-bathroom'], 3);
} });
// ginásio: quadra marcada no piso (proporção 28:15, cabe com folga), tabelas nas duas pontas, arquibancada e placar
T('school-gym', { label: 'Ginásio', floor: { modern: 'parquet' }, lights: defaultLights, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2;
  const a = i.x1 - i.x0 - 4.0, b = i.z1 - i.z0 - 3.0;
  let qw = Math.min(a, b * 15 / 28), qd = qw * 28 / 15;
  if (qd > b) { qd = b; qw = qd * 15 / 28; }
  F.deco('sch-court', cx, cz, 0, { y: 0.012, params: { w: r2(qw), d: r2(qd) } });
  F.place('sch-hoop', cx, cz - qd / 2 + 0.85, 0, {});
  F.place('sch-hoop', cx, cz + qd / 2 - 0.85, Math.PI, {});
  schoolNpc(ctx, cx + qw / 2 + 0.9, cz, -Math.PI / 2, 'Treinador Rafa', 'coach', { anim: 'club_guard' });
  // V7 (W2g, 25): dois alunos na lateral da quadra, parados e brincando (sem caminhar)
  schoolNpc(ctx, cx - qw / 2 - 0.9, cz - 2, Math.PI / 2, 'Aluno ' + R.pick(SCHOOL_NAMES), 'student', { anim: 'act_play' });
  schoolNpc(ctx, cx - qw / 2 - 0.9, cz + 2, Math.PI / 2, 'Aluna ' + R.pick(SCHOOL_NAMES), 'student', { anim: 'sch_pe' });
  F.wallItem('sch-bleachers', { sides: ['left', 'right'] });
  F.wallItem('sch-scoreboard', { sides: ['back', 'left', 'right'] });
  wallMany(F, ['sch-water-fountain', 'trash-can'], 2);
} });
// auditório: palco no fundo (de frente para a plateia) e poltronas de cinema voltadas para o palco
T('school-auditorium', { label: 'Auditório', leaf: true, floor: { modern: 'carpet' }, lights: defaultLights, furnish(ctx) {
  const { F } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2;
  const st = F.place('sch-stage', cx, i.z0 + 1.6, 0, {});
  // W4 (estabelecimentos): cortina de verdade no palco (valência, laterais com laço e dobras de fundo); o degrau já vem no modelo do palco
  if (st) F.deco('sch-curtain', cx, i.z0 + 0.6, 0, { y: 0.6 });
  const zs = st ? i.z0 + 3.4 : i.z0 + 0.6;
  F.grid('cinema-rows', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: zs, z1: i.z1 - 0.6, rot: Math.PI, gapX: 1.2, gapZ: 0.8, max: 12, o: { params: { rows: 3, cols: 5 } } });
  wallMany(F, ['potted-plant', 'trash-can'], 2);
} });
// o ponto de entrada da escola é o saguão; a biblioteca usa o tipo 'library-hall' (estantes, mesas e balcão)
// Banheiros: 'restroom' (vaso, pia). Sala dos professores: 'teachers'. Salas de aula: 'classroom'.

// ------------------------------------------------------------------ planta
// Faixas de cômodos em cada lado do corredor (de x do canto ao saguão). Pesos = largura relativa.
const W1 = (t, w = 1) => ({ t, w });
// Cada lado do corredor tem UMA fileira de cômodos encostada no corredor (todo cômodo tem porta para ele, sem cadeia
// de salas que dependa de outra). Os fundos (ao longo da parede de trás) são cômodos de largura total.
const SPEC = {
  ground: {
    left: [W1('school-office', 1.1), W1('school-principal', 0.8), W1('school-lab', 1.6), W1('school-teachers', 1)],
    right: [W1('school-nurse', 1), W1('school-counsel', 0.9), W1('school-classroom'), W1('school-music'), W1('school-classroom')],
    rear: [W1('school-locker-room', 1), W1('school-gym', 3.4), W1('school-locker-room', 1), W1('school-cafeteria', 2.4), W1('school-kitchen', 1), W1('school-auditorium', 2.6), W1('library-hall', 2.2), W1('restroom', 0.8)],
  },
  upper: {
    left: [W1('school-classroom'), W1('school-classroom'), W1('restroom', 0.7)],
    right: [W1('school-classroom'), W1('school-computer', 1.2), W1('school-art', 1.2)],
    rear: [W1('restroom', 0.8), W1('school-classroom'), W1('school-study', 1.6), W1('school-classroom'), W1('restroom', 0.8)],
  },
};

/** Divide [xa, xb] em cômodos (pesos → larguras, arredondadas a 0,25 m) e devolve os retângulos. */
function bandRooms(xa, xb, za, zb, items) {
  const sum = items.reduce((s, it) => s + it.w, 0);
  const out = [];
  let x = xa;
  items.forEach((it, k) => {
    const xe = k === items.length - 1 ? xb : snapTo(x + (xb - xa) * it.w / sum, 0.25);
    out.push({ x0: x, x1: xe, z0: za, z1: zb, type: it.t });
    x = xe;
  });
  return out;
}

/** Um andar: saguão (frente, junto da entrada) + corredor central + uma fileira de cada lado + fundos. */
function floorPlan(spec, g) {
  const { xa, x1, z0, z1, cz0, cz1, lx0, lx1, lobbyType } = g;
  const rooms = [
    { x0: lx0, x1: lx1, z0: cz1, z1, type: lobbyType },   // [0] saguão / hall de entrada
    { x0: xa, x1, z0: cz0, z1: cz1, type: 'school-corridor' }, // [1] corredor central (4,5 m)
    ...bandRooms(xa, lx0, cz1, z1, spec.left),
    ...bandRooms(lx1, x1, cz1, z1, spec.right),
    ...bandRooms(xa, x1, z0, cz0, spec.rear),
  ];
  return { rooms, open: [[0, 1]] }; // saguão e corredor ligados por arco aberto (sem porta)
}

/** Plano da escola: { plan (para assemble), title }. size: small | medium | large. */
export function schoolPlan(o, R) {
  const W = bySize(o, [36, 55, 80]), D = bySize(o, [28, 40, 55]), NF = 2; // dois andares nos três tamanhos
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const core = stairCore(NF, D);                       // escada à esquerda (fora do corredor)
  const xa = core ? x0 + core.hallW : x0;
  const cz0 = -2.25, cz1 = 2.25;                       // corredor de 4,5 m centrado
  const lw = W >= 70 ? 12 : W >= 50 ? 9 : 7.5;         // largura do saguão
  const lx0 = -lw / 2, lx1 = lw / 2;
  const floors = [];
  for (let L = 0; L < NF; L++) {
    const spec = L > 0 ? SPEC.upper : SPEC.ground;
    floors.push(floorPlan(spec, { xa, x1, z0, z1, cz0, cz1, lx0, lx1, lobbyType: L === 0 ? 'school-lobby' : 'school-corridor' }));
  }
  const title = R.pick(['Lincoln High', 'Roosevelt Middle', 'Hillside School', 'Riverside High']);
  const plan = {
    W, D, floors, core,
    entrance: { x: r3(-x0), width: 2.4, name: 'Entrada da escola' },
    title, signColor: '#ffd23f', facade: 'school',
    decorate: (B, ctx) => outdoor(B, { W, D, o, R: ctx.R || R, title }),
    rooftop: { avoid: [{ x0: -2.3, x1: 2.3, z0: D / 2 - 4.6, z1: D / 2 - 0.4 }] }, // V8 (U-B): a torre do relógio ocupa o teto da frente
  };
  return { plan, title };
}

// ------------------------------------------------------------------ área externa (só o estilo moderno)
function outdoor(B, { W, D, o, R, title = 'ESCOLA' }) {
  const z0 = -D / 2, NFL = 2;
  // V8 (U-B, 6.2/2): tijolo terracota (tinta sobre o tijolo com normal/altura), torre do relógio no teto da frente, pátio cercado com
  // portão e placa institucional, mastro com bandeira ao vento (primitiva 'flag')
  for (const e of B.ents) if (e.kind === 'wall' && e.name === 'Parede externa') e.color = '#ffc2a0';
  B.item('sch-clock-tower', 0, NFL * FLOOR_H + 0.25, r2(D / 2 - 2.4), 0, { level: NFL, collider: 'none', name: 'Torre do relógio', extra: { roof: true, roofHidden: false } });
  const fy = r2(D / 2 + 2.3), gate = 2.6;
  for (const s of [-1, 1]) {
    const fl = W / 2 + 2 - gate; // cada lado, da quina ao vão do portão
    B.prop('fence', r2(s * (gate + fl / 2)), 0, fy, 0, { name: 'Cerca da escola', params: { length: r2(fl), height: 1.8, style: 'iron' }, surface: 'metal' });
    B.prop('fence', r2(s * (W / 2 + 2)), 0, r2(fy - 1.1), Math.PI / 2, { name: 'Cerca da escola', params: { length: 2.2, height: 1.8, style: 'iron' }, surface: 'metal' });
  }
  B.item('sch-gate-sign', 0, 0, fy, 0, { collider: 'none', name: 'Portão da escola', params: { text: String(title).toUpperCase().slice(0, 22), w: r2(gate * 2 + 0.4) } });
  // calçada da frente: ponto de ônibus, bicicletário; ônibus escolar parado na rua (fora da faixa dos carros)
  B.item('bus-stop', r2(-W / 2 + 6), 0.006, r2(D / 2 + 4.4), Math.PI, { collider: 'none' });
  B.item('sch-bike-rack', r2(W / 2 - 6), 0.006, r2(D / 2 + 4.2), 0, { collider: 'none' });
  if (o.vehicles !== false) B.item('sch-school-bus', r2(-W / 2 - 9), 0.03, r2(D / 2 + 9.2), Math.PI / 2, { collider: 'box' });
  // estacionamento ao lado (carros nos dois lados do corredor de acesso)
  if (o.vehicles !== false) for (let k = 0; k < 4; k++) {
    const v = pickCar(R);
    B.vehicle(v.kind, r2(W / 2 + 7), 0.03, r2(z0 + 5 + k * 6.4), 0, { color: v.color });
  }
  // campo atrás do prédio, arquibancada numa lateral e duas traves nas pontas
  const fw = bySize(o, [20, 24, 28]), fd = bySize(o, [34, 42, 50]);
  const fz = r2(z0 - 4 - fd / 2);
  B.item('sch-field', 0, 0.006, fz, 0, { collider: 'none', params: { w: fw, d: fd } });
  B.item('sch-bleachers', r2(fw / 2 + 3), 0.006, fz, -Math.PI / 2, { collider: 'box' });
  B.item('sch-goalpost', 0, 0.006, r2(fz - fd / 2 - 1), 0, { collider: 'none' });
  B.item('sch-goalpost', 0, 0.006, r2(fz + fd / 2 + 1), Math.PI, { collider: 'none' });
  // quadra de basquete ao ar livre, à esquerda do campo (eixo longo = Z, aros nas pontas)
  const cx = r2(-fw / 2 - 12), cd = 28;
  B.item('sch-court', cx, 0.006, fz, 0, { collider: 'none', params: { w: 15, d: cd } });
  B.item('sch-hoop', cx, 0.006, r2(fz - cd / 2 + 0.85), 0, { collider: 'box' });
  B.item('sch-hoop', cx, 0.006, r2(fz + cd / 2 - 0.85), Math.PI, { collider: 'box' });
}

// ------------------------------------------------------------------ V8 (U-B, 6.2/2): NENHUMA arma na escola
// Varredura do que o gerador entrega: objetos de arma, itens de arma/munição em qualquer inventário/loja/equipamento
// (inclui o loot automático de armários e containers, build/loot.js) e o equipamento dos NPCs da escola.
const NOT_LETTER = '[^a-zA-ZÀ-ÿ]';
const WEAPON_RX = new RegExp('weapon|ammo|\bgun|rifle|pistol|knife|sword|(^|' + NOT_LETTER + ')(armas?|faca|facas|facão|punhal|adaga|espada|machado|flecha|muni[çc][ãa]o|pistola|rev[óo]lver|rifle|espingarda)(' + NOT_LETTER + '|$)|🔫|🗡|⚔|🔪|🏹', 'i');
export const isWeaponish = it => !!it && typeof it === 'object' && (['weapon', 'ammo', 'firearm', 'melee'].includes(it.kind) || it.data?.weaponId || it.data?.caliber || WEAPON_RX.test(`${it.name || ''} ${it.icon || ''} ${it.id || ''}`));
function scrub(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 6) return 0;
  let n = 0;
  if (Array.isArray(v)) {
    for (let i = v.length - 1; i >= 0; i--) { if (isWeaponish(v[i])) { v.splice(i, 1); n++; } else n += scrub(v[i], depth + 1); }
    return n;
  }
  for (const k of Object.keys(v)) {
    if (/^(weapon|weapons|gear|equipment)$/i.test(k) && depth > 0) { delete v[k]; n++; continue; }
    n += scrub(v[k], depth + 1);
  }
  return n;
}
/** Remove armas das entidades geradas para a escola (modifica a lista). Devolve quantas coisas foram retiradas. */
export function stripSchoolWeapons(ents) {
  let n = 0;
  for (let i = ents.length - 1; i >= 0; i--) {
    const e = ents[i];
    if (e.kind === 'prop' && WEAPON_RX.test(`${e.primitive || ''} ${e.name || ''}`)) { ents.splice(i, 1); n++; continue; }
    const rc = e.media?.recipe; // V8: boneco do token (revolver/faca no coldre etc.) — escola não tem arma nem no visual
    if (rc && Array.isArray(rc.weapons) && rc.weapons.length) { n += rc.weapons.length; rc.weapons = []; }
    for (const k of ['inventory', 'interact', 'shop', 'gear', 'equipment', 'npc']) if (e[k]) { if (/^(gear|equipment)$/.test(k)) { delete e[k]; n++; } else n += scrub(e[k], 1); }
  }
  return n;
}
