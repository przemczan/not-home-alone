package com.nothomealone.auth.passkeys

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.infrastructure.HttpResponse
import com.nothomealone.api.infrastructure.RequestConfig
import com.nothomealone.api.infrastructure.RequestMethod
import com.nothomealone.api.infrastructure.wrap
import com.nothomealone.api.models.AddOwnTotp201Response
import com.nothomealone.api.models.ExchangeAppSignInCode200Response
import com.nothomealone.api.models.SignIn200ResponseOneOf
import io.ktor.client.HttpClient
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.content.TextContent
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/**
 * The generated API with the passkey requests sent and read as the WebAuthn JSON Credential Manager speaks
 * (packages/contracts/src/passkey-credentials.ts): the server's options carry more fields than the client's
 * models name, such as the algorithms and the passkeys to leave out, and a passkey's answer goes back whole.
 */
internal class PasskeysApi(
    origin: String,
    httpClient: HttpClient,
) : DefaultApi(origin, httpClient) {
    /** `POST /api/v1/account/passkeys/options`: the creation options for adding a passkey. */
    suspend fun ownPasskeyCreationOptions(): String = startOwnPasskeyRegistration().optionsJson()

    /** `POST /api/v1/account/passkeys`: adds the passkey [registrationJson] made, under [name]. */
    suspend fun addOwnPasskey(
        registrationJson: String,
        name: String,
    ): HttpResponse<AddOwnTotp201Response> =
        send(
            "/api/v1/account/passkeys",
            buildJsonObject {
                put("response", Json.parseToJsonElement(registrationJson))
                put("name", name)
            },
        ).wrap()

    /** `POST /api/v1/session/confirm/passkey/options`: the request options for confirming it's the member. */
    suspend fun confirmRequestOptions(): String = startPasskeyConfirm().optionsJson()

    /** `POST /api/v1/session/confirm/passkey`: confirms the sign-in with the passkey's [authenticationJson]. */
    suspend fun confirmSignInWithPasskey(authenticationJson: String): HttpResponse<SignIn200ResponseOneOf> =
        send(
            "/api/v1/session/confirm/passkey",
            buildJsonObject { put("response", Json.parseToJsonElement(authenticationJson)) },
        ).wrap()

    /** `POST /api/v1/app-sign-in/passkey/options`, signed out: the request options for signing the app in. */
    suspend fun appSignInRequestOptions(): String = startAppPasskeySignIn().optionsJson()

    /** `POST /api/v1/app-sign-in/passkey`, signed out: signs the app in with [authenticationJson] for a bearer token. */
    suspend fun signInAppWithPasskey(authenticationJson: String): HttpResponse<ExchangeAppSignInCode200Response> =
        send(
            "/api/v1/app-sign-in/passkey",
            buildJsonObject { put("response", Json.parseToJsonElement(authenticationJson)) },
            signedIn = false,
        ).wrap()

    private suspend fun send(
        path: String,
        body: JsonObject,
        signedIn: Boolean = true,
    ): io.ktor.client.statement.HttpResponse =
        jsonRequest(
            RequestConfig<Any?>(RequestMethod.POST, path, requiresAuthentication = signedIn),
            TextContent(body.toString(), ContentType.Application.Json),
            if (signedIn) listOf("sessionCookie", "bearer") else emptyList(),
        )
}

/** The answer's `options`, as the server wrote them. */
internal suspend fun HttpResponse<*>.optionsJson(): String =
    Json
        .parseToJsonElement(response.bodyAsText())
        .jsonObject
        .getValue("options")
        .toString()
