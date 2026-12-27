import XCTest

/// Today and every module, by a member who is signed in: what the family has there shows, and something is done with it.
/// Files, the map and sharing a location have journeys of their own. Each part starts the app anew, so that one that
/// fails doesn't stop the next.
@MainActor
struct ModulesJourney {
    let robot: AppRobot
    let family: FamilyServer.Family

    func run() async {
        await robot.part("The automatic theme", robot.followPhoneTheme)
        await robot.part("Today", useToday)
        await robot.part("Shopping", useShopping)
        await robot.part("Notes", useNotes)
        await robot.part("Tasks", useTasks)
        await robot.part("Rewards", useRewards)
        await robot.part("Calendar", useCalendar)
        await robot.part("Chat", useChat)
        await robot.part("Documents", useDocuments)
        await robot.part("Location", useLocation)
        await robot.part("Notifications", useNotifications)
        await robot.part("Profile", useProfile)
        await robot.part("Settings", useSettings)
        await robot.part("About", readAbout)
        await robot.part("Members", openMembers)
    }

    private func useToday() async throws {
        try robot.openMainScreen("Today")
        try robot.find(containing: family.mapMember)
        try await robot.keepInBothThemes("today")
        try robot.scroll(to: "Book the car service")
        try await robot.keepInBothThemes("today-tasks")
    }

    private func useShopping() async throws {
        try robot.openMainScreen("Shopping")
        try robot.find(containing: family.list)
        try await robot.keepInBothThemes("shopping-lists")
        try robot.tap(containing: "Jan's birthday")
        try robot.find(containing: "Candles")
        try robot.submit("Party hats", in: "Add an item")
        try robot.find(containing: "Party hats")
        try robot.hideKeyboard()
        try robot.tick("Balloons")
        try await robot.keepInBothThemes("shopping-list")
        try robot.scroll(to: "Bought")
        try robot.tap(containing: "Bought")
        try robot.find(containing: "Paper plates")
    }

    private func useNotes() async throws {
        try openModule("Notes")
        try robot.find(containing: "Wi-Fi for guests")
        try await robot.keepInBothThemes("notes")
        try robot.tap(containing: "Holiday packing")
        try robot.find(containing: "For the week at the seaside.")
        try robot.tick("Passports")
        try await robot.keepInBothThemes("note")
        robot.swipeBack()
        try robot.submit("Books to read", in: "Find or add a note")
        // Return opens a new note with the words as its title, ready for its text.
        try robot.find("Done writing")
        try robot.typeInFocusedField("Two for the train")
        // The first swipe leaves only the keyboard, the second the note, which is made then.
        try robot.hideKeyboard()
        try robot.find("Done writing")
        robot.keepScreenshot("note-new")
        robot.swipeBack()
        try robot.find(containing: "Wi-Fi for guests")
        try robot.find(containing: "Books to read")
        robot.keepScreenshot("note-added")
    }

    private func useTasks() async throws {
        try openModule("Tasks")
        try robot.find(containing: "Book the car service")
        try await robot.keepInBothThemes("tasks")
        try robot.submit("Water the plants", in: "Find or add a task")
        try robot.find(containing: "Water the plants")
        try robot.hideKeyboard()
        try robot.tick("Book the car service")
        robot.keepScreenshot("task-done")

        robot.start()
        try openModule("Tasks")
        try robot.tap(containing: "Buy a present for Grandma")
        try robot.find(containing: "Ask Grandpa for ideas")
        try await robot.keepInBothThemes("task")
    }

    private func useRewards() async throws {
        try openModule("Tasks")
        try robot.tap("More options")
        try robot.tap(containing: "Points and rewards")
        try robot.find(containing: "Cinema trip")
        try await robot.keepInBothThemes("points")
        // A Parent changes a reward here; a Child buys it.
        try robot.tap(containing: "Cinema trip")
        try robot.find("Save the reward")
        try await robot.keepInBothThemes("reward")
    }

