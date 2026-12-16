package com.nothomealone.ui.theme

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.InternalComposeUiApi
import androidx.compose.ui.LocalSystemTheme
import androidx.compose.ui.SystemTheme
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.v2.runComposeUiTest
import kotlin.test.Test
import kotlin.test.assertEquals

// On the desktop, isSystemInDarkTheme() reads LocalSystemTheme, which the window fills from the OS
// setting. Compose marks it internal (and deprecated as public by mistake), but it is the only way to
// play the system switching to dark on this platform: the skiko DeviceConfigurationOverride has no
// DarkMode. If it is removed, keep ThemeModeTest and drop autoSwitchesWithTheSystemSetting.
@OptIn(ExperimentalTestApi::class, InternalComposeUiApi::class)
@Suppress("DEPRECATION")
class NhaThemeTest {
    @Test
    fun lightProvidesTheLightColours() =
        runComposeUiTest {
            var colors: NhaColors? = null
            setContent {
                CompositionLocalProvider(LocalSystemTheme provides SystemTheme.Dark) {
                    NhaTheme(ThemeMode.Light) { colors = NhaTheme.colors }
                }
            }

            waitForIdle()
            assertEquals(LightColors, colors)
        }

    @Test
    fun darkProvidesTheDarkColours() =
        runComposeUiTest {
            var colors: NhaColors? = null
            setContent {
                CompositionLocalProvider(LocalSystemTheme provides SystemTheme.Light) {
                    NhaTheme(ThemeMode.Dark) { colors = NhaTheme.colors }
                }
            }

            waitForIdle()
            assertEquals(DarkColors, colors)
        }

    @Test
    fun autoSwitchesWithTheSystemSetting() =
        runComposeUiTest {
            var system by mutableStateOf(SystemTheme.Light)
            var colors: NhaColors? = null
            setContent {
                CompositionLocalProvider(LocalSystemTheme provides system) {
                    NhaTheme(ThemeMode.Auto) { colors = NhaTheme.colors }
                }
            }

            waitForIdle()
            assertEquals(LightColors, colors)

            system = SystemTheme.Dark
            waitForIdle()
            assertEquals(DarkColors, colors)

            system = SystemTheme.Light
            waitForIdle()
            assertEquals(LightColors, colors)
        }
}
