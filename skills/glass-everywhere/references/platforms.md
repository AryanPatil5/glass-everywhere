# Platforms

Checked against the linked sources in December 2026. These APIs move fast: read the project's installed versions and the linked page before writing code.

Rules that hold everywhere: glass on the floating layer only, no glass on glass, one prominent action per view, and text that passes contrast over the worst background.

## SwiftUI

Needs iOS 26, iPadOS 26, macOS 26, tvOS 26, watchOS 26 or Mac Catalyst 26, built with Xcode 26 or later. Sources: [glassEffect](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)), [GlassEffectContainer](https://developer.apple.com/documentation/swiftui/glasseffectcontainer), [Applying Liquid Glass to custom views](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views).

Standard tab bars, toolbars, navigation bars and sheets adopt glass by themselves when built with the new SDK. Remove custom bar backgrounds before adding any glass of your own.

```swift
Text("Saved")
    .padding()
    .glassEffect()                                            // .regular in a Capsule

Text("Saved")
    .padding()
    .glassEffect(.regular.tint(.orange).interactive(), in: .rect(cornerRadius: 16))
```

- `Glass` variants: `.regular`, `.clear`, `.identity` (no effect). Modify with `.tint(_:)` and `.interactive(_:)`.
- Apply `.glassEffect` **after** padding, font, frame and anything else that changes how the view looks. The glass captures what comes before it.
- `.clear` needs help with legibility. Apple's own example dims beneath it: `.glassEffect(.clear).background(.black.opacity(0.3))`.
- Buttons: `.buttonStyle(.glass)`, `.buttonStyle(.glass(.clear))`, and `.buttonStyle(.glassProminent)` for the one main action.

Put glass views that sit together in a container. It renders them in one pass, and lets them blend and morph:

```swift
@State private var expanded = false
@Namespace private var glass

GlassEffectContainer(spacing: 20) {
    HStack(spacing: 20) {
        Button("Edit", systemImage: "pencil") {
            withAnimation { expanded.toggle() }
        }
        .buttonStyle(.plain)
        .padding()
        .glassEffect(.regular.interactive())
        .glassEffectID("edit", in: glass)

        if expanded {
            Image(systemName: "eraser")
                .padding()
                .glassEffect()
                .glassEffectID("erase", in: glass)
        }
    }
}
```

A container `spacing` larger than the inner stack's spacing makes shapes blend even at rest. `glassEffectUnion(id:namespace:)` merges several views into one shape.

Fallback:

```swift
extension View {
    @ViewBuilder
    func adaptiveGlass(cornerRadius: CGFloat = 20) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        if #available(iOS 26, macOS 26, *) {
            glassEffect(.regular, in: shape)
        } else {
            background(.ultraThinMaterial, in: shape)
        }
    }
}
```

## UIKit

iOS 26, iPadOS 26, tvOS 26 and Mac Catalyst 26. Sources: [UIGlassEffect](https://developer.apple.com/documentation/uikit/uiglasseffect), [UIGlassContainerEffect](https://developer.apple.com/documentation/uikit/uiglasscontainereffect).

```swift
let view: UIVisualEffectView
if #available(iOS 26, *) {
    let glass = UIGlassEffect(style: .regular)   // or .clear
    glass.isInteractive = true
    glass.tintColor = nil                        // set for the one main action
    view = UIVisualEffectView(effect: glass)
} else {
    view = UIVisualEffectView(effect: UIBlurEffect(style: .systemUltraThinMaterial))
}
view.contentView.addSubview(label)               // never add subviews to the effect view itself
```

To group several, give an outer effect view a `UIGlassContainerEffect` (with `spacing`) and put glass effect views inside its `contentView`.

## React Native

Source: [callstack/liquid-glass](https://github.com/callstack/liquid-glass) (0.8.2 when checked). iOS only. Needs React Native 0.80+ and Xcode 26+. Doesn't work in Expo Go; use a development build.

```tsx
import { PlatformColor, Text } from "react-native";
import { LiquidGlassView, isLiquidGlassSupported } from "@callstack/liquid-glass";

export function Pill() {
  return (
    <LiquidGlassView
      interactive
      effect="regular"
      style={[
        { padding: 16, borderRadius: 24 },
        !isLiquidGlassSupported && { backgroundColor: "rgba(255,255,255,0.86)" },
      ]}
    >
      <Text style={{ color: isLiquidGlassSupported ? PlatformColor("labelColor") : "#0b0b0f" }}>Saved</Text>
    </LiquidGlassView>
  );
}
```

- `LiquidGlassView` props: `effect` (`regular`, `clear`, `none`), `tintColor`, `colorScheme` (`light`, `dark`, `system`), `interactive`, `animated`, `animationDuration`.
- `LiquidGlassContainerView` has `spacing`, the distance at which children start to merge.
- Below iOS 26 it renders a plain `View`, so always give it a background when `isLiquidGlassSupported` is false.
- `PlatformColor("labelColor")` adapts text to what's behind, but the README says this stops for glass 65pt tall or more. Set the color yourself there. `PlatformColor` names are per platform, so guard it as above before this runs on Android.
- On Android use a solid or lightly translucent surface, or a Compose module.

## Flutter

Source: [liquid_glass_renderer](https://pub.dev/packages/liquid_glass_renderer) (1.0.0-dev.3 when checked; Flutter 3.47+). It calls itself experimental. The 1.0 line replaced the whole 0.2 API without deprecations, so pin an exact version and match the docs to it.

```dart
import 'package:flutter/widgets.dart';
import 'package:liquid_glass_renderer/liquid_glass_renderer.dart';

Widget bar(BuildContext context, Widget page, Widget controls) => Stack(
      children: [
        Positioned.fill(child: page), // what the glass bends must be below the layer
        Align(
          alignment: Alignment.bottomCenter,
          child: LiquidGlassLayer(
            settings: LiquidGlassSettings.ios27Regular(
              brightness: MediaQuery.platformBrightnessOf(context),
            ),
            child: LiquidGlass(
              shape: const LiquidRoundedSuperellipse(borderRadius: 28),
              child: controls,
            ),
          ),
        ),
      ],
    );
```

- `LiquidGlassLayer` holds the settings, and `LiquidGlass` shapes live inside it. Use one layer per screen region; each layer copies the backdrop.
- At most 16 shapes per layer. Shapes blend only inside a `LiquidGlassBlendGroup`, as `LiquidGlass.grouped`.
- Full glass needs Impeller and Flutter GPU (still in preview). Elsewhere, including web, it falls back to `FakeGlass` by itself.

Dependency-free fallback:

```dart
import 'dart:ui';
import 'package:flutter/material.dart';

class FrostedPanel extends StatelessWidget {
  const FrostedPanel({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final fill = dark ? const Color(0xFF141418) : Colors.white;
    final solid = MediaQuery.highContrastOf(context);
    return ClipRRect(
      borderRadius: BorderRadius.circular(24),
      child: BackdropFilter(
        enabled: !solid,
        filter: ImageFilter.blur(sigmaX: 14, sigmaY: 14),
        child: ColoredBox(
          color: solid ? fill : fill.withValues(alpha: dark ? .66 : .55),
          child: child,
        ),
      ),
    );
  }
}
```

## Compose and Kotlin Multiplatform

Sources: [docs](https://kyant.gitbook.io/backdrop), [Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass), plus its source where the docs are silent. Artifact `io.github.kyant0:backdrop` (2.0.1 when checked), packages under `com.kyant.backdrop`. 2.x is Compose Multiplatform: Android (minSdk 21), desktop JVM, iOS arm64 and simulator arm64, macOS arm64, JS and Wasm.

```kotlin
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy

val page = MaterialTheme.colorScheme.background
val backdrop = rememberLayerBackdrop {
    drawRect(page)      // without this, transparent pixels show through the glass
    drawContent()
}

Box(Modifier.fillMaxSize()) {
    Content(Modifier.layerBackdrop(backdrop))   // the content being seen through the glass
    Box(
        Modifier
            .align(Alignment.BottomCenter)
            .drawBackdrop(
                backdrop = backdrop,
                shape = { RoundedCornerShape(28.dp) },
                effects = {
                    vibrancy()
                    blur(4.dp.toPx())
                    lens(16.dp.toPx(), 32.dp.toPx())
                },
                onDrawSurface = { drawRect(Color.White.copy(alpha = .55f)) },
            )
            .height(64.dp)
            .fillMaxWidth()
    )
}
```

- The glass must be a sibling of the `layerBackdrop` content, not inside it.
- `lens()` needs a `CornerBasedShape` such as `RoundedCornerShape` or `CircleShape` (or the author's `RoundedRectangularShape`). **Any other shape throws** where shaders are supported.
- `lens` height must stay within the shape's smallest corner radius, and its amount within the smaller side. Beyond that, corners break.
- Order effects: color, blur, then lens.
- On Android, blur and color effects need API 31 and `lens` needs API 33. Older versions skip them silently, so always draw a fill in `onDrawSurface`.

## Web inside native shells

Use the web build (`references/web.md`).

| Shell | Tier | Note |
|---|---|---|
| Electron | `refract` | Chromium. Test on the Electron version you ship |
| WKWebView (iOS, macOS) | `frost`, or `refract` with `data-glass-source` | WebKit. Prefer native glass for bars around the web view |
| Android WebView | `frost` until tested | Chromium, but `navigator.userAgentData` is missing there and GPUs vary widely. The user agent check can pick `refract`, so set `data-glass-tier="frost"` until you have tested real devices |
