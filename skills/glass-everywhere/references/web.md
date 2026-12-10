# Web

How the web implementation works, how to tune it, and what to do when it looks wrong. Browser facts here were checked against MDN's compatibility data and caniuse in late 2026. They move fast, so check again before relying on them.

## How the refraction works

Picture a rounded slab of glass lying on the page. Its middle is flat, and its outer rim, the bezel, curves down to the page like the edge of a lens. Light travels straight down. On the flat middle it passes through unchanged. On the bezel it meets a tilted surface, bends once on the way in by Snell's law (air 1, glass about 1.5), and crosses the remaining glass at an angle. It reaches the page a little to one side of where it started, so that is the part of the page you see there.

For each element size, `glass.js` does this once:

1. It samples the bezel at 128 points. At each one it takes the surface slope, works out the bent ray and stores the sideways shift in pixels.
2. For each pixel in the bezel it finds the distance to the rounded-rectangle edge and the direction pointing out of it. It writes the shift into an image: red for x, green for y, with 128 meaning no movement. Convex glass looks toward its own centre, so the shift points inward.
3. It draws a second image for the rim light: bright where the bezel faces the light and fainter on the opposite side.
4. It builds an SVG filter that blurs the backdrop, displaces it with the first image, boosts saturation and lays the second image on top. The filter is used as `backdrop-filter: url(#id)`.

Moving the element is free. Resizing it rebuilds both images, so never animate the size of glass.

## Options

Pass options to `apply`, `auto` or `<Glass options>`, or set attributes on an element. With `apply`, the options you pass win. With `auto`, an element's own attributes win over the shared options.

| Option | Attribute | Default | What it does |
|---|---|---|---|
| `variant` | `data-glass-variant` | `regular` | `regular` carries text, `clear` is for lenses and media controls |
| `bezel` | `data-glass-bezel` | `24` | Width of the curved rim in px. Clamped to half the smaller side |
| `thickness` | `data-glass-thickness` | `60` | Glass depth in px. More depth bends more. Scales down when the bezel is clamped |
| `ior` | `data-glass-ior` | `1.5` | Index of refraction. 1 bends nothing |
| `profile` | `data-glass-profile` | `squircle` | `squircle`, `circle` or `lip` |
| `blur` | `data-glass-blur` | `6` regular, `0.4` clear | Blur in px for the refract tier. Frost uses `--glass-blur` |
| `saturation` | `data-glass-saturation` | `1.6` | Color boost for the refract tier. Frost uses `--glass-saturate` |
| `specular` | `data-glass-specular` | `0.6` | Rim light strength, 0 to 1 |
| `lightAngle` | `data-glass-light-angle` | `-60` | Where the light comes from, in degrees. 0 is right, -90 is top |
| `tier` | `data-glass-tier` | `auto` | Force `frost`, `tint` or `solid`. `refract` only takes effect where it can be drawn. User settings still win |
| `engine` | `data-glass-engine` | `auto` | How refract is drawn. `auto` uses the live backdrop in Chromium and a copy in WebKit. `backdrop` never copies, `copy` always does |
| `source` | `data-glass-source` | found | The element behind the glass, as a selector, for Safari and Firefox. Found automatically when left out. `none` keeps the element frosted there |
| `maxPixels` | `data-glass-max-pixels` | `1500000` | Elements with a larger area use frost |

CSS variables, settable on `:root` or any element: `--glass-radius`, `--glass-blur`, `--glass-saturate`, `--glass-fill`, `--glass-fill-tint`, `--glass-fill-solid`, `--glass-edge`, `--glass-edge-dim`, `--glass-shadow`, `--glass-fg`. Dark values follow `prefers-color-scheme`. If the site has its own theme switch, set the variables in that theme's rule.

Add `data-glass-interactive` for a press effect. It is off under reduced motion.

## Refraction in Safari and Firefox

Only Chromium can filter what is behind an element. Safari and Firefox can filter an element's own content, so there `glass.js` puts a lined-up copy of what is behind the glass inside it, and bends that. It happens on its own: no extra markup.

