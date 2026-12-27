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

    private struct Avatar: Decodable {
        let url: String?
    }

    private struct Nothing: Decodable {}

    private let origin = URL(string: "http://127.0.0.1:8473")!

    func family() async throws -> Family { try await send("GET", "/family") }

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

    /// Another member adds an item to the family's list.
    func addItem(_ name: String) async throws {
        let _: Nothing = try await send("POST", "/items", body: ["name": name])
    }

    /// Whether anything answers at the server's address.
    func setReachable(_ reachable: Bool) async throws {
        let _: Nothing = try await send("POST", "/connection", body: ["open": reachable])
    }

    /// Asks the server again and again, as what the phone sends takes a moment to reach it.
    @MainActor
    func waitUntil(_ outcome: String, _ happened: @MainActor () async throws -> Bool) async throws {
        // The longest wait between two of the app's tries is a minute.
        let deadline = Date(timeIntervalSinceNow: 90)
        while try await !happened() {
            guard Date() < deadline else { throw NeverHappened(description: "Never happened: \(outcome)") }
            try await Task.sleep(for: .seconds(1))
        }
    }

    private struct NeverHappened: Error, CustomStringConvertible {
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
