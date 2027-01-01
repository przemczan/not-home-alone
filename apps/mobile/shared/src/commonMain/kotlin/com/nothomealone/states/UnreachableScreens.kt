package com.nothomealone.states

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_modules_not_available_body
import com.nothomealone.resources.common_modules_not_available_heading
import com.nothomealone.resources.common_modules_switched_off_title
import com.nothomealone.resources.common_not_found_back_home
import com.nothomealone.resources.ic_circle_off
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_states_not_open
import com.nothomealone.resources.mobile_states_switched_off
import com.nothomealone.resources.mobile_states_switched_off_text
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * A link led into [module], which an admin switched off, or it was switched off while open: nothing of it shows, only
 * who can switch it on again.
 */
@Composable
fun SwitchedOffScreen(
    module: String,
    onGoToToday: () -> Unit,
    onBack: () -> Unit,
) = ClosedScreen(
    title = module,
    status = stringResource(Res.string.mobile_states_switched_off),
    icon = Res.drawable.ic_circle_off,
    heading = stringResource(Res.string.common_modules_switched_off_title, module),
    text = stringResource(Res.string.mobile_states_switched_off_text),
    onGoToToday = onGoToToday,
    onBack = onBack,
)

/**
 * A link led to [title], which isn't open to this member. The header keeps its name, so they know which link it was;
 * the [heading] says who sees it, where that is known, and the [text] whom to ask.
 */
@Composable
fun NotAvailableScreen(
    title: String,
    onGoToToday: () -> Unit,
    onBack: () -> Unit,
    heading: String = stringResource(Res.string.common_modules_not_available_heading),
    text: String = stringResource(Res.string.common_modules_not_available_body),
) = ClosedScreen(
    title = title,
    status = stringResource(Res.string.mobile_states_not_open),
    icon = Res.drawable.ic_lock,
    heading = heading,
    text = text,
    onGoToToday = onGoToToday,
    onBack = onBack,
)

@Composable
private fun ClosedScreen(
    title: String,
    status: String,
    icon: DrawableResource,
    heading: String,
    text: String,
    onGoToToday: () -> Unit,
    onBack: () -> Unit,
) {
    ScreenLayout(
        title = title,
        status = ScreenStatus(status),
        onBack = onBack,
        dock = { dock ->
            Dock(state = dock) {
                DockButtonRow(
                    text = stringResource(Res.string.common_not_found_back_home),
                    onClick = onGoToToday,
                    icon = Res.drawable.ic_house,
                    main = false,
                )
            }
        },
    ) { padding -> ScreenMessage(icon = icon, title = heading, text = text, padding = padding) }
}
