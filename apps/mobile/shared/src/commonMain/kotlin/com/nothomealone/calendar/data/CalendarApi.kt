package com.nothomealone.calendar.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.infrastructure.HttpResponse
import com.nothomealone.api.infrastructure.RequestConfig
import com.nothomealone.api.infrastructure.RequestMethod
import com.nothomealone.api.infrastructure.wrap
import com.nothomealone.api.models.ChangeCalendarEvent200Response
import com.nothomealone.api.models.ChangeCalendarEventRequestChanges
import io.ktor.client.HttpClient
import io.ktor.http.ContentType
import io.ktor.http.content.TextContent
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/**
 * The generated API with the change of an event sent as JSON the app writes: the generated client leaves
 * every null field out, as its Json doesn't encode defaults, but the change route reads a field left out as
 * "stays as it is" and an explicit null as "cleared" (packages/contracts calendar routes).
 */
internal class CalendarApi(
    origin: String,
    httpClient: HttpClient,
) : DefaultApi(origin, httpClient) {
    /**
     * `PATCH /api/v1/calendar/events/{eventId}` with [body], as [changeRequestBody] writes it, sent as its text:
     * the client's serialization would guess a serializer per value of a JsonObject, and finds none.
     */
    suspend fun changeCalendarEvent(
        eventId: String,
        body: JsonObject,
    ): HttpResponse<ChangeCalendarEvent200Response> =
        jsonRequest(
            RequestConfig<Any?>(RequestMethod.PATCH, "/api/v1/calendar/events/$eventId", requiresAuthentication = true),
            TextContent(body.toString(), ContentType.Application.Json),
            listOf("sessionCookie", "bearer"),
        ).wrap()
}

/**
 * The change route's body: [scope] and [occurrence] only when given, and in `changes` each field set, with
 * `repeat`, `birthYear` and `placeLink` an explicit null when cleared.
 */
internal fun changeRequestBody(
    changes: CalendarEventChanges,
    scope: EventScope?,
    occurrence: String?,
): JsonObject =
    buildJsonObject {
        scope?.let { put("scope", it.apiValue) }
        occurrence?.let { put("occurrence", it) }
        put("changes", changes.toChangesJson())
    }

private fun CalendarEventChanges.toChangesJson(): JsonObject {
    val set = ApiClient.JSON_DEFAULT.encodeToJsonElement(ChangeCalendarEventRequestChanges.serializer(), toApiChanges()).jsonObject
    val cleared =
        buildMap {
            if (repeat != null && repeat.value == null) put("repeat", JsonNull)
            if (birthYear != null && birthYear.value == null) put("birthYear", JsonNull)
            if (placeLink != null && placeLink.value == null) put("placeLink", JsonNull)
        }
    return JsonObject(set + cleared)
}
