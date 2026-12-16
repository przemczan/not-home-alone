package com.nothomealone.platform

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Follows the default network through ConnectivityManager, for the app's whole life. */
class AndroidNetworkMonitor(
    context: Context,
) : NetworkMonitor {
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)
    private val current = MutableStateFlow(connectivity.activeNetwork?.toString())
    override val network: StateFlow<String?> = current.asStateFlow()

    init {
        connectivity.registerDefaultNetworkCallback(
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    current.value = network.toString()
                }

                override fun onLost(network: Network) {
                    if (current.value == network.toString()) current.value = null
                }
            },
        )
    }
}
