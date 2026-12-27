package com.nothomealone.location.phone

import com.nothomealone.api.models.GetLocationSharing200Response
import com.nothomealone.api.models.SetLocationPhoneStateRequest
import com.nothomealone.api.models.SetReminderPhoneRequest
import com.nothomealone.api.models.UploadLocationPositions200Response
import com.nothomealone.api.models.UploadLocationPositionsRequest
import com.nothomealone.data.api.SignedInApi

/**
 * The Location routes the phone's sharing calls (docs/location/api.md, Sharing from the phone and Sharing
 * settings). Each fails as the generated API does: an [com.nothomealone.data.api.ApiProblemException] for an
 * answer outside 2xx, [com.nothomealone.data.api.NotSignedInException] while signed out.
 */
interface LocationPhoneApi {
    suspend fun uploadPositions(request: UploadLocationPositionsRequest): UploadLocationPositions200Response

    suspend fun setPhoneState(state: SetLocationPhoneStateRequest.State)

    suspend fun sharing(): GetLocationSharing200Response

    suspend fun markNoticeShown()

    /** Tells whether this phone can send for the member's own reminders; answers whether it should now. */
    suspend fun setReminderPhone(canSend: Boolean): Boolean
}

/** [LocationPhoneApi] on the signed-in server, with the session's bearer token. */
class ApiLocationPhoneApi(
    private val signedInApi: SignedInApi,
) : LocationPhoneApi {
    override suspend fun uploadPositions(request: UploadLocationPositionsRequest): UploadLocationPositions200Response =
        signedInApi.api().uploadLocationPositions(request).body()

    override suspend fun setPhoneState(state: SetLocationPhoneStateRequest.State) {
        signedInApi.api().setLocationPhoneState(SetLocationPhoneStateRequest(state))
    }

    override suspend fun sharing(): GetLocationSharing200Response = signedInApi.api().getLocationSharing().body()

    override suspend fun markNoticeShown() {
        signedInApi.api().markLocationNoticeShown()
    }

    override suspend fun setReminderPhone(canSend: Boolean): Boolean =
        signedInApi
            .api()
            .setReminderPhone(SetReminderPhoneRequest(canSend))
            .body()
            .sendForOwnReminders
}
