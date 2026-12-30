package com.nothomealone.location.setup

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.phone.FakePhoneLocationMonitor
import com.nothomealone.location.phone.PhoneLocationState
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.modules.ModulePermission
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
    private val location = FakePhoneLocationMonitor()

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
            val model = SharingMayStopViewModel(phone, shares, location)
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            assertEquals(emptyList(), model.missing.value)
            shares.value = true
            assertEquals(listOf(MissingSetting.Background), model.missing.value)
        }

    @Test
    fun readsThePhoneAgainWhenTheAppComesBack() =
        runTest {
            val phone = FakePhoneSetup(PhoneReadiness(locationOn = false))
            val model = SharingMayStopViewModel(phone, flowOf(true), location)
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }

            phone.readiness = PhoneReadiness()
            assertEquals(listOf(MissingSetting.LocationOff), model.missing.value)
            model.recheck()
            assertEquals(emptyList(), model.missing.value)
        }

    @Test
    fun saysWhenLocationIsSwitchedOffAndReadsThePhoneAgain() =
        runTest {
            val phone = FakePhoneSetup()
            val model = SharingMayStopViewModel(phone, flowOf(true), location)
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.missing.collect {} }
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.locationOff.collect {} }
            assertFalse(model.locationOff.value)

            phone.readiness = PhoneReadiness(locationOn = false)
            location.state.value = PhoneLocationState.LocationOff

            assertTrue(model.locationOff.value)
            assertEquals(listOf(MissingSetting.LocationOff), model.missing.value)
        }

    @Test
    fun aFixOpensTheStepsOrThePhonesSettingsForWhatHasNone() {
        val phone = FakePhoneSetup()
        val model = SharingMayStopViewModel(phone, flowOf(true), location)
        val steps = mutableListOf<MissingSetting>()

        MissingSetting.entries.forEach { setting -> model.onFix(setting, openSteps = { steps += setting }) }

        assertEquals(listOf(MissingSetting.LocationPermission, MissingSetting.Background, MissingSetting.BatteryOptimisation), steps)
        assertEquals(listOf("location settings", "app settings", "app settings", "battery saver settings"), phone.asked)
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

    @Test
    fun withTheSwitchThePhoneSendsForAnyUseButOnlyWhileItIsOn() =
        runTest {
            assertTrue(sendsForAnyUse(LocationSwitch.On, seen = true, otherUses = false))
            assertTrue(sendsForAnyUse(LocationSwitch.On, seen = false, otherUses = true))
            assertFalse(sendsForAnyUse(LocationSwitch.On, seen = false, otherUses = false))
            assertFalse(sendsForAnyUse(LocationSwitch.Off, seen = true, otherUses = true))
            // A server older than the switch.
            assertFalse(sendsForAnyUse(null, seen = true, otherUses = true))
        }

    private suspend fun sendsForAnyUse(
        location: LocationSwitch?,
        seen: Boolean,
        otherUses: Boolean,
    ): Boolean {
        val settings =
            (if (seen) LocationStates.annasSharing else LocationStates.nobodyChosen)
                .copy(location = location, stopped = location == LocationSwitch.Off)
        val others = LocationStates.family.filter { it.id != LocationStates.anna.id }
        val annas = YourSharing(LocationStates.annaSignedIn, settings, others, canEdit = true, NOW)
        return phoneShouldSendForAnyUse(flowOf(annas), flowOf(otherUses)).first()
    }

    private suspend fun shouldShare(
        settings: SharingSettings = LocationStates.annasSharing,
        permission: ModulePermission = ModulePermission.Edit,
        sharedDevice: Boolean = false,
        session: SessionState = anna,
    ): Boolean =
        sharingFromThisPhone(
            settings = flowOf(LoadState.Content(settings, NOW)),
            members = flowOf(LoadState.Content(LocationStates.family, NOW)),
            session = flowOf(session),
            permission = flowOf(permission),
            sharedDevice = flowOf(sharedDevice),
            now = flowOf(NOW),
        ).first()?.on == true

    private fun signedIn(member: SignedInMember) = SessionState.SignedIn(testServer, member, Family("Nowakowie"))

    private val anna = signedIn(LocationStates.annaSignedIn)

    private companion object {
        val NOW = LocationStates.NOW
    }
}
