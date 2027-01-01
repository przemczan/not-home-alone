package com.nothomealone.auth

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.ExchangeAppSignInCodeRequest
import com.nothomealone.api.models.GetSession200ResponseOneOf
import com.nothomealone.api.models.GetSession200ResponseOneOfMember
import com.nothomealone.api.models.SignInWithGoogleAccountRequest
import com.nothomealone.auth.passkeys.NativePasskeyResult
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.auth.passkeys.PasskeysApi
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.platform.DeviceSettings
import io.ktor.client.HttpClient
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/**
 * The app's session with its family's server (docs/mobile-app/decisions/0006 and 0016, architecture 0007):
 * the chosen server, the swap of the sign-in code for a bearer token, and signing out.
 */
class AuthRepository(
    private val httpClient: HttpClient,
    private val tokenStore: BearerTokenStore,
    private val deviceSettings: DeviceSettings,
    private val redirectUri: String,
    /** Every registered cleaner, the token store's among them, asked for when the session ends. */
    private val signOutCleaners: () -> List<SignOutCleaner>,
    private val queuedChangesCounters: () -> List<QueuedChangesCounter> = { emptyList() },
    private val phoneAccountSignIn: PhoneAccountSignIn = PhoneAccountSignIn.Unavailable,
    private val nativePasskeys: NativePasskeys = NativePasskeys(PasskeyPrompt.Unavailable, MutableStateFlow(null)),
) : SessionEnded {
    private val state = MutableStateFlow<SessionState>(SessionState.Starting)
    val session: StateFlow<SessionState> = state.asStateFlow()

    private val signedInBefore = MutableStateFlow(false)

    /** Whether someone has ever signed in on this phone, on any server; known once the session isn't Starting. */
    val hasSignedIn: StateFlow<Boolean> = signedInBefore.asStateFlow()

    /** Held while the session ends on the phone, and while a profile is kept, which mustn't outlive it. */
    private val ending = Mutex()

    /** Reads the kept server, token and profile: the app opens signed in, offline too, when they are there. */
    suspend fun restore() {
        signedInBefore.value = deviceSettings.hasSignedIn()
        val server = deviceSettings.serverHost()?.let(ServerAddress::fromSaved)
        val profile = deviceSettings.signedInProfile()?.let(::decodeProfile)
        val token = tokenStore.bearerToken()
        if (server != null && token != null && profile != null) {
            // Signed in before the app kept this.
            if (!hasSignedIn.value) keepHasSignedIn()
            state.value = SessionState.SignedIn(server, profile.member, profile.family)
            return
        }
        // A token without its server or profile, such as from a sign-in cut short, mustn't go with later calls.
        if (token != null) tokenStore.clear()
        state.value = if (server == null) SessionState.NoServer() else SessionState.SignedOut(server)
    }

    /**
     * Reads `GET /api/v1/session` again while signed in and keeps what changed, such as the member's
     * language or name after a profile change on the web. Offline or on any failure, the session stays as
     * it is; a `401` ends it through the HTTP client.
     */
    suspend fun refreshProfile() {
        val signedIn = state.value as? SessionState.SignedIn ?: return
        val session =
            try {
                DefaultApi(signedIn.server.origin, httpClient).getSession().body().actualInstance as? GetSession200ResponseOneOf
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                null
            } ?: return
        keepProfile(signedIn, profileOf(session))
    }

    /**
     * Keeps [family] as the signed-in family, as an admin saved its name and time zone: the server's answer is
     * the family as saved, so the header shows the new name without reading the session again, offline since too.
     */
    suspend fun familyChanged(family: Family) {
        val signedIn = state.value as? SessionState.SignedIn ?: return
        keepProfile(signedIn, SignedInProfile(signedIn.member, family))
    }

    /**
     * Keeps [profile] as [signedIn]'s, unless the session ended meanwhile: nothing of an ended session is kept.
     * Under [ending], so a sign-out under way can't clear the profile and then have this write it back.
     */
    private suspend fun keepProfile(
        signedIn: SessionState.SignedIn,
        profile: SignedInProfile,
    ) = ending.withLock {
        if (state.value != signedIn) return@withLock
        deviceSettings.setSignedInProfile(json.encodeToString(SignedInProfile.serializer(), profile))
        state.value = signedIn.copy(member = profile.member, family = profile.family)
    }

    /** Keeps the server the member confirmed on the address screen, to sign in to next. */
    suspend fun chooseServer(server: ServerAddress) {
        deviceSettings.setServerHost(server.host)
        state.value = SessionState.SignedOut(server)
    }

    /**
     * Back to the address screen for an address a link brought. The server kept stays kept until the member
     * continues with another, as any web page can send such a link.
     */
    fun askForServer() {
        state.value = SessionState.NoServer()
    }

    /** "Change" and "Change server": back to the address screen, with the last address filled in. */
    suspend fun changeServer() {
        val last = (state.value as? SessionState.SignedOut)?.server
        deviceSettings.setServerHost(null)
        state.value = SessionState.NoServer(last)
    }

    /**
     * Swaps [code] and its PKCE verifier at `POST /api/v1/app-sign-in/token`, keeps the token in the
     * SecureStore only, then loads `GET /api/v1/session`. Answers false when any step fails, which the
     * member sees as a failed sign-in. [onLinked] is called once the token is kept, before the session loads.
     */
    suspend fun completeSignIn(
        server: ServerAddress,
        code: String,
        codeVerifier: String,
        onLinked: () -> Unit = {},
    ): Boolean {
        val api = DefaultApi(server.origin, httpClient)
        val outcome =
            signInWithToken(server, api, onLinked) {
                api.exchangeAppSignInCode(ExchangeAppSignInCodeRequest(code, codeVerifier, redirectUri)).body().token
            }
        return outcome == GoogleAccountSignInResult.SignedIn
    }

    /**
     * Whether [server] offers signing in with the phone's Google account (`googleAccountSignIn` of
     * `GET /api/v1/sso/providers`) and this build can show the picker. A server older than it leaves the
     * field out, and any failure counts as not offered: the browser sign-in is always there.
     */
    suspend fun offersGoogleAccountSignIn(server: ServerAddress): Boolean {
        if (!phoneAccountSignIn.isAvailable) return false
        return try {
            DefaultApi(server.origin, httpClient).listEnabledSsoProviders().body().googleAccountSignIn == true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    /**
     * "Continue with Google": a nonce from `POST /api/v1/app-sign-in/google/nonce`, the account picker
     * with it, then the ID token to `POST /api/v1/app-sign-in/google`, whose bearer token is kept as
     * [completeSignIn] keeps it. [onAccountChosen] is called once the picker answered with an account,
     * before the token is sent, and [onLinked] as [completeSignIn] calls it.
     */
    suspend fun signInWithGoogleAccount(
        server: ServerAddress,
        onAccountChosen: () -> Unit = {},
        onLinked: () -> Unit = {},
    ): GoogleAccountSignInResult {
        val api = DefaultApi(server.origin, httpClient)
        val nonce =
            try {
                api.issueGoogleSignInNonce().body().nonce
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                return GoogleAccountSignInResult.Failed
            }
        val idToken =
            when (val picked = phoneAccountSignIn.getIdToken(nonce)) {
                is PhoneAccountSignInResult.Token -> picked.idToken
                PhoneAccountSignInResult.Cancelled -> return GoogleAccountSignInResult.Cancelled
                PhoneAccountSignInResult.NoAccount -> return GoogleAccountSignInResult.NoAccount
                PhoneAccountSignInResult.Failed -> return GoogleAccountSignInResult.Failed
            }
        onAccountChosen()
        return signInWithToken(server, api, onLinked) {
            api.signInWithGoogleAccount(SignInWithGoogleAccountRequest(idToken, nonce)).body().token
        }
    }

    /** Whether the server being signed in to offers "Sign in with a passkey" in the app (`appPasskeys` in `/api/meta`). */
    val offersPasskeySignIn: Flow<Boolean> get() = nativePasskeys.offered

    /**
     * "Sign in with a passkey" (docs/mobile-app/decisions/0025): options from
     * `POST /api/v1/app-sign-in/passkey/options`, the system's passkey prompt with them, then its answer to
     * `POST /api/v1/app-sign-in/passkey`, whose bearer token is kept as [completeSignIn] keeps it.
     * [onPasskeyChosen] is called once the prompt answered, before the answer is sent, and [onLinked] as
     * [completeSignIn] calls it. When passkeys can't work in the app, nothing is sent and the answer is [PasskeySignInResult.HandOff].
     */
    suspend fun signInWithPasskey(
        server: ServerAddress,
        onPasskeyChosen: () -> Unit = {},
        onLinked: () -> Unit = {},
    ): PasskeySignInResult {
        val api = PasskeysApi(server.origin, httpClient)
        val result =
            try {
                nativePasskeys.get(
                    start = { api.appSignInRequestOptions() },
                    finish = { authenticationJson ->
                        onPasskeyChosen()
                        signInWithToken(server, api, onLinked) { api.signInAppWithPasskey(authenticationJson).body().token }
                    },
                )
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // The options didn't come: the server can't be reached or refused, as with any other sign-in.
                return PasskeySignInResult.Failed
            }
        return when (result) {
            is NativePasskeyResult.Done -> {
                if (result.value == GoogleAccountSignInResult.SignedIn) PasskeySignInResult.SignedIn else PasskeySignInResult.Failed
            }

            NativePasskeyResult.Cancelled -> {
                PasskeySignInResult.Cancelled
            }

            NativePasskeyResult.HandOff -> {
                PasskeySignInResult.HandOff
            }
        }
    }

    /**
     * Gets a bearer token from [swap], keeps it in the SecureStore only, calls [onLinked], then loads `GET /api/v1/session`.
     * Any failure clears what was kept.
     */
    private suspend fun signInWithToken(
        server: ServerAddress,
        api: DefaultApi,
        onLinked: () -> Unit,
        swap: suspend () -> String,
    ): GoogleAccountSignInResult =
        try {
            tokenStore.save(swap())
            onLinked()
            val signedIn = api.getSession().body().actualInstance as? GetSession200ResponseOneOf
            if (signedIn == null) {
                clearLocally()
                GoogleAccountSignInResult.Failed
            } else {
                val profile = profileOf(signedIn)
                deviceSettings.setServerHost(server.host)
                deviceSettings.setSignedInProfile(json.encodeToString(SignedInProfile.serializer(), profile))
                keepHasSignedIn()
                state.value = SessionState.SignedIn(server, profile.member, profile.family)
                GoogleAccountSignInResult.SignedIn
            }
        } catch (cancelled: CancellationException) {
            // Back while signing in: a token already saved must still go, though this coroutine is cancelled.
            withContext(NonCancellable) { clearLocally() }
            throw cancelled
        } catch (problem: ApiProblemException) {
            clearLocally()
            if (problem.problem.type == SECOND_FACTOR_REQUIRED) {
                GoogleAccountSignInResult.SecondFactorRequired
            } else {
                GoogleAccountSignInResult.Failed
            }
        } catch (_: Exception) {
            clearLocally()
            GoogleAccountSignInResult.Failed
        }

    /**
     * Ends the session at `DELETE /api/v1/session` when the server can be reached, then clears the phone
     * whatever the answer, offline too. The server's address is kept.
     */
    suspend fun signOut() {
        val server = currentServer()
        if (server != null && tokenStore.bearerToken() != null) {
            try {
                DefaultApi(server.origin, httpClient).signOut()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Best effort: the session still ends on the phone, and the server lets it expire.
            }
        }
        clearLocally()
    }

    /**
     * A `401` from any call: the token no longer works, so the member signs in again on the same server. The
     * requests under way may all answer `401`; the first ends the session, and the others find it ended.
     */
    override suspend fun sessionEnded() =
        withContext(NonCancellable) {
            ending.withLock { if (state.value is SessionState.SignedIn) clearLocallyLocked() }
        }

    /** The member's changes not sent yet, which the question before signing out warns about; 0 with none queued. */
    suspend fun queuedChanges(): Int = queuedChangesCounters().sumOf { it.queuedChanges() }

    // Never cut short once begun, as by a cleaner cancelling the load whose 401 ended the session: that would
    // leave the token half-cleared and the app on the signed-in shell.
    private suspend fun clearLocally() = withContext(NonCancellable) { ending.withLock { clearLocallyLocked() } }

    private suspend fun clearLocallyLocked() {
        signOutCleaners().forEach { cleaner -> cleaner.clear() }
        deviceSettings.setSignedInProfile(null)
        val server = currentServer()
        state.value = if (server != null) SessionState.SignedOut(server) else SessionState.NoServer()
    }

    private suspend fun keepHasSignedIn() {
        deviceSettings.setHasSignedIn()
        signedInBefore.value = true
    }

    private fun currentServer(): ServerAddress? =
        when (val current = state.value) {
            is SessionState.SignedIn -> current.server
            is SessionState.SignedOut -> current.server
            else -> null
        }

    private fun profileOf(session: GetSession200ResponseOneOf) =
        SignedInProfile(
            member =
                SignedInMember(
                    id = session.member.id,
                    displayName = session.member.displayName,
                    isAdmin = session.member.isAdmin,
                    role =
                        when (session.member.role) {
                            GetSession200ResponseOneOfMember.Role.parent -> MemberRole.Parent
                            GetSession200ResponseOneOfMember.Role.child -> MemberRole.Child
                        },
                    language = session.member.language?.value,
                    colour = session.member.customColour ?: session.member.colour.value,
                    avatarUrl = session.member.avatarUrl,
                    secondFactorEnrolmentRequired = session.member.secondFactorEnrolmentRequired,
                    recoveryCodesRequired = session.member.recoveryCodesRequired,
                ),
            family = Family(name = session.family.name, timeZone = session.family.timeZone),
        )

    private fun decodeProfile(text: String): SignedInProfile? =
        try {
            json.decodeFromString(SignedInProfile.serializer(), text)
        } catch (_: SerializationException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }

    /** The profile kept in [DeviceSettings] between starts. */
    @Serializable
    private data class SignedInProfile(
        val member: SignedInMember,
        val family: Family,
    )

    private companion object {
        val json = Json { ignoreUnknownKeys = true }

        /** The member must confirm with a second factor, which only the browser sign-in asks for. */
        const val SECOND_FACTOR_REQUIRED = "/problems/second-factor-required"
    }
}

/** How "Continue with Google" ended. */
enum class GoogleAccountSignInResult {
    SignedIn,

    /** The member closed the account picker. */
    Cancelled,

    /** The phone has no Google account to pick. */
    NoAccount,

    /** The account needs a second factor: the member finishes in the browser. */
    SecondFactorRequired,

    Failed,
}

/** How "Sign in with a passkey" ended. */
enum class PasskeySignInResult {
    SignedIn,

    /** The member closed the passkey prompt. */
    Cancelled,

    /** Passkeys can't work in the app with this server or phone: the member signs in in the browser instead. */
    HandOff,

    Failed,
}
