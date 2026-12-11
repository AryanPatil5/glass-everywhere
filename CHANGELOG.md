# Changelog

## 0.2.0 - 2026-12-10

- **Audit:** three SwiftUI rules: glass on list rows and other content, glass nested inside glass, and custom blur or translucent layers that ignore Reduce Transparency.
- **Audit:** warns when text sits directly on clear glass, in SwiftUI and on the web.
- **Refraction everywhere by default:** Safari and Firefox now refract with no extra markup. `glass.js` finds what is behind each glass element, bends a live copy of it, and switches to the next section as a fixed bar scrolls. `data-glass-source` is now only for when it picks the wrong element, and `data-glass-source="none"` keeps one element frosted.
- **Copies stay out of the way:** the copy lives in a closed shadow root with the page's stylesheets, so `querySelector`, Playwright and testing tools never find a second copy of the page's elements.
- **Agent skill:** no longer tells agents that frost in Safari is expected.

## Unreleased

- **Audit:** `swiftui/widget-glass` flags glass in files that import WidgetKit, since widgets render as static snapshots. `swiftui/interactive-static` flags `.interactive()` on views with no button or gesture. `swiftui/missing-container` now only fires for glass views that are siblings in the same block, not for glass spread across a file.

## 0.1.0 - 2026-12-02

First release.

- **Web:** `glass.js` and `glass.css` with four tiers (refract, frost, tint, solid), regular and clear variants, three lens profiles, refraction in Safari through a copy of a named source, and live response to reduced transparency, contrast and forced colors.
- **Audit:** 15 rules for web, SwiftUI, React Native, Flutter and Compose projects, with a file, line and fix for each finding.
- **Contrast:** WCAG 2 checks for text on translucent fills, with the lowest fill opacity that passes.
- **Agent skill:** Build, Port and Audit modes, with guides for the web and five native stacks.
- **npm package:** script, CommonJS and ES module builds, a React component, and a command line tool (`init`, `audit`, `contrast`).
- **Site:** live playground, tier switcher and contrast checker.
