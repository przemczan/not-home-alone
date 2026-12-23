package com.nothomealone.tasks.rewards.ui

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_modules_not_available_title
import com.nothomealone.resources.common_modules_switched_off_body
import com.nothomealone.resources.common_modules_switched_off_title
import com.nothomealone.resources.common_not_found_back_home
import com.nothomealone.resources.ic_circle_off
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_states_go_back
import com.nothomealone.resources.mobile_states_not_available
import com.nothomealone.resources.rewards_mobile_history
import com.nothomealone.resources.rewards_name
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** Rewards was switched off while one of its screens was open: nothing of it shows but who can switch it on again. */
@Composable
internal fun RewardsSwitchedOff(
    onGoToToday: () -> Unit,
    onBack: () -> Unit,
) {
    val module = stringResource(Res.string.rewards_name)
    ClosedScreen(
        title = module,
        icon = Res.drawable.ic_circle_off,
        heading = stringResource(Res.string.common_modules_switched_off_title, module),
        text = stringResource(Res.string.common_modules_switched_off_body),
        act = stringResource(Res.string.common_not_found_back_home),
        onAct = onGoToToday,
        onBack = onBack,
    )
}

/** A link led a Child to another member's points, which only a Parent sees. */
@Composable
internal fun PointsNotAvailable(onBack: () -> Unit) =
    ClosedScreen(
        title = stringResource(Res.string.rewards_mobile_history),
        icon = Res.drawable.ic_lock,
        heading = stringResource(Res.string.common_modules_not_available_title),
        text = stringResource(Res.string.mobile_states_not_available),
        act = stringResource(Res.string.mobile_states_go_back),
        onAct = onBack,
        onBack = onBack,
    )

@Composable
private fun ClosedScreen(
    title: String,
    icon: DrawableResource,
    heading: String,
    text: String,
    act: String,
    onAct: () -> Unit,
    onBack: () -> Unit,
) {
    ScreenLayout(
        title = title,
        onBack = onBack,
        dock = { dock -> Dock(state = dock) { DockButtonRow(text = act, onClick = onAct) } },
    ) { padding -> ScreenMessage(icon = icon, title = heading, text = text, padding = padding) }
}
