package com.nothomealone.modules

import androidx.compose.runtime.Composable
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/**
 * The new event form a module offers other modules' screens, such as Calendar's for a closed date poll in chat
 * (docs/mobile-app/decisions/0031). The shell routes it ([com.nothomealone.shell.newevent.rememberNewEvent]), so the
 * screen's module never names the one offering it.
 */
interface NewEventSlot {
    /** What the action that opens it says: "Make an event". */
    val label: StringResource
    val icon: DrawableResource

    /** The member's permission on the offering module the form needs; below it, no screen is offered it. */
    val needs: ModulePermission get() = ModulePermission.Edit

    /**
     * The form filled in from [request], then the event once saved, as the panel of the screen's dock, gone once it
     * calls [onClosed]. What a save says goes on [snackbar]. A changed [request] is another form, so the screen keeps
     * the one it opened with.
     */
    @Composable
    fun form(
        request: NewEventRequest,
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel?
}

/** What a new event form starts with. The [title] may be private, so neither goes in a route, a link or saved state. */
data class NewEventRequest(
    val title: String,
    val start: Start,
) {
    /** When the event starts, on the family's clock. */
    sealed interface Start {
        data class Day(
            val date: LocalDate,
        ) : Start

        data class DayAndTime(
            val clock: LocalDateTime,
        ) : Start
    }
}
