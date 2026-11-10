// spawnhitch com a aparência antiga do boneco (antes do E2) — A/B na mesma rodada
import { routeOld } from './v7e2_lib.mjs';
import sh from './spawnhitch.mjs';
export default async (args) => { await routeOld(args.page); return sh(args); };
