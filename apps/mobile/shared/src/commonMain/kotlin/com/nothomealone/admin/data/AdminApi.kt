package com.nothomealone.admin.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.infrastructure.HttpResponse
import com.nothomealone.api.infrastructure.RequestConfig
import com.nothomealone.api.infrastructure.RequestMethod
import com.nothomealone.api.infrastructure.wrap
import com.nothomealone.api.models.SetMemberPermissions200Response
import com.nothomealone.api.models.UpdateOwnProfile200Response
import com.nothomealone.profile.putMemberColour
import io.ktor.client.HttpClient
import io.ktor.http.ContentType
import io.ktor.http.content.TextContent
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * The generated API with the two admin requests it can't send as the server reads them, each sent as JSON the
 * app writes, as its text: the client's serialization would guess a serializer per value of a JsonObject.
 */
internal class AdminApi(
    origin: String,
    httpClient: HttpClient,
) : DefaultApi(origin, httpClient) {
    /**
     * `PUT /api/v1/members/{memberId}/permissions`: the generated request holds a single permission where the
     * server takes a map of them by module key.
     */
    suspend fun setMemberPermissions(
        memberId: String,
        changes: Map<String, ModulePermission>,
    ): HttpResponse<SetMemberPermissions200Response> =
        send(RequestMethod.PUT, "/api/v1/members/$memberId/permissions", setMemberPermissionsBody(changes)).wrap()

    /**
     * `PATCH /api/v1/members/{memberId}/profile` with [body], as [memberProfileBody] writes it: the generated
     * client leaves every null field out, but the route reads an explicit null birthday as "cleared".
     */
    suspend fun updateMemberProfile(
        memberId: String,
        body: JsonObject,
    ): HttpResponse<UpdateOwnProfile200Response> = send(RequestMethod.PATCH, "/api/v1/members/$memberId/profile", body).wrap()

    private suspend fun send(
        method: RequestMethod,
        path: String,
        body: JsonObject,
    ): io.ktor.client.statement.HttpResponse =
        jsonRequest(
            RequestConfig<Any?>(method, path, requiresAuthentication = true),
            TextContent(body.toString(), ContentType.Application.Json),
            listOf("sessionCookie", "bearer"),
        )
}

/** `{"permissions":{"<module key>":"edit"|"view"|"none"}}`. */
internal fun setMemberPermissionsBody(changes: Map<String, ModulePermission>): JsonObject =
    JsonObject(mapOf("permissions" to JsonObject(changes.mapValues { (_, permission) -> JsonPrimitive(permission.apiValue) })))

internal val ModulePermission.apiValue: String
    get() =
        when (this) {
            ModulePermission.Edit -> "edit"
            ModulePermission.View -> "view"
            ModulePermission.None -> "none"
        }

/** The profile route's body: each field set in [change], with the birthday an explicit null when cleared. */
internal fun memberProfileBody(change: MemberProfileChange): JsonObject =
    buildJsonObject {
        change.displayName?.let { put("displayName", it) }
        change.username?.let { put("username", it) }
        change.colour?.let { putMemberColour(it) }
        change.birthday?.let { birthdayChange ->
            val birthday = birthdayChange.value
            if (birthday == null) {
                put("birthday", JsonNull)
            } else {
                put(
                    "birthday",
                    buildJsonObject {
                        put("day", birthday.day)
                        put("month", birthday.month)
                        birthday.year?.let { put("year", it) }
                    },
                )
            }
        }
    }
