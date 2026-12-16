package com.nothomealone

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import kotlin.test.assertNotNull

/** Waits up to five seconds for a node [matcher] matches, as screens load and move. */
@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.waitFor(matcher: SemanticsMatcher) {
    waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty() }
}

/**
 * Clicks the node [matcher] matches on the UI thread, as a tap is: performClick runs it on the test's
 * thread, where NavController's lifecycle updates refuse to run ("must be called on the main thread").
 */
@OptIn(ExperimentalTestApi::class)
fun ComposeUiTest.clickOnUiThread(matcher: SemanticsMatcher) {
    val click =
        assertNotNull(
            onNode(matcher)
                .fetchSemanticsNode()
                .config
                .getOrNull(SemanticsActions.OnClick)
                ?.action,
        )
    runOnUiThread { click() }
}