To find the copy, it looks under the middle of the glass and takes the element it shares with what it finds there: a hero, a scene, a section, the page's main column. A fixed or sticky bar switches to the next section as it scrolls over it. An element that is off screen, or has only the bare page behind it, shows frost until something comes under it.

Name the source yourself only when it picks the wrong element, for example a small decoration instead of the art behind it:

```html
<div class="scene">
  <div class="photo-wall"></div>
  <div class="glass" data-glass data-glass-source=".photo-wall">...</div>
</div>
```

Use `data-glass-source="none"` to keep one element frosted in Safari and Firefox. Chromium ignores the source and uses the live backdrop.

The copy follows movement, scrolling, resizing and changes inside the source, and it is hidden from assistive technology. It has limits:

- Only the source shows through. Anything else between it and the glass doesn't, including other glass.
- The source can't be `body`, or inside the glass. A container that holds the glass is fine: the glass is hidden in its own copy.
- Style what is behind the glass with classes. The copy has no ids, and it sits inside the glass, so selectors that depend on the source's ancestors or ids won't reach it.
- Videos, iframes and animations don't stay in sync, and cross-origin canvases are blank.
- Everything in the source is duplicated, so a found source stops growing at 2,500 elements. Name a smaller one on very large pages.
- On a fixed bar, Safari scrolls ahead of scripts, so during a fast scroll the copy can trail by a frame. If that shows, set `data-glass-source="none"` on the bar.

## API

- `GlassEverywhere.apply(el, options)` returns `{ tier, destroy() }`. Applying again replaces the first handle.
- `GlassEverywhere.auto(selector = "[data-glass]", options)` returns an array of handles.
- `GlassEverywhere.watch(handles, selector, options)` re-applies when reduced transparency, contrast or forced colors change. It updates `handles` in place and returns `{ handles, stop() }`. Pass `null` as the selector to watch only those handles.
- `detectTier()`, `buildMaps(options)`, `defaults` and `profiles` are exposed for tools and tests.

## Tuning

- **Pills and buttons** (36 to 56px tall): `bezel` 14 to 20, `thickness` 30 to 50. The bezel clamps to half the height, so larger values only change the curve's proportions.
- **Large hero panels**: the default bezel is only a rim on a wide panel, so the glass reads as frosted. Try `bezel` 100 to 140, `thickness` 200 to 260, `profile: "circle"` and `blur` 3.
- **Cards and bars**: start from the defaults. Keep padding at least as wide as the bezel so text sits on the flat part.
- **Lenses**: `variant: "clear"`, `bezel` 30 to 60, `thickness` 80 to 120, `profile: "circle"`. Move with `transform`. No text.
- **Calmer edges**: lower `thickness` first, then `specular`.
- **Text feels busy**: raise `--glass-fill` first, then `blur`. Blur hides detail but doesn't change the worst-case contrast; the fill does.

## Frameworks

Everything touches the DOM, so run it on the client only and clean up on unmount.

React, with the package:

```jsx
import "glass-everywhere/glass.css";
import { Glass } from "glass-everywhere/react";

<Glass as="nav" variant="regular" options={{ bezel: 20 }}>...</Glass>
```

React, with copied files:

```jsx
import { useEffect, useRef } from "react";

function Panel({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const watcher = window.GlassEverywhere.watch([window.GlassEverywhere.apply(ref.current)], null);
    return () => {
      watcher.stop();
      watcher.handles.forEach((h) => h.destroy());
    };
  }, []);
  return <div ref={ref} className="glass">{children}</div>;
}
```

Vue 3:

```vue
<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import GlassEverywhere from "glass-everywhere";
import "glass-everywhere/glass.css";

const el = ref(null);
let watcher;
onMounted(() => (watcher = GlassEverywhere.watch([GlassEverywhere.apply(el.value)], null)));
onBeforeUnmount(() => {
  watcher.stop();
  watcher.handles.forEach((h) => h.destroy());
});
</script>

<template><div ref="el" class="glass"><slot /></div></template>
```

Svelte (an action, so it runs on the client only):

