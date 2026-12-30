import CoreLocation
import XCTest

/// Sharing this phone's location (docs/mobile-app/decisions/0038-sharing-this-phones-location-on-ios.md), by a member
/// who is signed in and shares with `family.mapMember`, on routes the Simulator makes up. The server says what arrived.
@available(iOS 16.4, *)
@MainActor
struct LocationJourney {
    let server: FamilyServer
    let robot: AppRobot
    let family: FamilyServer.Family

    /// Stops over a kilometre apart, so that a position taken on the way between two is near neither.
    @MainActor
    private enum Stop {
        static let start = CLLocationCoordinate2D(latitude: 52.200, longitude: 20.940)
        static let withAppOpen = CLLocationCoordinate2D(latitude: 52.212, longitude: 20.940)
        static let inBackground = CLLocationCoordinate2D(latitude: 52.212, longitude: 20.965)
        static let offline = CLLocationCoordinate2D(latitude: 52.200, longitude: 20.965)
        static let afterEnd = CLLocationCoordinate2D(latitude: 52.188, longitude: 20.965)
        static let afterRest = CLLocationCoordinate2D(latitude: 52.188, longitude: 20.940)
        static let paused = CLLocationCoordinate2D(latitude: 52.176, longitude: 20.940)
        static let resumed = CLLocationCoordinate2D(latitude: 52.176, longitude: 20.965)
    }

    private let nearM: CLLocationDistance = 150
    /// Moving mode sends every 2 minutes, and a server that didn't answer is tried again after up to a minute or two.
    private let sendingTime: TimeInterval = 240
    /// Moving mode ends after 5 minutes in one place. The last position then takes up to a minute, and iOS its own
    /// time.
    private let restingTime: TimeInterval = 480

    func run() async {
        await robot.part("The permission steps", allowLocation)
        // Someone who looks at the member on the map has the phone send every 10 seconds.
        await robot.part("Someone watches") { try await server.setWatched(true) }
        await robot.part("Moving with the app open, in the background, and with no server", moveOpenThenInBackground)
        // Also when that part stopped halfway.
        await robot.part("The server can be reached again") { try await server.setReachable(true) }
        await robot.part("Moving after the app was ended", moveAfterEnd)
        await robot.part("Leaving a place after a rest", leaveAfterRest)
        await robot.part("Pausing", pause)
        await robot.part("Nobody watches") { try await server.setWatched(false) }
    }

    private func allowLocation() async throws {
        move(to: Stop.start)
        try openMap()
        try robot.tap("Allow location on this phone")

        // The disclosure and who will see the member come before iOS's own question.
        try robot.find("Turn on location")
        try robot.find(containing: "NotHomeAlone collects location data")
        try robot.find("Who will see you")
        robot.keepScreenshot("location-step-while-using")
        try robot.tap("Continue")
        try robot.answerSystem("Allow While Using App")

        try robot.find("With the app closed")
        robot.keepScreenshot("location-step-always")
        try robot.tap("Continue")
        try robot.answerSystem("Change to Always Allow")

        try robot.find(containing: family.mapMember)
        try robot.expectGone(containing: "Allow location on this phone")
        robot.keepScreenshot("location-allowed")
        try await expectSeen(at: Stop.start, "The phone's first position")
    }

    private func moveOpenThenInBackground() async throws {
        try await travel(from: Stop.start, to: Stop.withAppOpen)
        try await expectSeen(at: Stop.withAppOpen, "A position with the app open")

        robot.leaveApp()
        try await travel(from: Stop.withAppOpen, to: Stop.inBackground)
        try await expectSeen(at: Stop.inBackground, "A position with the app in the background")
        try await moveOffline()
    }

    /// What the phone took while nothing answered reaches the server later, the way between the stops included. The
    /// phone is live by now, so it keeps some.
    private func moveOffline() async throws {
        try await server.setReachable(false)
        try await travel(from: Stop.inBackground, to: Stop.offline)
        try await server.setReachable(true)
        try await expectSeen(at: Stop.offline, "A position after the server answers again")
        let onTheWay = try await positions(between: Stop.inBackground, and: Stop.offline)
        XCTAssertFalse(onTheWay.isEmpty, "What the phone took offline is lost")
    }

    /// Whether the Simulator starts an ended app for a location is not known, so that is only written down. In any
    /// case sharing goes on by itself once the member opens the app.
    private func moveAfterEnd() async throws {
        robot.app.terminate()
        try await travel(from: Stop.offline, to: Stop.afterEnd)
        do {
            try await expectSeen(at: Stop.afterEnd, "A position from the ended app")
            robot.keepNote("location-after-end", "iOS started the ended app again, and it sent its position.")
        } catch let never as FamilyServer.NeverHappened {
            robot.keepNote("location-after-end", "iOS didn't start the ended app again. \(never.description)")
        }

        robot.start()
        try await expectSeen(at: Stop.afterEnd, "A position once the app is opened again")
    }

