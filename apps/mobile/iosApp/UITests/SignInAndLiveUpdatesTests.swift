import XCTest

/// The app against a real server (docs/mobile-app/decisions/0034-sign-in-and-live-updates-on-ios.md): one journey, as
/// each step needs the one before it. Run it with apps/mobile/iosApp/test-in-simulator.sh, which starts the server.
@MainActor
final class SignInAndLiveUpdatesTests: XCTestCase {
    private let server = FamilyServer()
    /// Longer than URLSession's request timeout of 60 seconds, which must not close a quiet socket.
    private let quietTime: Duration = .seconds(75)

    func testMemberSignsInAndSeesLiveUpdates() async throws {
        continueAfterFailure = false
        let family = try await server.family()
        let robot = AppRobot(self)
        robot.start()

        robot.type("\(untrusted(family.server))\n", into: "Server address")
        robot.find(containing: "doesn't trust the server's certificate")
        robot.keepScreenshot("untrusted-certificate")

        robot.tap("Server address")
        robot.app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 40) + "\(family.server)\n")
        robot.tap(containing: "Sign in in your browser")
        robot.signInInBrowser(username: family.username, password: family.password)

        robot.tap("Shopping")
        robot.tap(containing: family.list)
        robot.find(containing: "Milk")
        try await expectLiveUpdate("Bread", robot)
        robot.keepScreenshot("live-update")

        let before = try await server.sockets().count
        try await Task.sleep(for: quietTime)
        try await expectLiveUpdate("Butter", robot)
        let sockets = try await server.sockets()
        XCTAssertEqual(sockets.count, before, "The quiet socket was closed and opened again")
        XCTAssertTrue(sockets.contains { $0.opened && !$0.closed }, "No live-updates socket is open")
        XCTAssertTrue(sockets.allSatisfy(\.bearer), "A live-updates socket was asked for without the token's header")

        try await expectOfflineItemSent("Eggs", robot)

        robot.start()
        robot.tap("More")
        robot.keepScreenshot("still-signed-in")
        robot.tap(containing: "profile and sign-out")
        robot.tap(containing: "Only on this phone")
        robot.find("Sign out on this phone?")
        robot.tap("Sign out")
        robot.find(containing: "Sign in in your browser")

        robot.start()
        robot.find(containing: "Sign in in your browser")
        XCTAssertFalse(robot.isShown("More"), "The app is signed in again after signing out")
        robot.keepScreenshot("signed-out")
    }

    /// Another member's item shows on the open list, with nothing done on the phone.
    private func expectLiveUpdate(_ item: String, _ robot: AppRobot) async throws {
        XCTAssertFalse(robot.isShown(item))
        try await server.addItem(item)
        robot.find(containing: item)
    }

    /// An item added while the server doesn't answer waits on the phone, and reaches the server once it does.
    private func expectOfflineItemSent(_ item: String, _ robot: AppRobot) async throws {
        try await server.setReachable(false)
        robot.type("\(item)\n", into: "Add an item")
        robot.find(containing: "Waiting to be sent")
        robot.keepScreenshot("waiting-to-be-sent")
        try await server.setReachable(true)

        // The longest wait between two tries is a minute.
        let deadline = Date(timeIntervalSinceNow: 90)
        while try await !server.items().contains(item) {
            guard Date() < deadline else { return XCTFail("\(item) never reached the server") }
            try await Task.sleep(for: .seconds(1))
        }
    }

    /// The same server on the port whose certificate the Simulator doesn't trust.
    private func untrusted(_ server: String) -> String {
        server.replacingOccurrences(of: "8443", with: "8444")
    }
}
