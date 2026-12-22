package com.nothomealone.shell.membermessage

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.MemberMessageSlot
import com.nothomealone.modules.firstOfferedSlot
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject

/**
 * The shell's routing of the way to write to one member
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md): what a person's screen is
 * offered, live as the modules and the member's permissions change. It names no module.
 */
class MemberMessageRouter(
    private val enabledModules: EnabledModules,
) {
    val offered: Flow<MemberMessageSlot?> =
        enabledModules.access
            .map { access -> firstOfferedSlot(enabledModules.registered, access, MemberMessageSlot::needs) { it.memberMessage } }
            .distinctUntilChanged()
}

/** The way to write to one member another module offers, null for none, so the screen leaves it out. */
@Composable
fun rememberMemberMessage(router: MemberMessageRouter = koinInject()): MemberMessageSlot? {
    val offered by router.offered.collectAsStateWithLifecycle(null)
    return offered
}