    /// The phone rests until iOS suspends the app, and leaving wakes it.
    private func leaveAfterRest() async throws {
        try await server.setWatched(false)
        robot.leaveApp()
        let suspended = robot.app.wait(for: .runningBackgroundSuspended, timeout: restingTime)
        robot.keepNote("location-at-rest", "The resting app was \(suspended ? "" : "not ")suspended by iOS.")

        try await server.setWatched(true)
        try await travel(from: Stop.afterEnd, to: Stop.afterRest)
        try await expectSeen(at: Stop.afterRest, "A position after leaving where the phone rested")
    }

    private func pause() async throws {
        try openMap()
        try robot.tap("More options")
        try robot.tap("Paused")
        try robot.find("Pause location")
        robot.keepScreenshot("location-pause")
        try robot.tap(containing: "Pause until")
        try await server.waitUntil("The member is paused") { try await server.phoneLocation().state == "paused" }

        try await travel(from: Stop.afterRest, to: Stop.paused)
        robot.start()
        try openMap()
        try robot.find(containing: "Your location is paused until")
        robot.keepScreenshot("location-paused")

        try robot.tap("More options")
        try robot.tap("On")
        // The phone allows location by now, so the question comes without the disclosure.
        try robot.find("Turn on location?")
        robot.keepScreenshot("location-turn-on-again")
        try robot.tap("Turn on")
        try await server.waitUntil("The member shares again") { try await server.phoneLocation().state == "sharing" }
        try await travel(from: Stop.paused, to: Stop.resumed)
        try await expectSeen(at: Stop.resumed, "A position once sharing goes on")
        let whilePaused = try await positions(between: Stop.afterRest, and: Stop.paused)
        XCTAssertTrue(whilePaused.isEmpty, "The phone sent positions it took while sharing was paused")
    }

    private func openMap() throws {
        try robot.openMore()
        try robot.tap(containing: "Location")
        try robot.find(containing: family.mapMember)
    }

    private func move(to coordinate: CLLocationCoordinate2D) {
        XCUIDevice.shared.location = XCUILocation(
            location: CLLocation(
                coordinate: coordinate,
                altitude: 100,
                horizontalAccuracy: 8,
                verticalAccuracy: 8,
                timestamp: Date()
            )
        )
    }

    /// Takes 40 seconds, so that the phone keeps a few positions on the way, one each 10 seconds.
    private func travel(from start: CLLocationCoordinate2D, to end: CLLocationCoordinate2D) async throws {
        let steps = 20
        for step in 1...steps {
            let part = Double(step) / Double(steps)
            move(
                to: CLLocationCoordinate2D(
                    latitude: start.latitude + (end.latitude - start.latitude) * part,
                    longitude: start.longitude + (end.longitude - start.longitude) * part
                )
            )
            try await Task.sleep(for: .seconds(2))
        }
    }

    /// Waits until the family sees the phone at the stop. The phone wavers a few metres meanwhile, as a real one does:
    /// the Simulator tells the app of a position only when it changes.
    private func expectSeen(at stop: CLLocationCoordinate2D, _ outcome: String) async throws {
        try await server.waitUntil(outcome, within: sendingTime) {
            let aside = Int(Date().timeIntervalSince1970).isMultiple(of: 2) ? 0.00003 : 0
            move(to: CLLocationCoordinate2D(latitude: stop.latitude + aside, longitude: stop.longitude))
            guard let latest = try await server.phoneLocation().latest else { return false }
            return distance(latest, stop) < nearM
        }
    }

    /// The positions the server has from the straight way between two stops, away from both.
    private func positions(
        between start: CLLocationCoordinate2D,
        and end: CLLocationCoordinate2D
    ) async throws -> [FamilyServer.Position] {
        let length = CLLocation(latitude: start.latitude, longitude: start.longitude)
            .distance(from: CLLocation(latitude: end.latitude, longitude: end.longitude))
        return try await server.phoneWay().filter { position in
            let fromStart = distance(position, start)
            let toEnd = distance(position, end)
            return fromStart > nearM && toEnd > nearM && fromStart + toEnd < length + nearM
        }
    }

    private func distance(_ position: FamilyServer.Position, _ stop: CLLocationCoordinate2D) -> CLLocationDistance {
        CLLocation(latitude: position.latitude, longitude: position.longitude)
            .distance(from: CLLocation(latitude: stop.latitude, longitude: stop.longitude))
    }
}
