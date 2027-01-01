package com.nothomealone.auth

import com.nothomealone.version.VersionGate
import io.ktor.http.Url
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first

/**
 * The links that open the app with a server's address filled in, such as "Open in the app" once someone joined
 * in the browser (docs/mobile-app/decisions/0016). Any web page can send one, so it only ever fills the address
 * screen's field, where the member reads the address and chooses "Continue"; signed in, it does nothing.
 */
class ServerAddressLinks(
    signInRedirectUri: String,
    private val appLinkInbox: AppLinkInbox,
    private val authRepository: AuthRepository,
    private val versionGate: VersionGate,
) {
    private val signInLink = Url(signInRedirectUri)
    private val waiting = MutableStateFlow<ServerAddress?>(null)

    /** The address a link brought, until the address screen has it in its field. */
    val address: StateFlow<ServerAddress?> = waiting.asStateFlow()

    /** Follows the links for the app's life, from once the kept session is read. */
    suspend fun follow() {
        authRepository.session.first { it != SessionState.Starting }
        appLinkInbox.links.collect(::onAppLink)
    }

    /** The address is in the field: the same link opened again fills it again. */
    fun markFilledIn() {
        waiting.value = null
    }

    private fun onAppLink(uri: String) {
        val link = runCatching { Url(uri) }.getOrNull() ?: return
        if (!link.isAppLink(signInLink, PATH)) return
        appLinkInbox.markHandled()
        val linked = ServerAddress.parse(link.parameters[ADDRESS].orEmpty())
        if (linked !is ServerAddressInput.Valid) return
        when (val session = authRepository.session.value) {
            is SessionState.NoServer -> {
                waiting.value = linked.address
            }

            is SessionState.SignedOut -> {
                if (session.server == linked.address) return
                waiting.value = linked.address
                authRepository.askForServer()
                versionGate.forget()
            }

            is SessionState.SignedIn, SessionState.Starting -> {}
        }
    }

    private companion object {
        // As `appServerAddressLink` in packages/contracts writes them.
        const val PATH = "/server-address"
        const val ADDRESS = "address"
    }
}
