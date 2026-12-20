package com.nothomealone.notifications.push

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * What a push carries once the connector has decrypted it: `pushPayloadSchema` in
 * packages/contracts/src/notifications/push-payload.ts (docs/notifications/spec.md#push-payload).
 */
@Serializable
data class PushPayload(
    val v: Int,
    /** The in-app notification's id, which a tap marks read. */
    val id: String,
    /** The notification type's module namespace, such as `chat`: the Android channel it shows in. */
    val namespace: String,
    val title: String,
    /** Empty for none. */
    val body: String,
    /** The web path a tap opens; `/notifications` when the notification has none. */
    val link: String,
    /** The Android notification tag: a newer push of the same tag replaces the shown one. */
    val tag: String,
    /**
     * What the app does besides showing it, such as [ACTION_LOCATE]; null for a notification. One this app
     * doesn't know reads as null, so the push is shown and nothing else is done, as an app that predates the
     * action would (docs/location/decisions/0007-live-position-and-locate-now.md).
     */
    val action: String? = null,
) {
    companion object {
        /** The only version this app reads. */
        const val VERSION = 1

        /** "Locate now": the phone sends a fresh position (docs/location/decisions/0007-live-position-and-locate-now.md). */
        const val ACTION_LOCATE = "locate"

        /** The actions this app knows. */
        private val ACTIONS = setOf(ACTION_LOCATE)

        private val json = Json { ignoreUnknownKeys = true }

        /**
         * The payload in [content], UTF-8 JSON; null for one this app can't show: not JSON, of another
         * version, or missing what the contract requires. Fields it doesn't know are ignored, and so is an
         * action it doesn't know.
         */
        fun parse(content: ByteArray): PushPayload? {
            val parsed =
                runCatching {
                    val element = json.parseToJsonElement(content.decodeToString())
                    if (element.jsonObject["v"]?.jsonPrimitive?.int != VERSION) return null
                    json.decodeFromJsonElement(serializer(), element)
                }.getOrNull() ?: return null
            return parsed.takeIf { it.isValid() }?.let { it.copy(action = it.action?.takeIf(ACTIONS::contains)) }
        }

        private fun PushPayload.isValid() = id.isNotEmpty() && namespace.isNotEmpty() && tag.isNotEmpty() && link.startsWith("/")
    }
}
