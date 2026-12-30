package com.nothomealone.location.setup

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.location.LocationStates
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

@OptIn(ExperimentalCoroutinesApi::class)
class SetupStepsTest {
    @Test
    fun aBarePhoneNeedsEveryStepInTheDesignsOrder() {
        assertEquals(SetupStep.entries, dueSteps(bareXiaomi))
    }

    @Test
    fun aPhoneThatLacksNothingNeedsNoStep() {
        assertEquals(emptyList(), dueSteps(PhoneReadiness()))
    }

    @Test
    fun eitherBatterySwitchMakesTheBatteryStepDue() {
        assertEquals(listOf(SetupStep.Battery), dueSteps(PhoneReadiness(batteryOptimised = true)))
        assertEquals(listOf(SetupStep.Battery), dueSteps(PhoneReadiness(unusedAppRestrictions = true)))
    }

    @Test
    fun theMakersChecklistAndPhysicalActivityAreOfferedUntilAnswered() {
        val answered = bareXiaomi.copy(makerChecklistDone = true, physicalActivity = PhysicalActivity.Declined)

        assertEquals(listOf(SetupStep.Location, SetupStep.Background, SetupStep.Battery), dueSteps(answered))
        assertEquals(emptyList(), dueSteps(PhoneReadiness(physicalActivity = PhysicalActivity.NotOffered)))
    }

    @Test
    fun sharingMayStopNamesTheWorstFirst() {
        val phone = PhoneReadiness(locationOn = false, background = false, batteryOptimised = true, batterySaverLimitsLocation = true)

        assertEquals(
            listOf(MissingSetting.LocationOff, MissingSetting.Background, MissingSetting.BatteryOptimisation, MissingSetting.BatterySaver),
            missingSettings(phone),
        )
    }

    @Test
    fun anIphonesOwnSettingsAreNamedToo() {
        val phone = PhoneReadiness(background = false, precise = false, backgroundRefresh = false)

        assertEquals(
            listOf(MissingSetting.Background, MissingSetting.BackgroundRefresh, MissingSetting.PreciseLocation),
            missingSettings(phone),
        )
        assertEquals(listOf(SetupStep.Background), dueSteps(phone))
    }

    @Test
    fun withoutLocationBackgroundIsNotNamed() {
        assertEquals(listOf(MissingSetting.LocationPermission), missingSettings(PhoneReadiness(location = false, background = false)))
    }

    @Test
    fun theUnusedAppSwitchAndTheMakersSettingsDontStopSharingOnTheirOwn() {
        assertEquals(emptyList(), missingSettings(PhoneReadiness(unusedAppRestrictions = true, maker = PhoneMaker.Samsung)))
    }

    @Test
    fun makersAreKnownByAndroidsManufacturerWhateverItsCase() {
        assertEquals(PhoneMaker.Xiaomi, PhoneMaker.of("Xiaomi"))
        assertEquals(PhoneMaker.Huawei, PhoneMaker.of("HUAWEI"))
        assertEquals(PhoneMaker.Realme, PhoneMaker.of("realme"))
        assertEquals(PhoneMaker.OnePlus, PhoneMaker.of("OnePlus"))
        assertEquals(PhoneMaker.Samsung, PhoneMaker.of("samsung"))
        assertNull(PhoneMaker.of("Google"))
    }

    @Test
    fun switchingSharingOnPushesTheStepsOnlyWhileOneIsDue() {
        val navigator = RecordingNavigator()
        var started = 0
        val phone = FakePhoneSetup(PhoneReadiness(background = false))
        val switchedOn = StepsBeforeSharing(phone) { started++ }

        switchedOn.switchedOn(navigator, everyUse = false)
        phone.readiness = PhoneReadiness()
        switchedOn.switchedOn(navigator, everyUse = false)

        assertEquals(listOf<Any>(LocationSetupRoute()), navigator.pushed)
        assertEquals(1, started)
    }

