// V7 X2-fix: A/B do teto (headTop) do v5d_vehicles. VAR=semmotor serve cars.js sem o motor (≈ antes do X2); VAR=cur o atual.
import { routeSwap } from './v6d_lib.mjs';
import v5d from './v5d_vehicles.mjs';
const SW = {
  semmotor: { 'vehicles/cars.js': [['const eng = engineOf(\'veh:\' + S.kind, {});', 'const eng = null;']] },
};
export default async (ctx) => {
  await routeSwap(ctx.page, SW[process.env.VAR || 'cur'] || {}, []);
  return v5d(ctx);
};
