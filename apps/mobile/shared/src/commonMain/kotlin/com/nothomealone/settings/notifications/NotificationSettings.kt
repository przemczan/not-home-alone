package com.nothomealone.settings.notifications

import kotlinx.datetime.LocalTime

/**
 * The member's own notification settings (docs/notifications/spec.md#settings-and-quiet-hours): their
 * [timeZone], which quiet hours follow, their [quietHours], whether email can be sent to them, and in-app,
 * push and email for each type they may receive now, in the server's order. They belong to the member, not
 * to this phone.
 */
data class NotificationSettings(
    val timeZone: String,
    val quietHours: QuietHours,
    val emailAvailability: EmailAvailability,
    val types: List<NotificationTypeSetting>,
)

/**
 * When nothing is pushed: from [from] to [to] on the member's own clock, across midnight when [to] is
 * earlier. The server offers 22:00–07:00 while they are off and were never set.
 */
data class QuietHours(
    val enabled: Boolean,
    val from: LocalTime,
    val to: LocalTime,
)

/**
 * One notification type: [type] as the server names it, its module ([moduleKey], null for the
 * platform's admin alerts), its name on the settings page as [labelKey] in [namespace], and its channels.
 */
data class NotificationTypeSetting(
    val type: String,
    val moduleKey: String?,
    val namespace: String,
    val labelKey: String,
    val inApp: Boolean,
    val push: Boolean,
    /** Off until the member turns it on (notifications 0009). */
    val email: Boolean,
    /** False for chat's types, which are never emailed: no switch shows. */
    val emailOffered: Boolean,
)

/** Whether notifications can be emailed to the member now, and why not. */
enum class EmailAvailability {
    Available,

    /** No mail server is set up on this server. */
    EmailNotSet,

    /** The member has no confirmed email address (accounts-and-access 0027). */
    NoConfirmedEmail,
}

/** The types of one module, or the platform's admin alerts when [moduleKey] is null. */
data class NotificationTypeGroup(
    val moduleKey: String?,
    val types: List<NotificationTypeSetting>,
)

/**
 * The types by module, in the order the server gives them, the platform's admin alerts last, as the web
 * groups them.
 */
fun groupNotificationTypes(types: List<NotificationTypeSetting>): List<NotificationTypeGroup> {
    val byModule = types.groupBy { it.moduleKey }
    val modules = byModule.filterKeys { it != null }.map { (moduleKey, moduleTypes) -> NotificationTypeGroup(moduleKey, moduleTypes) }
    val adminAlerts = byModule[null]?.let { NotificationTypeGroup(null, it) }
    return modules + listOfNotNull(adminAlerts)
}

/** A time of day as the API and the screen write it, `07:00`. */
internal fun LocalTime.toTimeOfDay(): String = "${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}"
