package com.nothomealone.notifications.push

/** The Android channel a push of an action shows in: silent, and apart from the modules' channels. */
data class ActionChannel(
    val id: String,
    /** As Android's settings list it, in the app's language. */
    val name: String,
    val description: String,
)

/**
 * What a push's [PushPayload.action] makes the app do besides showing it, done by the feature that owns the
 * action, which registers it in Koin; notifications know no more of the feature than this.
 */
interface PushActionHandler {
    /** The action it does, such as [PushPayload.ACTION_LOCATE]. */
    val action: String

    /** The channel its pushes show in, made again on each push as a module's is. */
    suspend fun channel(): ActionChannel

    /** A push of the action came, and was shown; [delivery] says how it came as far as the platform tells, for the log. */
    fun onPush(delivery: String)

    /** The member tapped the push's notification, so the app is on screen now. */
    fun onTap()
}

/** The handlers of the actions the app knows; a push of an action none handles is only shown. */
class PushActions(
    handlers: List<PushActionHandler>,
) {
    private val byAction = handlers.associateBy { it.action }

    fun handlerOf(action: String?): PushActionHandler? = action?.let(byAction::get)
}
