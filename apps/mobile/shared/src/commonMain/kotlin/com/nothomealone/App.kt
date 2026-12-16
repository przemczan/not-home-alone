package com.nothomealone

import androidx.compose.runtime.Composable
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.nothomealone.home.Home
import com.nothomealone.home.HomeScreen

/** The app's root: the navigation graph every screen hangs from (docs/mobile-app/decisions/0009). */
@Composable
fun App() {
    val navController = rememberNavController()
    NavHost(navController = navController, startDestination = Home) {
        composable<Home> { HomeScreen() }
    }
}
