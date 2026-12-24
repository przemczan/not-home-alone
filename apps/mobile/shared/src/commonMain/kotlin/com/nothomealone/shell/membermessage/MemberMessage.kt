package com.nothomealone.shell.membermessage

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.MemberMessageSlot
import com.nothomealone.modules.firstOfferedSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_family_map_message_failed
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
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

/**
 * Opens the messages with [memberId], called [name], or says on [snackbar] that they couldn't be opened; null while no
 * module offers them.
 */
@Composable
internal fun memberMessageAction(
    memberId: String,
    name: String,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
): (() -> Unit)? {
    val scope = rememberCoroutineScope()
    val message = rememberMemberMessage() ?: return null
    return {
        scope.launch {
            try {
                navigator.push(message.routeTo(memberId))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                snackbar.show(getString(Res.string.location_phone_family_map_message_failed, name))
            }
        }
    }
}

/** The way to write to one member another module offers, null for none, so the screen leaves it out. */
@Composable
fun rememberMemberMessage(router: MemberMessageRouter = koinInject()): MemberMessageSlot? {
    val offered by router.offered.collectAsStateWithLifecycle(null)
    return offered
}
