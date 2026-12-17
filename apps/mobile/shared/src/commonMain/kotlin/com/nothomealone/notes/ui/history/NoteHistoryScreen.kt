package com.nothomealone.notes.ui.history

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.notes.data.NoteVersion
import com.nothomealone.notes.data.NoteVersionKind
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.notes.data.isNoteNotFound
import com.nothomealone.notes.ui.NotesSectionTitle
import com.nothomealone.notes.ui.notesFailureText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_date_and_time
import com.nothomealone.resources.mobile_dates_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.resources.notes_history_current
import com.nothomealone.resources.notes_history_description
import com.nothomealone.resources.notes_history_empty
import com.nothomealone.resources.notes_history_load_failed
import com.nothomealone.resources.notes_history_restored_from
import com.nothomealone.resources.notes_history_title
import com.nothomealone.resources.notes_history_version
import com.nothomealone.resources.notes_history_versions
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_list_saved_at
import com.nothomealone.resources.notes_list_title
import com.nothomealone.resources.notes_note_unknown_member
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.memberColor
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.text.shortMonthName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * A note's version history (design 8.5), pushed from the note's overflow: [NoteHistoryScreenContent] wired
 * to [viewModel]. A restore goes back to the note, which shows the version brought back; a failed one says
 * why on the snackbar.
 */
