package com.nothomealone.location.sharing

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.location_phone_sharing_shared_device
import com.nothomealone.resources.location_sharing_errors_child_without_control
import com.nothomealone.resources.location_sharing_errors_member_not_allowed
import org.jetbrains.compose.resources.StringResource

/**
 * Why a change couldn't be saved, as the web's sharing page says it, a shared device being this phone; anything
 * but the server's answer is the connection.
 */
internal fun failureText(cause: Exception): StringResource {
    val problem = (cause as? ApiProblemException)?.problem ?: return Res.string.common_server_unreachable
    return when (problem.type) {
        SHARED_DEVICE_PROBLEM -> Res.string.location_phone_sharing_shared_device
        MEMBER_NOT_ALLOWED_PROBLEM -> Res.string.location_sharing_errors_member_not_allowed
        CHILD_WITHOUT_CONTROL_PROBLEM -> Res.string.location_sharing_errors_child_without_control
        else -> Res.string.common_errors_generic
    }
}

internal const val SHARED_DEVICE_PROBLEM = "/problems/shared-device"
private const val MEMBER_NOT_ALLOWED_PROBLEM = "/problems/location-member-not-allowed"
internal const val CHILD_WITHOUT_CONTROL_PROBLEM = "/problems/child-without-control"
