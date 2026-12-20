package com.nothomealone

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.withStarted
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
 * The app's one activity. Besides the launcher and the sign-in link it takes what other apps share
 * (design 7.8), into the [ShareInbox], where it waits through a sign-in until the signed-in shell shows
 * Send to. It is the same activity, not one of its own in the sharing app's task, so the sign-in's return,
 * the uploads and the conversation the share opens all stay on the app's own task; Close on Send to moves
 * that task back, which shows the app that shared again. A tap on a shown push opens it too, and waits in
 * [NotificationTaps] for the shell like a share; a push with an action, such as "locate now", is handed to
 * its handler once the activity is on screen, as Android lets a foreground app start its service.
 */
class MainActivity : ComponentActivity() {
    private val shareInbox: ShareInbox get() = get(ShareInbox::class.java)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        get<ShownActivity>(ShownActivity::class.java).attach(this)
        if (savedInstanceState == null) {
            deliverAppLink(intent)
            deliverShare(intent)
            deliverNotificationTap(intent)
        } else if (shareInbox.pending.value == null) {
            // A recreated activity was already handed its link and its share; the share comes back from the
            // saved state only when the process was ended meanwhile, such as during a sign-in.
            savedInstanceState.getBundle(PENDING_SHARE)?.let { shareInbox.deliver(sharedContentFrom(it)) }
        }
        lifecycleScope.launch { shareInbox.leaves.collect { moveTaskToBack(true) } }
        // System back on the version prompt (design 12.1, 12.2) closes the app.
        setContent { App(debugTools = BuildConfig.DEBUG, onLeaveApp = { finish() }) }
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
