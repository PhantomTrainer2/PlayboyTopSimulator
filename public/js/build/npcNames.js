// W5: nomes únicos de NPC por mapa (compartilhado por establishments.js, school.js e hospital.js).
// W5 (lojas): nomes únicos por mapa. Antes cada lugar sorteava o primeiro nome de uma lista de 4–12 (ex.: "Cliente Iris" 3×
// no mesmo shopping). Agora npc() guarda os nomes já usados no Builder (um por mapa) e, na repetição, troca só o primeiro nome por
// outro livre desta lista, de forma determinística (hash do nome + ordem das chamadas; não consome o sorteio R: o layout não muda).
const NAME_POOL = ['Ana', 'Bruna', 'Caio', 'Dora', 'Enzo', 'Fátima', 'Gabi', 'Hélio', 'Iris', 'Jonas', 'Kauã', 'Lara', 'Márcio', 'Nina', 'Otávio', 'Paula', 'Quézia', 'Renato', 'Sônia', 'Tiago', 'Úrsula', 'Vítor', 'Wanda', 'Xavier', 'Yara', 'Zélia', 'Alice', 'Breno', 'Cíntia', 'Diego', 'Elisa', 'Flávio', 'Giulia', 'Heitor', 'Ingrid', 'Joana', 'Klaus', 'Letícia', 'Murilo', 'Noemi', 'Olavo', 'Priscila', 'Rafael', 'Sara', 'Tadeu', 'Vera', 'Wilson', 'Yago', 'Zuleica', 'Amanda', 'Bernardo', 'Carol', 'Daniel', 'Edna', 'Fabrício', 'Glória', 'Henrique', 'Isadora', 'Júlio', 'Karina', 'Luan', 'Mônica', 'Nelson', 'Orlando', 'Patrícia', 'Rogério', 'Simone', 'Túlio', 'Valéria', 'Wagner'];
export function uniqueName(B, name) {
  const used = (B.npcNames ||= new Set());
  if (!used.has(name)) { used.add(name); return name; }
  const sp = name.lastIndexOf(' '), pre = sp > 0 ? name.slice(0, sp + 1) : '';
  let h = used.size; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  for (let k = 0; k < NAME_POOL.length; k++) { const c = pre + NAME_POOL[(h + k) % NAME_POOL.length]; if (!used.has(c)) { used.add(c); return c; } }
  for (let n = 2; ; n++) { const c = `${name} ${n}`; if (!used.has(c)) { used.add(c); return c; } }
}
