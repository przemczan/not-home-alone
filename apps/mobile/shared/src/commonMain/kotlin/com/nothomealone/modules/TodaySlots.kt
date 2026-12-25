package com.nothomealone.modules

import androidx.compose.runtime.Composable
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** A module's part of Today: what is new or due there, in the shared rows. */
interface TodaySection {
    /** Its place among the other modules' sections, lowest first. */
    val order: Int

    /**
     * The section as it stands now. Today calls it on every composition, whatever the section holds, so it may
     * keep its ViewModel here. What a tick or an Undo says goes on Today's [snackbar].
     */
    @Composable
    fun content(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
    ): TodaySectionContent
}

/** What a [TodaySection] draws on Today, and what it adds to Today's options. */
class TodaySectionContent(
    val state: TodaySectionState,
    /** "Try again" after [TodaySectionState.Failed]. */
    val onRetry: suspend () -> Unit = {},
    /** What comes before every section, such as the card of the next event; null for none. */
    val first: (@Composable () -> Unit)? = null,
    /** The section's titles and rows; null for none. Rows cached before a failed load may still show. */
    val rows: (@Composable () -> Unit)? = null,
    /**
     * Says that the section didn't load, in its place, after [TodaySectionState.Failed] with no [rows]; null leaves it to
     * the status line. Today draws it only online and once another section shows, else its own message says so for all.
     */
    val failure: (@Composable () -> Unit)? = null,
    /** What waits or is being sent, for Today's status line in place of the date; null for nothing. */
    val status: ScreenStatus? = null,
    /** Rows of Today's options panel. */
    val options: List<TodayOption> = emptyList(),
    /** What the section opened in Today's dock by itself, such as "Well done!" after a tick; null for nothing. */
    val panel: DockPanel? = null,
)

enum class TodaySectionState {
    /** Nothing to show yet: Today waits for it a moment, then shows it once it is there. */
    Loading,

    /** Loaded, with nothing for today. */
    Empty,

    /** Something to show. */
    Shown,

    /** The last load failed, with or without cached rows to show. */
    Failed,
}

/** A row of Today's options, such as "Upcoming birthdays" with the next one as its [value]. */
class TodayOption(
    val text: String,
    val icon: DrawableResource,
    val value: String? = null,
    val onClick: () -> Unit,
)

/** What a member can add to a module from Today's dock: a tile behind the plus and, for most, a line of typed text. */
interface TodayAdding {
    /** Its place among the other modules' tiles, lowest first. The first one that takes typed text gets the dock's arrow. */
    val order: Int

    /** The tile's label, such as "Event". */
    val label: StringResource
    val icon: DrawableResource

    /** The permission on the module it needs; it isn't offered without it. */
    val needs: ModulePermission get() = ModulePermission.Edit

    /** Whether it can be added offline, to be sent later. */
    val worksOffline: Boolean get() = false

    /**
     * The form the tile opens, as the panel of Today's dock, gone once it calls [onClosed]. Null once its panel closed
     * while what it made is still on its way, and for one that has its form on a screen of its own, which pushes that
     * screen and calls [onClosed] at once.
     */
    @Composable
    fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel?

    /** What a line of text typed in Today's dock becomes; null while it can't become anything here. */
    @Composable
    fun typed(navigator: ShellNavigator): TodayTypedAdding? = null
}

/** Makes something of a line of typed text, such as an item in Weekly shop. */
class TodayTypedAdding(
    /** What the text becomes, after "Add … as": "Item in Weekly shop". */
    val label: String,
    /** Names the dock's arrow for screen readers: "Add to Weekly shop". */
    val sendLabel: String,
    /**
     * Adds the text and answers what the snackbar says, such as "Candles added to Weekly shop", or null when it
     * opened a screen instead. It throws when it couldn't, and Today says so and gives the text back.
     */
    val add: suspend (text: String) -> String?,
)
