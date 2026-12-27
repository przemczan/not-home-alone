import XCTest

/// The app against a real server (docs/mobile-app/decisions/0035-sign-in-and-live-updates-on-ios.md): one journey, as
/// each step needs the one before it. Run it with apps/mobile/iosApp/test-in-simulator.sh, which starts the server.
@MainActor
final class SignInAndLiveUpdatesTests: XCTestCase {
    private let server = FamilyServer()
    /// Longer than URLSession's request timeout of 60 seconds, which must not close a quiet socket.
    private let quietTime: Duration = .seconds(75)

    func testMemberSignsInAndSeesLiveUpdates() async throws {
        let family = try await server.family()
        let robot = AppRobot(self)
        robot.start()

        try robot.submit(untrusted(family.server), in: "Server address")
        try robot.find(containing: "doesn't trust the server's certificate")
        robot.keepScreenshot("untrusted-certificate")

        try robot.submit(family.server, in: "Server address")
        try robot.tap(containing: "Sign in in your browser")
        try robot.signInInBrowser(username: family.username, password: family.password)

        try robot.tap("Shopping")
        try robot.tap(containing: family.list)
        try robot.find(containing: "Milk")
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
        await FilesJourney(server: server, robot: robot, family: family).run()
        await LookAndHabitsJourney(robot: robot, family: family).run()
        let map = MapJourney(server: server, robot: robot, family: family)
        await map.run()
        if #available(iOS 16.4, *) {
            await LocationJourney(server: server, robot: robot, family: family).run()
        }

        // The map was open in the app that signs out, so its engine has the session to lose.
        robot.start()
        try await map.open("map-before-sign-out")
        try robot.openMore()
        robot.keepScreenshot("still-signed-in")
        try robot.tap(containing: "profile and sign-out")
        try robot.find("Sign-in methods")
        robot.scrollDown()
        try robot.tap(containing: "Only on this phone")
        try robot.find("Sign out on this phone?")
        robot.keepScreenshot("sign-out-question")
        try robot.tap("Sign out")
        try robot.find(containing: "Sign in in your browser")

        let tiles = try await server.mapTiles()
        XCTAssertFalse(tiles.isEmpty, "The app asked for no tile of the map")
        XCTAssertTrue(tiles.allSatisfy(\.bearer), "A tile was asked for without the token's header")

        robot.start()
        try robot.find(containing: "Sign in in your browser")
        let tilesAfter = try await server.mapTiles().count
        XCTAssertEqual(tilesAfter, tiles.count, "The app asked for a tile after signing out")
        XCTAssertFalse(robot.isShown("More"), "The app is signed in again after signing out")
        robot.keepScreenshot("signed-out")
    }

    /// Another member's item shows on the open list, with nothing done on the phone.
    private func expectLiveUpdate(_ item: String, _ robot: AppRobot) async throws {
        XCTAssertFalse(robot.isShown(item))
        try await server.addItem(item)
        try robot.find(containing: item)
    }

    /// An item added while the server doesn't answer waits on the phone, and reaches the server once it does.
    private func expectOfflineItemSent(_ item: String, _ robot: AppRobot) async throws {
        try await server.setReachable(false)
        try robot.submit(item, in: "Add an item")
        try robot.find(containing: "Waiting to be sent")
        robot.keepScreenshot("waiting-to-be-sent")
        try await server.setReachable(true)
        try await server.waitUntil("\(item) is on the server's list") { try await server.items().contains(item) }
    }

    /// The same server on the port whose certificate the Simulator doesn't trust.
    private func untrusted(_ server: String) -> String {
        server.replacingOccurrences(of: "8443", with: "8444")
    }
}
