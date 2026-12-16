package com.nothomealone.live

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

// The live-updates socket's messages, by hand after packages/contracts/src/live-updates/messages.ts.

/** Where the live-updates socket opens; it is no REST route, so the generated client doesn't have it. */
const val EVENTS_PATH: String = "/api/v1/events"

/** The server closes the socket with this code when the session ended, such as on sign-out elsewhere. */
const val SESSION_ENDED_CLOSE_CODE: Short = 4401

/** The most event types one subscription may name. */
const val SUBSCRIBE_EVENTS_MAX: Int = 200

/** What the app sends on the socket. */
@Serializable
sealed interface ClientMessage

/**
 * Subscribes to [events], replacing the socket's earlier subscription. A reconnecting app sends where it
 * stopped in [resume], so the server replays what it missed.
 */
@Serializable
@SerialName("subscribe")
data class SubscribeMessage(
    val events: List<String>,
    val resume: Resume? = null,
) : ClientMessage

/** The last [sequence] the app saw in the stream [streamId]. */
@Serializable
data class Resume(
    val streamId: String,
    val sequence: Long,
)

/** What the server sends on the socket. */
@Serializable
sealed interface ServerMessage

/**
 * The server took a subscription. [sequence] is the stream's last sequence now: replayed events, if
 * any, come next, then live ones.
 */
@Serializable
@SerialName("subscribed")
data class SubscribedMessage(
    val streamId: String,
    val sequence: Long,
    val events: List<String>,
    val catchUp: CatchUp,
) : ServerMessage

/** How a subscriber catches up after a resume. */
@Serializable
enum class CatchUp {
    /** Nothing to catch up on: no resume was sent. */
    @SerialName("none")
    None,

    /** The missed events follow. */
    @SerialName("replayed")
    Replayed,

    /** The missed events can't be replayed (another stream, or no longer buffered): refetch everything. */
    @SerialName("refetch-all")
    RefetchAll,
}

@Serializable
@SerialName("event")
data class EventMessage(
    val event: LiveEvent,
) : ServerMessage

/** The server refused a subscription, such as one with more than [SUBSCRIBE_EVENTS_MAX] types. */
@Serializable
@SerialName("refused")
data class RefusedMessage(
    val reason: String,
) : ServerMessage

/**
 * A live event: its [type], when it [occurredAt] and its place in the stream, [sequence], which ephemeral
 * events such as `chat.typing` don't have. [fields] are its own fields, ids only, kept whatever they are.
 */
@Serializable(with = LiveEventSerializer::class)
data class LiveEvent(
    val type: String,
    val occurredAt: String,
    val sequence: Long? = null,
    val fields: JsonObject = JsonObject(emptyMap()),
)

/** Reads the event as one object, so fields this app doesn't know are kept rather than refused. */
internal object LiveEventSerializer : KSerializer<LiveEvent> {
    private const val TYPE = "type"
    private const val OCCURRED_AT = "occurredAt"
    private const val SEQUENCE = "sequence"

    override val descriptor: SerialDescriptor = JsonObject.serializer().descriptor

    override fun deserialize(decoder: Decoder): LiveEvent {
        val json = JsonObject.serializer().deserialize(decoder)
        return LiveEvent(
            type = json.string(TYPE),
            occurredAt = json.string(OCCURRED_AT),
            sequence = (json[SEQUENCE] as? JsonPrimitive)?.longOrNull,
            fields = JsonObject(json - setOf(TYPE, OCCURRED_AT, SEQUENCE)),
        )
    }

    private fun JsonObject.string(name: String): String =
        (get(name) as? JsonPrimitive)?.takeIf { it.isString }?.content ?: throw SerializationException("An event with no $name")

    override fun serialize(
        encoder: Encoder,
        value: LiveEvent,
    ) {
        val stamped = mutableMapOf<String, JsonElement>(TYPE to JsonPrimitive(value.type), OCCURRED_AT to JsonPrimitive(value.occurredAt))
        value.sequence?.let { stamped[SEQUENCE] = JsonPrimitive(it) }
        JsonObject.serializer().serialize(encoder, JsonObject(stamped + value.fields))
    }
}

/** One of the event's own string fields, such as `moduleKey`; null when it has none. */
fun LiveEvent.stringField(name: String): String? = (fields[name] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

internal val liveJson =
    Json {
        ignoreUnknownKeys = true
        classDiscriminator = "type"
    }

internal fun ClientMessage.encode(): String = liveJson.encodeToString(ClientMessage.serializer(), this)

/** The server's message in [text]; null for one this app doesn't understand, such as from a newer server. */
internal fun decodeServerMessage(text: String): ServerMessage? =
    try {
        liveJson.decodeFromString(ServerMessage.serializer(), text)
    } catch (_: IllegalArgumentException) {
        // SerializationException is one: an unknown type, a missing field or text that isn't JSON.
        null
    }
