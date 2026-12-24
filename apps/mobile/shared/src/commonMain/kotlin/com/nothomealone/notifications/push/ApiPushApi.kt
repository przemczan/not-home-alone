package com.nothomealone.notifications.push

import com.nothomealone.api.models.PutPushSubscriptionRequest
import com.nothomealone.api.models.PutPushSubscriptionRequestKeys
import com.nothomealone.data.api.SignedInApi

/** [PushApi] on the signed-in server, with the session's bearer token. */
class ApiPushApi(
    private val signedInApi: SignedInApi,
) : PushApi {
    override suspend fun pushInfo(): PushInfo {
        val answer = signedInApi.api().getWebPush().body()
        return PushInfo(
            vapidPublicKey = answer.vapidPublicKey,
            sharedDevice = answer.sharedDevice,
            endpoint = answer.subscription?.endpoint,
        )
    }

    override suspend fun saveSubscription(subscription: PushSubscription) {
        signedInApi.api().putPushSubscription(
            PutPushSubscriptionRequest(
                endpoint = subscription.endpoint,
                propertyKeys = PutPushSubscriptionRequestKeys(p256dh = subscription.p256dh, auth = subscription.auth),
            ),
        )
    }

    override suspend fun deleteSubscription() {
        signedInApi.api().deletePushSubscription()
    }
}
