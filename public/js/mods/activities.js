// V7 (pacote V2, bloco 3) — atividades de NPC do Japão feudal: monge e fiel rezam (act_pray), samurai treina
// no dojo (act_sword), lavradores e aldeões varrem o pátio (act_sweep). Escolhe pelo papel (e.npc.role), só quando o
// NPC está parado e sem outra atividade social (mesma cadeia de app.social.animFor que serviceAnims.js). Sorteio fixo
// por token. Nada vai para o servidor.
import { logLimited } from '../core/util.js';

// V7 (V3, bloco 1): pescador em pé na margem (angler), lavadeira no tanque (washer), ferreiro na forja (smith),
// criança brincando (child) e feirante atrás da barraca (vendor: svc_cashier, do serviceAnims)
const ACT = { monk: 'act_pray', faithful: 'act_pray', miko: 'act_pray', samurai: 'act_sword', farmer: 'act_sweep', resident: 'act_sweep',
  angler: 'act_fish', washer: 'act_wash', smith: 'act_hammer', child: 'act_play', vendor: 'svc_cashier' };

function hashId(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

/** Atividade deste token (ou ''). Aluno fica de fora: 'student' também existe nas escolas de Tóquio. */
function activityName(v, e) {
  if (v._actName !== undefined) return v._actName;
  const role = e?.npc?.role;
  let name = ACT[role] || '';
  if (role === 'resident' && hashId(String(e.id || '')) % 3 !== 0) name = ''; // só um terço dos moradores varre
  v._actName = name;
  return name;
}

export function install(app) {
  setTimeout(() => {
    const soc = app.social;
    if (!soc) return;
    const prevFor = soc.animFor;
    soc.animFor = (v, e) => {
      try {
        const ent = e || v?.e;
        if (ent && v && !ent.social && ent.npc?.role) {
          const n = activityName(v, ent);
          if (n) return v._actOut?.anim === n ? v._actOut : (v._actOut = { anim: n, t: null });
        }
      } catch (err) { logLimited('warn', 'atividade', err); }
      return prevFor ? prevFor(v, e) : null;
    };
  }, 0);
}