@Composable
fun NoteHistoryScreen(
    noteId: String,
    navigator: ShellNavigator,
    viewModel: NoteHistoryViewModel = koinViewModel(key = "note-history-$noteId") { parametersOf(noteId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    val clock = koinInject<Clock>()
    LaunchedEffect(viewModel, snackbar) {
        viewModel.failures.collect { cause -> launch { snackbar.show(getString(notesFailureText(cause))) } }
    }
    NoteHistoryScreenContent(
        uiState = uiState,
        version = viewModel::version,
        guard = guard,
        snackbar = snackbar,
        now = clock.now(),
        actions =
            NoteHistoryActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRestore = { versionId -> viewModel.restore(versionId, onRestored = navigator::back) },
            ),
    )
}

/** What the history's controls do: [NoteHistoryScreen] wires them; tests pass only those they follow. */
internal class NoteHistoryActions(
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    /** The dialog's "Restore", for the version by its id, once online. */
    val onRestore: (String) -> Unit = {},
)

/**
 * The history as drawn from [uiState]: the top bar with back, "History" and the note's title, then the
 * Versions, newest first, each with who saved it and when, the newest marked Current. A tap opens the
 * version in a sheet, loaded through [version]. A note the member may not open (not found) is
 * [NotAvailableScreen], as on the note screen.
 */
@Composable
internal fun NoteHistoryScreenContent(
    uiState: NoteHistoryUiState,
    version: (String) -> Flow<LoadState<NoteVersion>>,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    now: Instant,
    actions: NoteHistoryActions,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    val noteState = uiState.note
    if (noteState is LoadState.Error && isNoteNotFound(noteState.cause)) {
        NotAvailableScreen(title = stringResource(Res.string.notes_list_title), onBack = actions.onBack, modifier = modifier)
        return
    }
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState()
    // Kept once the sheet closes, so it slides away with its version still in it.
    var opened by remember { mutableStateOf<NoteVersionSummary?>(null) }
    val note = uiState.loadedNote
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TopBar(
                title = stringResource(Res.string.notes_history_title),
                subtitle = note?.let { it.title.ifBlank { stringResource(Res.string.notes_untitled) } },
                navigation = { TopBarBackButton(onClick = actions.onBack) },
                modifier = Modifier.fillMaxWidth(),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.versions,
                    errorTitle = stringResource(Res.string.notes_history_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { HistorySkeleton() },
                    timeZone = timeZone,
                ) { versions ->
                    VersionList(
                        versions = versions,
                        members = uiState.members,
                        now = now,
                        timeZone = timeZone,
                        onOpen = { summary ->
                            opened = summary
                            scope.launch { sheet.show() }
                        },
                    )
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        NoteVersionSheet(
            state = sheet,
            summary = opened,
            version = version,
            savedLine = { savedLine(it, uiState.members, now, timeZone) },
            current = opened?.id == uiState.currentVersionId,
            mayRestore = opened?.let(uiState::mayRestore) == true,
            restoring = uiState.restoring,
            guard = guard,
            onRestore = actions.onRestore,
        )
    }
}

/** The Versions heading, what the history keeps, and a row per version, or "There are no versions yet." */
@Composable
private fun VersionList(
    versions: List<NoteVersionSummary>,
    members: List<Member>,
    now: Instant,
    timeZone: TimeZone,
    onOpen: (NoteVersionSummary) -> Unit,
) {
    Column(
        modifier =
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .windowInsetsPadding(WindowInsets.navigationBars)
                .padding(bottom = NhaSpacing.space4),
    ) {
        NotesSectionTitle(Res.string.notes_history_versions)
        Text(
            text = stringResource(if (versions.isEmpty()) Res.string.notes_history_empty else Res.string.notes_history_description),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space2),
        )
        versions.forEachIndexed { index, summary ->
            VersionRow(
                summary = summary,
                current = index == 0,
                savedBy = members.find { it.id == summary.savedBy },
                line = savedLine(summary, members, now, timeZone),
                onClick = { onOpen(summary) },
            )
        }
    }
}

/** `.row`: who saved it, "Version n" with Current on the newest, and the saved line; the others open with a chevron. */
@Composable
private fun VersionRow(
    summary: NoteVersionSummary,
    current: Boolean,
    savedBy: Member?,
    line: String,
    onClick: () -> Unit,
) {
    ListRow(
        title = stringResource(Res.string.notes_history_version, summary.number.toString()),
        supportingText = line,
        leading = { SaverAvatar(savedBy) },
        trailing = {
            if (current) {
                Badge(text = stringResource(Res.string.notes_history_current), tone = BadgeTone.Accent)
            } else {
                ListRowChevron()
            }
        },
        onClick = onClick,
        modifier = Modifier.testTag("note-version-${summary.id}"),
    )
}

/** The saver's avatar, or the initials of "someone no longer in the family" in the neutral colour. */
@Composable
private fun SaverAvatar(member: Member?) {
    Avatar(
        name = member?.displayName ?: stringResource(Res.string.notes_note_unknown_member),
        color = memberColor(member?.colour),
        size = AvatarSize.Sm,
        photoUrl = member?.avatarUrl,
    )
}

/**
 * Who saved a version and when, as "Anna, 15 Dec, 09:15"; a restore says first which version it brought
 * back: "Restored version 8 · Anna, 13 Dec, 18:02".
 */
@Composable
internal fun savedLine(
    summary: NoteVersionSummary,
    members: List<Member>,
    now: Instant,
    timeZone: TimeZone,
): String {
    val name = members.find { it.id == summary.savedBy }?.displayName ?: stringResource(Res.string.notes_note_unknown_member)
    val saved = stringResource(Res.string.notes_list_saved_at, name, savedWhen(summary.savedAt, now, timeZone))
    val restoredFrom = summary.restoredFromNumber
    if (summary.kind != NoteVersionKind.Restore || restoredFrom == null) return saved
    return "${stringResource(Res.string.notes_history_restored_from, restoredFrom.toString())} · $saved"
}

/** "15 Dec, 09:15", with the year once it isn't this year's: "15 Dec 2025, 09:15". */
@Composable
private fun savedWhen(
    instant: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val moment = instant.toLocalDateTime(timeZone)
    val month = stringResource(shortMonthName(moment.month))
    val day =
        if (moment.year == now.toLocalDateTime(timeZone).year) {
            stringResource(Res.string.mobile_notifications_day_and_month, moment.day.toString(), month)
        } else {
            stringResource(Res.string.mobile_dates_date, moment.day.toString(), month, moment.year.toString())
        }
    return stringResource(Res.string.accounts_settings_mobile_date_and_time, day, clockTime(instant, timeZone))
}

/** Rows with an avatar and two lines, while the history first loads (design 11.1). */
@Composable
private fun HistorySkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            repeat(SKELETON_ROWS) {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
                    Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                    Skeleton(modifier = Modifier.fillMaxWidth(DETAIL_WIDTH).height(NhaSpacing.space3))
                }
            }
        }
    }
}

private const val SKELETON_ROWS = 5
private const val TITLE_WIDTH = 0.3f
private const val DETAIL_WIDTH = 0.6f
