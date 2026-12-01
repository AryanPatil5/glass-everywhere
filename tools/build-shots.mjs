// Captures the README screenshots into docs/. Run after npm run site.
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "../test/tools/serve.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const server = await serve(root + "_site");
const browser = await chromium.launch();
const TIERS = { refract: [""], frost: ["?tier=frost"], solid: ["", { contrast: "more" }] };
for (const [tier, [query, media = {}]] of Object.entries(TIERS))
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: "light", ...media });
    await page.goto(server.url + "/" + query);
    await page.waitForSelector(`#hero-glass[data-glass-tier=${tier}]`);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${root}docs/${tier}-${width}.png` });
    if (tier === "refract" && width === 1280) {
      await page.$eval(".bench", (e) => scrollTo({ top: e.getBoundingClientRect().top + scrollY - 84, behavior: "instant" }));
      await page.waitForSelector("#lens[data-glass-tier=refract]");
      await page.waitForTimeout(250);
      await page.screenshot({ path: root + "docs/playground-1280.png" });
    }
    await page.close();
  }
await browser.close();
server.close();
console.log("Wrote docs/*.png");
