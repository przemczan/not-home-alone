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

    func tap(_ label: String) throws {
        try find(label)
        topmost("label == %@", label).tap()
    }

    func tap(containing words: String) throws {
        try find(containing: words)
        topmost("label CONTAINS %@", words).tap()
    }

    /// For a control low on its page: it is found where the page's end hides it, but a tap there misses it.
    func scrollDown() {
        app.swipeUp()
    }

    /// Writes over what the field has and sends it with Return, once the field shows all of it.
    func submit(_ text: String, in label: String) throws {
        // By its kind, as the title over a field has the same label.
        let field = try shown(app.textViews[label].firstMatch, "The field “\(label)”")
        // At its end, so that what it has is before the cursor.
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        let written = (field.value as? String) ?? ""
        app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: written.count) + text)
        let shows = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", text), object: field)
        guard XCTWaiter.wait(for: [shows], timeout: patience) == .completed else {
            throw missing("“\(text)” in “\(label)”, which has “\(field.value ?? "")”,")
        }
        app.typeText("\n")
    }

    @discardableResult
    func find(_ label: String) throws -> XCUIElement {
        try shown(elements("label == %@", label).firstMatch, "“\(label)”")
    }

    @discardableResult
    func find(containing words: String) throws -> XCUIElement {
        try shown(elements("label CONTAINS %@", words).firstMatch, "“…\(words)…”")
    }

    func isShown(_ label: String) -> Bool {
        elements("label == %@", label).firstMatch.exists
    }

    /// Signs in on the server's page in the system's browser sheet, up to the app being signed in.
    func signInInBrowser(username: String, password: String) throws {
        // iOS asks first whether the app may use the server's site to sign in.
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        try shown(system.alerts.buttons["Continue"].firstMatch, "The system's sign-in question").tap()

        let page = app.webViews
        let usernameField = try shown(page.textFields["Username"].firstMatch, "The page's username field")
        usernameField.tap()
        usernameField.typeText(username)
        let passwordField = try shown(page.secureTextFields["Password"].firstMatch, "The page's password field")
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
        try shown(goOn, "The page's Continue").tap()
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

    /// The last match, as a panel comes after the screen it covers, which can have the same words.
    private func topmost(_ format: String, _ words: String) -> XCUIElement {
        let matches = elements(format, words)
        return matches.element(boundBy: max(matches.count - 1, 0))
    }

    private func shown(_ element: XCUIElement, _ name: String) throws -> XCUIElement {
        guard element.waitForExistence(timeout: patience) else { throw missing(name) }
        return element
    }

    /// Thrown rather than asserted, as a failed assertion doesn't stop an async test.
    private func missing(_ name: String) -> NotShown {
        keepScreenshot("missing")
        // What the screen had instead, for the run's log.
        print(app.debugDescription)
        return NotShown(description: "\(name) didn't show")
    }

    private struct NotShown: Error, CustomStringConvertible {
        let description: String
    }
}
