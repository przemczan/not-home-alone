package com.nothomealone.settings.signinmethods.data

import com.nothomealone.api.models.AddOwnTotpRequest
import com.nothomealone.api.models.ChangeOwnPasswordRequest
import com.nothomealone.api.models.GetOwnSignInMethods200Response
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf1Passkey
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf2
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf2Link
import com.nothomealone.api.models.ListEnabledSsoProviders200ResponseProvidersInner
import com.nothomealone.api.models.RenameOwnPasskeyRequest
import com.nothomealone.api.models.StartSetupSecondFactor200Response
import com.nothomealone.auth.passkeys.NativePasskeyResult
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeysApi
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.settings.SettingsQueries
import kotlinx.coroutines.flow.Flow

/**
 * The member's own sign-in methods (design 13.1–13.13), kept in memory only. Every write throws the
 * server's [com.nothomealone.data.api.ApiProblemException]; [toSignInMethodsRefusal] names the ones the
 * screen explains. Writes the server marks `recentSignIn` throw `recent-sign-in-required` until the member
 * confirms it's them: callers run them through [com.nothomealone.shell.confirm.RecentSignIn].
 */
interface SignInMethodsRepository {
    val methods: Flow<LoadState<SignInMethods>>

    /** The providers the instance offers to link, for "Link {{provider}}" (13.4). */
    val providers: Flow<LoadState<List<SsoProvider>>>

    suspend fun refresh()

    suspend fun startAuthenticatorApp(): TotpEnrolment

    suspend fun addAuthenticatorApp(
        enrolmentToken: String,
        code: String,
        name: String,
    ): AddedAuthenticatorApp

    /**
     * Whether "Add passkey" makes the passkey in the app, with the phone's passkey prompt; false, it hands off
     * to the web (docs/mobile-app/decisions/0025-native-passkeys-on-android.md).
     */
    val passkeysInApp: Flow<Boolean>

    /**
     * Makes a passkey named [name] with the phone's prompt and adds it: [NativePasskeyResult.Cancelled] when the
     * member closed the prompt, [NativePasskeyResult.HandOff] when the app can't make one, and the server's
     * problems thrown as the other writes'.
     */
    suspend fun addPasskey(name: String): NativePasskeyResult<AddedPasskey>

    /** Removes an authenticator app or a passkey, both second factors to the server. */
    suspend fun removeSecondFactor(secondFactorId: String)

    suspend fun renamePasskey(
        passkeyId: String,
        name: String,
    )

    /** Ten new codes, the old ones voided. */
    suspend fun makeNewRecoveryCodes(): List<String>

    /** Changes the password, or sets one for a member who has none. */
    suspend fun changePassword(password: String)

    suspend fun removePassword()

    suspend fun unlink(linkId: String)
}

class ApiSignInMethodsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val nativePasskeys: NativePasskeys,
) : SignInMethodsRepository {
    override val methods: Flow<LoadState<SignInMethods>> =
        queryCache.observe(SettingsQueries.SIGN_IN_METHODS) { load() }

    override val providers: Flow<LoadState<List<SsoProvider>>> =
        queryCache.observe(SettingsQueries.SSO_PROVIDERS) {
            signedInApi
                .api()
                .listEnabledSsoProviders()
                .body()
                .providers
                .map { it.toSsoProvider() }
        }

    override suspend fun refresh() {
        queryCache.refresh(SettingsQueries.SIGN_IN_METHODS)
        queryCache.refresh(SettingsQueries.SSO_PROVIDERS)
    }

    private suspend fun load(): SignInMethods =
        signedInApi
            .api()
            .getOwnSignInMethods()
            .body()
            .toSignInMethods()

    override suspend fun startAuthenticatorApp(): TotpEnrolment =
        signedInApi
            .api()
            .startOwnTotpEnrolment()
            .body()
            .toTotpEnrolment()

    override suspend fun addAuthenticatorApp(
        enrolmentToken: String,
        code: String,
        name: String,
    ): AddedAuthenticatorApp {
        val added = signedInApi.api().addOwnTotp(AddOwnTotpRequest(enrolmentToken, code, name)).body()
        changed()
        return AddedAuthenticatorApp(added.secondFactor.toTotpItem(), added.recoveryCodes)
    }

    override val passkeysInApp: Flow<Boolean> = nativePasskeys.offered

    override suspend fun addPasskey(name: String): NativePasskeyResult<AddedPasskey> {
        val passkeys = signedInApi.api { origin, client -> PasskeysApi(origin, client) }
        val result =
            nativePasskeys.create(
                start = { passkeys.ownPasskeyCreationOptions() },
                finish = { registrationJson ->
                    val added = passkeys.addOwnPasskey(registrationJson, name).body()
                    AddedPasskey(added.secondFactor.toPasskeyItem(), added.recoveryCodes)
                },
            )
        if (result is NativePasskeyResult.Done) changed()
        return result
    }

    override suspend fun removeSecondFactor(secondFactorId: String) {
        signedInApi.api().removeOwnSecondFactor(secondFactorId)
        changed()
    }

    override suspend fun renamePasskey(
        passkeyId: String,
        name: String,
    ) {
        signedInApi.api().renameOwnPasskey(passkeyId, RenameOwnPasskeyRequest(name))
        changed()
    }

    override suspend fun makeNewRecoveryCodes(): List<String> {
        val codes =
            signedInApi
                .api()
                .regenerateOwnRecoveryCodes()
                .body()
                .recoveryCodes
        changed()
        return codes
    }

    override suspend fun changePassword(password: String) {
        signedInApi.api().changeOwnPassword(ChangeOwnPasswordRequest(password))
        changed()
    }

    override suspend fun removePassword() {
        signedInApi.api().removeOwnPassword()
        changed()
    }

    override suspend fun unlink(linkId: String) {
        signedInApi.api().unlinkOwnSso(linkId)
        changed()
    }

    // The answers don't carry the whole list, so it loads again rather than being patched.
    private fun changed() = queryCache.invalidate(SettingsQueries.SIGN_IN_METHODS)
}

