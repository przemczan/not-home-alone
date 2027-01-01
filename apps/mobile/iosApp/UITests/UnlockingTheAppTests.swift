import XCTest

/// The app lock with Face ID (docs/mobile-app/decisions/0043-app-lock.md), by a member who signs in here and ends signed
/// out. The Simulator has a face enrolled by apps/mobile/iosApp/test-in-simulator.sh, and only imitates the sensor.
@MainActor
final class UnlockingTheAppTests: XCTestCase {
    private let server = FamilyServer()

    func testMemberUnlocksWithTheirFace() async throws {
        let family = try await server.family()
        let robot = AppRobot(self)
        try await server.endBrowserSessions()
        try robot.startSignedOut(at: family.server)
        try robot.tap(containing: "Continue in your browser")
        try await robot.signInInBrowser(username: family.username, password: family.password)
        await AppLockJourney(server: server, robot: robot).run()

        robot.start()
        try robot.signOut()
    }
}

/// Each part after the first starts the app anew with the lock on, so it opens locked.
@MainActor
private struct AppLockJourney {
    let server: FamilyServer
    let robot: AppRobot

    private let lockedStatus = "NotHomeAlone is locked"

    func run() async {
        await robot.part("Switching the app lock on", switchOn)
        await robot.part("A face that doesn't match, then one that does", unlockOpenedApp)
        await robot.part("The app switcher", openAppSwitcher)
        await robot.part("Coming back to the time wheels", comeBackToTimeWheels)
        await robot.part("Switching the app lock off", switchOff)
    }

    private func switchOn() async throws {
        try openAppLockSetting()
        try robot.tap(containing: "Ask to unlock the app")
        try await server.waitUntil("The app lock is on") {
            if robot.isShown("Lock again") { return true }
            // An iPhone asks once whether the app may use Face ID, which the Simulator of iOS 26 doesn't.
            if robot.systemOffers("OK", "Allow") {
                try robot.answerSystem("OK", "Allow")
            } else {
                SimulatedFace.matching.show()
            }
            return false
        }
        try robot.tap(containing: "At once")
        robot.keepScreenshot("app-lock-setting")
    }

    private func unlockOpenedApp() async throws {
        try expectLocked()
        robot.keepScreenshot("app-lock-prompt")
        try await server.waitUntil("iOS refuses a face that doesn't match") {
            if robot.systemOffers("Cancel") { return true }
            SimulatedFace.notMatching.show()
            return false
        }
        robot.keepScreenshot("app-lock-face-refused")
        try robot.answerSystem("Cancel")
        try expectLocked()
        robot.keepScreenshot("app-lock-screen")

        // The prompt doesn't come back by itself once it was cancelled.
        try robot.tap("Unlock")
        try await unlock()
    }

    /// The cover has no words to find, so the screenshot shows whether the family's screens are hidden.
    private func openAppSwitcher() async throws {
        try await unlock()
        robot.openAppSwitcher()
        robot.keepScreenshot("app-lock-in-app-switcher")
        robot.returnToApp()
    }

    /// The wheels are a sheet of iOS's own, over the app's screens: the lock is over them too, and leaves them be.
    private func comeBackToTimeWheels() async throws {
        try await unlock()
        try robot.openMainScreen("Calendar")
        try robot.tap("New event")
        try robot.typeInFocusedField("Dentist")
        try robot.hideKeyboard()
        try robot.tap(containing: "Starts")
        try robot.tap(containing: "Another time")
        try robot.findTimeWheels()

        robot.leaveApp()
        robot.returnToApp()
        try expectLocked()
        XCTAssertFalse(robot.showsTimeWheels, "The time wheels can be reached while the app is locked")
        robot.keepScreenshot("app-lock-over-time-wheels")

        try await unlock()
        try robot.pickMinutes("45")
    }

    private func switchOff() async throws {
        try await unlock()
        try openAppLockSetting()
        try robot.find("Lock again")
        try robot.tap(containing: "Ask to unlock the app")
        try await showMatchingFace(until: "The app lock is off") { !robot.isShown("Lock again") }

        robot.start()
        try robot.find("Chat")
    }

    private func openAppLockSetting() throws {
        try robot.openSettings()
        try robot.scroll(to: "App lock")
        try robot.tap(containing: "App lock")
    }

    private func expectLocked() throws {
        try robot.find(containing: lockedStatus)
        XCTAssertFalse(robot.isShown("Chat"), "The family's screens can be reached while the app is locked")
    }

    /// Answers the prompt the locked app shows.
    private func unlock() async throws {
        try expectLocked()
        try await showMatchingFace(until: "The app is unlocked") { !robot.isShown(containing: lockedStatus) }
    }

    /// Again and again, as iOS misses a face that comes before it looks for one.
    private func showMatchingFace(until outcome: String, _ happened: @MainActor () -> Bool) async throws {
        try await server.waitUntil(outcome) {
            if happened() { return true }
            SimulatedFace.matching.show()
            return false
        }
    }
}

/// What the Simulator's menu Features › Face ID sends its sensor. The names aren't documented by Apple.
private enum SimulatedFace: String {
    case matching = "com.apple.BiometricKit_Sim.pearl.match"
    case notMatching = "com.apple.BiometricKit_Sim.pearl.nomatch"

    func show() {
        let center = CFNotificationCenterGetDarwinNotifyCenter()
        CFNotificationCenterPostNotification(center, CFNotificationName(rawValue as CFString), nil, nil, true)
    }
}
