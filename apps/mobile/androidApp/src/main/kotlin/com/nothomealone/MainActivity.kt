package com.nothomealone

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.nothomealone.auth.AppLinkInbox
import com.nothomealone.platform.AndroidBrowserLauncher
import org.koin.java.KoinJavaComponent.get

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        get<AndroidBrowserLauncher>(AndroidBrowserLauncher::class.java).attach(this)
        // A recreated activity was already handed its link before.
        if (savedInstanceState == null) deliverAppLink(intent)
        // System back on the version prompt (design 12.1, 12.2) closes the app.
        setContent { App(debugTools = BuildConfig.DEBUG, onLeaveApp = { finish() }) }
    }

    // singleTask: the sign-in code's return closes the Custom Tab on top and reaches this activity here,
    // with the pending sign-in it saved (docs/mobile-app/decisions/0022).
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        deliverAppLink(intent)
    }

    private fun deliverAppLink(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val link = intent.dataString ?: return
        get<AppLinkInbox>(AppLinkInbox::class.java).deliver(link)
    }
}
