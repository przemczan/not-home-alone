package com.nothomealone.location.reminders

import androidx.compose.runtime.Composable
import com.nothomealone.links.ModuleLinkRow
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.data.ReminderRepeat
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.sharing.MemberAvatar
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.resources.location_phone_reminders_allow_location
import com.nothomealone.resources.location_phone_reminders_choose_another
import com.nothomealone.resources.location_phone_reminders_delete
import com.nothomealone.resources.location_phone_reminders_edit
import com.nothomealone.resources.location_phone_reminders_turn_on_location
import com.nothomealone.resources.location_reminders_came_body
import com.nothomealone.resources.location_reminders_came_title
import com.nothomealone.resources.location_reminders_form_close
import com.nothomealone.resources.location_reminders_form_set_again
import com.nothomealone.resources.location_reminders_gone_body
import com.nothomealone.resources.location_reminders_gone_title
import com.nothomealone.resources.location_reminders_offer_use
import com.nothomealone.resources.location_reminders_repeats_every_time
import com.nothomealone.resources.location_reminders_repeats_every_time_last
import com.nothomealone.resources.location_reminders_repeats_once
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.WarningRow
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What the member can do in the app about a reminder that can't work, on the wide button of its panel. */
internal enum class ReminderFix(
    val label: StringResource,
) {
    AnotherPlace(Res.string.location_phone_reminders_choose_another),

    /** The phone's own setting. */
    TurnOnLocation(Res.string.location_phone_reminders_turn_on_location),
    AllowLocation(Res.string.location_phone_reminders_allow_location),
    TurnOnOwnLocation(Res.string.location_phone_reminders_turn_on_location),
    UseOwnLocation(Res.string.location_reminders_offer_use),
}

/**
 * What puts [reminder] right from here, null when nothing does. What a phone lacks is fixed only on that phone: this one's
 * settings are offered while [phone], null for one that can't send, does lack it. [ownLocationFix] is for the member's
 * own location.
 */
internal fun reminderFix(
    reminder: Reminder,
    ownLocationFix: ReminderFix?,
    phone: PhoneReadiness?,
): ReminderFix? =
    when (reminder.notWorking?.reason) {
        ReminderProblem.PlaceDeleted, ReminderProblem.NoPlaceOfTheKind -> {
            ReminderFix.AnotherPlace
        }

        ReminderProblem.PhoneLocationOff -> {
            ReminderFix.TurnOnLocation.takeIf { phone != null && !phone.locationOn }
        }

        ReminderProblem.PhonePermissionMissing -> {
            ReminderFix.AllowLocation.takeIf { phone != null && !(phone.location && phone.background) }
        }

        ReminderProblem.OwnLocationNotUsed -> {
            ownLocationFix
        }

        else -> {
            null
        }
    }

/** What a reminder's panel and its options do. */
internal class ReminderActions(
    val onEdit: (Reminder) -> Unit = {},
    val onDelete: (Reminder) -> Unit = {},
    val onSetAgain: (Reminder) -> Unit = {},
    val onFix: (Reminder, ReminderFix) -> Unit = { _, _ -> },
    /** Opens the linked item, by its path. */
    val onOpenLink: (path: String) -> Unit = {},
)

/**
 * A reminder read in the dock's panel: why it can't work, or when it came, then its linked item and how often it comes.
 * Its wide button is the [fix] for one that can't work, else Set again for one that came, else Edit; the dots hold the rest.
 */
