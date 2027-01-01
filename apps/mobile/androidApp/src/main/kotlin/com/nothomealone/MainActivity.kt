package com.nothomealone

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.withStarted
import com.nothomealone.applock.AndroidUnlockPrompt
import com.nothomealone.applock.AppLock
import com.nothomealone.applock.AppTrips
import com.nothomealone.applock.WindowsInUse
import com.nothomealone.applock.hideFromRecentAppsWith
import com.nothomealone.auth.AppLinkInbox
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.sharedContentBundle
import com.nothomealone.chat.share.sharedContentFrom
import com.nothomealone.chat.share.sharedContentOf
import com.nothomealone.notifications.push.NotificationTaps
import com.nothomealone.notifications.push.PushActions
import com.nothomealone.notifications.push.notificationTap
import com.nothomealone.platform.ShownActivity
import kotlinx.coroutines.launch
import org.koin.java.KoinJavaComponent.get

/**
 * The app's one activity. Besides the launcher and the sign-in link it takes what other apps share,
 * into the [ShareInbox], where it waits through a sign-in until the signed-in shell shows
 * Send to. It is the same activity, not one of its own in the sharing app's task, so the sign-in's return,
 * the uploads and the conversation the share opens all stay on the app's own task; Close on Send to moves
 * that task back, which shows the app that shared again. A tap on a shown push opens it too, and waits in
 * [NotificationTaps] for the shell like a share; a push with an action, such as "locate now", is handed to
 * its handler once the activity is on screen, as Android lets a foreground app start its service.
 *
 * It also tells the app lock what only an activity knows: that the app was opened from closed, and each screen it opens
 * for an answer (docs/mobile-app/decisions/0043).
 */
class MainActivity : ComponentActivity() {
    private val shareInbox: ShareInbox get() = get(ShareInbox::class.java)
    private val trips: AppTrips get() = get(AppTrips::class.java)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        get<ShownActivity>(ShownActivity::class.java).attach(this)
        get<AndroidUnlockPrompt>(AndroidUnlockPrompt::class.java).attach(this)
        val appLock = get<AppLock>(AppLock::class.java)
        hideFromRecentAppsWith(appLock)
        get<WindowsInUse>(WindowsInUse::class.java).follow(window.decorView)
        if (savedInstanceState == null) {
            appLock.openedFromClosed()
            deliverAppLink(intent)
            deliverShare(intent)
            deliverNotificationTap(intent)
        } else if (shareInbox.pending.value == null) {
            // A recreated activity was already handed its link and its share; the share comes back from the
            // saved state only when the process was ended meanwhile, such as during a sign-in.
            savedInstanceState.getBundle(PENDING_SHARE)?.let { shareInbox.deliver(sharedContentFrom(it)) }
        }
        lifecycleScope.launch { shareInbox.leaves.collect { moveTaskToBack(true) } }
        // System back on the version prompt closes the app; on the lock screen it keeps the app, and any unsaved text.
        setContent { App(debugTools = BuildConfig.DEBUG, onLeaveApp = { finish() }, onHideApp = { moveTaskToBack(true) }) }
    }

    override fun onResume() {
        super.onResume()
        trips.end()
    }

    // Every screen opened for an answer comes through here, such as the camera and the file pickers; one opened without
    // waiting for an answer has a negative code.
    override fun startActivityForResult(
        intent: Intent,
        requestCode: Int,
        options: Bundle?,
    ) {
        if (requestCode < 0) return super.startActivityForResult(intent, requestCode, options)
        trips.start()
        try {
            super.startActivityForResult(intent, requestCode, options)
        } catch (failure: RuntimeException) {
            trips.end()
            throw failure
        }
    }

    // singleTask: the sign-in code's return closes the Custom Tab on top and reaches this activity here,
    // with the pending sign-in it saved (docs/mobile-app/decisions/0023); so does a share while the app runs.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        deliverAppLink(intent)
        deliverShare(intent)
        deliverNotificationTap(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        shareInbox.pending.value?.let { outState.putBundle(PENDING_SHARE, sharedContentBundle(it)) }
    }

    private fun deliverAppLink(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        // Opened again from Recents: Android repeats the intent that first opened the app, whose link was handled then.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val link = intent.dataString ?: return
        get<AppLinkInbox>(AppLinkInbox::class.java).deliver(link)
    }

    private fun deliverShare(intent: Intent?) {
        val content = intent?.let { sharedContentOf(it, packageName) } ?: return
        shareInbox.deliver(content)
    }

    private fun deliverNotificationTap(intent: Intent?) {
        val tap = intent?.notificationTap() ?: return
        get<NotificationTaps>(NotificationTaps::class.java).deliver(tap)
        val handler = get<PushActions>(PushActions::class.java).handlerOf(tap.action) ?: return
        lifecycleScope.launch { withStarted { handler.onTap() } }
    }

    private companion object {
        const val PENDING_SHARE = "pendingShare"
    }
}