```svelte
<script>
  import GlassEverywhere from "glass-everywhere";
  import "glass-everywhere/glass.css";

  function glass(node, options) {
    const watcher = GlassEverywhere.watch([GlassEverywhere.apply(node, options)], null);
    return {
      destroy() {
        watcher.stop();
        watcher.handles.forEach((h) => h.destroy());
      },
    };
  }
</script>

<div class="glass" use:glass={{ variant: "clear" }}></div>
```

Importing the module on a server is safe; calling `apply` there is not. In Next.js, put it in a client component.

## Troubleshooting

| What you see | Why | What to do |
|---|---|---|
| Safari or Firefox looks flat, no bending | `data-glass-tier` is `frost`: the glass is off screen, only the bare page is behind it, it is over budget, or the source is `none` | Put the glass over a background element, or name one with `data-glass-source` |
| Safari or Firefox bends the wrong thing | The found source is a small decoration, not the art behind it | Name the right element with `data-glass-source` |
| In Safari, the glass shows an unstyled copy | The source's styles depend on an id or an ancestor | Style it with classes |
| Glass looks like a plain box | Nothing is painted behind it, or the background is one flat color | Put it over content that scrolls or varies |
| Glass ignores the page behind it | An ancestor is a backdrop root, so the glass only sees that ancestor's own content. Triggers: `filter`, `opacity` below 1, `mask`, `clip-path`, `mix-blend-mode`, `backdrop-filter`, `view-transition-name`, and `will-change` naming one of these. `transform` and `contain` don't trigger it in Chromium | Remove the property or move the glass out of that ancestor. For fade-ins, animate the glass element itself, not its parent |
| Glass inside glass is wrong | The outer glass has `backdrop-filter`, so it is a backdrop root | Don't nest glass. Use a plain translucent fill inside |
| Text is hard to read | Fill too light for the background, or text on clear glass | Run `contrast.mjs` and use the fill opacity it prints |
| Scrolling stutters | Too many or too large surfaces, or a big blur | Fewer surfaces, `data-glass-tier="frost"` on large ones, blur under 24px |
| Hard creases at the corners | Radius much smaller than the bezel | Raise `--glass-radius` or lower `bezel` |
| Glass stops matching its shape after a radius change | A radius change alone doesn't trigger a rebuild | Call `apply` again |
| Everything is opaque | Reduced transparency, increased contrast or forced colors is on | Expected. Turn it off to see glass |
| Filter missing in a shadow root | The stylesheet isn't in that root | Add `glass.css` to the shadow root too. The filter goes there by itself |

## Browser facts

- **SVG filters in `backdrop-filter`** are painted by Chromium only. WebKit (checked on macOS 26.3) accepts the syntax and paints nothing at all, so `@supports` reports true and an earlier `blur()` in the same rule is overridden. Firefox may do the same. That is why `glass.js` detects the engine and switches tiers.
- **`backdrop-filter`** is unprefixed in Chrome 76+, Edge 79+, Firefox 103+ and Safari 18+. Safari 9 to 17 needs `-webkit-`.
- **`navigator.userAgentData`** exists in Chromium 90+ on secure contexts. It is missing in Safari, Firefox, Android WebView and plain-HTTP pages, so a user agent check is the fallback. Chrome on iOS is usually WebKit, so it refracts through the copy engine like Safari.
- **`prefers-reduced-transparency`** works in Chromium 118+. Firefox has it behind a preference, and Safari doesn't support it. For those people, offer an in-app "Reduce transparency" switch that sets `tier: "solid"`.
- **`prefers-contrast`** works in Chrome 96+, Firefox 101+ and Safari 14.1+.
- **`forced-colors`** works in Chrome and Firefox 89+, Edge 79+ and Safari 16+.

Sources: [MDN backdrop-filter](https://developer.mozilla.org/docs/Web/CSS/Reference/Properties/backdrop-filter), [caniuse](https://caniuse.com/css-backdrop-filter), [Backdrop Root in Filter Effects 2](https://drafts.csswg.org/filter-effects-2/#BackdropRoot).
