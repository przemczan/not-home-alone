package com.nothomealone.ui.theme

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ThemeModeTest {
    @Test
    fun autoFollowsTheSystem() {
        assertTrue(ThemeMode.Auto.isDark(systemIsDark = true))
        assertFalse(ThemeMode.Auto.isDark(systemIsDark = false))
    }

    @Test
    fun lightOverridesADarkSystem() {
        assertFalse(ThemeMode.Light.isDark(systemIsDark = true))
        assertFalse(ThemeMode.Light.isDark(systemIsDark = false))
    }

    @Test
    fun darkOverridesALightSystem() {
        assertTrue(ThemeMode.Dark.isDark(systemIsDark = false))
        assertTrue(ThemeMode.Dark.isDark(systemIsDark = true))
    }
}
