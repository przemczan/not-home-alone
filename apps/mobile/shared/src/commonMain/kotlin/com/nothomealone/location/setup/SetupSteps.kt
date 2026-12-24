package com.nothomealone.location.setup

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

/** What "Sharing may stop" names: what keeps the phone from sending while the member shares. */
enum class MissingSetting {
    /** No location at all: nothing is sent. */
    LocationPermission,
    LocationOff,
    Background,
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
        if (phone.batteryOptimised) add(MissingSetting.BatteryOptimisation)
        if (phone.batterySaverLimitsLocation) add(MissingSetting.BatterySaver)
    }
