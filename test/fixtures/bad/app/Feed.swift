import SwiftUI

struct Feed: View {
    var body: some View {
        List {
            ForEach(0..<20) { i in
                Text("Row \\(i)").padding().glassEffect()
            }
        }
    }
}

struct Nested: View {
    var body: some View {
        HStack {
            Image(systemName: "star").glassEffect()
        }
        .padding()
        .glassEffect(in: .capsule)
        .background(Color.white.opacity(0.4))
    }
}
