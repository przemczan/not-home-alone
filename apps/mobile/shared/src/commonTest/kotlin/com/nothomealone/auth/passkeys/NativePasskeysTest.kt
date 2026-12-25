package com.nothomealone.auth.passkeys

import com.nothomealone.auth.ApiMeta
import com.nothomealone.auth.ApiMetaVersion
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NativePasskeysTest {
    private class FakePrompt(
        private val answer: PasskeyPromptResult,
    ) : PasskeyPrompt {
        val asked = mutableListOf<String>()

        override suspend fun create(optionsJson: String): PasskeyPromptResult {
            asked += "create $optionsJson"
            return answer
        }

        override suspend fun get(optionsJson: String): PasskeyPromptResult {
            asked += "get $optionsJson"
            return answer
        }
    }

    private fun meta(appPasskeys: Boolean) = ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = appPasskeys)

    @Test
    fun aServerThatTrustsTheAppsPasskeysGetsThePromptsAnswer() =
        runTest {
            val prompt = FakePrompt(PasskeyPromptResult.Answered("""{"id":"new"}"""))
            val passkeys = NativePasskeys(prompt, MutableStateFlow(meta(appPasskeys = true)))

            val result = passkeys.create(start = { """{"challenge":"c"}""" }, finish = { "added $it" })

            assertEquals(NativePasskeyResult.Done("""added {"id":"new"}"""), result)
            assertEquals(listOf("""create {"challenge":"c"}"""), prompt.asked)
        }

    @Test
    fun getOffersThePasskeysThroughThePromptsGet() =
        runTest {
            val prompt = FakePrompt(PasskeyPromptResult.Answered("answer"))
            val passkeys = NativePasskeys(prompt, MutableStateFlow(meta(appPasskeys = true)))

            val result = passkeys.get(start = { "options" }, finish = { it })

            assertEquals(NativePasskeyResult.Done("answer"), result)
            assertEquals(listOf("get options"), prompt.asked)
        }

    @Test
    fun anOlderServerOrOneOnPlainHttpHandsOffWithoutAskingAnything() =
        runTest {
            listOf(null, meta(appPasskeys = false)).forEach { serverMeta ->
                val prompt = FakePrompt(PasskeyPromptResult.Answered("answer"))
                var started = false
                val passkeys = NativePasskeys(prompt, MutableStateFlow(serverMeta))

                val result = passkeys.create(start = { "options".also { started = true } }, finish = { it })

                assertEquals(NativePasskeyResult.HandOff, result)
                assertFalse(started)
                assertTrue(prompt.asked.isEmpty())
                assertFalse(passkeys.isOffered)
            }
        }

    @Test
    fun noProviderOrUnverifiedAssetLinksHandOffWithoutFinishing() =
        runTest {
            var finished = false
            val passkeys = NativePasskeys(FakePrompt(PasskeyPromptResult.Unavailable), MutableStateFlow(meta(appPasskeys = true)))

            val result = passkeys.get(start = { "options" }, finish = { finished = true })

            assertEquals(NativePasskeyResult.HandOff, result)
            assertFalse(finished)
        }

    @Test
    fun theMemberClosingThePromptIsCancelledNotAHandOff() =
        runTest {
            var finished = false
            val passkeys = NativePasskeys(FakePrompt(PasskeyPromptResult.Cancelled), MutableStateFlow(meta(appPasskeys = true)))

            val result = passkeys.create(start = { "options" }, finish = { finished = true })

            assertEquals(NativePasskeyResult.Cancelled, result)
            assertFalse(finished)
        }

    @Test
    fun anAppWithoutAPromptNeverOffersPasskeys() {
        val passkeys = NativePasskeys(PasskeyPrompt.Unavailable, MutableStateFlow(meta(appPasskeys = true)))

        assertFalse(passkeys.isOffered)
    }

    @Test
    fun isOfferedFollowsTheServersMeta() {
        val serverMeta = MutableStateFlow<ApiMeta?>(meta(appPasskeys = false))
        val passkeys = NativePasskeys(FakePrompt(PasskeyPromptResult.Cancelled), serverMeta)
        assertFalse(passkeys.isOffered)

        serverMeta.value = meta(appPasskeys = true)

        assertTrue(passkeys.isOffered)
    }
}
