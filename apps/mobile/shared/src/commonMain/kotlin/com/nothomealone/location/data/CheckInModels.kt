package com.nothomealone.location.data

import com.nothomealone.api.models.SendLocationCheckInRequest
import com.nothomealone.api.models.SendLocationCheckInRequestPosition
import com.nothomealone.location.phone.LocationFix

/** The fixed check-in texts (packages/contracts/src/location/check-ins.ts), with no free text. */
enum class CheckInText {
    Arrived,
    OnMyWay,
    Home,
    Left,
    Ok,
}

/** A check-in as the member sends it: the [text], whom it goes to, where they are, and whether chat gets it too. */
data class CheckIn(
    val text: CheckInText,
    val recipientIds: List<String>,
    val position: LocationFix,
    /** Whether it is also posted to the family chat, for everyone in it to read. */
    val postToChat: Boolean,
)

internal fun CheckIn.toRequest(): SendLocationCheckInRequest =
    SendLocationCheckInRequest(
        text = text.toApiText(),
        recipientIds = recipientIds,
        position =
            SendLocationCheckInRequestPosition(
                latitude = position.latitude,
                longitude = position.longitude,
                accuracyM = position.accuracyM,
                recordedAt = position.recordedAt,
            ),
        postToChat = postToChat,
    )

private fun CheckInText.toApiText(): SendLocationCheckInRequest.Text =
    when (this) {
        CheckInText.Arrived -> SendLocationCheckInRequest.Text.arrived
        CheckInText.OnMyWay -> SendLocationCheckInRequest.Text.onMinusMyMinusWay
        CheckInText.Home -> SendLocationCheckInRequest.Text.home
        CheckInText.Left -> SendLocationCheckInRequest.Text.left
        CheckInText.Ok -> SendLocationCheckInRequest.Text.ok
    }
