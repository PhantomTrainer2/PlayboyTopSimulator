// V7 item 0 — convite mostra o link de internet do túnel (data/tunnel-url.txt gravado pelo tools/share.js / lançador).
import { joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await page.click('button[title="Convidar amigos"]');
  await page.waitForTimeout(1200);
  const vals = await page.$$eval('.invite input', els => els.map(e => e.value));
  await page.screenshot({ path: `${outDir}/invite.png` });
  return { vals, pass: vals.some(v => /^https:\/\/teste-qa\.trycloudflare\.com\/\?room=/.test(v)) };
};
