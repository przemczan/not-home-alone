package com.nothomealone.location.setup

import kotlinx.coroutines.CompletableDeferred

/**
 * A phone for the setup's tests: it reads as [readiness], and each request changes it as the member's answer
 * would ([grants]); what the app asked for is in [asked], by the port's names.
 */
internal class FakePhoneSetup(
    var readiness: PhoneReadiness = PhoneReadiness(),
    /** Whether the member says yes to what Android asks. */
    var grants: Boolean = true,
) : PhoneSetup {
    val asked = mutableListOf<String>()

    /** While set, Android's location dialog stays open until it completes. */
    var locationDialog: CompletableDeferred<Unit>? = null

    /** Whether the steps opened by themselves on this install. */
    var stepsOpened = false

    override fun read(): PhoneReadiness = readiness

    override fun backgroundOptionLabel(): String = "Allow all the time"

    override suspend fun requestLocation() {
        asked += "location"
        locationDialog?.await()
        if (grants) readiness = readiness.copy(location = true)
    }

    override suspend fun requestBackground() {
        asked += "background"
        if (grants) readiness = readiness.copy(background = true)
    }

    override suspend fun requestBatteryOptimisationOff() {
        asked += "battery optimisation"
        if (grants) readiness = readiness.copy(batteryOptimised = false)
    }

    override suspend fun openUnusedAppRestrictions() {
        asked += "unused app restrictions"
        if (grants) readiness = readiness.copy(unusedAppRestrictions = false)
    }

    override suspend fun requestPhysicalActivity() {
        asked += "physical activity"
        readiness = readiness.copy(physicalActivity = if (grants) PhysicalActivity.Granted else PhysicalActivity.Declined)
    }

    override fun declinePhysicalActivity() {
        readiness = readiness.copy(physicalActivity = PhysicalActivity.Declined)
    }

    override fun openMakerSetting(setting: MakerSetting) {
        asked += "maker ${setting.name}"
    }

    override fun finishMakerChecklist() {
        readiness = readiness.copy(makerChecklistDone = true)
    }

    override fun stepsOpenedOnFirstOpen(): Boolean = stepsOpened

    override fun recordStepsOpenedOnFirstOpen() {
        stepsOpened = true
    }

    override fun openLocationSettings() {
        asked += "location settings"
    }

    override fun openBatterySaverSettings() {
        asked += "battery saver settings"
    }
}

/** A phone that lacks everything design 6 asks for, on a Xiaomi in the `play` build. */
internal val bareXiaomi =
    PhoneReadiness(
        location = false,
        background = false,
        batteryOptimised = true,
        unusedAppRestrictions = true,
        maker = PhoneMaker.Xiaomi,
        physicalActivity = PhysicalActivity.NotAsked,
    )
