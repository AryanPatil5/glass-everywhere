// Renders site/og.png (1200x630) from tools/og.html. Run after npm run site.
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { serve } from "../test/tools/serve.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const server = await serve(root);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light", deviceScaleFactor: 2 });
await page.goto(server.url + "/tools/og.html");
await page.waitForSelector("#orb[data-glass-tier=refract]");
await page.waitForTimeout(300);
await page.screenshot({ path: root + "site/og.png", scale: "css" });
await browser.close();
server.close();
console.log("Wrote site/og.png");
