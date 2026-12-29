package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.navigation.NavGraphBuilder
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModulePermission
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.NewEventRequest
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.modules.TestModules
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_make_event
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.shell.newevent.offeredNewEvent
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Which new event form the shell offers a screen (docs/mobile-app/decisions/0031), as the web's useNewEvent. */
class NewEventTest {
    private val events = TestEntry("events", TestForm)

    @Test
    fun offersNoneWhileTheOfferingModuleIsLoadingOffOutOfReachOrViewOnly() {
        assertNull(offeredNewEvent(listOf(events), null))
        listOf(ModuleAccess.SwitchedOff, ModuleAccess.NotAvailable, ModuleAccess.Open(ModulePermission.View)).forEach { access ->
            assertNull(offeredNewEvent(listOf(events), mapOf("events" to access)), "with $access")
        }
    }

    @Test
    fun offersTheFormToAMemberWithEdit() {
        val access = mapOf("other" to ModuleAccess.Open(ModulePermission.Edit), "events" to ModuleAccess.Open(ModulePermission.Edit))

        assertEquals(TestForm, offeredNewEvent(listOf(TestEntry("other", null), events), access))
    }

    private object TestForm : NewEventSlot {
        override val label = Res.string.calendar_form_make_event
        override val icon = Res.drawable.ic_calendar_plus

        @Composable
        override fun form(
            request: NewEventRequest,
            navigator: ShellNavigator,
            snackbar: SnackbarHostState,
            onClosed: () -> Unit,
        ): DockPanel? = null
    }

    private class TestEntry(
        override val key: String,
        override val newEvent: NewEventSlot?,
    ) : ModuleEntry {
        override val tab: ModuleTab = TestModules.tasks.tab
        override val rootRoute: Any = key

        override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
    }
}
