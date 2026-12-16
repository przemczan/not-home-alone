package com.nothomealone

import androidx.compose.runtime.Composable
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.nothomealone.home.Home
import com.nothomealone.home.HomeScreen
import com.nothomealone.ui.catalogue.ComponentCatalogue
import com.nothomealone.ui.catalogue.ComponentCatalogueScreen
import com.nothomealone.ui.theme.NhaTheme

/**
 * The app's root: the theme and the navigation graph every screen hangs from (docs/mobile-app/decisions/0009).
 * [debugTools] adds the screens only the debug build has, such as the component catalogue.
 */
@Composable
fun App(debugTools: Boolean = false) {
    NhaTheme {
        val navController = rememberNavController()
        NavHost(navController = navController, startDestination = Home) {
            composable<Home> {
                HomeScreen(
                    onOpenComponentCatalogue =
                        if (debugTools) {
                            { navController.navigate(ComponentCatalogue) }
                        } else {
                            null
                        },
                )
            }
            if (debugTools) {
                composable<ComponentCatalogue> { ComponentCatalogueScreen() }
            }
        }
    }
}