internal fun GetOwnSignInMethods200Response.toSignInMethods(): SignInMethods {
    val instances = methods.map { it.actualInstance }
    return SignInMethods(
        hasPassword = instances.any { it is GetOwnSignInMethods200ResponseMethodsInnerOneOf },
        passkeys =
            secondFactors
                .filter { it.kind == GetOwnSignInMethods200ResponseMethodsInnerOneOf1Passkey.Kind.passkey }
                .map { it.toPasskeyItem() },
        linkedSignIns =
            instances
                .filterIsInstance<GetOwnSignInMethods200ResponseMethodsInnerOneOf2>()
                .map { it.link.toSsoLinkItem() },
        authenticatorApps =
            secondFactors
                .filter { it.kind == GetOwnSignInMethods200ResponseMethodsInnerOneOf1Passkey.Kind.totp }
                .map { it.toTotpItem() },
        recoveryCodes =
            if (secondStepRequired) RecoveryCodesState.Available(recoveryCodesLeft.toInt()) else RecoveryCodesState.NotNeeded,
        secondFactorRequired = secondFactorRequired,
    )
}

private fun GetOwnSignInMethods200ResponseMethodsInnerOneOf1Passkey.toTotpItem() = TotpItem(id, name, createdAt, lastUsedAt)

private fun GetOwnSignInMethods200ResponseMethodsInnerOneOf1Passkey.toPasskeyItem() = PasskeyItem(id, name, createdAt, lastUsedAt)

internal fun GetOwnSignInMethods200ResponseMethodsInnerOneOf2Link.toSsoLinkItem() =
    SsoLinkItem(
        id = id,
        providerId = providerId,
        providerKind =
            when (providerKind) {
                GetOwnSignInMethods200ResponseMethodsInnerOneOf2Link.ProviderKind.google -> SsoProviderKind.Google
                GetOwnSignInMethods200ResponseMethodsInnerOneOf2Link.ProviderKind.github -> SsoProviderKind.GitHub
                GetOwnSignInMethods200ResponseMethodsInnerOneOf2Link.ProviderKind.oidc -> SsoProviderKind.Oidc
            },
        providerName = providerName,
        providerEnabled = providerEnabled,
        email = email,
        createdAt = createdAt,
        lastUsedAt = lastUsedAt,
    )

private fun ListEnabledSsoProviders200ResponseProvidersInner.toSsoProvider() =
    SsoProvider(
        id = id,
        kind =
            when (kind) {
                ListEnabledSsoProviders200ResponseProvidersInner.Kind.google -> SsoProviderKind.Google
                ListEnabledSsoProviders200ResponseProvidersInner.Kind.github -> SsoProviderKind.GitHub
                ListEnabledSsoProviders200ResponseProvidersInner.Kind.oidc -> SsoProviderKind.Oidc
            },
        name = name,
    )

private fun StartSetupSecondFactor200Response.toTotpEnrolment() =
    TotpEnrolment(
        enrolmentToken = enrolmentToken,
        qrCode = qrCode,
        setupKey = setupKey,
        otpauthUri = otpauthUri,
        expiresAt = expiresAt,
    )
