import XCTest

/// The family's map (docs/mobile-app/decisions/0041-family-map-on-ios.md), by a member who is signed in and has yet to
/// open it, as the tiles the phone keeps would hide that the server fails.
@MainActor
struct MapJourney {
    let server: FamilyServer
    let robot: AppRobot
    let family: FamilyServer.Family
    private let failed = "The map didn't load"

    func run() async {
        await robot.part("A map that can't be drawn", failAndTryAgain)
        // Also when that part stopped halfway.
        await robot.part("The map's tiles come again") { try await server.setMapTilesFail(false) }
        await robot.part("A member and their history", openMemberAndHistory)
        await robot.part("A place in the maps app", openPlaceInMaps)
        await robot.part("Check-ins", checkIn)
        await robot.part("The dark map", drawInDark)
        // Also when that part stopped halfway: the phone keeps the theme, and later tests follow the phone's look.
        await robot.part("The automatic theme again", robot.followPhoneTheme)
    }

    /// Opens the map and gives it time to draw, which nothing but a screenshot can tell.
    func open(_ screenshot: String) async throws {
        try robot.openMore()
        try robot.tap(containing: "Location")
        try robot.find(containing: family.mapMember)
        try await keepDrawnMap(screenshot)
    }

    private func failAndTryAgain() async throws {
        try await server.setMapTilesFail(true)
        try robot.openMore()
        try robot.tap(containing: "Location")
        try robot.find(containing: failed)
        robot.keepScreenshot("map-failed")

        try await server.setMapTilesFail(false)
        try robot.tap("Try again")
        try await server.waitUntil("The app has a tile of the map") {
            try await server.mapTiles().contains { $0.status == 200 }
        }
        try await keepDrawnMap("map-light")
    }

    private func openMemberAndHistory() async throws {
        try await open("map-again")
        try robot.tap(containing: family.mapMember)
        // The member's marker, as only the open one is selected.
        try robot.find(containing: "\(family.mapMember), \(family.place), selected")
        try await keepDrawnMap("map-member")

        try robot.tap("\(family.mapMember)'s history")
        try robot.tap("Open the panel")
        try robot.find(containing: "On the way")
        try await keepDrawnMap("map-history")
    }

    private func openPlaceInMaps() async throws {
        try await open("map-before-place")
        try robot.tap("More options")
        try robot.tap(containing: "Places")
        try robot.tap(containing: family.place)
        try robot.find("Edit the place")
        try await keepDrawnMap("map-place")
        try robot.tap("More options")
        try robot.tap(containing: "Open in maps")
        try robot.expectMapsApp()
    }

    /// Another member's check-in is in the family's chat. Sending one needs this phone's position.
    private func checkIn() async throws {
        try robot.tap("Chat")
        try robot.tap(containing: "General")
        try robot.find(containing: "I've arrived · At \(family.place)")
        robot.keepScreenshot("check-in-in-chat")

        robot.start()
        try await open("map-before-check-in")
        try robot.tap("Check in")
        try robot.find(containing: "I'm on my way")
        robot.keepScreenshot("check-in")
    }

    private func drawInDark() async throws {
        try robot.openMore()
        try robot.tap(containing: "Settings")
        try robot.tap(containing: "Theme")
        try robot.tap(containing: "Dark")
        // The row has the choice once the phone kept it: an app stopped sooner starts in the old theme.
        try robot.expectGone(containing: "Light")
        try robot.find(containing: "Dark")
        robot.start()
        try await open("map-dark")
    }

    private func keepDrawnMap(_ screenshot: String) async throws {
        try await Task.sleep(for: .seconds(5))
        robot.keepScreenshot(screenshot)
        XCTAssertFalse(robot.isShown(failed), "\(screenshot): the map failed")
    }
}
