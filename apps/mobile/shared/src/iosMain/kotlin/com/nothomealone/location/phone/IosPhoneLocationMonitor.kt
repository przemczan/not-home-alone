package com.nothomealone.location.phone

import com.nothomealone.di.AppScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import platform.CoreLocation.CLLocationManager
import platform.CoreLocation.CLLocationManagerDelegateProtocol
import platform.darwin.NSObject

/** Follows Location Services and the member's permission, for the app's whole life. Made on the main thread. */
internal class IosPhoneLocationMonitor(
    private val scope: AppScope,
) : PhoneLocationMonitor {
    private val manager = CLLocationManager()
    private val current = MutableStateFlow(read())
    override val state: StateFlow<PhoneLocationState> = current.asStateFlow()

    private val changes =
        AuthorizationChanges {
            // Apple asks for this off the main thread, which it can hold up.
            scope.launch { current.value = read() }
        }

    init {
        manager.delegate = changes
    }

    private fun read(): PhoneLocationState =
        when {
            // First, as every app reads as refused while it is off.
            !CLLocationManager.locationServicesEnabled() -> PhoneLocationState.LocationOff

            !allowsLocation(manager.authorizationStatus) -> PhoneLocationState.PermissionRevoked

            else -> PhoneLocationState.Ok
        }
}

/** Tells [onChange] once at the start, and at each change of the permission or of Location Services. */
private class AuthorizationChanges(
    private val onChange: () -> Unit,
) : NSObject(),
    CLLocationManagerDelegateProtocol {
    override fun locationManagerDidChangeAuthorization(manager: CLLocationManager) = onChange()
}
