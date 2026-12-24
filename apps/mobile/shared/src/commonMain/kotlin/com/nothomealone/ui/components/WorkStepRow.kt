package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.mobile_components_work_step_done
import com.nothomealone.resources.mobile_components_work_step_failed
import com.nothomealone.resources.mobile_components_work_step_next
import com.nothomealone.resources.mobile_components_work_step_now
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** How far one step of the app's work is; screen readers read its [label]. */
enum class WorkStepState(
    internal val label: StringResource,
) {
    Done(Res.string.mobile_components_work_step_done),
    Now(Res.string.mobile_components_work_step_now),
    Next(Res.string.mobile_components_work_step_next),
    Failed(Res.string.mobile_components_work_step_failed),
}

/**
 * One step of work the app does by itself, such as signing in, in the list of all of them
 * (docs/mobile-app/ui-guidelines.md, section 7, Working): a tick once done, a turning ring while it runs.
 */
@Composable
fun WorkStepRow(
    title: String,
    state: WorkStepState,
    modifier: Modifier = Modifier,
    supporting: String? = null,
) {
    val spoken = stringResource(state.label)
    ScreenRow(
        title = title,
        supporting = supporting,
        // On the mark, as the row reads what is in it as one: around the row it would be read apart.
        lead = { Box(modifier = Modifier.semantics { stateDescription = spoken }) { WorkStepMark(state) } },
        modifier = modifier,
        wrap = largeText,
    )
}

@Composable
private fun WorkStepMark(state: WorkStepState) {
    val colors = NhaTheme.colors
    when (state) {
        WorkStepState.Done -> {
            Box(
                modifier = Modifier.size(NhaSpacing.space7).background(colors.primary, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    icon = Res.drawable.ic_check,
                    contentDescription = null,
                    size = NhaSpacing.space4Point5,
                    tint = colors.primaryForeground,
                )
            }
        }

        WorkStepState.Now -> {
            Spinner(contentDescription = null)
        }

        WorkStepState.Next -> {
            Box(Modifier.size(NhaSpacing.space7).border(NhaSpacing.space0Point5, colors.input, CircleShape))
        }

        WorkStepState.Failed -> {
            Icon(
                icon = Res.drawable.ic_circle_alert,
                contentDescription = null,
                size = NhaSpacing.space7,
                tint = colors.destructiveText,
            )
        }
    }
}