@Composable
internal fun reminderPanel(
    reminder: Reminder,
    family: ReminderFamily,
    fix: ReminderFix?,
    now: Instant,
    timeZone: TimeZone,
    busy: Boolean,
    actions: ReminderActions,
    onOptions: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val came = reminder.group == ReminderGroup.Came
    return DockPanel(
        key = "reminder-${reminder.id}",
        title = reminder.text,
        onClose = onClose,
        row = {
            val dock = LocalDockState.current
            when {
                fix != null -> {
                    DockButtonRow(
                        text = stringResource(fix.label),
                        icon = Res.drawable.ic_map_pin,
                        // Another place opens the form over this panel; the others leave the screen.
                        onClick = {
                            if (fix == ReminderFix.AnotherPlace) {
                                actions.onFix(reminder, fix)
                            } else {
                                dock.closeThen { actions.onFix(reminder, fix) }
                            }
                        },
                        onOptions = onOptions,
                        busy = busy,
                    )
                }

                came -> {
                    DockButtonRow(
                        text = stringResource(Res.string.location_reminders_form_set_again),
                        icon = Res.drawable.ic_rotate_ccw,
                        onClick = { dock.closeThen { actions.onSetAgain(reminder) } },
                        onOptions = onOptions,
                        busy = busy,
                    )
                }

                else -> {
                    DockButtonRow(
                        text = stringResource(Res.string.location_phone_reminders_edit),
                        icon = Res.drawable.ic_pencil,
                        onClick = { actions.onEdit(reminder) },
                        onOptions = onOptions,
                        busy = busy,
                        main = false,
                    )
                }
            }
        },
    ) {
        val about = family.members.find { it.id == reminder.memberId && it.id != family.meId }
        PanelTitle(
            title = reminder.text,
            supporting = reminderWhenText(reminder, family),
            trailing = about?.let { member -> { MemberAvatar(member, AvatarSize.Md) } },
        )
        reminderProblemText(reminder, family, now, timeZone)?.let { WarningRow(it.title, it.body, Res.drawable.ic_triangle_alert) }
        val lastCame = reminder.lastCameAt?.let { recentTime(it, now, timeZone) }
        if (came && lastCame != null) {
            CalloutRow(
                title = stringResource(Res.string.location_reminders_came_title, lastCame),
                text = stringResource(Res.string.location_reminders_came_body),
            ) { Icon(Res.drawable.ic_bell, contentDescription = null) }
        }
        val dock = LocalDockState.current
        reminder.link?.let { link -> ModuleLinkRow(link, onOpen = { path -> dock.closeThen { actions.onOpenLink(path) } }) }
        val everyTime = reminder.repeat == ReminderRepeat.EveryTime
        DetailRow(
            text = if (everyTime) everyTimeText(lastCame) else stringResource(Res.string.location_reminders_repeats_once),
            icon = if (everyTime) Res.drawable.ic_repeat else Res.drawable.ic_bell,
        )
    }
}

/** "Every time", with when it last came once it has. */
@Composable
internal fun everyTimeText(lastCame: String?): String =
    if (lastCame == null) {
        stringResource(Res.string.location_reminders_repeats_every_time)
    } else {
        stringResource(Res.string.location_reminders_repeats_every_time_last, lastCame)
    }

/** The options of one reminder, under its panel's dots and as its row is held. */
@Composable
internal fun reminderOptionsPanel(
    reminder: Reminder,
    actions: ReminderActions,
    onClose: () -> Unit,
): DockPanel =
    DockPanel(key = "reminder-options-${reminder.id}", title = reminder.text, onClose = onClose) {
        PanelTitle(reminder.text)
        OptionRow(
            text = stringResource(Res.string.location_phone_reminders_edit),
            icon = Res.drawable.ic_pencil,
            onClick = { actions.onEdit(reminder) },
        )
        OptionRow(
            text = stringResource(Res.string.location_phone_reminders_delete),
            icon = Res.drawable.ic_trash_2,
            destructive = true,
            onClick = { actions.onDelete(reminder) },
        )
    }

/** A reminder that isn't there any more: a link's, or one deleted elsewhere while it was open. */
@Composable
internal fun reminderGonePanel(onClose: () -> Unit): DockPanel {
    val title = stringResource(Res.string.location_reminders_gone_title)
    return DockPanel(
        key = "reminder-gone",
        title = title,
        onClose = onClose,
        row = { DockButtonRow(stringResource(Res.string.location_reminders_form_close), onClick = onClose, hasCross = false) },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.location_reminders_gone_body))
    }
}
