package com.nothomealone.calendar.ui.birthdays

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.CalendarEventCommentsRoute
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.ui.FAB_ROOM
import com.nothomealone.calendar.ui.SectionHeader
import com.nothomealone.calendar.ui.components.BirthdayRow
import com.nothomealone.calendar.ui.components.BirthdayRowStyle
import com.nothomealone.calendar.ui.components.birthdayTag
import com.nothomealone.calendar.ui.components.monthTitle
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventSheets
import com.nothomealone.calendar.ui.event.rememberEventSheetsState
import com.nothomealone.calendar.ui.openMemberProfile
import com.nothomealone.calendar.view.BirthdayMonth
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_add
import com.nothomealone.resources.calendar_birthdays_load_failed
import com.nothomealone.resources.calendar_birthdays_mobile_none_hint
import com.nothomealone.resources.calendar_birthdays_none
import com.nothomealone.resources.calendar_birthdays_upcoming
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_plus
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ExtendedFab
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Upcoming birthdays, pushed from Today's card and the calendar's overflow: [UpcomingBirthdaysContent] wired to
 * [viewModel], with the event sheets it opens. A profile birthday opens the member's profile, where it is
 * changed; a Birthday event its sheet (design 10.6) at that occurrence. "Add birthday" opens the form (10.7) on a
 * new Birthday, all day and every year.
 */
@Composable
fun UpcomingBirthdaysScreen(
    navigator: ShellNavigator,
    viewModel: UpcomingBirthdaysViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val sheets = rememberEventSheetsState()
    UpcomingBirthdaysContent(
        uiState = uiState,
        onBack = navigator::back,
        onOpen = { birthday ->
            when (birthday) {
                is UpcomingBirthday.Profile -> openMemberProfile(navigator, birthday.memberId, uiState.permissions.memberId)
                is UpcomingBirthday.Event -> sheets.open(ViewTarget.Event(birthday.eventId, birthday.occurrence))
            }
        },
        onAdd = { sheets.startForm(EventFormRequest.New(category = EventCategory.Birthday)) },
        onRefresh = viewModel::refresh,
    )
    EventSheets(
        state = sheets,
        shownZone = viewModel.zone,
        navigator = navigator,
        onOpenComments = { navigator.push(CalendarEventCommentsRoute(it.eventId, it.occurrence)) },
    )
}

/**
 * Upcoming birthdays as drawn from [uiState]: the top bar with Back, then the birthdays of the 12 months from
 * today under their month, each "Today", "Tomorrow" or its day, with "Turns 12" when the year is known. A pull
 * loads them again. With edit, "Add birthday" stands at the bottom.
 */
@Composable
internal fun UpcomingBirthdaysContent(
    uiState: UpcomingBirthdaysUiState,
    onBack: () -> Unit,
    onOpen: (UpcomingBirthday) -> Unit,
    onAdd: () -> Unit,
    onRefresh: suspend () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.calendar_birthdays_upcoming),
            navigation = { TopBarBackButton(onClick = onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.months,
                errorTitle = stringResource(Res.string.calendar_birthdays_load_failed),
                onRetry = onRefresh,
                skeleton = { BirthdaysSkeleton() },
                isEmpty = { it.isEmpty() },
                empty = { NoBirthdays() },
            ) { months ->
                // The birthdays load for today, so it is known once they are.
                val today = uiState.today ?: return@ScreenState
                RefreshableLists(onRefresh = onRefresh) {
                    BirthdayMonths(months = months, today = today, uiState = uiState, onOpen = onOpen)
                }
            }
            if (uiState.permissions.mayEdit) {
                ExtendedFab(
                    icon = Res.drawable.ic_plus,
                    text = stringResource(Res.string.calendar_birthdays_add),
                    onClick = onAdd,
                    modifier = Modifier.align(Alignment.BottomEnd).padding(NhaSpacing.space4).testTag("birthdays-add"),
                )
            }
        }
    }
}

@Composable
private fun BirthdayMonths(
    months: List<BirthdayMonth>,
    today: LocalDate,
    uiState: UpcomingBirthdaysUiState,
    onOpen: (UpcomingBirthday) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize().testTag("birthdays-list"),
        contentPadding = PaddingValues(bottom = FAB_ROOM),
    ) {
        months.forEach { month ->
            item(key = "${month.year}-${month.month}") {
                SectionHeader(
                    title = monthTitle(month.year, month.month),
                    modifier = Modifier.testTag("birthdays-month-${month.year}-${month.month.number}"),
                )
            }
            items(month.birthdays, key = ::birthdayTag) { birthday ->
                BirthdayRow(
                    birthday = birthday,
                    today = today,
                    member = (birthday as? UpcomingBirthday.Profile)?.let { uiState.members[it.memberId] },
                    style = BirthdayRowStyle.Dated,
                    onClick = onOpen,
                )
            }
        }
    }
}

@Composable
private fun NoBirthdays() {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
        EmptyState(
            icon = Res.drawable.ic_cake,
            title = stringResource(Res.string.calendar_birthdays_none),
            text = stringResource(Res.string.calendar_birthdays_mobile_none_hint),
            modifier = Modifier.fillMaxWidth().testTag("birthdays-none"),
        )
    }
}

@Composable
private fun BirthdaysSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth(HEADER_WIDTH).height(NhaSpacing.space3))
            repeat(SKELETON_ROWS) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
                    SkeletonCircle(size = NhaSpacing.space10)
                    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                        Skeleton(modifier = Modifier.fillMaxWidth(BODY_WIDTH).height(NhaSpacing.space3))
                    }
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 4
private const val HEADER_WIDTH = 0.3f
private const val TITLE_WIDTH = 0.5f
private const val BODY_WIDTH = 0.8f
