package com.nothomealone.platform

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import platform.Network.nw_path_get_status
import platform.Network.nw_path_is_equal
import platform.Network.nw_path_monitor_create
import platform.Network.nw_path_monitor_set_queue
import platform.Network.nw_path_monitor_set_update_handler
import platform.Network.nw_path_monitor_start
import platform.Network.nw_path_status_satisfiable
import platform.Network.nw_path_status_satisfied
import platform.Network.nw_path_t
import platform.darwin.dispatch_get_main_queue

/**
 * Follows the phone's network path through Apple's Network framework, for the app's whole life. A path has no
 * name of its own, so each different one gets the next number. It counts as online until iOS first answers,
 * a moment after the start, so the app never opens on its offline look.
 */
internal class IosNetworkMonitor : NetworkMonitor {
    private var pathNumber = 0
    private var lastPath: nw_path_t = null
    private val current = MutableStateFlow<String?>(nameOfPath())
    override val network: StateFlow<String?> = current.asStateFlow()

    private val monitor = nw_path_monitor_create()

    init {
        nw_path_monitor_set_queue(monitor, dispatch_get_main_queue())
        nw_path_monitor_set_update_handler(monitor, ::onPath)
        nw_path_monitor_start(monitor)
    }

    private fun onPath(path: nw_path_t) {
        val status = nw_path_get_status(path)
        // Satisfiable: a connection brings the network up, such as a VPN on demand.
        if (status != nw_path_status_satisfied && status != nw_path_status_satisfiable) {
            current.value = null
            return
        }
        if (lastPath != null && !nw_path_is_equal(lastPath, path)) pathNumber++
        lastPath = path
        current.value = nameOfPath()
    }

    private fun nameOfPath() = "path-$pathNumber"
}
