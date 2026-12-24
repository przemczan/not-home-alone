import Shared
import SwiftUI

@main
struct NotHomeAloneApp: SwiftUI.App {
    init() {
        IosAppKt.startApp()
    }

    var body: some SwiftUI.Scene {
        WindowGroup {
            // The shared screens keep clear of the notch, the home bar and the keyboard themselves.
            SharedScreens().ignoresSafeArea()
        }
    }
}

/// Every screen, drawn by Compose from the Shared framework (apps/mobile/shared).
private struct SharedScreens: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UIViewController {
        IosAppKt.mainViewController()
    }

    func updateUIViewController(_ uiViewController: UIViewController, context: Context) {}
}
