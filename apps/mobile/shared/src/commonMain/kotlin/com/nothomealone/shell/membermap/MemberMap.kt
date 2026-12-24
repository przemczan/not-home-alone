package com.nothomealone.shell.membermap

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.MemberMapSlot
import com.nothomealone.modules.firstOfferedSlot
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject

/**
 * The shell's routing of one member on the map
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md): what a person's screen is
 * offered, live as the modules and the member's permissions change. It names no module.
 */
class MemberMapRouter(
    private val enabledModules: EnabledModules,
) {
    val offered: Flow<MemberMapSlot?> =
        enabledModules.access
            .map { access -> firstOfferedSlot(enabledModules.registered, access, MemberMapSlot::needs) { it.memberMap } }
            .distinctUntilChanged()
}

/** The route that shows [memberId] on the map; null while no module offers it or they aren't on it, so the screen leaves it out. */
@Composable
fun rememberMemberMapRoute(
    memberId: String,
    router: MemberMapRouter = koinInject(),
): Any? {
    val offered by router.offered.collectAsStateWithLifecycle(null)
    return offered?.routeOf(memberId)
}
