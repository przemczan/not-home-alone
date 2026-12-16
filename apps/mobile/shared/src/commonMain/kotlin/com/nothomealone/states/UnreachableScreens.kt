package com.nothomealone.states

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_modules_not_available_title
import com.nothomealone.resources.common_modules_switched_off_body
import com.nothomealone.resources.common_modules_switched_off_title
import com.nothomealone.resources.common_not_found_back_home
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_circle_off
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_states_go_back
import com.nothomealone.resources.mobile_states_not_available
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 11.13: a link led into [module], which an admin switched off. Nothing of what it pointed to shows,
 * only where the module stands and Go to Today. [onBack] returns to where the link was.
 */
@Composable
fun SwitchedOffScreen(
    module: String,
    onGoToToday: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    PushedNotice(
        title = module,
        icon = Res.drawable.ic_circle_off,
        heading = stringResource(Res.string.common_modules_switched_off_title, module),
        text = stringResource(Res.string.common_modules_switched_off_body),
        actionText = stringResource(Res.string.common_not_found_back_home),
        actionIcon = Res.drawable.ic_house,
        onAction = onGoToToday,
        onBack = onBack,
        modifier = modifier,
    )
}

/**
 * Design 11.14: a link led to [title], which this member may not open. The top bar keeps its name, so they
 * know which link it was; Go back and system back return.
 */
@Composable
fun NotAvailableScreen(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    PushedNotice(
        title = title,
        icon = Res.drawable.ic_lock,
        heading = stringResource(Res.string.common_modules_not_available_title),
        text = stringResource(Res.string.mobile_states_not_available),
        actionText = stringResource(Res.string.mobile_states_go_back),
        actionIcon = Res.drawable.ic_arrow_left,
        onAction = onBack,
        onBack = onBack,
        modifier = modifier,
    )
}

@Composable
private fun PushedNotice(
    title: String,
    icon: DrawableResource,
    heading: String,
    text: String,
    actionText: String,
    actionIcon: DrawableResource,
    onAction: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(title = title, navigation = { TopBarBackButton(onClick = onBack) }, modifier = Modifier.fillMaxWidth())
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.navigationBars),
        ) {
            EmptyState(
                icon = icon,
                title = heading,
                text = text,
                modifier = Modifier.fillMaxWidth(),
                action = { Button(text = actionText, onClick = onAction, leadingIcon = actionIcon) },
            )
        }
    }
}
