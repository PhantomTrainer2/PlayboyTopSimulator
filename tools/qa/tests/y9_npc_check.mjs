// V9 (1.3): confere se o patch proposto casa com os arquivos atuais e passa no node --check. node tests/y9_npc_check.mjs
import { applyPatch } from './y9_npc_lib.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const d = new URL('../out/y9_npc/fixed/', import.meta.url); mkdirSync(d, { recursive: true });
for (const [rel, s] of Object.entries(applyPatch())) { const f = new URL(rel.replace('/', '_'), d); writeFileSync(f, s); execFileSync(process.execPath, ['--check', '--input-type=module'], { input: s }); console.log('ok', rel, s.length); }
