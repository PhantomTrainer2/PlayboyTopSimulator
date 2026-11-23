// V7 (pacote W1b, itens 34/36/37) — animação da gente do comércio e da comida. Escolhe, pelo papel do NPC
// (e.npc.role), a animação do boneco/PNG: clientes sentados comem, bebem, leem o cardápio ou conversam; garçom
// serve a bandeja, barista trabalha no balcão, cozinheiro na chapa, açougueiro corta, caixa no caixa, maître recebe.
// Só age quando o NPC está parado e sem outra atividade social (o hook de social/terror/banheiro vem antes na cadeia).
// O sorteio é fixo por token (um hábito por cliente, sem trocar a cada instante). Nada vai para o servidor.
// Hooks: app.social.animFor (em pé, parado) e app.social.seatAnim (sentado; dollMedia/puppetMedia chamam sempre).
import { logLimited } from '../core/util.js';

const CUSTOMER = ['svc_eat', 'svc_eat', 'svc_sip', 'svc_read', 'svc_chat'];
const STAFF = {
  waiter: ['svc_serve', 'svc_serve', 'svc_wipe'],
  maitre: ['svc_host'],
  barista: ['svc_barista'],
  cook: ['svc_grill'],
  butcher: ['svc_chop'],
  cashier: ['svc_cashier'],
  librarian: ['svc_cashier'], // V8 (D2): bibliotecária atrás do catálogo (mudança mínima e aditiva, fora do escopo D2)
  vendor: ['svc_cashier', 'svc_serve'], // V7 (W2c, 16): feirante atrás da barraca (balcão e entrega)
  pharmacist: ['svc_cashier'],
  restocker: ['svc_restock'], // V7 (W1e, 3): repositor com caixas (ciclo de pegar e prateleira)
  cleaner: ['svc_sweep'], // V8 (Shopping 7) / V8 W2 G6: faxineiro varrendo com a vassoura (antes: passando pano)
  mechanic: ['svc_repair', 'svc_repair', 'svc_inspect'], // V7 (X3, 42): mecânico apertando peças e olhando o motor
};

/** Hash estável do id do token (sorteio do hábito). */
function hashId(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/** Nome da animação de serviço deste token (ou '' se o papel não tem uma). Calculado uma vez por visão. */
function serviceName(v, e) {
  if (v._svcName !== undefined) return v._svcName;
  const role = e?.npc?.role;
  let name = '';
  if (role === 'customer') {
    if (e.pose === 'sit') name = CUSTOMER[hashId(String(e.id || '')) % CUSTOMER.length];
    else if (e.queue) name = 'svc_basket'; // V7 (W1e, 3): fila do caixa do supermercado (cesta no braço); só a fila, não o resto dos clientes
  } else if (STAFF[role]) {
    const list = STAFF[role];
    name = list[hashId(String(e.id || '')) % list.length];
  }
  v._svcName = name;
  return name;
}

export function install(app) {
  // app.social é criado pelo mod social (ordem de carga não é garantida): encadeia depois, como o horrorScenes
  setTimeout(() => {
    const soc = app.social;
    if (!soc) return;
    const prevFor = soc.animFor;
    soc.animFor = (v, e) => {
      try {
        const ent = e || v?.e;
        if (ent && v && !ent.social && ent.npc?.role) {
          const n = serviceName(v, ent);
          if (n) return v._svcOut?.anim === n ? v._svcOut : (v._svcOut = { anim: n, t: null });
        }
      } catch (err) { logLimited('warn', 'svc anim', err); }
      return prevFor ? prevFor(v, e) : null;
    };
    const prevSeat = soc.seatAnim;
    soc.seatAnim = (v, e, base) => {
      try {
        const ent = e || v?.e;
        if (ent && v && !ent.social && ent.npc?.role === 'customer' && ent.pose === 'sit') {
          const n = serviceName(v, ent);
          if (n) return n;
        }
      } catch (err) { logLimited('warn', 'svc seat', err); }
      return prevSeat ? prevSeat(v, e, base) : base;
    };
  }, 0);
}
