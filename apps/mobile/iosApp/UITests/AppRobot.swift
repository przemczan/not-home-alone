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

    func openSettings() throws {
        try openMore()
        try tap(containing: "Settings")
        try find(containing: "Find a setting")
    }

    /// Has the app follow the phone's light or dark look, whatever an earlier test chose.
    func followPhoneTheme() async throws {
        try openSettings()
        try tap(containing: "Theme")
        try tap(containing: "Automatic")
        try expectGone(containing: "Only on this phone.")
    }

    func tap(_ label: String) throws {
        try find(label)
        try touch(topmost("label == %@", label, "“\(label)”"), "“\(label)”")
    }

    func tap(containing words: String) throws {
        try find(containing: words)
        try touch(topmost("label CONTAINS %@", words, "“…\(words)…”"), "“…\(words)…”")
    }

    /// By a pattern, in which * stands for any words.
    func tap(like pattern: String) throws {
        _ = try shown(elements("label LIKE %@", pattern).firstMatch, "“\(pattern)”")
        try touch(topmost("label LIKE %@", pattern, "“\(pattern)”"), "“\(pattern)”")
    }

    /// For what is low on its page: words hidden behind the dock aren't found, and a tap on what is there misses it.
    func scrollDown() {
        // Slowly, as a page still moving takes the next tap as a stop.
        app.swipeUp(velocity: .slow)
    }

    /// Scrolls down until the words are above the dock.
    func scroll(to words: String) throws {
        let element = elements("label CONTAINS %@", words).firstMatch
        for _ in 0..<8 {
            if element.exists, element.frame.maxY < app.frame.height * 0.8 { return }
            scrollDown()
        }
        throw missing("“…\(words)…” further down")
    }

    /// Ticks the circle beside a title, which has the title as its label too, as the row can.
    func tick(_ title: String) throws {
        try find(title)
        let widestCircle: CGFloat = 60
        let circle = elements("label == %@", title).allElementsBoundByIndex.last {
            $0.elementType != .staticText && $0.frame.width <= widestCircle
        }
        guard let circle else { throw missing("The circle of “\(title)”") }
        try touch(circle, "The circle of “\(title)”")
    }

    /// Writes over what the field has and sends it with Return, once the field shows all of it.
    func submit(_ text: String, in label: String) throws {
        try write(text, in: label)
        app.typeText("\n")
    }

    /// Writes over what the field has, and waits until the field shows all of it.
    func write(_ text: String, in label: String) throws {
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

    func isShown(containing words: String) -> Bool {
        elements("label CONTAINS %@", words).firstMatch.exists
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

    /// Puts the keyboard away, if there is one, as the first swipe back does.
    func hideKeyboard() throws {
        guard app.keyboards.firstMatch.exists else { return }
        swipeBack()
        try expectNoKeyboard()
    }

    func expectNoKeyboard() throws {
        try gone(app.keyboards.firstMatch, "The keyboard")
    }

    func expectAboveKeyboard(_ label: String) throws {
        let control = try find(label).frame
        let keyboard = app.keyboards.firstMatch.frame
        XCTAssertLessThanOrEqual(control.maxY, keyboard.minY, "The keyboard covers “\(label)”")
    }

    var showsTimeWheels: Bool { app.pickerWheels.firstMatch.exists }

    func findTimeWheels() throws {
        _ = try shown(app.pickerWheels.firstMatch, "The time wheels")
    }

    /// Turns the minutes on the system's time wheels and takes the time.
    func pickMinutes(_ minutes: String) throws {
        try findTimeWheels()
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

    /// Answers a question of iOS's own, such as one for a permission, with the button that has one of the labels.
    func answerSystem(_ labels: String...) throws {
        let names = labels.joined(separator: "” or “")
        let answer = try shown(springboardButton(labels), "iOS's question with “\(names)”")
        keepScreenshot("system-question")
        answer.tap()
    }

    /// Whether a question of iOS's own shows, with a button that has one of the labels.
    func systemOffers(_ labels: String...) -> Bool {
        springboardButton(labels).exists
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

    /// Starts the app and leaves it at the sign-in of the server, whatever an earlier test left: a phone that never had
    /// a server, one that signed out, or one still signed in.
    func startSignedOut(at server: String) throws {
        start()
        let signIn = "Continue in your browser"
        let begins = NSPredicate(format: "label CONTAINS %@ OR label IN %@", signIn, ["Server address", "More"])
        _ = try shown(app.descendants(matching: .any).matching(begins).firstMatch, "The app's first screen")
        if isShown("More") {
            try signOut()
        } else if !elements("label CONTAINS %@", signIn).firstMatch.exists {
            try submit(server, in: "Server address")
        }
        try find(containing: signIn)
    }

    /// Signs the app out, from any main screen.
    func signOut() throws {
        try openMore()
        try tap(containing: "profile and sign-out")
        try find("Sign-in methods")
        scrollDown()
        try tap(containing: "Only on this phone")
        try find("Sign out on this phone?")
        keepScreenshot("sign-out-question")
        try tap("Sign out")
        try find(containing: "Continue in your browser")
    }

    /// Signs in on the server's page in the system's browser sheet, up to the app being signed in. `code` answers the
    /// second step of a member who has one.
    func signInInBrowser(
        username: String,
        password: String,
        code: (@MainActor () async throws -> String)? = nil
    ) async throws {
        // iOS asks first whether the app may use the server's site to sign in.
        try answerSystem("Continue")

        let page = app.webViews
        let usernameField = page.textFields["Username"].firstMatch
        // The sheet goes on with a sign-in an earlier test left at its second step.
        let startOver = page.buttons["Start over"].firstMatch
        let begins = NSPredicate(format: "label IN %@", ["Username", "Start over"])
        _ = try shown(page.descendants(matching: .any).matching(begins).firstMatch, "The page's first question")
        if startOver.exists { startOver.tap() }
        _ = try shown(usernameField, "The page's username field")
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
        if let code {
            _ = try shown(page.textFields["Digit 1 of 6"].firstMatch, "The page's boxes for the code")
            // Asked for only now, as a code is good for half a minute.
            let digits = try await code()
            for (index, digit) in digits.enumerated() {
                // One box at a time: typed at once, the digits come before the page has moved to the next box.
                let box = page.textFields["Digit \(index + 1) of 6"].firstMatch
                try focus(box, "The page's box \(index + 1) for the code")
                box.typeText(String(digit))
            }
            keepScreenshot("browser-second-step")
            try shown(page.buttons["Verify"].firstMatch, "The page's Verify").tap()
        }
        let goOn = try shown(page.buttons["Continue"].firstMatch, "The page's Continue")
        keepScreenshot("browser-sheet")
        // Once: the sheet closes now, and looking at a button in a closing sheet can fail the test.
        goOn.tap()
        try find("Shopping")
        try leaveLocationStepIfAsked()
    }

    /// The first open on an install asks for the phone's location by itself while the member's location is on.
    private func leaveLocationStepIfAsked() throws {
        let notNow = elements("label == %@", "Not now").firstMatch
        guard notNow.waitForExistence(timeout: 10) else { return }
        keepScreenshot("location-asked-at-first-open")
        try tap("Not now")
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
        // On a fresh phone it asks for the location, and the question would stay over every app until it is answered.
        let refuse = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.buttons["Don’t Allow"].firstMatch
        let asked = refuse.waitForExistence(timeout: patience / 2)
        keepScreenshot("maps-app")
        if asked { refuse.tap() }
        maps.terminate()
    }

    /// Checks that the phone's browser came over the app.
    func expectBrowser() throws {
        let browser = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        guard browser.wait(for: .runningForeground, timeout: patience) else { throw missing("The phone's browser") }
        // Safari comes up black, some time before its first page.
        _ = try shown(browser.webViews.firstMatch, "A page in the phone's browser")
        keepScreenshot("browser")
    }

    /// Keeps the screen as it is in the phone's dark and light looks, which the app follows while its theme is
    /// Automatic. Ends in the light one. A screen that draws anew for each look gets `secondsToDraw`.
    func keepInBothThemes(_ name: String, secondsToDraw: Int = 1) async throws {
        let looks: [(XCUIDevice.Appearance, String)] = [(.dark, "dark"), (.light, "light")]
        for (appearance, theme) in looks {
            XCUIDevice.shared.appearance = appearance
            try await waitForLook(appearance, theme)
            // The colours change over a moment.
            try await Task.sleep(for: .seconds(secondsToDraw))
            keepScreenshot("\(name)-\(theme)")
        }
    }

    /// Waits until the app took the look over, which a slow runner gives it seconds after the phone.
    private func waitForLook(_ appearance: XCUIDevice.Appearance, _ theme: String) async throws {
        let deadline = Date(timeIntervalSinceNow: patience)
        while Date() < deadline {
            if isScreenDark() == (appearance == .dark) { return }
            try await Task.sleep(for: .milliseconds(500))
        }
        throw missing("The \(theme) look")
    }

    /// By the page's colour at the screen's left edge, under the status bar. A panel dims a light page to a middle grey
    /// and a dark one to black.
    private func isScreenDark() -> Bool {
        guard let screen = XCUIScreen.main.screenshot().image.cgImage,
            let edge = screen.cropping(to: CGRect(x: 4, y: screen.height / 10, width: 1, height: 1))
        else { return false }
        var brightness: UInt8 = 0
        withUnsafeMutablePointer(to: &brightness) { pixel in
            let context = CGContext(
                data: pixel,
                width: 1,
                height: 1,
                bitsPerComponent: 8,
                bytesPerRow: 1,
                space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue
            )
            context?.draw(edge, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        }
        return brightness < 80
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

    /// The last match, as a panel comes after the screen it covers, which can have the same words. It is taken once it
    /// stands still: while tabs or a screen give way to others both can be there, and a tap on one that is gone by then
    /// makes XCTest refuse every later tap of the test.
    private func topmost(_ format: String, _ words: String, _ name: String) throws -> XCUIElement {
        let timeToMove: TimeInterval = 0.5
        let matches = elements(format, words)
        let deadline = Date(timeIntervalSinceNow: patience)
        var last: (count: Int, frame: CGRect)?
        while Date() < deadline {
            let count = matches.count
            let element = matches.element(boundBy: max(count - 1, 0))
            // A snapshot throws when the element is gone, where asking for its frame would fail the test.
            let frame = try? element.snapshot().frame
            if let frame, let last, last == (count, frame) { return element }
            last = frame.map { (count, $0) }
            RunLoop.current.run(until: Date(timeIntervalSinceNow: timeToMove))
        }
        throw missing("\(name) standing still")
    }

    /// Taps a control Compose draws. XCTest can take one in plain sight for covered, and its own tap then fails for
    /// good: every later tap of the test is refused. So such a control is touched where it is.
    private func touch(_ element: XCUIElement, _ name: String) throws {
        if element.isHittable {
            element.tap()
            return
        }
        let frame = element.frame
        guard !frame.isEmpty, app.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) else {
            throw missing("\(name) on the visible part of the screen")
        }
        tapMiddle(element)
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

    /// Touches the screen where the element is, also when XCTest takes it for covered, as it can what a system sheet
    /// shows: the sheet runs outside the app.
    private func tapMiddle(_ element: XCUIElement) {
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    /// A button of a system sheet, whose label differs between iOS versions, once it can be used.
    private func systemButton(_ labels: String...) throws -> XCUIElement {
        let buttons = app.buttons.matching(NSPredicate(format: "label IN %@ AND enabled == true", labels))
        return try shown(buttons.firstMatch, "The system's “\(labels.joined(separator: "” or “"))”")
    }

    /// A button of a question iOS asks outside the app.
    private func springboardButton(_ labels: [String]) -> XCUIElement {
        XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons
            .matching(NSPredicate(format: "label IN %@", labels)).firstMatch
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
        // What the screen had instead, iOS's own questions too, for the run's log.
        print(app.debugDescription)
        print(XCUIApplication(bundleIdentifier: "com.apple.springboard").debugDescription)
        return NotShown(description: "\(name) didn't show")
    }

    private struct NotShown: Error, CustomStringConvertible {
        let description: String
    }
}
