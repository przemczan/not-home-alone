package com.nothomealone.settings.notifications

import com.nothomealone.notifications.TextLookup
import com.nothomealone.notifications.lookUpText
import com.nothomealone.notifications.resourceNameOf
import com.nothomealone.resources.Res
import com.nothomealone.resources.allStringResources
import com.nothomealone.resources.ic_at_sign
import com.nothomealone.resources.ic_ban
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.ic_bot
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_chart_bar_decreasing
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_cpu
import com.nothomealone.resources.ic_database_backup
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.ic_gift
import com.nothomealone.resources.ic_hard_drive
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_map_pin_check
import com.nothomealone.resources.ic_map_pin_off
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_shield_alert
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.ic_thumbs_up
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.ic_webhook
import com.nothomealone.resources.location_notifications_your_location_title
import com.nothomealone.resources.mobile_push_types_arrivals
import com.nothomealone.resources.mobile_push_types_birthdays
import com.nothomealone.resources.mobile_push_types_check_ins
import com.nothomealone.resources.mobile_push_types_comment_mentions
import com.nothomealone.resources.mobile_push_types_connection_messages_hint
import com.nothomealone.resources.mobile_push_types_connections_know
import com.nothomealone.resources.mobile_push_types_control_handed_over
import com.nothomealone.resources.mobile_push_types_control_taken_back
import com.nothomealone.resources.mobile_push_types_departures
import com.nothomealone.resources.mobile_push_types_events
import com.nothomealone.resources.mobile_push_types_mentions
import com.nothomealone.resources.mobile_push_types_polls_closed
import com.nothomealone.resources.mobile_push_types_private_messages
import com.nothomealone.resources.mobile_push_types_rewards_given
import com.nothomealone.resources.mobile_push_types_rewards_turned_down
import com.nothomealone.resources.mobile_push_types_rewards_waiting
import com.nothomealone.resources.mobile_push_types_room_messages
import com.nothomealone.resources.mobile_push_types_tasks_approved
import com.nothomealone.resources.mobile_push_types_tasks_due
import com.nothomealone.resources.mobile_push_types_tasks_given
import com.nothomealone.resources.mobile_push_types_tasks_sent_back
import com.nothomealone.resources.mobile_push_types_tasks_to_approve
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/**
 * A type's name on the settings page: its `labelKey` in its `namespace`, as the web's i18next reads it;
 * null for a type the app has no text for, as from a server newer than the app.
 */
internal fun typeLabel(
    namespace: String,
    labelKey: String,
    strings: Map<String, StringResource> = Res.allStringResources,
): StringResource? = (lookUpText(namespace, labelKey, emptyMap(), strings = strings) as? TextLookup.Single)?.resource

/** A module's name, as the web titles its group by the module's `name` key; null for a module the app doesn't know. */
internal fun moduleName(
    moduleKey: String,
    strings: Map<String, StringResource> = Res.allStringResources,
): StringResource? = strings[resourceNameOf(moduleKey, MODULE_NAME_KEY)]

/**
 * How a type's row looks: its [icon] and a [name] short enough for one line, or null where its label is that short. A
 * [hint] says in its panel what its name doesn't.
 */
internal class NotificationTypeLook(
    val icon: DrawableResource,
    val name: StringResource? = null,
    val hint: StringResource? = null,
)

/** The look of [type], as the server names it; a bell and its label for one the app doesn't know. */
internal fun notificationTypeLook(type: String): NotificationTypeLook = looks[type] ?: NotificationTypeLook(Res.drawable.ic_bell)

