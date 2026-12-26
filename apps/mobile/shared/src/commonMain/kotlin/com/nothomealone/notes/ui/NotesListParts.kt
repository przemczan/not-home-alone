package com.nothomealone.notes.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.chat.ui.listTime
import com.nothomealone.chat.ui.search.excerptOf
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.madeThroughMark
import com.nothomealone.members.Member
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.data.plainPreview
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.notes_checklist_done
import com.nothomealone.resources.notes_filing_pinned
import com.nothomealone.resources.notes_list_other_notes
import com.nothomealone.resources.notes_mobile_list_earlier
import com.nothomealone.resources.notes_mobile_list_not_loaded
import com.nothomealone.resources.notes_mobile_list_this_month
import com.nothomealone.resources.notes_mobile_list_this_week
import com.nothomealone.resources.notes_mobile_note_only_you
import com.nothomealone.resources.notes_untitled
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.wordStartRanges
import com.nothomealone.time.weekStart
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.PlaceChip
import com.nothomealone.ui.components.ROWS_WITHOUT_COUNTS
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Instant

/** What the notes lists' controls do: the screens wire them; tests pass only those they follow. */
internal class NotesListActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onBack: () -> Unit = {},
    val onOpenNote: (String) -> Unit = {},
    val onOpenPlace: (NotesPlace) -> Unit = {},
    /** A new note, named already when the member typed its [title][NoteDetails.title], in the folder shown, if any. */
    val onNewNote: (title: String?) -> Unit = {},
    val onNewChecklist: () -> Unit = {},
    /** The folder shown was deleted here: its screen closes, and the one it goes back to shows the notice. */
    val onFolderDeleted: (NotesNotice) -> Unit = {},
)

/** When the notes are read: what their times and their sections go by. */
internal class NotesClockTime(
    val now: Instant,
    val timeZone: TimeZone,
) {
    fun dateOf(instant: Instant): LocalDate = instant.toLocalDateTime(timeZone).date
}

/** The notes of a screen, or what stands in their place while they load, when they couldn't, and with none ([empty]). */
@Composable
internal fun NotesBody(
    notes: LoadState<List<NoteSummary>>,
    padding: PaddingValues,
    empty: @Composable () -> Unit,
    list: @Composable (List<NoteSummary>) -> Unit,
) {
    when (notes) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_notebook_pen,
                title = stringResource(Res.string.notes_mobile_list_not_loaded),
                text = stringResource(loadErrorReason(notes.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (notes.data.isEmpty()) empty() else list(notes.data)
        }
    }
}

/** The notes in [sections], after the row [before] them; a first section with no title keeps a little clear of what is above. */
@Composable
internal fun NotesSections(
    sections: List<RowsSection<NoteSummary>>,
    members: List<Member>,
    time: NotesClockTime,
    padding: PaddingValues,
    onOpen: (NoteSummary) -> Unit,
    onOptions: (NoteSummary) -> Unit,
    before: (@Composable () -> Unit)? = null,
) {
    val untitled = sections.first { it.rows.isNotEmpty() }.title == null
    SectionedList(
        sections = sections,
        keyOf = { it.id },
        padding = padding,
        before =
            if (before == null && !untitled) {
                null
            } else {
                {
                    Column {
                        before?.invoke()
                        if (untitled) Spacer(Modifier.height(NhaSpacing.space3))
                    }
                }
            },
        modifier = Modifier.testTag("notes-list"),
    ) { note ->
        NoteRow(note, members, time, onOpen = { onOpen(note) }, onOptions = { onOptions(note) })
    }
}

/** Every note: the pinned ones, then the others, or once there are many of those, by when they were saved last. */
@Composable
internal fun allNotesSections(
    notes: List<NoteSummary>,
    time: NotesClockTime,
): List<RowsSection<NoteSummary>> {
    val (pinned, others) = notes.partition { it.pinned }
    val pinnedSection = RowsSection("pinned", stringResource(Res.string.notes_filing_pinned), pinned)
    return listOf(pinnedSection) + placeSections(others, time, title = stringResource(Res.string.notes_list_other_notes))
}

/** The notes of one place under [title] if it has one, or once there are many, by when they were saved last. */
@Composable
internal fun placeSections(
    notes: List<NoteSummary>,
    time: NotesClockTime,
    title: String? = null,
): List<RowsSection<NoteSummary>> {
    if (notes.size <= ROWS_WITHOUT_COUNTS) return listOf(RowsSection("notes", title, notes))
    val byAge = notesByAge(notes, time)
    return listOf(
        RowsSection("this-week", stringResource(Res.string.notes_mobile_list_this_week), byAge[NoteAge.ThisWeek].orEmpty()),
        RowsSection("this-month", stringResource(Res.string.notes_mobile_list_this_month), byAge[NoteAge.ThisMonth].orEmpty()),
        RowsSection("earlier", stringResource(Res.string.notes_mobile_list_earlier), byAge[NoteAge.Earlier].orEmpty()),
    )
}

