package com.nothomealone.tasks.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.infrastructure.HttpResponse
import com.nothomealone.api.infrastructure.RequestConfig
import com.nothomealone.api.infrastructure.RequestMethod
import com.nothomealone.api.infrastructure.wrap
import com.nothomealone.api.models.ChangeTask200Response
import com.nothomealone.api.models.ChangeTaskRequest
import io.ktor.client.HttpClient
import io.ktor.http.ContentType
import io.ktor.http.content.TextContent
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/**
 * The generated API with the change of a task sent as JSON the app writes: the generated client leaves every
 * null field out, as its Json doesn't encode defaults, but the change route reads a field left out as "stays as
 * it is" and an explicit null as "cleared" (packages/contracts/src/tasks/routes.ts).
 */
internal class TasksApi(
    origin: String,
    httpClient: HttpClient,
) : DefaultApi(origin, httpClient) {
    /**
     * `PATCH /api/v1/tasks/{taskId}` with [body], as [changeTaskBody] writes it, sent as its text: the client's
     * serialization would guess a serializer per value of a JsonObject, and finds none.
     */
    suspend fun changeTask(
        taskId: String,
        body: JsonObject,
    ): HttpResponse<ChangeTask200Response> =
        jsonRequest(
            RequestConfig<Any?>(RequestMethod.PATCH, "/api/v1/tasks/$taskId", requiresAuthentication = true),
            TextContent(body.toString(), ContentType.Application.Json),
            listOf("sessionCookie", "bearer"),
        ).wrap()
}

/**
 * The change route's body: each field set in [changes], with `assigneeId`, `dueDate`, `dueTime` and `repeat` an
 * explicit null when cleared. A field left null, such as points a Parent set, is never sent.
 */
internal fun changeTaskBody(changes: TaskChanges): JsonObject {
    val set = ApiClient.JSON_DEFAULT.encodeToJsonElement(ChangeTaskRequest.serializer(), changes.toApiChanges()).jsonObject
    val cleared =
        buildMap {
            if (changes.assigneeId != null && changes.assigneeId.value == null) put("assigneeId", JsonNull)
            if (changes.dueDate != null && changes.dueDate.value == null) put("dueDate", JsonNull)
            if (changes.dueTime != null && changes.dueTime.value == null) put("dueTime", JsonNull)
            if (changes.repeat != null && changes.repeat.value == null) put("repeat", JsonNull)
        }
    return JsonObject(set + cleared)
}
