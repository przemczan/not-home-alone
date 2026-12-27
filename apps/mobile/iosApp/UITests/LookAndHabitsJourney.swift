import XCTest

/// How the app sits on an iPhone: swiping back, the keyboard, the time wheels, the theme, large text, a hidden secret
/// and Apple's accessibility audit, by a member who is signed in. Each part starts the app anew, so that one that fails
/// doesn't stop the next.
@MainActor
struct LookAndHabitsJourney {
    let robot: AppRobot
    let family: FamilyServer.Family

    func run() async {
        await robot.part("Swiping back", swipeBack)
        await robot.part("The event form", fillEventForm)
        await robot.part("The dark theme", useDarkTheme)
        await robot.part("A secret in the app switcher", hideSecret)
        await robot.part("Accessibility audit", auditMainScreens)
        await robot.part("Large text", showLargeText)
    }

    private func swipeBack() async throws {
        try openSettings()
        try robot.tap(containing: "Theme")
        try robot.find(containing: "Only on this phone.")
        robot.swipeBack()
        try robot.expectGone(containing: "Only on this phone.")
        try robot.find(containing: "Find a setting")
        robot.swipeBack()
        try robot.expectGone(containing: "Find a setting")
    }

    private func fillEventForm() async throws {
        try robot.openMainScreen("Calendar")
        try robot.tap("New event")
        try robot.typeInFocusedField("Dentist")
        try robot.expectAboveKeyboard("Make the event")
        robot.keepScreenshot("form-above-keyboard")

        // The first swipe only puts the keyboard away, as Back does on Android.
        robot.swipeBack()
        try robot.expectNoKeyboard()
        try robot.tap(containing: "Starts")
        try robot.tap(containing: "Another time")
        // Neither a whole hour, which the form starts on, nor a time it offers.
        try robot.pickMinutes("45")
        // Not "Another time, 15:45", which opens the wheels again.
        try robot.tap(like: "Set *:45")

        try robot.find("Make the event")
        robot.swipeBack()
        try robot.find("Discard your changes?")
        robot.keepScreenshot("unsaved-changes-question")
        // Back from the question returns to the form.
        robot.swipeBack()
        try robot.find("Make the event")
        robot.swipeBack()
        try robot.tap("Discard the changes")
        try robot.expectGone(containing: "Make the event")
    }

    private func useDarkTheme() async throws {
        try openSettings()
        try robot.tap(containing: "Theme")
        try robot.tap(containing: "Dark")
        try robot.expectGone(containing: "Only on this phone.")
        robot.keepScreenshot("dark-theme")
        try robot.tap(containing: "Theme")
        try robot.tap(containing: "Automatic")
        try robot.expectGone(containing: "Only on this phone.")
    }

    /// The cover has no words to find, so the screenshot shows whether the key is hidden.
    private func hideSecret() async throws {
        try robot.openMore()
        try robot.tap(containing: "profile and sign-out")
        try robot.tap(containing: "Sign-in methods")
        try robot.tap(containing: "Add another way to sign in")
        try robot.tap(containing: "Authenticator app")
        try robot.confirmPasswordIfAsked(family.password)
        try robot.find("Or type this key")
        robot.openAppSwitcher()
        robot.keepScreenshot("secret-in-app-switcher")
        robot.returnToApp()
        try robot.find("Or type this key")
    }

    private func auditMainScreens() async throws {
        for screen in ["Today", "Shopping", "Calendar", "Chat"] {
            try robot.openMainScreen(screen)
            try robot.auditAccessibility(of: screen)
        }
        try robot.openMore()
        try robot.find(containing: "profile and sign-out")
        try robot.auditAccessibility(of: "More")
        try robot.tap(containing: "Settings")
        try robot.find(containing: "Find a setting")
        try robot.auditAccessibility(of: "Settings")
    }

    private func showLargeText() async throws {
        robot.start(largestText: true)
        try robot.find(containing: "Today")
        robot.keepScreenshot("large-text-today")
    }

    private func openSettings() throws {
        try robot.openMore()
        try robot.tap(containing: "Settings")
        try robot.find(containing: "Find a setting")
    }
}
