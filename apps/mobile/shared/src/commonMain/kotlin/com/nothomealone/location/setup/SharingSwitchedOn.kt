package com.nothomealone.location.setup

import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.shell.ShellNavigator

/**
 * What happens once the server accepts that the member's sharing goes on: a start, a resume
 * from a pause or a stop, or a first member to share with. The phone then has to send positions, which may need
 * the steps of the permission set-up first; [navigator] is where they push.
 */
fun interface SharingSwitchedOn {
    /** With [everyUse], the member has the one location switch, and the steps are for all that uses their location. */
    fun switchedOn(
        navigator: ShellNavigator,
        everyUse: Boolean,
    )
}

/**
 * The permission set-up first while the [phone] still needs any, on [LocationSetupRoute], which starts sharing itself;
 * else [startSharing] at once.
 */
class StepsBeforeSharing(
    private val phone: PhoneSetup,
    private val startSharing: () -> Unit,
) : SharingSwitchedOn {
    override fun switchedOn(
        navigator: ShellNavigator,
        everyUse: Boolean,
    ) {
        if (dueSteps(phone.read()).isEmpty()) startSharing() else navigator.push(LocationSetupRoute(everyUse = everyUse))
    }
}
