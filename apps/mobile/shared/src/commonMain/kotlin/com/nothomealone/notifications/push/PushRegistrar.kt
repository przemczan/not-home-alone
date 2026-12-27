package com.nothomealone.notifications.push

import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.platform.DevicePreferences
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Keeps this phone's push registration in step with the session (docs/notifications/decisions/0008): on
 * every start while signed in it asks the server for its VAPID key and the endpoint it holds, registers at
 * the distributor, and PUTs the endpoint the distributor answers when it isn't the one the server holds.
 * A shared device never registers, nor a phone whose member turned push off here. Signing out drops the
 * registration at the distributor; the server drops its row with the session.
 */
class PushRegistrar(
    private val session: StateFlow<SessionState>,
    private val api: PushApi,
    private val connector: PushConnector,
    private val permission: NotificationPermission,
    private val devicePreferences: DevicePreferences,
    private val scope: CoroutineScope,
) : SignOutCleaner {
    private val current = MutableStateFlow<PushState>(PushState.Checking)
    private val mutex = Mutex()

    /** What the server holds for this session, as last read or sent; null until known. */
    private var serverEndpoint: String? = null

    /** The subscription last sent this process, so new keys at the same endpoint are sent too. */
    private var lastSent: PushSubscription? = null

    val state: StateFlow<PushState> = current.asStateFlow()

    /**
     * Reconciles each time the member is signed in, at start or after a sign-in, and checks Android's
     * permission and the distributors again each time the app comes to the [foreground].
     */
    fun start(foreground: Flow<Boolean>) {
        scope.launch {
            session
                .map { it is SessionState.SignedIn }
                .distinctUntilChanged()
                .filter { it }
                .collect { register() }
        }
        scope.launch {
            foreground.distinctUntilChanged().filter { it }.collect { phoneMayHaveChanged() }
        }
    }

    /** Registers when the session, the device, a distributor and Android's permission allow it. */
    suspend fun register() = mutex.withLock { reconcileLocked() }

    /** Turns push on here: shows Android's dialog where it is needed, then registers at once when the member allows (mobile-app 0020). */
    suspend fun turnOn() {
        devicePreferences.setPushTurnedOff(false)
        if (permission.status() != PermissionStatus.Granted) permission.request()
        register()
    }

    /** Turns push off on this phone until [turnOn], at the distributor and on the server. In [scope], as the member may leave the screen. */
    fun turnOff() {
        scope.launch {
            mutex.withLock {
                devicePreferences.setPushTurnedOff(true)
                current.value = PushState.TurnedOff
                connector.unregister()
                forgetRegistration()
                deleteSubscription()
            }
        }
    }

    /** Opens the app's notification page in Android's settings; the state follows on coming back. */
    fun openAndroidSettings() = permission.openSettings()

    /** Uses [packageName] from now on, registering there (the distributor picker). */
    suspend fun chooseDistributor(packageName: String) =
        mutex.withLock {
            current.value = PushState.Checking
            connector.chooseDistributor(packageName)
            forgetRegistration()
            reconcileLocked()
        }

    /** Drops the registration at the distributor; the server drops its row with the session. */
    suspend fun unregister() =
        mutex.withLock {
            current.value = PushState.NotAvailable
            connector.unregister()
            forgetRegistration()
        }

    /**
     * Signing out, or a `401`: unregisters in [scope], after any reconcile under way, so the sign-out never
     * waits on that reconcile's call to the server, nor deadlocks with one whose `401` is the sign-out.
     */
    override suspend fun clear() {
        scope.launch { unregister() }
    }

    /** The distributor's answer to [PushConnector.register]: sent to the server unless it holds it already. */
    fun onNewEndpoint(subscription: PushSubscription) {
        scope.launch {
            mutex.withLock { saveEndpoint(subscription) }
        }
    }

    /** The distributor refused the registration; the next start tries again. */
    fun onRegistrationFailed() {
        scope.launch {
            mutex.withLock { if (current.value == PushState.Checking) current.value = PushState.NotAvailable }
        }
    }

    /**
     * The distributor dropped the registration, as when it is uninstalled: registers again, at another one
     * if need be, unless the app dropped it itself (sign-out, a shared device), which leaves the state
     * other than [PushState.Active] first.
     */
    fun onUnregistered() {
        scope.launch {
            mutex.withLock {
                forgetRegistration()
                if (current.value is PushState.Active) reconcileLocked()
            }
        }
    }

    /**
     * Back from Android's settings or another app: the member may have changed the permission, or installed
     * a distributor such as ntfy, as Settings' note says.
     */
    private suspend fun phoneMayHaveChanged() =
        mutex.withLock {
            val waiting = current.value == PushState.PermissionNeeded || current.value == PushState.BlockedByAndroid
            when {
                current.value == PushState.NoDistributor && connector.distributors().isNotEmpty() -> reconcileLocked()
                waiting && permission.status() == PermissionStatus.Granted -> reconcileLocked()
                waiting -> current.value = permissionState()
                current.value is PushState.Active && permission.status() != PermissionStatus.Granted -> current.value = permissionState()
            }
        }

    private suspend fun reconcileLocked() {
        if (session.value !is SessionState.SignedIn) {
            current.value = PushState.NotAvailable
            return
        }
        // Before the server is asked, which an app opened offline can't reach.
        if (!connector.supported) {
            current.value = PushState.NotOnThisPlatform
            return
        }
        val info = readInfo() ?: return
        if (info.sharedDevice) {
            current.value = PushState.SharedDevice
            connector.unregister()
            forgetRegistration()
            return
        }
        if (devicePreferences.pushTurnedOff.first()) {
            current.value = PushState.TurnedOff
            // Turning it off didn't reach the server, as when offline.
            if (info.endpoint != null) deleteSubscription()
            return
        }
        if (connector.useDistributor() == null) {
            current.value = PushState.NoDistributor
            return
        }
        if (permission.status() != PermissionStatus.Granted) {
            current.value = permissionState()
            return
        }
        if (current.value !is PushState.Active) current.value = PushState.Checking
        connector.register(info.vapidPublicKey)
    }

    private suspend fun saveEndpoint(subscription: PushSubscription) {
        if (session.value !is SessionState.SignedIn) {
            connector.unregister()
            return
        }
        // An endpoint asked for before the member turned push off.
        if (devicePreferences.pushTurnedOff.first()) return
        if (serverEndpoint == null) {
            // Woken by the distributor with nothing read yet this process.
            val info = readInfo() ?: return
            if (info.sharedDevice) {
                current.value = PushState.SharedDevice
                connector.unregister()
                return
            }
        }
        if (subscription.endpoint != serverEndpoint || (lastSent != null && lastSent != subscription)) {
            try {
                api.saveSubscription(subscription)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Offline or refused: the next start sends it again, as the server's endpoint still differs.
                if (current.value == PushState.Checking) current.value = PushState.NotAvailable
                return
            }
            serverEndpoint = subscription.endpoint
        }
        lastSent = subscription
        val distributor = connector.useDistributor() ?: return
        // A distributor may send a new endpoint after the member turned notifications off in Android.
        current.value = if (permission.status() == PermissionStatus.Granted) activeState(distributor) else permissionState()
    }

    private suspend fun readInfo(): PushInfo? =
        try {
            api.pushInfo().also { serverEndpoint = it.endpoint }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Offline, or the session just ended: the state stays as it was until the next start.
            if (current.value == PushState.Checking) current.value = PushState.NotAvailable
            null
        }

    private suspend fun deleteSubscription() {
        try {
            api.deleteSubscription()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Offline: the distributor has dropped it already, and the next start tries again.
        }
    }

    private fun activeState(distributor: String) = PushState.Active(distributor, connector.distributors())

    private fun permissionState(): PushState =
        when (permission.status()) {
            PermissionStatus.Granted -> current.value
            PermissionStatus.CanAsk -> PushState.PermissionNeeded
            PermissionStatus.Blocked -> PushState.BlockedByAndroid
        }

    private fun forgetRegistration() {
        serverEndpoint = null
        lastSent = null
    }
}
