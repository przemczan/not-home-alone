package com.nothomealone.location.setup

import com.nothomealone.location.LocationStates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class LocationSetupViewModelTest {
    private var started = 0
    private var allowed = 0
    private var allowing: Exception? = null

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun model(
        phone: FakePhoneSetup,
        childWithoutControl: Boolean = false,
        purpose: SetupPurpose = SetupPurpose.Sharing,
    ) = LocationSetupViewModel(
        phone = phone,
        purpose = purpose,
        startSending = { started++ },
        saveYes = {
            allowing?.let { throw it }
            allowed++
        },
        childWithoutControl = MutableStateFlow(childWithoutControl),
        connections = MutableStateFlow(LocationStates.annaKnown),
    )

    @Test
    fun walksEveryStepInOrderAndStartsSharingOnceLocationIsGranted() {
        val phone = FakePhoneSetup(bareXiaomi)
        val model = model(phone)
        val shown = mutableListOf<Pair<SetupStep?, Int>>()

        repeat(SetupStep.entries.size) {
            shown += model.uiState.value.step to model.uiState.value.number
            model.onContinue()
        }

        assertEquals(
            listOf<Pair<SetupStep?, Int>>(
                SetupStep.Location to 1,
                SetupStep.Background to 2,
                SetupStep.Battery to 3,
                SetupStep.Maker to 4,
                SetupStep.PhysicalActivity to 5,
            ),
            shown,
        )
        assertNull(model.uiState.value.step)
        assertEquals(5, model.uiState.value.count)
        assertEquals(
            listOf("location", "background", "battery optimisation", "unused app restrictions", "physical activity"),
            phone.asked,
        )
        assertTrue(phone.readiness.makerChecklistDone)
        assertEquals(1, started)
    }

    @Test
    fun withLocationAlreadyGrantedSharingStartsAtOnceAndTheStepsAreNumberedAmongThemselves() {
        val model = model(FakePhoneSetup(PhoneReadiness(background = false, maker = PhoneMaker.Samsung)))

        assertEquals(1, started)
        assertEquals(SetupStep.Background, model.uiState.value.step)
        assertEquals(1, model.uiState.value.number)
        assertEquals(2, model.uiState.value.count)
    }

    @Test
    fun locationRefusedEndsTheSteps() {
        val phone = FakePhoneSetup(bareXiaomi, grants = false)
        val model = model(phone)

        model.onContinue()

        assertNull(model.uiState.value.step)
        assertEquals(listOf("location"), phone.asked)
        assertEquals(0, started)
    }

    @Test
    fun notNowOnLocationEndsTheStepsWithoutAsking() {
        val phone = FakePhoneSetup(bareXiaomi)
        val model = model(phone)

        model.onLater()

        assertNull(model.uiState.value.step)
        assertEquals(emptyList(), phone.asked)
    }

    @Test
    fun noThanksOnBackgroundMovesOnAndSharingRuns() {
        val phone = FakePhoneSetup(PhoneReadiness(background = false, batteryOptimised = true))
        val model = model(phone)

        model.onLater()

        assertEquals(SetupStep.Battery, model.uiState.value.step)
        assertEquals(emptyList(), phone.asked)
        assertEquals(1, started)
    }

    @Test
    fun aStepFixedMeanwhileIsSkipped() {
        val phone = FakePhoneSetup(PhoneReadiness(background = false, batteryOptimised = true, maker = PhoneMaker.Vivo))
        val model = model(phone)

        phone.readiness = phone.readiness.copy(batteryOptimised = false)
        model.onContinue()

        assertEquals(SetupStep.Maker, model.uiState.value.step)
        assertEquals(listOf("background"), phone.asked)
    }

    @Test
    fun theBatteryStepAsksOnlyForWhatIsStillOn() {
        val phone = FakePhoneSetup(PhoneReadiness(unusedAppRestrictions = true))
        val model = model(phone)

        model.onContinue()

        assertEquals(listOf("unused app restrictions"), phone.asked)
        assertNull(model.uiState.value.step)
    }

    @Test
    fun openOnABatterySwitchAsksForItAloneAndTheStepStays() {
        val phone = FakePhoneSetup(PhoneReadiness(batteryOptimised = true, unusedAppRestrictions = true))
        val model = model(phone)

        model.onOpenUnusedAppRestrictions()
        assertEquals(listOf("unused app restrictions"), phone.asked)
        assertFalse(model.uiState.value.phone.unusedAppRestrictions)

        model.onOpenBatteryOptimisation()
        assertEquals(SetupStep.Battery, model.uiState.value.step)
        assertFalse(model.uiState.value.busy)

        model.onContinue()
        assertEquals(listOf("unused app restrictions", "battery optimisation"), phone.asked)
        assertNull(model.uiState.value.step)
    }

    @Test
    fun skippingPhysicalActivityIsRememberedAndOpenFollowsTheMakersSetting() {
        val phone = FakePhoneSetup(PhoneReadiness(maker = PhoneMaker.Huawei, physicalActivity = PhysicalActivity.NotAsked))
        val model = model(phone)

        model.onOpen(MakerSetting.HuaweiAppLaunch)
        model.onLater()
        model.onLater()

        assertEquals(listOf("maker HuaweiAppLaunch"), phone.asked)
        assertEquals(PhysicalActivity.Declined, phone.readiness.physicalActivity)
        assertEquals(false, phone.readiness.makerChecklistDone)
        assertNull(model.uiState.value.step)
    }

    @Test
    fun anOfferSendsNothingUntilTheMemberSaysYesEvenWithLocationGranted() {
        val phone = FakePhoneSetup(PhoneReadiness())
        val model = model(phone, purpose = SetupPurpose.OwnRemindersOffer)

        assertEquals(SetupStep.Location, model.uiState.value.step)
        assertEquals(1, model.uiState.value.count)
        assertEquals(0, started)

        model.onContinue()

        assertEquals(1, allowed)
        assertEquals(1, started)
        assertEquals(emptyList(), phone.asked)
        assertNull(model.uiState.value.step)
    }

    @Test
    fun theOfferForConnectionsSavesTheYesBeforeTheFirstLocationPrompt() {
        val phone = FakePhoneSetup(PhoneReadiness(location = false))
        val model = model(phone, purpose = SetupPurpose.ConnectionsOffer)
        allowing = IllegalStateException("offline")

        model.onContinue()

        assertEquals(LocationStates.annaKnown, model.uiState.value.connections)
        assertEquals(emptyList(), phone.asked)

        allowing = null
        model.onContinue()

        assertEquals(1, allowed)
        assertEquals(listOf("location"), phone.asked)
        assertEquals(1, started)
    }

    @Test
    fun notNowOnAnOfferChangesNothing() {
        val phone = FakePhoneSetup(PhoneReadiness(background = false))
        val model = model(phone, purpose = SetupPurpose.OwnRemindersOffer)

        model.onLater()

        assertNull(model.uiState.value.step)
        assertEquals(0, allowed + started)
        assertEquals(emptyList(), phone.asked)
    }

    @Test
    fun anOfferThatCouldNotBeSavedStaysWithoutAskingAndroid() {
        val phone = FakePhoneSetup(bareXiaomi)
        val model = model(phone, purpose = SetupPurpose.OwnRemindersOffer)
        allowing = IllegalStateException("offline")

        model.onContinue()

        assertEquals(SetupStep.Location, model.uiState.value.step)
        assertEquals(allowing, model.uiState.value.failure)
        assertFalse(model.uiState.value.busy)
        assertEquals(emptyList(), phone.asked)
        assertEquals(0, started)
    }

    @Test
    fun aChildWithoutControlIsToldSo() {
        val model = model(FakePhoneSetup(bareXiaomi), childWithoutControl = true)

        assertTrue(model.uiState.value.childWithoutControl)
    }
}
