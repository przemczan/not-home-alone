import XCTest

/// Finds and uses the app's controls by the words a member sees or VoiceOver reads. Compose draws every screen, so
/// its controls are told apart by their label, not by their kind.
@MainActor
struct AppRobot {
    let app: XCUIApplication
    private let test: XCTestCase
    /// Long enough for a slow runner and for a screen that loads from the server.
    private let patience: TimeInterval = 60

    init(_ test: XCTestCase) {
        app = XCUIApplication()
        self.test = test
    }

    func start() {
        app.terminate()
        app.launch()
    }

    func tap(_ label: String) {
        find(label).tap()
    }

    func tap(containing words: String) {
        find(containing: words).tap()
    }

    func type(_ text: String, into label: String) {
        tap(label)
        app.typeText(text)
    }

    @discardableResult
    func find(_ label: String) -> XCUIElement {
        shown(elements("label == %@", label).firstMatch, "“\(label)”")
    }

    @discardableResult
    func find(containing words: String) -> XCUIElement {
        shown(elements("label CONTAINS %@", words).firstMatch, "“…\(words)…”")
    }

    func isShown(_ label: String) -> Bool {
        elements("label == %@", label).firstMatch.exists
    }

    /// Signs in on the server's page in the system's browser sheet, up to the app being signed in.
    func signInInBrowser(username: String, password: String) {
        // iOS asks first whether the app may use the server's site to sign in.
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        shown(system.alerts.buttons["Continue"].firstMatch, "The system's sign-in question").tap()

        let page = app.webViews
        let usernameField = shown(page.textFields["Username"].firstMatch, "The page's username field")
        usernameField.tap()
        usernameField.typeText(username)
        let passwordField = shown(page.secureTextFields["Password"].firstMatch, "The page's password field")
        passwordField.tap()
        // Return sends the form, wherever the keyboard leaves its button.
        passwordField.typeText(password + "\n")

        let goOn = page.buttons["Continue"].firstMatch
        let savePassword = [app.buttons["Not Now"].firstMatch, system.buttons["Not Now"].firstMatch]
        let deadline = Date(timeIntervalSinceNow: patience)
        while !(goOn.exists && goOn.isHittable), Date() < deadline {
            savePassword.first { $0.exists }?.tap()
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.5))
        }
        keepScreenshot("browser-sheet")
        goOn.tap()
    }

    func keepScreenshot(_ name: String) {
        let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        screenshot.name = name
        screenshot.lifetime = .keepAlways
        test.add(screenshot)
    }

    private func elements(_ format: String, _ words: String) -> XCUIElementQuery {
        app.descendants(matching: .any).matching(NSPredicate(format: format, words))
    }

    private func shown(_ element: XCUIElement, _ name: String) -> XCUIElement {
        if !element.waitForExistence(timeout: patience) {
            keepScreenshot("missing")
            // What the screen had instead, for the run's log.
            print(app.debugDescription)
            XCTFail("\(name) didn't show")
        }
        return element
    }
}
