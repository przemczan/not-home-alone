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
    }

    /// A live-updates socket the app asked for.
    struct Socket: Decodable {
        /// Whether the session's token came in the `Authorization` header.
        let bearer: Bool
        let opened: Bool
        let closed: Bool
    }

    private struct Nothing: Decodable {}

    private let origin = URL(string: "http://127.0.0.1:8473")!

    func family() async throws -> Family { try await send("GET", "/family") }

    func items() async throws -> [String] { try await send("GET", "/items") }

    func sockets() async throws -> [Socket] { try await send("GET", "/sockets") }

    /// Another member adds an item to the family's list.
    func addItem(_ name: String) async throws {
        let _: Nothing = try await send("POST", "/items", body: ["name": name])
    }

    /// Whether anything answers at the server's address.
    func setReachable(_ reachable: Bool) async throws {
        let _: Nothing = try await send("POST", "/connection", body: ["open": reachable])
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
