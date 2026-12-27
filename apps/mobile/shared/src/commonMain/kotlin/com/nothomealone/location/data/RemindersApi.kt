package com.nothomealone.location.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.infrastructure.HttpResponse
import com.nothomealone.api.infrastructure.RequestConfig
import com.nothomealone.api.infrastructure.RequestMethod
import com.nothomealone.api.infrastructure.wrap
import com.nothomealone.api.models.ChangeLocationReminder200Response
import com.nothomealone.api.models.ChangeLocationReminderRequest
import io.ktor.client.HttpClient
import io.ktor.http.ContentType
import io.ktor.http.content.TextContent
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/**
 * The generated API with the change of a reminder sent as JSON the app writes: the generated client leaves every null
 * field out, but the change route reads an explicit null link as "no link any more".
 */
internal class RemindersApi(
    origin: String,
    httpClient: HttpClient,
) : DefaultApi(origin, httpClient) {
    /** `PATCH /api/v1/location/reminders/{reminderId}` with [body], as [changeReminderBody] writes it, sent as its text. */
    suspend fun changeReminder(
        reminderId: String,
        body: JsonObject,
    ): HttpResponse<ChangeLocationReminder200Response> =
        jsonRequest(
            RequestConfig<Any?>(RequestMethod.PATCH, "/api/v1/location/reminders/$reminderId", requiresAuthentication = true),
            TextContent(body.toString(), ContentType.Application.Json),
            listOf("sessionCookie", "bearer"),
        ).wrap()
}

/** The change route's body: each field set in [changes], with `link` an explicit null when it is removed. */
internal fun changeReminderBody(changes: ReminderChanges): JsonObject {
    val set = ApiClient.JSON_DEFAULT.encodeToJsonElement(ChangeLocationReminderRequest.serializer(), changes.toRequest()).jsonObject
    val linkRemoved = changes.link != null && changes.link.value == null
    return if (linkRemoved) JsonObject(set + ("link" to JsonNull)) else set
}
