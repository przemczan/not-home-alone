package com.nothomealone.location

import com.nothomealone.location.phone.LocationAccuracy
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.phone.LocationServiceControl
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.ModeRequest
import com.nothomealone.location.phone.PhoneLocationMonitor
import com.nothomealone.location.phone.PhoneLocationState
import com.nothomealone.location.phone.ServiceStart
import com.nothomealone.location.setup.MakerSetting
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.setup.PhoneSetup
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlin.time.Duration

// Stand-ins until "Sharing this phone's location on iOS" (docs/mobile-app/decisions/0033).

/** Gives no fixes. */
internal object NoLocationSource : LocationSource {
    override val batches = true

    override fun updates(request: ModeRequest): Flow<List<LocationFix>> = emptyFlow()

    override suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix? = null
}

/** Reports nothing wrong: any other state goes to the server, which could tell Parents that location was switched off. */
internal object UnwatchedPhoneLocation : PhoneLocationMonitor {
    override val state = MutableStateFlow(PhoneLocationState.Ok)
}

/** Never runs. */
internal object NoLocationService : LocationServiceControl {
    override val running = MutableStateFlow(false)

    override fun start() = Unit

    override fun startToLocate(): ServiceStart = ServiceStart.Refused("Location isn't available on iOS yet")

    override fun stop() = Unit
}

/** Location isn't granted, and nothing here asks for it. */
internal object NoPhoneSetup : PhoneSetup {
    override fun read(): PhoneReadiness = PhoneReadiness(location = false, background = false)

    override fun backgroundOptionLabel(): String? = null

    override suspend fun requestLocation() = Unit

    override suspend fun requestBackground() = Unit

    override suspend fun requestBatteryOptimisationOff() = Unit

    override suspend fun openUnusedAppRestrictions() = Unit

    override suspend fun requestPhysicalActivity() = Unit

    override fun declinePhysicalActivity() = Unit

    override fun openMakerSetting(setting: MakerSetting) = Unit

    override fun finishMakerChecklist() = Unit

    // As if they had: steps that ask for nothing mustn't open by themselves.
    override fun stepsOpenedOnFirstOpen(): Boolean = true

    override fun recordStepsOpenedOnFirstOpen() = Unit

    override fun openLocationSettings() = Unit

    override fun openBatterySaverSettings() = Unit
}
