---
name: glass-everywhere
description: Build, port and audit Apple-style Liquid Glass UI on any stack. Use when someone asks for liquid glass, glassmorphism, frosted or refractive glass, a translucent navbar, toolbar, card, pill or lens, or iOS 26-style glass UI on the web (HTML, CSS, React, Vue, Svelte), in SwiftUI or UIKit, React Native, Flutter, or Jetpack Compose / Compose Multiplatform. Also use to port glass between those stacks, or to review existing glass UI for legibility, contrast, accessibility settings, browser support or performance.
license: MIT
---

# glass-everywhere

Glass that works in every browser, on every stack, and that people can still read.

Paths below are relative to this file's folder. Run the scripts from wherever this skill is installed, and don't copy `audit.mjs` or `contrast.mjs` into the project. They need Node 18+ and nothing else.

## Pick a mode

| Request | Mode | Read |
|---|---|---|
| Glass on a website or web app, any framework | **Build** | `references/web.md` |
| Glass in SwiftUI, UIKit, React Native, Flutter, Compose, Electron or a web view | **Port** | `references/platforms.md` |
| Review, fix or check glass that already exists | **Audit** | `references/audit.md` |

Always finish Build and Port with Audit.

## Ground rules

1. **Glass is for the floating layer only**: navigation, toolbars, controls, sheets. Never on content such as list rows, article text or tables, and never glass on glass.
2. **Regular glass carries text. Clear glass doesn't.** Use clear for lenses and for media controls with large, bold symbols.
3. **Text passes WCAG AA over the darkest and the brightest background** it can ever sit on. Measure it, don't judge by eye.
4. **Respect the person's settings**: reduced transparency, increased contrast, forced colors and reduced motion.
5. **One tinted or prominent element per view**, for the main action.
6. **Stay inside a GPU budget**: at most 8 refracting surfaces per page. Animate `transform` and `opacity` only, never the size of glass.
7. **Prefer native glass where it exists.** Don't imitate in a web view what SwiftUI draws for free.

## Build (web)

1. Add the two files. Copy them as they are; don't rewrite, minify by hand or "improve" them:

   ```sh
   cp scripts/glass.css scripts/glass.js <project>/glass/
   # or, from the project:
   npx glass-everywhere init
   # or:
   npm i glass-everywhere
   ```

2. Mark the glass elements:

   ```html
   <link rel="stylesheet" href="glass/glass.css">
   <nav class="glass" data-glass>...</nav>
   <div class="glass" data-glass data-glass-variant="clear"></div>
   ```

3. Start it, after the elements exist:

   ```html
   <script src="glass/glass.js"></script>
   <script>GlassEverywhere.watch(GlassEverywhere.auto());</script>
   ```

4. That's all it takes to refract in every browser, Safari and Firefox included. Don't force `frost` for Safari, and don't add `data-glass-source` by default. Chromium bends the live backdrop. Safari and Firefox bend a copy of whatever is behind the glass, which `glass.js` finds on its own and swaps as the page scrolls. Name a source (`data-glass-source=".hero-art"`) only when it picks the wrong element, and use `data-glass-source="none"` to keep one element frosted. Limits are in `references/web.md`.
5. In a framework, `apply` on mount and `destroy` on unmount, client-side only. For React use `<Glass>` from `glass-everywhere/react`. Snippets are in `references/web.md`.
6. Color text with `var(--glass-fg)`. The default regular fills keep it above 4.5:1 over anything from black to white. If you change `--glass-fill` or the text color, run the contrast check.
7. Test in two engines. If only Chromium is available, force the other tiers with `data-glass-tier="frost"`, `"tint"` and `"solid"`, and emulate increased contrast.

Glass needs something behind it. On a flat background it looks like a plain box, so check that the page scrolls or paints something under the glass.

Each element gets one tier, chosen automatically and written to `data-glass-tier`:

| Tier | When | Looks like |
|---|---|---|
| `refract` | Every browser with `backdrop-filter`: Chromium, Safari and Firefox | Edges bend the page like a lens, with a rim light |
| `frost` | Over budget, off screen with nothing behind it yet, or `data-glass-source="none"` | Blur, saturation and a CSS rim light |
| `tint` | No `backdrop-filter` | Translucent fill |
| `solid` | Reduced transparency, increased contrast or forced colors | Opaque surface with a border |

A person's settings always win over a forced tier, and forcing `refract` where it can't be drawn gives the best tier that browser has. If Safari shows `frost`, something is wrong: check `data-glass-tier` and `data-glass-engine="copy"` on the element, and that something other than the bare page is behind it.

## Port (native)

Read the project's installed versions first (`package.json`, `pubspec.yaml`, `build.gradle.kts`, the deployment target). These APIs move fast, so check the linked docs before writing code.

| Stack | API | Where it isn't available |
|---|---|---|
| SwiftUI | `.glassEffect()`, `GlassEffectContainer`, `.buttonStyle(.glass)` | `#available(iOS 26, *)`, else `.ultraThinMaterial` |
| UIKit | `UIVisualEffectView` with `UIGlassEffect` | `UIBlurEffect` |
| React Native | `@callstack/liquid-glass` | `isLiquidGlassSupported`, else a translucent background. Android needs its own look |
| Flutter | `liquid_glass_renderer` (experimental) | Its own FakeGlass, or `BackdropFilter` |
| Compose / KMP | `io.github.kyant0:backdrop` | Fill drawn in `onDrawSurface`, since effects are skipped on older Android |
| Electron | The web build | `refract` works; it's Chromium |
| WKWebView | The web build | `refract`, through the copy engine |
| Android WebView | The web build | Force `frost` until `refract` is tested on real devices |

Code for each is in `references/platforms.md`.

## Audit

1. Scan the project:

   ```sh
   node scripts/audit.mjs <project>
   # or: npx glass-everywhere audit <project>
   ```

   Add `--json` for data or `--strict` to fail on warnings. Skip intentional samples with a `.glass-everywhere-ignore` file.

2. Check every text style that sits on glass, with the darkest and brightest background it can meet:

   ```sh
   node scripts/contrast.mjs --fg "#0b0b0f" --fill "rgb(255 255 255 / .55)" --bg "white,black,#0a84ff"
   # or: npx glass-everywhere contrast ...
   ```

   Use `--large` for text of 24px and up (or 18.66px bold), `--level AAA` when asked. If it fails, raise the fill to the opacity it prints.

3. Walk the checklist in `references/audit.md`. The scanner can't see placement, glass on glass, or what's really behind the text.
4. Report by severity with a concrete fix for each finding, fix what was asked for, then run both commands again and show the result.

Don't hide a finding to get a clean run. If something is intentional, say why in the report.
