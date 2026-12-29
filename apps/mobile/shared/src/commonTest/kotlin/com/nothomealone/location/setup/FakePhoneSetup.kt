package com.nothomealone.location.setup

/**
 * A phone for the setup's tests: it reads as [readiness], and each request changes it as the member's answer
 * would ([grants]); what the app asked for is in [asked], by the port's names.
 */
internal class FakePhoneSetup(
    var readiness: PhoneReadiness = PhoneReadiness(),
    /** Whether the member says yes to what Android asks. */
    var grants: Boolean = true,
) : PhoneSetup {
    override val words = androidSetupWords
    val asked = mutableListOf<String>()

    /** What the steps opened for on this install. */
    val stepsOpenedFor = mutableSetOf<SetupUse>()

    override fun read(): PhoneReadiness = readiness

    override fun backgroundOptionLabel(): String = "Allow all the time"

    override suspend fun requestLocation() {
        asked += "location"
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

    override fun stepsOpened(use: SetupUse): Boolean = use in stepsOpenedFor

    override fun recordStepsOpened(use: SetupUse) {
        stepsOpenedFor += use
    }

    override fun openLocationSettings() {
        asked += "location settings"
    }

    override fun openBatterySaverSettings() {
        asked += "battery saver settings"
    }

    override fun openAppSettings() {
        asked += "app settings"
    }
}

/** A phone that lacks everything the set-up asks for, on a Xiaomi in the `play` build. */
internal val bareXiaomi =
    PhoneReadiness(
        location = false,
        background = false,
        batteryOptimised = true,
        unusedAppRestrictions = true,
        maker = PhoneMaker.Xiaomi,
        physicalActivity = PhysicalActivity.NotAsked,
    )
