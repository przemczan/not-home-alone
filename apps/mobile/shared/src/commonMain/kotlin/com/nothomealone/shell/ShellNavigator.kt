package com.nothomealone.shell

/**
 * How a module's screens move around the shell (docs/mobile-app/decisions/0013), so they never hold the
 * shell's NavController.
 */
interface ShellNavigator {
    /** Pushes [route] over the current tab, which keeps it in its own back stack. */
    fun push(route: Any)

    /** One back, as the system's back and the top bar's arrow. */
    fun back()

    /** Back to [route], with its arguments, when it is beneath the current screen; else stays and answers false. */
    fun backTo(route: Any): Boolean = false

    /** Puts [route] in place of the current screen, so Back doesn't land on it, as a new note once made does. */
    fun replace(route: Any) {
        back()
        push(route)
    }

    /** Opens the module of [moduleKey] at its tab root, as its tab or its More row does; one with no tab has its root pushed. */
    fun openModule(moduleKey: String)

    /** Pushes the Notifications list (design 3.2), as the bell does. */
    fun openNotifications()

    /** Opens a web path of the app, such as a notification's link: in the app when it has the screen, else on the web. */
    fun openLink(path: String)
}
