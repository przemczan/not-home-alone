package com.nothomealone.location.setup

import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.shell.ShellNavigator

/**
 * What happens once the server accepts that the member's sharing goes on from the Sharing tab: a start, a resume
 * from a pause or a stop, or a first member to share with. The phone then has to send positions, which may need
 * the steps of design 6 first; [navigator] is where they push.
 */
fun interface SharingSwitchedOn {
    fun switchedOn(navigator: ShellNavigator)
}

/**
 * Design 6: the steps first while the [phone] still needs any, on [LocationSetupRoute], which starts sharing itself;
 * else [startSharing] at once.
 */
class StepsBeforeSharing(
    private val phone: PhoneSetup,
    private val startSharing: () -> Unit,
) : SharingSwitchedOn {
    override fun switchedOn(navigator: ShellNavigator) {
        if (dueSteps(phone.read()).isEmpty()) startSharing() else navigator.push(LocationSetupRoute)
    }
}
