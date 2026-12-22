package com.nothomealone.today

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodayCard
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_app_name
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.resources.mobile_today_empty_nothing_needs_attention
import com.nothomealone.resources.mobile_today_empty_open_calendar
import com.nothomealone.resources.mobile_today_empty_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock

/** Today's route, the shell's first tab root. */
@Serializable
data object TodayRoute

/**
 * Today (design 3.1): the logo and the family's name, the date and a greeting, then the Today card of each
 * enabled module that has something to show; with none, the empty state of design 11.2.
 */
@Composable
fun TodayScreen(
    navigator: ShellNavigator,
    enabledModules: EnabledModules = koinInject(),
    authRepository: AuthRepository = koinInject(),
    clock: Clock = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    // Each minute, so the date and the greeting move on while Today stays open, overnight too.
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val signedIn = session as? SessionState.SignedIn ?: return
    val enabled by enabledModules.entries.collectAsStateWithLifecycle(emptyList())
    TodayContent(
        familyName = signedIn.family.name,
        memberName = signedIn.member.displayName,
        now = now.toLocalDateTime(TimeZone.currentSystemDefault()),
        enabled = enabled,
        navigator = navigator,
    )
}

/**
 * Today as drawn for [enabled]: the cards whose [TodayCard.hasContent] isn't false, a card still loading drawn
 * with its skeleton; once every card's is false, or with no card, "Nothing for today" instead.
 */
@Composable
internal fun TodayContent(
    familyName: String?,
    memberName: String,
    now: LocalDateTime,
    enabled: List<ModuleEntry>,
    navigator: ShellNavigator,
) {
    val cards =
        enabled.mapNotNull { it.todayCard }.filter { card ->
            key(card) { card.hasContent().collectAsStateWithLifecycle().value != false }
        }
    val snackbar = rememberSnackbarHostState()
    Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TabRootTopBar(title = familyName ?: stringResource(Res.string.common_app_name), logo = true)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            Column(
                modifier =
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(NhaSpacing.space4),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            ) {
                TodayHeading(memberName = memberName, now = now)
                if (cards.isEmpty()) {
                    NothingForToday(onOpenCalendar = calendarOpener(enabled, navigator))
                } else {
                    CompositionLocalProvider(LocalTodaySnackbar provides snackbar) {
                        cards.forEach { it.Content(navigator) }
                    }
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/**
 * Today's snackbar, above the bottom bar, for a card whose action can be undone, such as a task ticked on Tasks'
 * card (design 11.11); null outside Today.
 */
val LocalTodaySnackbar = staticCompositionLocalOf<SnackbarHostState?> { null }

/** "Tuesday 15 December" over "Good morning, Anna". */
@Composable
private fun TodayHeading(
    memberName: String,
    now: LocalDateTime,
) {
    val date = now.date
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Text(
            text =
                stringResource(
                    Res.string.mobile_today_date,
                    stringResource(weekdayName(date.dayOfWeek)),
                    date.day.toString(),
                    stringResource(monthName(date.month)),
                ),
            style = NhaTheme.typography.overline,
            color = NhaTheme.colors.subtleForeground,
        )
        Text(
            text = stringResource(greetingAt(now.time).text, greetingName(memberName)),
            style = NhaTheme.typography.pageTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
    }
}

/** Design 11.2: nothing needs your attention, with the way to the calendar while it is on. */
@Composable
private fun NothingForToday(onOpenCalendar: (() -> Unit)?) {
    EmptyState(
        icon = Res.drawable.ic_sun,
        title = stringResource(Res.string.mobile_today_empty_title),
        text = stringResource(Res.string.mobile_today_empty_nothing_needs_attention),
        modifier = Modifier.fillMaxWidth(),
        action =
            onOpenCalendar?.let {
                {
                    Button(
                        text = stringResource(Res.string.mobile_today_empty_open_calendar),
                        onClick = it,
                        variant = ButtonVariant.Secondary,
                        leadingIcon = Res.drawable.ic_calendar,
                    )
                }
            },
    )
}

private fun calendarOpener(
    enabled: List<ModuleEntry>,
    navigator: ShellNavigator,
): (() -> Unit)? =
    if (enabled.any { it.key == ModuleKeys.CALENDAR }) {
        { navigator.openModule(ModuleKeys.CALENDAR) }
    } else {
        null
    }
