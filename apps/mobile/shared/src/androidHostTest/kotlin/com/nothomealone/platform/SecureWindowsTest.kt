package com.nothomealone.platform

import android.view.WindowManager
import androidx.activity.ComponentActivity
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** On Android 8 to 12 the app lock and a screen with a secret both need FLAG_SECURE on the activity's window. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class SecureWindowsTest {
    private val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
    private val window = activity.window
    private val isSecure get() = window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0

    @Test
    fun theWindowStaysSecureUntilTheLastWhoNeedsItIsGone() {
        SecureWindows.secure(window, "app lock")
        SecureWindows.secure(window, "recovery codes")

        SecureWindows.release(window, "recovery codes")
        assertTrue(isSecure)

        SecureWindows.release(window, "app lock")
        assertFalse(isSecure)
    }

    @Test
    fun aFlagSetElsewhereStays() {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        SecureWindows.secure(window, "recovery codes")
        SecureWindows.release(window, "recovery codes")
        assertTrue(isSecure)
    }
}
