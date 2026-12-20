package com.nothomealone.location.phone

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.location.LocationManager
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Whether the phone lets the app take positions, for the server's phone state
 * (docs/location/android.md#the-location-service): the permission revoked when neither precise nor
 * approximate location is granted, location off when the member switched it off, else ok.
 *
 * Location switched on or off comes as a broadcast, which it follows for the app's life. A revoked permission
 * kills the app's process, so the check at start covers it; a grant doesn't, so [state] checks again each
 * time it is read.
 */
class AndroidPhoneLocationMonitor(
    private val context: Context,
) : PhoneLocationMonitor {
    private val manager = context.getSystemService(LocationManager::class.java)
    private val current = MutableStateFlow(check())
    private val readOnly = current.asStateFlow()

    override val state: StateFlow<PhoneLocationState>
        get() {
            current.value = check()
            return readOnly
        }

    init {
        val filter =
            IntentFilter().apply {
                addAction(LocationManager.PROVIDERS_CHANGED_ACTION)
                addAction(LocationManager.MODE_CHANGED_ACTION)
            }
        // System broadcasts reach a receiver that isn't exported.
        ContextCompat.registerReceiver(
            context,
            object : BroadcastReceiver() {
                override fun onReceive(
                    context: Context,
                    intent: Intent,
                ) {
                    current.value = check()
                }
            },
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
    }

    private fun check(): PhoneLocationState =
        when {
            !context.hasLocationPermission() -> PhoneLocationState.PermissionRevoked
            !LocationManagerCompat.isLocationEnabled(manager) -> PhoneLocationState.LocationOff
            else -> PhoneLocationState.Ok
        }
}