private val looks: Map<String, NotificationTypeLook> =
    mapOf(
        "chat.mention" to NotificationTypeLook(Res.drawable.ic_at_sign, Res.string.mobile_push_types_mentions),
        "chat.private-message" to NotificationTypeLook(Res.drawable.ic_message_circle, Res.string.mobile_push_types_private_messages),
        "chat.room-message" to NotificationTypeLook(Res.drawable.ic_users, Res.string.mobile_push_types_room_messages),
        "chat.poll-closed" to NotificationTypeLook(Res.drawable.ic_chart_bar_decreasing, Res.string.mobile_push_types_polls_closed),
        "tasks.task-given" to NotificationTypeLook(Res.drawable.ic_square_check, Res.string.mobile_push_types_tasks_given),
        "tasks.task-reminder" to NotificationTypeLook(Res.drawable.ic_clock, Res.string.mobile_push_types_tasks_due),
        "tasks.task-waiting-for-approval" to
            NotificationTypeLook(Res.drawable.ic_thumbs_up, Res.string.mobile_push_types_tasks_to_approve),
        "tasks.task-approved" to NotificationTypeLook(Res.drawable.ic_circle_check, Res.string.mobile_push_types_tasks_approved),
        "tasks.task-sent-back" to NotificationTypeLook(Res.drawable.ic_undo_2, Res.string.mobile_push_types_tasks_sent_back),
        "tasks.mentioned" to NotificationTypeLook(Res.drawable.ic_at_sign, Res.string.mobile_push_types_comment_mentions),
        "calendar.event-reminder" to NotificationTypeLook(Res.drawable.ic_calendar, Res.string.mobile_push_types_events),
        "calendar.birthday-reminder" to NotificationTypeLook(Res.drawable.ic_cake, Res.string.mobile_push_types_birthdays),
        "calendar.mentioned" to NotificationTypeLook(Res.drawable.ic_at_sign, Res.string.mobile_push_types_comment_mentions),
        "location.arrived" to NotificationTypeLook(Res.drawable.ic_map_pin, Res.string.mobile_push_types_arrivals),
        "location.left" to NotificationTypeLook(Res.drawable.ic_log_out, Res.string.mobile_push_types_departures),
        "location.check-in" to NotificationTypeLook(Res.drawable.ic_map_pin_check, Res.string.mobile_push_types_check_ins),
        "location.child-location-off" to NotificationTypeLook(Res.drawable.ic_map_pin_off),
        "location.control-handed-over" to NotificationTypeLook(Res.drawable.ic_user, Res.string.mobile_push_types_control_handed_over),
        "location.control-taken-back" to NotificationTypeLook(Res.drawable.ic_users, Res.string.mobile_push_types_control_taken_back),
        "location.home-or-away" to NotificationTypeLook(Res.drawable.ic_plug, Res.string.mobile_push_types_connections_know),
        "location.reminder" to NotificationTypeLook(Res.drawable.ic_bell_plus),
        "location.your-location" to NotificationTypeLook(Res.drawable.ic_map_pin, Res.string.location_notifications_your_location_title),
        "rewards.reward-purchase-waiting" to NotificationTypeLook(Res.drawable.ic_trophy, Res.string.mobile_push_types_rewards_waiting),
        "rewards.purchase-given" to NotificationTypeLook(Res.drawable.ic_gift, Res.string.mobile_push_types_rewards_given),
        "rewards.purchase-turned-down" to NotificationTypeLook(Res.drawable.ic_ban, Res.string.mobile_push_types_rewards_turned_down),
        "documents.document-expires" to NotificationTypeLook(Res.drawable.ic_files),
        "admin-reset" to NotificationTypeLook(Res.drawable.ic_shield_alert),
        "backup-failed" to NotificationTypeLook(Res.drawable.ic_database_backup),
        "backups-work-again" to NotificationTypeLook(Res.drawable.ic_database_backup),
        "free-space-low" to NotificationTypeLook(Res.drawable.ic_hard_drive),
        "ai-provider-needs-admin" to NotificationTypeLook(Res.drawable.ic_cpu),
        "webhook-switched-off" to NotificationTypeLook(Res.drawable.ic_webhook),
        "connections-need-update" to NotificationTypeLook(Res.drawable.ic_plug),
        "webhooks-to-set-up-again" to NotificationTypeLook(Res.drawable.ic_webhook),
        "assistant-connected" to NotificationTypeLook(Res.drawable.ic_bot),
        "connection-message" to
            NotificationTypeLook(Res.drawable.ic_plug, hint = Res.string.mobile_push_types_connection_messages_hint),
    )

private const val MODULE_NAME_KEY = "name"
