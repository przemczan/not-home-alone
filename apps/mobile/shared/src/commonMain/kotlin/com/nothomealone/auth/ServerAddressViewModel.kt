package com.nothomealone.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Why the address can't be used, each shown under the field with its own words. */
enum class ServerAddressError {
    Unreachable,
    NotNotHomeAlone,
    NeedsHttps,
    UntrustedCertificate,
}

data class ServerAddressUiState(
    /** What the field shows. */
    val typed: String = "",
    val checking: Boolean = false,
    val error: ServerAddressError? = null,
    /** The host the error names, as it was checked. */
    val errorAddress: String = "",
    /** The address came from a link the app was opened with, and the member hasn't edited it. */
    val fromLink: Boolean = false,
) {
    val canContinue: Boolean get() = typed.isNotBlank() && !checking
}

/**
 * The server's address, checked against `/api/meta` before the browser opens
 * (docs/mobile-app/decisions/0016). A version mismatch keeps the server and opens the version prompt.
 * An address a link brought only fills the field: nothing is checked until the member continues.
 */
class ServerAddressViewModel(
    private val authRepository: AuthRepository,
    private val versionGate: VersionGate,
    private val serverAddressLinks: ServerAddressLinks,
) : ViewModel() {
    private val state =
        MutableStateFlow(
            ServerAddressUiState(
                typed = (authRepository.session.value as? SessionState.NoServer)?.lastServer?.host.orEmpty(),
            ),
        )
    val uiState: StateFlow<ServerAddressUiState> = state.asStateFlow()
    private var checking: Job? = null

    init {
        viewModelScope.launch { serverAddressLinks.address.filterNotNull().collect(::fillIn) }
    }

    /** Editing the field clears the error. */
    fun onAddressChange(typed: String) = state.update { it.copy(typed = typed, error = null, fromLink = false) }

    /** "Continue" and the keyboard's Done. */
    fun onContinue() {
        val current = state.value
        if (!current.canContinue) return
        when (val input = ServerAddress.parse(current.typed)) {
            ServerAddressInput.Empty -> Unit
            ServerAddressInput.NeedsHttps -> fail(ServerAddressError.NeedsHttps, current.typed)
            ServerAddressInput.Invalid -> fail(ServerAddressError.Unreachable, current.typed.trim())
            is ServerAddressInput.Valid -> check(input.address)
        }
    }

    /** The dock's cross and system back while the server is checked: the address stays, to change it. */
    fun onStop() {
        checking?.cancel()
        state.update { it.copy(checking = false) }
    }

    private fun fillIn(address: ServerAddress) {
        onStop()
        state.update { it.copy(typed = address.host, error = null, fromLink = true) }
        serverAddressLinks.markFilledIn()
    }

    private fun check(address: ServerAddress) {
        state.update { it.copy(typed = address.host, checking = true, error = null) }
        checking =
            viewModelScope.launch {
                val error =
                    when (versionGate.check(address)) {
                        is MetaVerdict.Ok, is MetaVerdict.AppTooOld, is MetaVerdict.ServerTooOld -> null
                        MetaVerdict.Unreachable -> ServerAddressError.Unreachable
                        MetaVerdict.NotNotHomeAlone -> ServerAddressError.NotNotHomeAlone
                        MetaVerdict.UntrustedCertificate -> ServerAddressError.UntrustedCertificate
                    }
                if (error == null) {
                    authRepository.chooseServer(address)
                    state.update { it.copy(checking = false) }
                } else {
                    state.update { it.copy(checking = false, error = error, errorAddress = address.host) }
                }
            }
    }

    private fun fail(
        error: ServerAddressError,
        address: String,
    ) = state.update { it.copy(error = error, errorAddress = address) }
}
