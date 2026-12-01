import SwiftUI
struct Bar: View {
    var body: some View {
        if #available(iOS 26, *) {
            GlassEffectContainer(spacing: 8) { Text("A").glassEffect(); Text("B").glassEffect() }
        } else { Text("A").background(.ultraThinMaterial) }
    }
}