    @Test
    fun aChildWithoutControlGetsTheStepsOnceWhenFirstSharing() =
        runTest {
            val navigator = RecordingNavigator()
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val shares = MutableStateFlow(false)
            val steps = StepsOnFirstOpen(phone, flowOf(signedIn(LocationStates.olaSignedIn)), shares, flowOf(false), flowOf(false))

            val run = launch { steps.run(navigator) }
            runCurrent()
            assertEquals(emptyList(), navigator.pushed)
            shares.value = true
            run.join()
            steps.run(navigator)

            assertEquals(listOf<Any>(LocationSetupRoute()), navigator.pushed)
        }

    @Test
    fun theStepsOpenByThemselvesOnlyForAChild() =
        runTest {
            val navigator = RecordingNavigator()
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val steps = StepsOnFirstOpen(phone, flowOf(signedIn(LocationStates.annaSignedIn)), flowOf(true), flowOf(false), flowOf(false))

            val run = launch { steps.run(navigator) }
            runCurrent()
            run.cancel()

            assertEquals(emptyList(), navigator.pushed)
            assertEquals(emptySet(), phone.stepsOpenedFor)
        }

    @Test
    fun aYesToConnectionsGivenOnTheWebOpensTheirStepsOnce() =
        runTest {
            val navigator = RecordingNavigator()
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val steps =
                StepsOnFirstOpen(phone, flowOf(signedIn(LocationStates.annaSignedIn)), flowOf(false), flowOf(false, true), flowOf(false))

            steps.run(navigator)
            steps.run(navigator)

            assertEquals(listOf<Any>(LocationSetupRoute(connections = true)), navigator.pushed)
        }

    @Test
    fun aYesToConnectionsGivenOnThisPhoneOpensNoSecondSteps() =
        runTest {
            val navigator = RecordingNavigator()
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val sends = MutableStateFlow(false)
            val steps = StepsOnFirstOpen(phone, flowOf(signedIn(LocationStates.annaSignedIn)), flowOf(false), sends, flowOf(false))

            val run = launch { steps.run(navigator) }
            runCurrent()
            phone.recordStepsOpened(SetupUse.Connections)
            sends.value = true
            run.join()

            assertEquals(emptyList(), navigator.pushed)
        }

    @Test
    fun locationTurnedOnElsewhereOpensTheStepsOnceOnAPhoneThatDoesNotAllowIt() =
        runTest {
            val navigator = RecordingNavigator()
            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val sends = MutableStateFlow(false)
            val steps = everyUseSteps(phone, sends)

            val run = launch { steps.run(navigator) }
            runCurrent()
            assertEquals(emptyList(), navigator.pushed)
            sends.value = true
            run.join()
            steps.run(navigator)

            assertEquals(listOf<Any>(LocationSetupRoute(everyUse = true)), navigator.pushed)
        }

    @Test
    fun locationTurnedOnHereOrAllowedAlreadyOpensNoSecondSteps() =
        runTest {
            val navigator = RecordingNavigator()
            everyUseSteps(FakePhoneSetup(PhoneReadiness(batteryOptimised = true)), flowOf(true)).run(navigator)

            val phone = FakePhoneSetup(PhoneReadiness(location = false))
            val run = launch { everyUseSteps(phone, flowOf(true)).run(navigator) }
            runCurrent()
            phone.recordStepsOpened(SetupUse.EveryUse)
            run.join()

            assertEquals(emptyList(), navigator.pushed)
        }

    private fun everyUseSteps(
        phone: PhoneSetup,
        sends: Flow<Boolean>,
    ) = StepsOnFirstOpen(phone, flowOf(signedIn(LocationStates.annaSignedIn)), flowOf(false), flowOf(false), sends)

    private fun signedIn(member: SignedInMember) = SessionState.SignedIn(testServer, member, Family("Nowakowie"))
}

private class RecordingNavigator : ShellNavigator {
    val pushed = mutableListOf<Any>()

    override fun push(route: Any) {
        pushed += route
    }

    override fun back() = Unit

    override fun openModule(moduleKey: String) = Unit

    override fun openNotifications() = Unit

    override fun openLink(path: String) = Unit
}
