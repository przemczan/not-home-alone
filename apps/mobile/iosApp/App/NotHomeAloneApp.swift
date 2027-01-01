import Shared
import UIKit

@main
final class NotHomeAloneApp: UIResponder, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        IosAppKt.startApp()
        return true
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting session: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = AppWindow.self
        return configuration
    }
}

/// The app's one window. UIKit's own rather than SwiftUI's, whose root controller would decide the status bar's look.
final class AppWindow: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        // Every screen, drawn by Compose from the Shared framework (apps/mobile/shared), which keeps clear of the notch,
        // the home bar and the keyboard itself.
        window.rootViewController = IosAppKt.mainViewController()
        window.makeKeyAndVisible()
        self.window = window
        openLinks(options.urlContexts)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        openLinks(contexts)
    }

    /// Links on the app's own scheme, such as the web app's "Open in the app".
    private func openLinks(_ contexts: Set<UIOpenURLContext>) {
        for context in contexts {
            IosAppKt.openAppLink(link: context.url.absoluteString)
        }
    }
}