internal enum class NoteAge { ThisWeek, ThisMonth, Earlier }

/** [notes] by when they were saved last; a week that began last month is still this week. */
internal fun notesByAge(
    notes: List<NoteSummary>,
    time: NotesClockTime,
): Map<NoteAge, List<NoteSummary>> {
    val today = time.dateOf(time.now)
    val monday = weekStart(today)
    val firstOfMonth = LocalDate(today.year, today.month, 1)
    return notes.groupBy { note ->
        val saved = time.dateOf(note.updatedAt)
        when {
            saved >= monday -> NoteAge.ThisWeek
            saved >= firstOfMonth -> NoteAge.ThisMonth
            else -> NoteAge.Earlier
        }
    }
}

/**
 * A note in a list: its colour on its tile, how much of its checklist is done or else how its text starts, when it was
 * saved last, a lock while only the member sees it, and the connection it was made through. Found by a [query], it shows its text from around the match.
 */
@Composable
internal fun NoteRow(
    note: NoteSummary,
    members: List<Member>,
    time: NotesClockTime,
    onOpen: () -> Unit,
    onOptions: () -> Unit,
    query: String = "",
) {
    val title = note.title.ifBlank { stringResource(Res.string.notes_untitled) }
    val excerpt = remember(note.preview, query) { excerptOf(plainPreview(note.preview), query) }
    val hasItems = note.checklistCount > 0
    val foundInText = excerpt.marks.isNotEmpty()
    ScreenRow(
        title = title,
        titleMarks = remember(title, query) { wordStartRanges(title, query) },
        supporting =
            if (hasItems && !foundInText) {
                pluralStringResource(
                    Res.plurals.notes_checklist_done,
                    note.checklistCount,
                    note.checklistTickedCount.toString(),
                    note.checklistCount,
                )
            } else {
                excerpt.text.ifEmpty { null }
            },
        supportingMarks = if (foundInText) excerpt.marks else emptyList(),
        value = listTime(note.updatedAt, time.now, time.timeZone),
        mark = madeThroughMark(note.madeThrough, members),
        lead = {
            LeadTile(
                icon = if (hasItems) Res.drawable.ic_list_checks else Res.drawable.ic_file_text,
                colour = note.colour?.let { memberColor(it.apiValue) },
            )
        },
        trailing =
            if (note.shared) {
                null
            } else {
                {
                    Icon(
                        icon = Res.drawable.ic_lock,
                        contentDescription = stringResource(Res.string.notes_mobile_note_only_you),
                        size = NhaSpacing.space4,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                }
            },
        onOptions = onOptions,
        onClick = onOpen,
        modifier = Modifier.testTag("note-row-${note.id}"),
    )
}

/** The member's [folders], each opening its notes; [counted] says how many it holds, once there are many. */
@Composable
internal fun FolderChips(
    folders: List<NoteFolder>,
    counted: Boolean,
    onOpen: (NoteFolder) -> Unit,
) {
    ChipRow(modifier = Modifier.testTag("notes-folders")) {
        folders.forEach { folder ->
            PlaceChip(
                text = if (counted) "${folder.name} ${folder.noteCount}" else folder.name,
                icon = Res.drawable.ic_folder,
                iconColour = memberColor(folder.colour.apiValue).color,
                onClick = { onOpen(folder) },
                modifier = Modifier.testTag("notes-folder-${folder.id}"),
            )
        }
    }
}

/** [message] under [chips], which stay in reach with no notes to show, as a folder's may all be archived. */
@Composable
internal fun MessageUnderChips(
    chips: (@Composable () -> Unit)?,
    message: @Composable () -> Unit,
) {
    Column {
        chips?.invoke()
        Box(modifier = Modifier.weight(1f)) { message() }
    }
}

/** A note's address on the member's server, which Copy link copies, as the web's `/notes/<id>`. */
@Composable
internal fun rememberNoteLink(authRepository: AuthRepository = koinInject()): (NoteDetails) -> String {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val origin = (session as? SessionState.SignedIn)?.server?.origin.orEmpty()
    return { note -> "$origin/notes/${note.id}" }
}
