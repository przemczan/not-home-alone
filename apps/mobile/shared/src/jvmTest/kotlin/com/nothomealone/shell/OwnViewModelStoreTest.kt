package com.nothomealone.shell

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotSame
import kotlin.test.assertTrue

/** A sheet's view models live as long as the sheet: opened again, it starts afresh. */
@OptIn(ExperimentalTestApi::class)
class OwnViewModelStoreTest {
    private class Draft : ViewModel() {
        var cleared = false

        override fun onCleared() {
            cleared = true
        }
    }

    @Test
    fun aSheetsViewModelIsClearedOnceItClosesAndOpenedAgainItIsNew() =
        runDesktopComposeUiTest {
            val made = mutableListOf<Draft>()
            var shown by mutableStateOf(true)
            setContent {
                if (shown) OwnViewModelStore { made += viewModel { Draft() } }
            }
            waitForIdle()
            assertEquals(1, made.distinct().size)
            assertFalse(made.first().cleared)

            shown = false
            waitForIdle()
            assertTrue(made.first().cleared, "Closed, the sheet's view model is cleared")

            shown = true
            waitForIdle()
            assertNotSame(made.first(), made.last(), "Opened again, the sheet makes a new view model")
            assertFalse(made.last().cleared)
        }
}
