import Foundation
import XCTest

/// The control port of apps/mobile/scripts/ios-family-server.ts, which stands for the rest of the family and for the
/// network. The Simulator shares the Mac's loopback, so the test reaches it there.
struct FamilyServer {
    struct Family: Decodable {
        let server: String
        let username: String
        let password: String
        let list: String
        /// Who shares their location with the member.
        let mapMember: String
        /// The family's place that `mapMember` is at.
        let place: String
        /// The title of the member's own document, which has one PDF.
        let document: String
        /// The name of that PDF.
        let documentFile: String
    }

    /// The sign-in of the family's admin, who also has a second step.
    struct Admin: Decodable {
        let username: String
        let password: String
    }

    /// A file sent to the family's General conversation.
    struct ChatFile: Decodable {
        let name: String
        let mediaType: String
        /// The upright picture's.
        let width: Int?
        let height: Int?
    }

    /// A live-updates socket the app asked for.
    struct Socket: Decodable {
        /// Whether the session's token came in the `Authorization` header.
        let bearer: Bool
        let opened: Bool
        let closed: Bool
    }

    /// A tile of the family's map the app asked for.
    struct MapTile: Decodable {
        /// Whether the session's token came in the `Authorization` header.
        let bearer: Bool
        /// The answer's; nil until there is one.
        let status: Int?
    }

    /// A position the server has from the phone.
    struct Position: Decodable {
        let latitude: Double
        let longitude: Double
    }

    /// The member who signs in on the phone, as `mapMember` sees them on the map.
    struct PhoneLocation: Decodable {
        /// `sharing`, `paused`, `not-sharing` or `location-off`.
        let state: String
        /// Only while they share, once the phone sent one.
        let latest: Position?
    }

    private struct Avatar: Decodable {
        let url: String?
    }

    private struct AdminCode: Decodable {
        let code: String
    }

    private struct Nothing: Decodable {}

    private let origin = URL(string: "http://127.0.0.1:8473")!

    func family() async throws -> Family { try await send("GET", "/family") }

    func admin() async throws -> Admin { try await send("GET", "/admin") }

    /// A code for the admin's second step. Can take half a minute, until one not used before is due.
    func adminCode() async throws -> String {
        let answer: AdminCode = try await send("GET", "/admin-code")
        return answer.code
    }

    /// Ends what the sign-in sheet's browser keeps, so that it asks for a username and password again.
    func endBrowserSessions() async throws {
        let _: Nothing = try await send("POST", "/browser-sessions/end", body: [:])
    }

    func items() async throws -> [String] { try await send("GET", "/items") }

    func chatFiles() async throws -> [ChatFile] { try await send("GET", "/chat-files") }

    /// Whether the member who signs in on the phone has a profile photo.
    func hasAvatar() async throws -> Bool {
        let avatar: Avatar = try await send("GET", "/avatar")
        return avatar.url != nil
    }

    func sockets() async throws -> [Socket] { try await send("GET", "/sockets") }

    func mapTiles() async throws -> [MapTile] { try await send("GET", "/map-tiles") }

    /// Whether the server fails at every tile of the family's map.
    func setMapTilesFail(_ fail: Bool) async throws {
        let _: Nothing = try await send("POST", "/map-tiles", body: ["fail": fail])
    }

    func phoneLocation() async throws -> PhoneLocation { try await send("GET", "/phone-location") }

    /// Every position the server has from the phone, oldest first, as the member themselves sees them.
    func phoneWay() async throws -> [Position] { try await send("GET", "/phone-way") }

    /// Whether `mapMember` has the map open with the phone's member on it.
    func setWatched(_ watched: Bool) async throws {
        let _: Nothing = try await send("POST", "/watching", body: ["watch": watched])
    }

    /// Another member adds an item to the family's list.
    func addItem(_ name: String) async throws {
        let _: Nothing = try await send("POST", "/items", body: ["name": name])
    }

    /// Whether anything answers at the server's address.
    func setReachable(_ reachable: Bool) async throws {
        let _: Nothing = try await send("POST", "/connection", body: ["open": reachable])
    }

    /// Asks the server again and again, as what the phone sends takes a moment to reach it.
    /// By default for longer than the longest wait between two of the app's tries, a minute.
    @MainActor
    func waitUntil(
        _ outcome: String,
        within patience: TimeInterval = 90,
        _ happened: @MainActor () async throws -> Bool
    ) async throws {
        let deadline = Date(timeIntervalSinceNow: patience)
        while try await !happened() {
            guard Date() < deadline else { throw NeverHappened(description: "Never happened: \(outcome)") }
            try await Task.sleep(for: .seconds(1))
        }
    }

    struct NeverHappened: Error, CustomStringConvertible {
        let description: String
    }

    private func send<Answer: Decodable>(
        _ method: String,
        _ path: String,
        body: [String: Any]? = nil
    ) async throws -> Answer {
        var request = URLRequest(url: origin.appendingPathComponent(path))
        request.httpMethod = method
        request.httpBody = try body.map { try JSONSerialization.data(withJSONObject: $0) }
        let (data, response) = try await URLSession.shared.data(for: request)
        XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "\(method) \(path)")
        return try JSONDecoder().decode(Answer.self, from: data)
    }
}
