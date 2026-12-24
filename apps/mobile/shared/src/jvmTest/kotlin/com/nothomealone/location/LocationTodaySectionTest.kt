package com.nothomealone.location

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.location.ui.today.LocationTodayViewModel
import com.nothomealone.location.ui.today.locationTodayContent
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock
import kotlin.time.Instant

/** Location's part of Today, on its view model over a fake repository. */
@OptIn(ExperimentalTestApi::class)
class LocationTodaySectionTest {
    private val opened = mutableListOf<Any>()

    private val navigator =
        object : ShellNavigator {
            override fun push(route: Any) {
                opened += route
            }

            override fun back() = Unit

            override fun openModule(moduleKey: String) {
                opened += moduleKey
            }

            override fun openNotifications() = Unit

            override fun openLink(path: String) = Unit
        }

    private val clock =
        object : Clock {
            override fun now(): Instant = LocationStates.NOW
        }

    @Test
    fun aFaceSaysWhereEachMemberIsAndOpensThemAndOpenMapOpensTheMap() =
        runComposeUiTest {
            val olaAtSchool = LocationStates.sharing.first()
            val (janPaused, ewaNotSharing) = LocationStates.everyState.takeLast(2)
            val repository = FakeLocationRepository(members = listOf(olaAtSchool, janPaused, ewaNotSharing, LocationStates.you))
            val model = LocationTodayViewModel(repository, clock)
            setContent { LocationHost { Column { locationTodayContent(navigator, model).rows?.invoke() } } }

            waitFor(hasText("Ola") and hasText("School"))
            onNode(hasText("Jan") and hasText("Paused")).assertExists()
            // Ewa doesn't share, and Anna is the member themselves.
            listOf("Ewa", "Anna").forEach { onNode(hasText(it)).assertDoesNotExist() }

            onNode(hasText("Ola") and hasText("School")).performClick()
            onNode(hasText("Open map") and hasRole(Role.Button)).performClick()
            assertEquals(listOf<Any>(LocationMemberRoute(olaAtSchool.member.id), ModuleKeys.LOCATION), opened)
        }
}
