package com.nothomealone.language

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runComposeUiTest
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_states_try_again
import org.jetbrains.compose.resources.stringResource
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test

@OptIn(ExperimentalTestApi::class)
class AppLanguageEnvironmentTest {
    private val systemLocale = Locale.getDefault()

    @BeforeTest
    fun startInEnglish() {
        Locale.setDefault(Locale.ENGLISH)
    }

    @AfterTest
    fun restoreTheLocale() {
        Locale.setDefault(systemLocale)
    }

    @Test
    fun stringsFollowTheLanguageAndKeepTheirState() =
        runComposeUiTest {
            var language: String? by mutableStateOf("en")
            setContent { AppLanguageEnvironment(language = language) { Label() } }
            onNode(hasText("Try again · 1")).assertExists()

            language = "pl"
            waitForIdle()
            onNode(hasText("Spróbuj ponownie · 1")).assertExists()

            language = "en"
            waitForIdle()
            onNode(hasText("Try again · 1")).assertExists()
        }

    /** Takes no parameters, so it would skip were the language not to recompose it; its remembered count shows it kept its state. */
    @Composable
    private fun Label() {
        val created = remember { ++instances }
        Text("${stringResource(Res.string.mobile_states_try_again)} · $created")
    }

    private var instances = 0
}
