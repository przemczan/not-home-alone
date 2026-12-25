import XCTest

/// Everything that takes a file in or out of the app
/// (docs/mobile-app/decisions/0036-files-photos-and-sharing-on-ios.md), by a member who is signed in. Each part starts
/// the app anew, so that one that fails doesn't stop the next.
@MainActor
struct FilesJourney {
    let server: FamilyServer
    let robot: AppRobot
    let family: FamilyServer.Family
    private let noCamera = "There's no camera to use on this phone"
    /// The ones test-in-simulator.sh adds to the Simulator: a turned JPEG, and a HEIC, both 240 by 320 once upright.
    private let addedPhotos = 2

    func run() async {
        await part("Chat photos", sendShareAndSavePhotos)
        await part("Profile photo", changeProfilePhoto)
        await part("Opening a document", openDocument)
    }

    private func sendShareAndSavePhotos() async throws {
        try robot.tap("Chat")
        try robot.tap(containing: "General")
        try robot.tap("Send a file or a poll")
        try robot.tap(containing: "Camera")
        try robot.find(containing: noCamera)
        robot.keepScreenshot("no-camera")

        try robot.tap("Send a file or a poll")
        try robot.tap(containing: "Photos and videos")
        try robot.pickAddedPhotos(addedPhotos)
        try await server.waitUntil("Both photos are in the chat") { try await server.chatFiles().count == addedPhotos }
        let files = try await server.chatFiles()
        XCTAssertEqual(files.map(\.mediaType), ["image/jpeg", "image/jpeg"], "The HEIC wasn't sent as a JPEG")
        XCTAssertTrue(files.allSatisfy { $0.width == 240 && $0.height == 320 }, "A photo isn't upright: \(files)")

        try robot.tap(containing: "Open \(files[0].name)")
        try robot.find("Save to this phone")
        robot.keepScreenshot("sent-photo")
        try robot.tap("More options")
        try robot.tap(containing: "Share outside the app")
        try robot.closeShareSheet()
        // iOS passes the tap that closed the sheet on to the photo, which hides its title and dock at a tap.
        if !robot.isShown("Save to this phone") { try robot.tap(containing: files[0].name) }
        try robot.tap("Save to this phone")
        try robot.saveInFiles()
        try robot.find(containing: "File saved")
        robot.keepScreenshot("file-saved")
    }

    private func changeProfilePhoto() async throws {
        try robot.tap("More")
        try robot.tap(containing: "profile and sign-out")
        try robot.tap(containing: "Photo and colour")
        try robot.tap(containing: "Take a photo")
        try robot.find(containing: noCamera)

        try robot.tap(containing: "Photo and colour")
        try robot.tap(containing: "Choose a photo")
        try robot.pickAddedPhotos(1)
        try robot.find("Use this photo")
        robot.keepScreenshot("profile-photo-crop")
        try robot.tap("Turn the photo")
        robot.keepScreenshot("profile-photo-turned")
        try robot.tap("Use this photo")
        try await server.waitUntil("The member has a profile photo") { try await server.hasAvatar() }
        try robot.find(containing: "Photo and colour")
        robot.keepScreenshot("profile-photo-saved")
    }

    private func openDocument() async throws {
        try robot.tap("More")
        try robot.tap(containing: "Documents")
        try robot.tap(containing: family.document)
        try robot.tap(containing: family.documentFile)
        try robot.closePreview()
        try robot.find(containing: family.documentFile)
    }

    private func part(_ name: String, _ steps: @MainActor () async throws -> Void) async {
        robot.start()
        do {
            try await steps()
        } catch {
            XCTFail("\(name): \(error)")
        }
    }
}
