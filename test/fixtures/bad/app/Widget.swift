import SwiftUI
import WidgetKit

@available(iOS 26, *)
struct Badge: View {
    var body: some View {
        Text("Static")
            .padding()
            .glassEffect(.regular.interactive())
    }
}
