package com.nothomealone.location.setup

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class SharingMayStopViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    @Test
    fun namesWhatIsMissingOnlyWhileTheMemberShares() =
        runTest {
            val shares = MutableStateFlow(false)
            val phone = FakePhoneSetup(PhoneReadiness(background = false))
            val model = SharingMayStopViewModel(phone, shares, startSharing = {})
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            assertEquals(emptyList(), model.missing.value)
            shares.value = true
            assertEquals(listOf(MissingSetting.Background), model.missing.value)
        }

    @Test
    fun readsThePhoneAgainWhenTheAppComesBack() =
        runTest {
            val phone = FakePhoneSetup(PhoneReadiness(locationOn = false))
            val model = SharingMayStopViewModel(phone, flowOf(true), startSharing = {})
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            phone.readiness = PhoneReadiness()
            assertEquals(listOf(MissingSetting.LocationOff), model.missing.value)
            model.recheck()
            assertEquals(emptyList(), model.missing.value)
        }

    @Test
    fun eachFixOpensWhatChangesItAndReadsThePhoneAgain() =
        runTest {
            val phone = FakePhoneSetup(PhoneReadiness(batteryOptimised = true, batterySaverLimitsLocation = true))
            val model = SharingMayStopViewModel(phone, flowOf(true), startSharing = {})
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            MissingSetting.entries.forEach(model::onFix)

            assertEquals(
                listOf("location", "location settings", "background", "battery optimisation", "battery saver settings"),
                phone.asked,
            )
            assertEquals(listOf(MissingSetting.BatterySaver), model.missing.value)
        }

    @Test
    fun locationGrantedByItsFixStartsSharing() =
        runTest {
            var started = 0
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val model = SharingMayStopViewModel(phone, flowOf(true), startSharing = { started++ })
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            model.onFix(MissingSetting.LocationPermission)

            assertEquals(1, started)
            assertEquals(emptyList(), model.missing.value)
        }

    @Test
    fun aSecondTapWhileAndroidAsksDoesNothing() =
        runTest {
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            phone.locationDialog = CompletableDeferred()
            val model = SharingMayStopViewModel(phone, flowOf(true), startSharing = {})
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            model.onFix(MissingSetting.LocationPermission)
            model.onFix(MissingSetting.LocationPermission)
            phone.locationDialog?.complete(Unit)

            assertEquals(listOf("location"), phone.asked)
        }

    @Test
    fun thePhoneSharesWhileTheMembersSharingIsOnWithEditOffASharedDevice() =
        runTest {
            assertTrue(shouldShare())
            assertFalse(shouldShare(settings = LocationStates.annasSharing.copy(stopped = true)))
            assertFalse(shouldShare(settings = LocationStates.nobodyChosen))
            assertFalse(shouldShare(permission = ModulePermission.View))
            assertFalse(shouldShare(sharedDevice = true))
            assertFalse(shouldShare(session = SessionState.SignedOut(testServer)))
        }

    @Test
    fun aChildWithoutControlIsKnownOnceTheirSharingIsIn() =
        runTest {
            val ola = signedIn(LocationStates.olaSignedIn)
            val olas = LocationStates.olasSharing

            assertTrue(childWithoutControl(flowOf(ola), flowOf(LoadState.Content(olas, NOW))).first())
            assertFalse(childWithoutControl(flowOf(ola), flowOf(LoadState.Content(olas.copy(decidesOwnLocation = true), NOW))).first())
            assertFalse(childWithoutControl(flowOf(ola), flowOf(LoadState.Loading)).first())
            assertFalse(childWithoutControl(flowOf(anna), flowOf(LoadState.Content(LocationStates.annasSharing, NOW))).first())
        }

    private suspend fun shouldShare(
        settings: SharingSettings = LocationStates.annasSharing,
        permission: ModulePermission = ModulePermission.Edit,
        sharedDevice: Boolean = false,
        session: SessionState = anna,
    ): Boolean =
        phoneShouldShare(
            settings = flowOf(LoadState.Content(settings, NOW)),
            members = flowOf(LoadState.Content(LocationStates.family, NOW)),
            session = flowOf(session),
            permission = flowOf(permission),
            sharedDevice = flowOf(sharedDevice),
            now = flowOf(NOW),
        ).first()

    private fun signedIn(member: SignedInMember) = SessionState.SignedIn(testServer, member, Family("Nowakowie"))

    private val anna = signedIn(LocationStates.annaSignedIn)

    private companion object {
        val NOW = LocationStates.NOW
    }
}
