package com.nothomealone.chat

import com.nothomealone.shell.ShellNavigator

/** Keeps where a screen went, in order; [beneath] are the routes under it, which it can go back to. */
class FakeShellNavigator(
    private val beneath: List<Any> = emptyList(),
) : ShellNavigator {
    val went = mutableListOf<String>()

    override fun push(route: Any) {
        went += "push $route"
    }

    override fun back() {
        went += "back"
    }

    override fun backTo(route: Any): Boolean {
        if (route !in beneath) return false
        went += "back to $route"
        return true
    }

    override fun openModule(moduleKey: String) {
        went += "module $moduleKey"
    }

    override fun openNotifications() {
        went += "notifications"
    }

    override fun openLink(path: String) {
        went += "link $path"
    }
}
