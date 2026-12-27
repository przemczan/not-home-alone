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

    func start(largestText: Bool = false) {
        app.terminate()
        app.launchArguments =
            largestText ? ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"] : []
        app.launch()
    }

    /// One part of a journey, from a fresh start: its failure is kept, and doesn't stop the next part.
    func part(_ name: String, _ steps: @MainActor () async throws -> Void) async {
        start()
        do {
            try await steps()
        } catch {
            XCTFail("\(name): \(error)")
        }
    }

    /// Opens a tab once the family's modules have theirs, as the tabs move when they load.
    func openMainScreen(_ tab: String) throws {
        try find("Chat")
        try tap(tab)
    }

    /// Opens More once the family's modules have their tabs, as they move More along the dock when they load.
    func openMore() throws {
        try find("Chat")
        try tap("More")
    }

    func tap(_ label: String) throws {
        try find(label)
        topmost("label == %@", label).tap()
    }

    func tap(containing words: String) throws {
        try find(containing: words)
        topmost("label CONTAINS %@", words).tap()
    }

    /// By a pattern, in which * stands for any words.
    func tap(like pattern: String) throws {
        _ = try shown(elements("label LIKE %@", pattern).firstMatch, "“\(pattern)”")
        topmost("label LIKE %@", pattern).tap()
    }

    /// For what is low on its page: words hidden behind the dock aren't found, and a tap on what is there misses it.
    func scrollDown() {
        // Slowly, as a page still moving takes the next tap as a stop.
        app.swipeUp(velocity: .slow)
    }

    /// Writes over what the field has and sends it with Return, once the field shows all of it.
    func submit(_ text: String, in label: String) throws {
        // By its kind, as the title over a field has the same label. While it is empty, its hint follows its label.
        let fields = app.textViews.matching(NSPredicate(format: "label BEGINSWITH %@", label))
        let field = try shown(fields.firstMatch, "The field “\(label)”")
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

    /// Drags from the left edge, as iOS's own way back.
    func swipeBack() {
        let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.4))
        edge.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.4)))
    }

    func expectGone(containing words: String) throws {
        try gone(elements("label CONTAINS %@", words).firstMatch, "“…\(words)…”")
    }

    /// Types where the screen put the cursor by itself.
    func typeInFocusedField(_ text: String) throws {
        _ = try shown(app.keyboards.firstMatch, "The keyboard")
        app.typeText(text)
    }

    func expectNoKeyboard() throws {
        try gone(app.keyboards.firstMatch, "The keyboard")
    }

    func expectAboveKeyboard(_ label: String) throws {
        let control = try find(label).frame
        let keyboard = app.keyboards.firstMatch.frame
        XCTAssertLessThanOrEqual(control.maxY, keyboard.minY, "The keyboard covers “\(label)”")
    }

    /// Turns the minutes on the system's time wheels and takes the time.
    func pickMinutes(_ minutes: String) throws {
        _ = try shown(app.pickerWheels.firstMatch, "The time wheels")
        app.pickerWheels.element(boundBy: 1).adjust(toPickerWheelValue: minutes)
        keepScreenshot("time-wheels")
        let done = try systemButton("Done")
        done.tap()
        try gone(done, "The time wheels")
    }

    /// The server asks again once the sign-in is over 10 minutes old.
    func confirmPasswordIfAsked(_ password: String) throws {
        guard elements("label == %@", "Confirm it's you").firstMatch.waitForExistence(timeout: 10) else { return }
        try typeInFocusedField(password + "\n")
    }

    func openAppSwitcher() {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let bottom = system.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.999))
        let middle = system.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        bottom.press(forDuration: 0.1, thenDragTo: middle, withVelocity: .slow, thenHoldForDuration: 1)
    }

    func returnToApp() {
        app.activate()
    }

    /// Goes to the home screen, with the app left running.
    func leaveApp() {
        XCUIDevice.shared.press(.home)
    }

    /// Answers a question of iOS's own, such as one for a permission.
    func answerSystem(_ button: String) throws {
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let answer = try shown(system.alerts.buttons[button].firstMatch, "iOS's question with “\(button)”")
        keepScreenshot("system-question")
        answer.tap()
    }

    /// Keeps what a run found out, for a person to read, where either outcome is fine.
    func keepNote(_ name: String, _ text: String) {
        let note = XCTAttachment(string: text)
        note.name = name
        note.lifetime = .keepAlways
        test.add(note)
    }

    /// Keeps what Apple's accessibility audit finds on the screen shown, for a person to judge: it can't tell a control
    /// Compose draws from a fault of ours.
    func auditAccessibility(of screen: String) throws {
        guard #available(iOS 17.0, *) else { return }
        keepScreenshot("audit-\(screen)")
        var findings: [String] = []
        try app.performAccessibilityAudit { issue in
            let element = issue.element.map { "“\($0.label)” \($0.frame)" } ?? "no element"
            findings.append("\(issue.compactDescription): \(element)\n  \(issue.detailedDescription)")
            return true
        }
        // With everything on the screen, to tell what an element without a label is.
        let report = XCTAttachment(
            string: findings.isEmpty
                ? "Nothing found" : findings.joined(separator: "\n") + "\n\n" + app.debugDescription
        )
        report.name = "accessibility-\(screen)"
        report.lifetime = .keepAlways
        test.add(report)
    }

    /// Signs in on the server's page in the system's browser sheet, up to the app being signed in.
    func signInInBrowser(username: String, password: String) throws {
        // iOS asks first whether the app may use the server's site to sign in.
        try answerSystem("Continue")

        let page = app.webViews
        let usernameField = try shown(page.textFields["Username"].firstMatch, "The page's username field")
        try focus(usernameField, "The page's username field")
        usernameField.typeText(username)
        let passwordField = try shown(page.secureTextFields["Password"].firstMatch, "The page's password field")
        try focus(passwordField, "The page's password field")
        // Return sends the form, wherever the keyboard leaves its button.
        passwordField.typeText(password + "\n")

        // iOS then asks to save the password, some seconds later and over the page. It is answered before the page's
        // Continue is touched, as it can come between finding that button and tapping it.
        let notNow = app.buttons["Not Now"].firstMatch
        if notNow.waitForExistence(timeout: patience / 2) {
            notNow.tap()
            try gone(notNow, "The question to save the password")
        }
        let goOn = try shown(page.buttons["Continue"].firstMatch, "The page's Continue")
        keepScreenshot("browser-sheet")
        // Once: the sheet closes now, and looking at a button in a closing sheet can fail the test.
        goOn.tap()
        try find("Shopping")
    }

    /// Picks the photos test-in-simulator.sh added, told from the Simulator's own by their month, in the system's
    /// picker; one picked on its own closes the picker.
    func pickAddedPhotos(_ count: Int) throws {
        let photos = app.images.matching(NSPredicate(format: "label CONTAINS %@", "December"))
        for index in 0..<count {
            tapMiddle(try shown(photos.element(boundBy: index), "The added photo \(index + 1) in the photo picker"))
        }
        keepScreenshot("photo-picker")
        if count > 1 { tapMiddle(try systemButton("Add", "Done")) }
    }

    /// Checks that the system's share sheet opened, and closes it with nothing shared.
    func closeShareSheet() throws {
        let sheet = app.descendants(matching: .any)["ActivityListView"].firstMatch
        _ = try shown(sheet, "The share sheet")
        keepScreenshot("share-sheet")
        // Above the sheet, which covers only the lower part of the screen.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        try gone(sheet, "The share sheet")
    }

    /// Saves where the Files app offers first.
    func saveInFiles() throws {
        let save = try systemButton("Save", "Move")
        keepScreenshot("save-in-files")
        tapMiddle(save)
    }

    /// Checks that the system's preview opened over the app with a PDF, and closes it.
    func closePreview() throws {
        // Search comes once the PDF has loaded. Until then the preview is blank, and a tap on its close button can be
        // lost.
        let search = app.buttons["QLPDFItemViewControllerBarSearchRightButtonAccessibilityIdentifier"].firstMatch
        _ = try shown(search, "The PDF in the system's preview")
        // By its identifier, as its label differs between iOS versions and while the PDF loads.
        let done = app.buttons["QLOverlayDoneButtonAccessibilityIdentifier"].firstMatch
        let close = try shown(done, "The preview's close button")
        keepScreenshot("file-preview")
        tapMiddle(close)
        try gone(close, "The system's preview")
    }

    /// Checks that the phone's own maps app came over the app.
    func expectMapsApp() throws {
        let maps = XCUIApplication(bundleIdentifier: "com.apple.Maps")
        guard maps.wait(for: .runningForeground, timeout: patience) else { throw missing("The phone's maps app") }
        keepScreenshot("maps-app")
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

    /// Taps a field of a web page until it has the keyboard, which a slow runner gives it well after the tap.
    private func focus(_ field: XCUIElement, _ name: String) throws {
        let deadline = Date(timeIntervalSinceNow: patience)
        while Date() < deadline {
            field.tap()
            let focused = XCTNSPredicateExpectation(
                predicate: NSPredicate(format: "hasKeyboardFocus == true"),
                object: field
            )
            if XCTWaiter.wait(for: [focused], timeout: 10) == .completed { return }
        }
        throw missing("The keyboard on “\(name)”")
    }

    /// Taps what a system sheet shows. The sheet runs outside the app, so XCTest can take what is in plain sight for
    /// covered, and its own tap then ends the whole test.
    private func tapMiddle(_ element: XCUIElement) {
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    /// A button of a system sheet, whose label differs between iOS versions, once it can be used.
    private func systemButton(_ labels: String...) throws -> XCUIElement {
        let buttons = app.buttons.matching(NSPredicate(format: "label IN %@ AND enabled == true", labels))
        return try shown(buttons.firstMatch, "The system's “\(labels.joined(separator: "” or “"))”")
    }

    private func gone(_ element: XCUIElement, _ name: String) throws {
        let closed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
        guard XCTWaiter.wait(for: [closed], timeout: patience) == .completed else {
            throw missing("The app without “\(name)”")
        }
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
