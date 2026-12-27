package com.nothomealone.ui.theme

import android.content.res.Configuration
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.view.WindowCompat
import com.nothomealone.profile.LightSystemBarIcons
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** On a phone in its light theme. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "notnight")
class SystemFollowsThemeTest {
    private val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
    private val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
    private var mode by mutableStateOf(ThemeMode.Dark)
    private var pictureOpen by mutableStateOf(false)

    @Test
    fun keepsTheAppsDarkThemeWhenThePhoneIsTurned() {
        showApp()
        assertFalse(bars.isAppearanceLightStatusBars)

        turnPhone()

        assertFalse(bars.isAppearanceLightStatusBars)
        assertFalse(bars.isAppearanceLightNavigationBars)
    }

    @Test
    fun keepsWhiteIconsOverAPictureWhenTheThemeChangesAndThenFollowsTheNewTheme() {
        showApp()
        pictureOpen = true
        settle()

        mode = ThemeMode.Light
        settle()
        assertFalse(bars.isAppearanceLightStatusBars)

        pictureOpen = false
        settle()
        assertTrue(bars.isAppearanceLightStatusBars)
    }

    private fun showApp() {
        activity.enableEdgeToEdge()
        activity.setContent {
            SystemFollowsTheme(mode)
            if (pictureOpen) LightSystemBarIcons()
        }
        settle()
    }

    /** The activity handles this itself (AndroidManifest.xml), so its views hear of it and stay. */
    private fun turnPhone() {
        val turned = Configuration(activity.resources.configuration).apply { orientation = Configuration.ORIENTATION_LANDSCAPE }
        activity.window.decorView.dispatchConfigurationChanged(turned)
        settle()
    }

    private fun settle() = shadowOf(Looper.getMainLooper()).idle()
}
