package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable
import com.nothomealone.location.phone.joinNames
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_off
import com.nothomealone.resources.accounts_settings_mobile_push_supporting
import com.nothomealone.resources.accounts_settings_mobile_reaches_email
import com.nothomealone.resources.accounts_settings_mobile_reaches_in_app
import com.nothomealone.resources.accounts_settings_mobile_reaches_push
import com.nothomealone.resources.accounts_settings_mobile_sign_in_with_and
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_bell_ring
import com.nothomealone.resources.ic_mail
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.notifications_settings_types_email
import com.nothomealone.resources.notifications_settings_types_email_confirm_link
import com.nothomealone.resources.notifications_settings_types_email_no_confirmed
import com.nothomealone.resources.notifications_settings_types_email_not_set
import com.nothomealone.resources.notifications_settings_types_in_app
import com.nothomealone.resources.notifications_settings_types_platform
import com.nothomealone.resources.notifications_settings_types_push
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SettingSwitchRow
import com.nothomealone.ui.components.closeThen
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A type as its row and its panel show it: its [name], and what it tells of in [about] where the name is shorter, with a [hint] where one is needed. */
internal class NamedType(
    val type: NotificationTypeSetting,
    val icon: DrawableResource,
    val name: String,
    val about: String?,
    val hint: String?,
)

@Composable
internal fun namedType(type: NotificationTypeSetting): NamedType {
    val look = notificationTypeLook(type.type)
    val label = typeLabel(type.namespace, type.labelKey)?.let { stringResource(it) } ?: type.type
    val name = look.name?.let { stringResource(it) }
    return NamedType(
        type = type,
        icon = look.icon,
        name = name ?: label,
        about = label.takeIf { name != null },
        hint = look.hint?.let { stringResource(it) },
    )
}

/** The module's name, or that the types are about the account and the server. */
@Composable
internal fun NotificationTypeGroup.title(): String {
    val module = moduleKey ?: return stringResource(Res.string.notifications_settings_types_platform)
    return moduleName(module)?.let { stringResource(it) } ?: module
}

/** Where a type reaches the member: "In the app, push and email", or "Off". Email counts only while it can be sent to them. */
@Composable
internal fun reachesText(
    type: NotificationTypeSetting,
    emailAvailable: Boolean,
): String {
    val places =
        listOfNotNull(
            Res.string.accounts_settings_mobile_reaches_in_app.takeIf { type.inApp },
            Res.string.accounts_settings_mobile_reaches_push.takeIf { type.push },
            Res.string.accounts_settings_mobile_reaches_email.takeIf { type.email && type.emailOffered && emailAvailable },
        ).map { stringResource(it) }
    if (places.isEmpty()) return stringResource(Res.string.accounts_settings_mobile_off)
    return joinNames(places) { rest, last -> stringResource(Res.string.accounts_settings_mobile_sign_in_with_and, rest, last) }
        .replaceFirstChar { it.uppercase() }
}

/** Where one type reaches the member, each a switch that saves at once. Chat's types, never emailed, have no email switch. */
@Composable
internal fun notificationTypePanel(
    named: NamedType,
    emailAvailability: EmailAvailability,
    actions: NotificationSettingsActions,
    onClose: () -> Unit,
): DockPanel {
    val type = named.type
    return DockPanel(key = type.type, title = named.name, onClose = onClose) {
        PanelTitle(named.name, supporting = named.about)
        SettingSwitchRow(
            text = stringResource(Res.string.notifications_settings_types_in_app),
            icon = Res.drawable.ic_bell,
            checked = type.inApp,
            onCheckedChange = { actions.onInAppChange(type, it) },
        )
        SettingSwitchRow(
            text = stringResource(Res.string.notifications_settings_types_push),
            icon = Res.drawable.ic_bell_ring,
            checked = type.push,
            onCheckedChange = { actions.onPushChange(type, it) },
            supporting = stringResource(Res.string.accounts_settings_mobile_push_supporting),
        )
        if (type.emailOffered) {
            SettingSwitchRow(
                text = stringResource(Res.string.notifications_settings_types_email),
                icon = Res.drawable.ic_mail,
                checked = type.email,
                onCheckedChange = { actions.onEmailChange(type, it) },
                supporting = emailProblem(emailAvailability)?.let { stringResource(it) },
                enabled = emailAvailability == EmailAvailability.Available,
            )
            if (emailAvailability == EmailAvailability.NoConfirmedEmail && actions.onOpenProfile != null) {
                OptionRow(
                    text = stringResource(Res.string.notifications_settings_types_email_confirm_link),
                    icon = Res.drawable.ic_user,
                    onClick = closeThen(actions.onOpenProfile),
                )
            }
        }
        named.hint?.let { PanelHint(it) }
    }
}

/** Why email can't be sent to the member now; null while it can. */
private fun emailProblem(availability: EmailAvailability): StringResource? =
    when (availability) {
        EmailAvailability.Available -> null
        EmailAvailability.EmailNotSet -> Res.string.notifications_settings_types_email_not_set
        EmailAvailability.NoConfirmedEmail -> Res.string.notifications_settings_types_email_no_confirmed
    }
