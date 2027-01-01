import XCTest

/// Every module of the app, used in turn with the family of apps/mobile/scripts/ios-demo-family.ts, and every screen
/// kept in both themes (docs/mobile-app/iphone-and-ipad.md). Each test signs in by itself and ends signed out, so it
/// doesn't need the one before it.
@MainActor
final class UsingEveryModuleTests: XCTestCase {
    private let server = FamilyServer()

    func testAdminManagesFamily() async throws {
        let family = try await server.family()
        let robot = AppRobot(self)
        try await openSignIn(family, robot)
        let admin = try await server.admin()
        try await robot.signInInBrowser(username: admin.username, password: admin.password) {
            try await self.server.adminCode()
        }
        await AdminJourney(robot: robot).run()

        robot.start()
        try robot.signOut()
    }

    func testMemberUsesEveryModule() async throws {
        let family = try await server.family()
        let robot = AppRobot(self)
        try await openSignIn(family, robot)
        try await robot.signInInBrowser(username: family.username, password: family.password)
        await ModulesJourney(robot: robot, family: family).run()

        robot.start()
        try robot.signOut()
    }

    /// Opens the server's page in the sign-in sheet, which asks for a username, as nobody is signed in there.
    private func openSignIn(_ family: FamilyServer.Family, _ robot: AppRobot) async throws {
        try await server.endBrowserSessions()
        try robot.startSignedOut(at: family.server)
        try await robot.keepInBothThemes("sign-in")
        for missing in ["Sign in with a passkey", "Continue with Google"] {
            XCTAssertFalse(robot.isShown(missing), "The app offers “\(missing)”, which only the server's page can do")
        }
        try robot.tap(containing: "Continue in your browser")
    }
}
