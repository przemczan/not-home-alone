package com.nothomealone.location.setup

import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.shell.ShellNavigator

/**
 * What happens once the server accepts that the member's own reminders use their location: the phone has to send for
 * them, which may need the steps of the permission set-up first; [navigator] is where they push.
 */
fun interface OwnRemindersSwitchedOn {
    fun switchedOn(navigator: ShellNavigator)
}

/** The permission set-up first while the [phone] still needs any step, which starts sending itself; else [startSending] at once. */
class StepsBeforeOwnReminders(
    private val phone: PhoneSetup,
    private val startSending: () -> Unit,
) : OwnRemindersSwitchedOn {
    override fun switchedOn(navigator: ShellNavigator) {
        if (dueSteps(phone.read()).isEmpty()) startSending() else navigator.push(LocationSetupRoute(ownReminders = true))
    }
}
