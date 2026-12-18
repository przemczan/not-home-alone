package com.nothomealone.tasks.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.tasks_task_points
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import org.jetbrains.compose.resources.pluralStringResource

/**
 * How many points a task gives, as a badge with coins: "10 points", or [compact], as a row shows it, the number
 * alone, which a screen reader still reads as "10 points". [accent] for the sheet, the approval card and a
 * Child's own rows, where the points matter most (designs 9.2, 9.4, 9.7).
 */
@Composable
internal fun PointsBadge(
    taskId: String,
    points: Int,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    accent: Boolean = false,
) {
    val words = pluralStringResource(Res.plurals.tasks_task_points, points, points.toString())
    Badge(
        text = if (compact) points.toString() else words,
        icon = Res.drawable.ic_coins,
        tone = if (accent) BadgeTone.Accent else BadgeTone.Neutral,
        modifier = modifier.testTag("task-points-$taskId").clearAndSetSemantics { contentDescription = words },
    )
}
