package com.nothomealone.location.setup

/** The desktop JVM's phone, for the tests: it lacks nothing for sharing, so no step is due, and it opens nothing. */
object JvmPhoneSetup : PhoneSetup {
    override val words = androidSetupWords

    override fun read(): PhoneReadiness = PhoneReadiness()

    override fun backgroundOptionLabel(): String? = null

    override suspend fun requestLocation() = Unit

    override suspend fun requestBackground() = Unit

    override suspend fun requestBatteryOptimisationOff() = Unit

    override suspend fun openUnusedAppRestrictions() = Unit

    override suspend fun requestPhysicalActivity() = Unit

    override fun declinePhysicalActivity() = Unit

    override fun openMakerSetting(setting: MakerSetting) = Unit

    override fun finishMakerChecklist() = Unit

    override fun stepsOpened(use: SetupUse): Boolean = false

    override fun recordStepsOpened(use: SetupUse) = Unit

    override fun openLocationSettings() = Unit

    override fun openBatterySaverSettings() = Unit

    override fun openAppSettings() = Unit
}
