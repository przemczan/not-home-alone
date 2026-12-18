package com.nothomealone.tasks.rewards.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_coins
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.rewards_mobile_waiting_for_approval
import com.nothomealone.resources.rewards_tabs_points
import com.nothomealone.settings.RowDivider
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.rememberResourceEnvironment
import org.jetbrains.compose.resources.stringResource

/** A section's title over its card, as the design's `.sh`: a mono overline in capitals, a heading to screen readers. */
@Composable
internal fun RewardsSectionTitle(
    title: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = title.uppercase(),
        style = NhaTheme.typography.overline,
        color = NhaTheme.colors.subtleForeground,
        modifier =
            modifier
                .fillMaxWidth()
                .padding(top = NhaSpacing.space4, bottom = NhaSpacing.space1)
                .semantics { heading() },
    )
}

/** A card of [rows], as the design's `.card.rows`, with a hairline between each two; [empty] while there are none. */
@Composable
internal fun <T> RowsCard(
    rows: List<T>,
    modifier: Modifier = Modifier,
    empty: @Composable ColumnScope.() -> Unit = {},
    row: @Composable (T) -> Unit,
) {
    Card(modifier = modifier.fillMaxWidth()) {
        if (rows.isEmpty()) empty()
        rows.forEachIndexed { index, item ->
            if (index > 0) RowDivider()
            row(item)
        }
    }
}

/** What a card says while it has nothing, as the web's empty lists: [title] and one line of [text]. */
@Composable
internal fun EmptyCardText(
    title: String,
    text: String,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.fillMaxWidth().padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        Text(text = title, style = NhaTheme.typography.label, color = NhaTheme.colors.foreground)
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    }
}

/**
 * The member's own points (design 9.5): the coins, "Points" and the total, and under it how many more points wait
 * for a Parent's approval, while any do.
 */
@Composable
internal fun PointsTotalCard(
    total: Int,
    waitingPoints: Int,
    modifier: Modifier = Modifier,
) {
    Card(modifier = modifier.fillMaxWidth().testTag("rewards-total")) {
        Column(modifier = Modifier.padding(NhaSpacing.space4), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
                IconTile(icon = Res.drawable.ic_coins, accent = true)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = stringResource(Res.string.rewards_tabs_points),
                        style = NhaTheme.typography.bodySm,
                        color = NhaTheme.colors.mutedForeground,
                    )
                    Text(text = total.toString(), style = NhaTheme.typography.metric, color = NhaTheme.colors.foreground)
                }
            }
            if (waitingPoints > 0) {
                Badge(
                    text = stringResource(Res.string.rewards_mobile_waiting_for_approval, waitingPoints.toString()),
                    tone = BadgeTone.Warning,
                    icon = Res.drawable.ic_clock,
                    modifier = Modifier.testTag("rewards-waiting-points"),
                )
            }
        }
    }
}

/** A purchase's status: Waiting in the warning tone, Given in green, Turned down plain. */
@Composable
internal fun PurchaseStatusBadge(status: PurchaseStatus) {
    val (tone, icon) =
        when (status) {
            PurchaseStatus.Waiting -> BadgeTone.Warning to Res.drawable.ic_clock
            PurchaseStatus.Given -> BadgeTone.Success to Res.drawable.ic_check
            PurchaseStatus.TurnedDown -> BadgeTone.Neutral to Res.drawable.ic_x
        }
    Badge(text = stringResource(purchaseStatusText(status)), tone = tone, icon = icon)
}

/** Shows each of [notices] on [snackbar], one after another. */
@Composable
internal fun RewardsNotices(
    notices: Flow<RewardsNotice>,
    snackbar: SnackbarHostState,
) {
    val environment = rememberResourceEnvironment()
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice -> launch { snackbar.show(rewardsNoticeText(notice).resolve(environment)) } }
    }
}

/** Cards of rows in the shape of the screen's, while it first loads (design 11.1). */
@Composable
internal fun RewardsSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space18))
            Skeleton(modifier = Modifier.fillMaxWidth(HEADING_WIDTH).height(NhaSpacing.space3))
            repeat(SKELETON_ROWS) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
                    SkeletonCircle(size = NhaSpacing.space10)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space3Point5))
                        Skeleton(modifier = Modifier.fillMaxWidth(LINE_WIDTH).height(NhaSpacing.space3))
                    }
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 4
private const val HEADING_WIDTH = 0.3f
private const val TITLE_WIDTH = 0.7f
private const val LINE_WIDTH = 0.4f
