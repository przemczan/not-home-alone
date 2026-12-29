package com.nothomealone.location.setup

/**
 * What the phone lets the app do for sharing in the background (docs/location/android.md#permissions-in-steps, and
 * docs/mobile-app/decisions/0038 for iOS), as the platform and the app's own record say it now. The defaults are a
 * phone that lacks nothing.
 */
data class PhoneReadiness(
    /** Location granted, precise or approximate: without it the phone sends nothing. */
    val location: Boolean = true,
    /** Location "Allow all the time", or Android 9 and before, where location has no background step of its own. */
    val background: Boolean = true,
    /** Android may stop the app to save battery: battery optimisation is on for it. */
    val batteryOptimised: Boolean = false,
    /** Android 12 and newer may pause the app if it goes unused ("Pause app activity if unused" on). */
    val unusedAppRestrictions: Boolean = false,
    /** A maker whose own settings stop apps on top of Android's; null for any other phone. */
    val maker: PhoneMaker? = null,
    /** The member finished the maker's checklist with Done, so it isn't offered again. */
    val makerChecklistDone: Boolean = false,
    val physicalActivity: PhysicalActivity = PhysicalActivity.NotOffered,
    /** The phone's Location switch. */
    val locationOn: Boolean = true,
    /** Battery Saver is on and limits location while the screen is off. */
    val batterySaverLimitsLocation: Boolean = false,
    /** Precise location, on iOS: with approximate location alone iOS doesn't wake the app when the member leaves a place. */
    val precise: Boolean = true,
    /** Background App Refresh, on iOS: off, iOS never wakes the app. */
    val backgroundRefresh: Boolean = true,
)

/** "Physical activity", which lets the `play` build sense the member start and stop moving (docs/location/android.md#modes). */
enum class PhysicalActivity {
    /** The `fdroid` build, or Android 9 and before, where it isn't a permission the member grants. */
    NotOffered,
    Granted,

    /** Offered once, and skipped or refused: it is optional, so it isn't offered again. */
    Declined,
    NotAsked,
}

/**
 * The phone's side of the permission set-up: reads what the phone allows and opens the platform's dialogs and settings screens. Each
 * `request…` and `open…` that suspends returns once the member is back in the app, so the caller can [read] again.
 */
interface PhoneSetup {
    /** What the steps and "Sharing may stop" say in this platform's words. */
    val words: SetupWords

    /** What the phone allows now. */
    fun read(): PhoneReadiness

    /**
     * How Android names "Allow all the time" on the app's location settings page, in the phone's language; null on
     * Android 10, which asks in a dialog of its own and says it there.
     */
    fun backgroundOptionLabel(): String?

    /** Android's dialog for precise and approximate location in one request; its settings once it won't ask again. */
    suspend fun requestLocation()

    /** Android's background location: a dialog on Android 10, its settings page after; its settings once it won't ask again. */
    suspend fun requestBackground()

    /** Android's dialog that turns battery optimisation off for the app. */
    suspend fun requestBatteryOptimisationOff()

    /** The app's page in Android's settings, where "Pause app activity if unused" is. */
    suspend fun openUnusedAppRestrictions()

    /** Android's dialog for "Physical activity"; asked once whatever the answer. */
    suspend fun requestPhysicalActivity()

    /** "Skip" on "Physical activity": it isn't offered again. */
    fun declinePhysicalActivity()

    /** The maker's settings screen for [setting] where the phone has it, else the app's page in Android's settings. */
    fun openMakerSetting(setting: MakerSetting)

    /** Done on the maker's checklist: it isn't offered again. */
    fun finishMakerChecklist()

    /** Whether the steps for [use] need not open by themselves any more on this install ([StepsOnFirstOpen]). */
    fun stepsOpened(use: SetupUse): Boolean

    /** The steps for [use] opened: they don't open by themselves again on this install. */
    fun recordStepsOpened(use: SetupUse)

    /** Android's Location settings, where Location is switched on. */
    fun openLocationSettings()

    /** Android's Battery Saver settings: the app can't turn it off itself. */
    fun openBatterySaverSettings()

    /** The app's own page in the phone's settings. */
    fun openAppSettings()
}
