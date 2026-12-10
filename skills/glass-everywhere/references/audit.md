# Audit checklist

Run `scripts/audit.mjs` and `scripts/contrast.mjs` first, then walk this list. The scripts read source; this covers what needs eyes or judgement.

## Placement

- [ ] Glass is only on the floating layer: bars, controls, sheets, menus.
- [ ] No glass on content: rows, cards in a feed, article bodies, tables.
- [ ] No glass on glass.
- [ ] At most one tinted or prominent element per view.
- [ ] Something varied is behind the glass, or it isn't worth being glass.
- [ ] Native bars haven't been covered with custom glass.
- [ ] No live glass in widgets. They render as static snapshots, so use a plain material and check the tinted modes.
- [ ] `.interactive()` only on things that respond to touch.

## Legibility

- [ ] Every text style on glass passes `contrast.mjs` with the darkest and brightest real background, including images, video and user content.
- [ ] Secondary, placeholder and disabled-looking text was checked, not only titles.
- [ ] Icons and control outlines reach 3:1.
- [ ] Focus rings are visible on the glass and on what's around it.
- [ ] No text on clear glass, or it has a dimming layer and passes.
- [ ] Text sits on the flat part, with padding at least as wide as the bezel.
- [ ] Both light and dark themes were checked.

## User settings

- [ ] Reduced transparency gives an opaque surface.
- [ ] Safari has no `prefers-reduced-transparency`, so there is an in-app switch, or the team knows about the gap.
- [ ] Increased contrast gives an opaque surface with a visible edge.
- [ ] Forced colors uses system colors, with a border and no shadow.
- [ ] Reduced motion turns off press and morph animation.
- [ ] Settings changed while the page is open take effect (`watch`).
- [ ] Text at 200% zoom or the largest type size still fits.

## Compatibility

- [ ] Checked in Chromium, Safari and Firefox, or with each tier forced.
- [ ] In Safari and Firefox each glass element shows `data-glass-tier="refract"` and `data-glass-engine="copy"`, and bends what is really behind it.
- [ ] Each named `data-glass-source` is styled by classes and really is what's behind the glass.
- [ ] Glass looks finished before JavaScript runs, and when it fails.
- [ ] No ancestor creates a backdrop root (see `web.md`).
- [ ] Native code checks availability, and its fallback is readable.
- [ ] Installed library versions match the API used.

## Performance

- [ ] At most 8 refracting surfaces, and at most 12 surfaces in all.
- [ ] No backdrop blur above 40px, and no full-screen refracting glass.
- [ ] Only `transform` and `opacity` animate. Size never does.
- [ ] Long lists scroll smoothly under the glass on a mid-range phone.
- [ ] Handles are destroyed on unmount.

## Report format

List findings from most to least severe, then what was checked.

```
## Glass audit: <project>

error  src/nav.css:12  compat/svg-backdrop-only
  Safari and Firefox show no glass here.
  Fix: use class="glass" with glass.js, or add a blur() fallback and switch by engine.

warn   src/theme.css:40  legibility
  #8a8a8a captions on the white .5 fill reach 1.15:1 over black and 3.45:1 over white (need 4.5:1).
  Fix: use var(--glass-fg), which reaches 4.93:1 at worst on this fill.

Scanner: 1 error, 0 warnings, 2 info
Contrast: 6 of 7 text styles pass AA
Checked by hand: placement, dark theme, forced colors
Not checked: real Safari, Android devices
```

Use `error` for broken or unreadable, `warn` for likely harm, `info` for advice. Give every finding a place and a concrete fix. Always say what wasn't checked.
