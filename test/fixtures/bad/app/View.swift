import SwiftUI

struct Bar: View {
    var body: some View {
        HStack {
            Text("A").glassEffect()
            Text("B").glassEffect(.clear, in: .capsule)
            Button("1") {}.buttonStyle(.glassProminent)
            Button("2") {}.buttonStyle(.glassProminent)
            Button("3") {}.buttonStyle(.glassProminent)
        }
    }
}
