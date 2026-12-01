# glass-everywhere

[![npm version](https://img.shields.io/npm/v/glass-everywhere)](https://www.npmjs.com/package/glass-everywhere)
[![license](https://img.shields.io/npm/l/glass-everywhere)](LICENSE)
[![CI](https://github.com/AryanPatil5/glass-everywhere/actions/workflows/ci.yml/badge.svg)](https://github.com/AryanPatil5/glass-everywhere/actions/workflows/ci.yml)
<!-- Placeholder: replace with the live skills.sh badge once the skill is listed there. -->
[![skills.sh](https://img.shields.io/badge/skills.sh-glass--everywhere-0b0b0f)](https://skills.sh)

**Apple-style liquid glass for every browser and every stack, plus an audit that checks people can still read it.**

**[Try the live playground](https://aryanpatil5.github.io/glass-everywhere/)**

<!--
Demo GIF placeholder. To record it (about 15 seconds, 1280x800):
  1. Open the site in Chrome, start a screen recording, and scroll to the playground.
  2. Drag the lens slowly across the rings and stripes.
  3. Scroll up and click refract, frost, tint, solid.
  4. Switch to a terminal and run: npx glass-everywhere audit .
  5. Convert it:
       ffmpeg -i demo.mov -vf "fps=15,scale=960:-1,split[a][b];[a]palettegen[p];[b][p]paletteuse" docs/demo.gif
  6. Replace the image below with docs/demo.gif.
-->
[![The playground: a clear glass lens and a regular glass card over a colorful test chart](docs/playground-1280.png)](https://aryanpatil5.github.io/glass-everywhere/#playground)

## Why this exists

Ask a coding agent for "liquid glass" today and you usually get one of three problems:

1. **It only works in Chrome.** Real web refraction uses SVG filters inside `backdrop-filter`, which only Chromium paints. Safari and Firefox users get nothing.
2. **It only knows one stack.** Existing skills cover SwiftUI or React, not the React Native, Flutter or Android version of the same app.
3. **Nobody checks legibility.** White text on glass over a bright photo fails contrast, and nothing respects "Reduce transparency".

glass-everywhere fixes all three.

## Three modes

| Mode | For | What you get |
|---|---|---|
| **Build** | Websites and web apps | Refraction in Chromium and Safari, frosted glass in Firefox, and an opaque surface for people who ask for one |
| **Port** | SwiftUI and UIKit, React Native, Flutter, Compose, web in native shells | Native glass where it exists, with a readable fallback |
| **Audit** | Glass that already exists | 15 checks for accessibility, browser support and performance, plus a contrast checker |

## Screenshots

| refract (Chromium, Safari with a source) | frost (Firefox, Safari without one) | solid (user settings) |
|---|---|---|
| ![Refracting glass over a test chart](docs/refract-1280.png) | ![Frosted glass over the same chart](docs/frost-1280.png) | ![Opaque panel with a border](docs/solid-1280.png) |
| ![Refract on a phone](docs/refract-390.png) | ![Frost on a phone](docs/frost-390.png) | ![Solid on a phone](docs/solid-390.png) |

All three were captured in Chromium, with frost forced and increased contrast emulated for solid.

## Install

### Agent skill

With the [skills CLI](https://github.com/vercel-labs/skills), for Claude Code, Codex, Cursor, OpenCode and more:

```sh
npx skills add AryanPatil5/glass-everywhere
```

As a Claude Code plugin:

```
/plugin marketplace add AryanPatil5/glass-everywhere
/plugin install glass-everywhere@glass-everywhere
```

By hand: copy `skills/glass-everywhere` into `~/.claude/skills/`, or into your agent's skills folder:

```sh
git clone https://github.com/AryanPatil5/glass-everywhere
mkdir -p ~/.claude/skills
cp -R glass-everywhere/skills/glass-everywhere ~/.claude/skills/
```

### npm

```sh
npm i glass-everywhere
```

### CDN

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/glass-everywhere@0.1.0/skills/glass-everywhere/scripts/glass.css">
<script src="https://cdn.jsdelivr.net/npm/glass-everywhere@0.1.0/skills/glass-everywhere/scripts/glass.js"></script>
```

## Example prompts

- "Make the navbar liquid glass, and make sure it works in Safari."
- "Add a draggable glass lens over the hero image."
- "Port this glass toolbar to SwiftUI and Jetpack Compose."
- "Our React Native tab bar should use iOS 26 glass. What happens on older phones?"
- "Audit the glass in this app. Is the text readable over photos?"

## Use it on the web

```html
<link rel="stylesheet" href="glass/glass.css">

<nav class="glass" data-glass>...</nav>
<div class="glass" data-glass data-glass-variant="clear" style="width: 200px; height: 140px"></div>

<script src="glass/glass.js"></script>
<script>GlassEverywhere.watch(GlassEverywhere.auto());</script>
```

Safari refracts too, if you name the element behind the glass:

```html
<div class="glass" data-glass data-glass-source=".hero-art">...</div>
```

It bends a lined-up copy of that element, so use it over a background you control. [Limits](skills/glass-everywhere/references/web.md#refraction-in-safari).

As a module:

```js
import GlassEverywhere from "glass-everywhere";
import "glass-everywhere/glass.css";

const handle = GlassEverywhere.apply(document.querySelector("nav"), { bezel: 18 });
GlassEverywhere.watch([handle], null); // follow changes to the reader's settings
handle.tier;                           // "refract", "frost", "tint" or "solid"
```

In React:

```jsx
import "glass-everywhere/glass.css";
import { Glass } from "glass-everywhere/react";

<Glass as="nav" options={{ bezel: 18 }}>...</Glass>
```

The default regular glass keeps its text above 5.8:1 over anything from black to white. Options, CSS variables, framework snippets and troubleshooting are in [references/web.md](skills/glass-everywhere/references/web.md).

## Tiers

Each element gets one, automatically:

| Tier | When | Effect |
|---|---|---|
| `refract` | Chromium, and Safari when a source is named | Real refraction and a rim light |
| `frost` | Firefox, Safari without a source, and elements over budget | Blur, saturation and a CSS rim light |
| `tint` | No `backdrop-filter` | Translucent fill |
| `solid` | Reduced transparency, increased contrast or forced colors | Opaque surface with a border |

At most 8 elements refract per page, and elements over 1.5 million pixels use frost. A reader's settings always win over a forced tier, and `refract` can't be forced where it wouldn't paint. Safari doesn't support `prefers-reduced-transparency`, so offer an in-app switch there.

## Command line

```sh
npx glass-everywhere init            # copy glass.js and glass.css into ./glass
npx glass-everywhere audit .         # add --json or --strict
npx glass-everywhere contrast --fg "#0b0b0f" --fill "rgb(255 255 255 / .55)" --bg "white,black,#1f4bff"
```

`audit` exits 1 on errors, and on warnings with `--strict`. `contrast` exits 1 when any background fails, and prints the lowest fill opacity that passes. Both exit 2 on bad input. Put intentional samples in `.glass-everywhere-ignore`.

Node 18 or later. No dependencies.

## Files

```
skills/glass-everywhere/
├── SKILL.md                 what an agent reads first
├── references/
│   ├── web.md               how refraction works, options, tuning, troubleshooting
│   ├── platforms.md         SwiftUI, UIKit, React Native, Flutter, Compose, web views
│   └── audit.md             checklist and report format
└── scripts/                 the only copy of the code; everything else uses these
    ├── glass.js, glass.css
    ├── audit.mjs
    └── contrast.mjs, contrast-core.mjs
bin/                         command line tool
react/                       <Glass>
dist/                        generated module formats, checked in CI
site/                        the website
```

To work on it: `npm ci`, `npx playwright install chromium`, `npm test`. After editing `glass.js`, run `npm run build`.

## Credits

The web technique, refraction through a displacement map in `backdrop-filter`, was described in kube's [Liquid Glass in the Browser](https://kube.io/blog/liquid-glass-css-svg/) and explored in [winaviation's liquid-glass-demo](https://github.com/winaviation/liquid-glass-demo). Both inspired this project. All code here was written from the physics.

Liquid Glass is Apple's design language. This project is not affiliated with or endorsed by Apple.

## License

[MIT](LICENSE) © 2026 Aryan Patil

[aryanpatil5.github.io/glass-everywhere](https://aryanpatil5.github.io/glass-everywhere/)
