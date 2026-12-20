package com.nothomealone.location

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.setup.SharingSwitchedOn
import com.nothomealone.location.sharing.LocationSharing
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock
import kotlin.time.Instant

/** The Sharing tab's own behaviour (design 3), wired as in the app to a view model on a fake repository. */
@OptIn(ExperimentalTestApi::class)
class LocationSharingScreenTest {
    private val switchedOnFrom = mutableListOf<ShellNavigator>()
    private lateinit var repository: FakeLocationRepository

    private fun ComposeUiTest.showSharing(sharing: SharingSettings = LocationStates.annasSharing) {
        repository = FakeLocationRepository(sharing = sharing)
        val members =
            object : MembersRepository {
                override val members: Flow<LoadState<List<Member>>> =
                    flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
            }
        val clock =
            object : Clock {
                override fun now(): Instant = LocationStates.NOW
            }
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        val model = LocationSharingViewModel(repository, members, session, flowOf(ModulePermission.Edit), clock, TimeZone.UTC)
        setContent {
            LocationHost {
                LocationSharing(
                    navigator = NoNavigation,
                    viewModel = model,
                    switchedOn = SharingSwitchedOn { switchedOnFrom += it },
                    mayStop = {},
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun sharingAgainStartsTheSharingFromTheTab() =
        runComposeUiTest {
            showSharing(LocationStates.annasSharing.copy(stopped = true))

            onNode(hasText("Share again")).performClick()
            waitForIdle()

            assertEquals(listOf<ShellNavigator>(NoNavigation), switchedOnFrom)
        }

    @Test
    fun turningSomeoneElseOnWhileSharingStartsNothing() =
        runComposeUiTest {
            showSharing()

            onNode(hasTestTag("location-share-with-m2")).performClick()
            waitForIdle()

            assertEquals(listOf("m3", "m5", "m2"), (repository.sharingState.value as LoadState.Content).data.shareWith)
            assertEquals(emptyList(), switchedOnFrom)
        }

    @Test
    fun deletingTheHistoryConfirmsFirst() =
        runComposeUiTest {
            showSharing()

            onNode(hasTestTag("location-sharing")).performScrollToNode(hasTestTag("location-delete-history"))
            onNode(hasTestTag("location-delete-history")).performClick()
            waitForIdle()
            onNode(hasTestTag("location-delete-history-confirm")).performClick()
            waitForIdle()

            assertEquals(listOf("deleteHistory m1"), repository.calls)
        }
}
