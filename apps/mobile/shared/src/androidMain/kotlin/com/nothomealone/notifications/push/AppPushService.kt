package com.nothomealone.notifications.push

import com.nothomealone.di.AppScope
import kotlinx.coroutines.launch
import org.koin.core.component.KoinComponent
import org.koin.core.component.inject
import org.unifiedpush.android.connector.FailedReason
import org.unifiedpush.android.connector.PushService
import org.unifiedpush.android.connector.data.PushEndpoint
import org.unifiedpush.android.connector.data.PushMessage

/**
 * Where the distributor's answers and pushes reach the app, through the connector, which decrypts each
 * push with the registration's keys. The app module's manifest declares it. A push the connector couldn't
 * decrypt, or one this app can't read, is dropped. A push with an action is shown in its handler's channel,
 * then handed to the handler, such as location's "locate now".
 */
class AppPushService :
    PushService(),
    KoinComponent {
    private val registrar: PushRegistrar by inject()
    private val presenter: NotificationPresenter by inject()
    private val scope: AppScope by inject()
    private val actions: PushActions by inject()

    override fun onNewEndpoint(
        endpoint: PushEndpoint,
        instance: String,
    ) {
        val keys = endpoint.pubKeySet
        if (keys == null) {
            // Without the keys the server can't encrypt for this phone.
            registrar.onRegistrationFailed()
            return
        }
        registrar.onNewEndpoint(PushSubscription(endpoint = endpoint.url, p256dh = keys.pubKey, auth = keys.auth))
    }

    override fun onMessage(
        message: PushMessage,
        instance: String,
    ) {
        if (!message.decrypted) return
        val payload = PushPayload.parse(message.content) ?: return
        val handler = actions.handlerOf(payload.action)
        if (handler == null) {
            scope.launch { presenter.show(payload) }
            return
        }
        // Read now, while the push is the reason the app runs.
        val delivery = pushDelivery(this)
        scope.launch {
            presenter.show(payload, handler.channel())
            handler.onPush(delivery)
        }
    }

    override fun onRegistrationFailed(
        reason: FailedReason,
        instance: String,
    ) = registrar.onRegistrationFailed()

    override fun onUnregistered(instance: String) = registrar.onUnregistered()
}