    private func useCalendar() async throws {
        for view in ["Agenda", "Week", "Month", "Day"] {
            try robot.openMainScreen("Calendar")
            try robot.tap("More options")
            try robot.tap(view)
            // The panel with the views, as no screen under it names one.
            try robot.expectGone(containing: "Agenda")
            try await robot.keepInBothThemes("calendar-\(view.lowercased())")
            robot.start()
        }
        // On the Day, which the app remembers.
        try robot.openMainScreen("Calendar")
        try robot.tap(containing: "Dinner with Grandma")
        try robot.find("Edit the event")
        try await robot.keepInBothThemes("calendar-event")
    }

    private func useChat() async throws {
        try robot.openMainScreen("Chat")
        try robot.find(containing: "General")
        try await robot.keepInBothThemes("chats")
        try robot.tap(containing: "Jan's birthday")
        try robot.find(containing: "Can the cake have sprinkles?")
        // Return adds a line here, as on Android.
        try robot.write("Lots of them!", in: "Message")
        try robot.tap("Send")
        try robot.find(containing: "Lots of them!")
        try await robot.keepInBothThemes("chat")
    }

    private func useDocuments() async throws {
        try openModule("Documents")
        try robot.find(containing: family.document)
        try await robot.keepInBothThemes("documents")
        try robot.tap(containing: "Vaccination card")
        try robot.find(containing: "vaccinations.pdf")
        try await robot.keepInBothThemes("document")
    }

    private func useLocation() async throws {
        try openModule("Location")
        try robot.find(containing: family.mapMember)
        // The map says nothing when it has drawn itself, and each look has a map of its own.
        try await robot.keepInBothThemes("location", secondsToDraw: 10)
    }

    private func useNotifications() async throws {
        try openModule("Notifications")
        try robot.find(containing: "mentioned you")
        try robot.find(containing: "gave you a task")
        try await robot.keepInBothThemes("notifications")
        try robot.tap("Mark all as read")
        try robot.expectGone(containing: "Mark all as read")
    }

    private func useProfile() async throws {
        try openModule("profile and sign-out")
        try robot.find("Sign-in methods")
        try await robot.keepInBothThemes("profile")
        try robot.tap(containing: "Sign-in methods")
        try robot.find(containing: "With your username")
        try await robot.keepInBothThemes("sign-in-methods")
        try robot.tap(containing: "Add another way to sign in")
        try robot.find(containing: "Authenticator app")
        try await robot.keepInBothThemes("add-sign-in-method")
    }

    /// Push has no way to an iPhone yet, and the app says so rather than asking for a permission it can't use.
    private func useSettings() async throws {
        try robot.openSettings()
        try await robot.keepInBothThemes("settings")
        try robot.scroll(to: "Notifications")
        try robot.tap(containing: "Notifications")
        try robot.find(containing: "Not available on iOS yet")
        try await robot.keepInBothThemes("settings-notifications")
    }

    /// An iPhone's app comes from Xcode, so nothing in it offers to fetch a newer one.
    private func readAbout() async throws {
        try robot.openSettings()
        try robot.scroll(to: "About NotHomeAlone")
        try robot.tap(containing: "About NotHomeAlone")
        try robot.find(containing: "By building it again in Xcode")
        XCTAssertFalse(robot.isShown("Check for updates"), "The app offers an update it can't fetch")
        try await robot.keepInBothThemes("about")
        try robot.scroll(to: "Licences")
        try robot.tap(containing: "Licences")
        try robot.submit("MapLibre", in: "Find a library")
        try robot.find(containing: "MapLibre")
        try await robot.keepInBothThemes("licences")
    }

    private func openMembers() async throws {
        try robot.openSettings()
        try robot.scroll(to: "Members")
        try robot.tap(containing: "Members")
        try robot.find(containing: "Jan")
        try await robot.keepInBothThemes("members")
    }

    /// Opens a row of More.
    private func openModule(_ row: String) throws {
        try robot.openMore()
        try robot.tap(containing: row)
    }
}
