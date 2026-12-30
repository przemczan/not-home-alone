package com.nothomealone.location

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.nothomealone.location.turnon.TurnOnFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** What location is turned on for goes through the navigation's own route, whatever a reminder says. */
@OptIn(ExperimentalTestApi::class)
class LocationTurnOnRouteTest {
    @Test
    fun aRemindersTextArrivesAsItWasWritten() =
        runComposeUiTest {
            lateinit var controller: NavHostController
            setContent {
                controller = rememberNavController()
                NavHost(controller, startDestination = LocationRoute) {
                    composable<LocationRoute> {}
                    composable<LocationTurnOnRoute> {}
                }
            }
            waitForIdle()
            val asked = TurnOnFor.Reminder("""Kup \"żółtą gęś\" 50% taniej? 1/2 kg & a\\b #3 + {x} „ćma” %2F""")

            runOnUiThread { controller.navigate(LocationTurnOnRoute(asked)) }

            assertEquals(asked, controller.currentBackStackEntry?.toRoute<LocationTurnOnRoute>()?.turnOnFor)
        }
}
