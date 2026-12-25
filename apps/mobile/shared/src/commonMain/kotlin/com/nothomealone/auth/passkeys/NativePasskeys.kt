package com.nothomealone.auth.passkeys

import com.nothomealone.auth.ApiMeta
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

/**
 * Passkeys in the app, through the system's [prompt], or in the browser when that can't work
 * (docs/mobile-app/decisions/0025-native-passkeys-on-android.md): the one place that decides. A ceremony
 * runs in the app only when the app has a prompt and the server says it trusts the app's passkeys
 * (`appPasskeys` in `/api/meta`); there, the member closing the prompt is [NativePasskeyResult.Cancelled], and any other failure of the
 * prompt is [NativePasskeyResult.HandOff], after which the caller opens the same step in a Custom Tab, as
 * it did before the app spoke Credential Manager.
 */
class NativePasskeys(
    private val prompt: PasskeyPrompt,
    private val serverMeta: StateFlow<ApiMeta?>,
) {
    /** Whether the server's passkeys are offered in the app, signed in or out; false, the buttons carry the arrow out. */
    val isOffered: Boolean get() = isOfferedBy(serverMeta.value)

    /** [isOffered] as it changes, such as when `/api/meta` is read again. */
    val offered: Flow<Boolean> = serverMeta.map(::isOfferedBy).distinctUntilChanged()

    /**
     * Makes a new passkey: [start] answers the server's creation options as JSON, and [finish] sends the
     * passkey's answer, whose result comes back in [NativePasskeyResult.Done]. Failures of [start] and
     * [finish], such as the server's problems, reach the caller as they were.
     */
    suspend fun <T> create(
        start: suspend () -> String,
        finish: suspend (registrationJson: String) -> T,
    ): NativePasskeyResult<T> = ceremony(start, PasskeyPrompt::create, finish)

    /** Answers with one of the member's passkeys, as [create] does with the server's request options. */
    suspend fun <T> get(
        start: suspend () -> String,
        finish: suspend (authenticationJson: String) -> T,
    ): NativePasskeyResult<T> = ceremony(start, PasskeyPrompt::get, finish)

    private fun isOfferedBy(meta: ApiMeta?): Boolean = prompt.isSupported && meta?.appPasskeys == true

    private suspend fun <T> ceremony(
        start: suspend () -> String,
        ask: suspend PasskeyPrompt.(optionsJson: String) -> PasskeyPromptResult,
        finish: suspend (responseJson: String) -> T,
    ): NativePasskeyResult<T> {
        if (!isOffered) return NativePasskeyResult.HandOff
        return when (val answer = prompt.ask(start())) {
            is PasskeyPromptResult.Answered -> NativePasskeyResult.Done(finish(answer.responseJson))
            PasskeyPromptResult.Cancelled -> NativePasskeyResult.Cancelled
            PasskeyPromptResult.Unavailable -> NativePasskeyResult.HandOff
        }
    }
}

/** How a passkey ceremony through [NativePasskeys] ended. */
sealed interface NativePasskeyResult<out T> {
    /** The passkey answered and the server took it. */
    data class Done<T>(
        val value: T,
    ) : NativePasskeyResult<T>

    /** The member closed the prompt: nothing changes, and they may try again. */
    data object Cancelled : NativePasskeyResult<Nothing>

    /** Passkeys can't work in the app here: the caller hands the step off to the web. */
    data object HandOff : NativePasskeyResult<Nothing>
}
