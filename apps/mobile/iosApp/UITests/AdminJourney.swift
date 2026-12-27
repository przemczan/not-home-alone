import XCTest

/// The screens only an admin has, by one who is signed in. Each part starts the app anew, so that one that fails
/// doesn't stop the next.
@MainActor
struct AdminJourney {
    let robot: AppRobot

    func run() async {
        await robot.part("The automatic theme", robot.followPhoneTheme)
        await robot.part("Members", openMembers)
        await robot.part("Family settings", openFamilySettings)
        await robot.part("Backups", openBackups)
        await robot.part("Server updates", openServerUpdates)
        await robot.part("More on the web", openWeb)
    }

    private func openMembers() async throws {
        try openFamilyRow("Members")
        try robot.find(containing: "Anna")
        try await robot.keepInBothThemes("admin-members")
        try robot.tap(like: "Jan*")
        try robot.scroll(to: "What Jan may do")
        try await robot.keepInBothThemes("admin-member")
        try robot.tap(containing: "Calendar")
        try robot.find("Save the permission")
        try await robot.keepInBothThemes("admin-member-permissions")
    }

    private func openFamilySettings() async throws {
        try openFamilyRow("Name, time zone and modules")
        try robot.find("Name and time")
        try robot.find(containing: "Nowakowie")
        try await robot.keepInBothThemes("admin-family")
    }

    private func openBackups() async throws {
        try openFamilyRow("Backups")
        // Whether there is a backup yet depends on how long ago the server started, as it makes its first by itself.
        try robot.find("Off the server")
        try robot.find("Back up now")
        try await robot.keepInBothThemes("admin-backups")
    }

    private func openServerUpdates() async throws {
        try openFamilyRow("Server updates")
        try robot.expectGone(containing: "Find a setting")
        try robot.find(containing: "Server updates")
        try await robot.keepInBothThemes("admin-server-updates")
    }

    private func openWeb() async throws {
        try openFamilyRow("More on the web")
        try robot.expectBrowser()
    }

    private func openFamilyRow(_ row: String) throws {
        try robot.openSettings()
        try robot.scroll(to: row)
        try robot.tap(containing: row)
    }
}
