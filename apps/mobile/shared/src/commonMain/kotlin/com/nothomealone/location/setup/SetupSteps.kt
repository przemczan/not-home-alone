package com.nothomealone.location.setup

/** What the phone sends the member's location for, which the steps say in their words. */
enum class SetupUse {
    Sharing,
    OwnReminders,
    Connections,

    /** Everything the one location switch turns on, whatever that is now. */
    EveryUse,
}

/** What the steps are opened for: a [use] the member already allowed, or with [offer] one they are asked about first. */
enum class SetupPurpose(
    val use: SetupUse,
    val offer: Boolean = false,
) {
    Sharing(SetupUse.Sharing),
    OwnReminders(SetupUse.OwnReminders),
    OwnRemindersOffer(SetupUse.OwnReminders, offer = true),

    /** Telling connections which ticked places the member is at, also while they don't share. */
    Connections(SetupUse.Connections),
    ConnectionsOffer(SetupUse.Connections, offer = true),

    /** Location is on already, by the one switch. */
    EveryUse(SetupUse.EveryUse),

    /** Turns the one switch on, for whom the member says. */
    TurnOn(SetupUse.EveryUse, offer = true),
}

/** The steps of the permission set-up, in their order. */
enum class SetupStep {
    Location,
    Background,

    /** Battery optimisation off, and "Pause app activity if unused" off on Android 12 and newer. */
    Battery,
    Maker,

    /** Optional: sharing works the same without it. */
    PhysicalActivity,
}

/** The steps [phone] still needs, in their order: none when sharing may start at once. */
fun dueSteps(phone: PhoneReadiness): List<SetupStep> =
    buildList {
        if (!phone.location) add(SetupStep.Location)
        if (!phone.background) add(SetupStep.Background)
        if (phone.batteryOptimised || phone.unusedAppRestrictions) add(SetupStep.Battery)
        if (phone.maker != null && !phone.makerChecklistDone) add(SetupStep.Maker)
        if (phone.physicalActivity == PhysicalActivity.NotAsked) add(SetupStep.PhysicalActivity)
    }

/** The steps shown for [purpose]: an offer always starts with why location is needed, whatever [phone] allows already. */
fun stepsFor(
    purpose: SetupPurpose,
    phone: PhoneReadiness,
): List<SetupStep> = if (purpose.offer) listOf(SetupStep.Location) + (dueSteps(phone) - SetupStep.Location) else dueSteps(phone)

/** What "Sharing may stop" names: what keeps the phone from sending while the member shares. */
enum class MissingSetting {
    /** No location at all: nothing is sent. */
    LocationPermission,
    LocationOff,
    Background,

    /** iOS: Background App Refresh is off. */
    BackgroundRefresh,

    /** iOS: only approximate location is granted. */
    PreciseLocation,
    BatteryOptimisation,
    BatterySaver,
}

/**
 * What [phone] lacks for sharing, the worst first. Background location is named only
 * once location is granted, as it is asked after it.
 */
fun missingSettings(phone: PhoneReadiness): List<MissingSetting> =
    buildList {
        if (!phone.location) add(MissingSetting.LocationPermission)
        if (!phone.locationOn) add(MissingSetting.LocationOff)
        if (phone.location && !phone.background) add(MissingSetting.Background)
        if (!phone.backgroundRefresh) add(MissingSetting.BackgroundRefresh)
        if (phone.location && !phone.precise) add(MissingSetting.PreciseLocation)
        if (phone.batteryOptimised) add(MissingSetting.BatteryOptimisation)
        if (phone.batterySaverLimitsLocation) add(MissingSetting.BatterySaver)
    }
