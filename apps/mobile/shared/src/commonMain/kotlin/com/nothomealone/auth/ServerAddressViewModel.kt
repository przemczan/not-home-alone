package com.nothomealone.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Why the address can't be used, each shown under the field with its own words (design 1.2). */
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
) {
    val canContinue: Boolean get() = typed.isNotBlank() && !checking
}

/**
 * Design 1.1 and 1.2: the server's address, checked against `/api/meta` before the browser opens
 * (docs/mobile-app/decisions/0016). A version mismatch keeps the server and opens the version prompt.
 */
class ServerAddressViewModel(
    private val authRepository: AuthRepository,
    private val versionGate: VersionGate,
) : ViewModel() {
    private val state =
        MutableStateFlow(
            ServerAddressUiState(
                typed = (authRepository.session.value as? SessionState.NoServer)?.lastServer?.host.orEmpty(),
            ),
        )
    val uiState: StateFlow<ServerAddressUiState> = state.asStateFlow()
    private var checking: Job? = null

    /** Editing the field clears the error. */
    fun onAddressChange(typed: String) = state.update { it.copy(typed = typed, error = null) }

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
