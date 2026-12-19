package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_recovery_codes_title
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_add
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_added_at
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_body
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_default_name
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_last_used_at
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_never_used
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_named
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_title
import com.nothomealone.resources.accounts_sign_in_methods_last_for_admin
import com.nothomealone.resources.accounts_sign_in_methods_linked_description
import com.nothomealone.resources.accounts_sign_in_methods_linked_link
import com.nothomealone.resources.accounts_sign_in_methods_linked_linked_at
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_admin
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_admin_action
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_member
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_title
import com.nothomealone.resources.accounts_sign_in_methods_linked_none
import com.nothomealone.resources.accounts_sign_in_methods_linked_only_method
import com.nothomealone.resources.accounts_sign_in_methods_linked_provider_disabled
import com.nothomealone.resources.accounts_sign_in_methods_linked_title
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_body
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_default_name
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_only_method
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_title
import com.nothomealone.resources.accounts_sign_in_methods_password_body
import com.nothomealone.resources.accounts_sign_in_methods_password_body_hint
import com.nothomealone.resources.accounts_sign_in_methods_password_change
import com.nothomealone.resources.accounts_sign_in_methods_password_none
import com.nothomealone.resources.accounts_sign_in_methods_password_none_hint
import com.nothomealone.resources.accounts_sign_in_methods_password_only_method
import com.nothomealone.resources.accounts_sign_in_methods_password_remove
import com.nothomealone.resources.accounts_sign_in_methods_password_set
import com.nothomealone.resources.accounts_sign_in_methods_password_title
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_description
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_left
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_left_hint
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_none
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_regenerate
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_running_out
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_when
import com.nothomealone.resources.common_moments_today
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_life_buoy
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rectangle_ellipsis
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.settings.sessions.sessionDate
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProvider
import com.nothomealone.settings.signinmethods.data.TotpItem
import com.nothomealone.settings.signinmethods.data.canRemovePasskey
import com.nothomealone.settings.signinmethods.data.canRemovePassword
import com.nothomealone.settings.signinmethods.data.canRemoveSecondFactor
import com.nothomealone.settings.signinmethods.data.canUnlink
import com.nothomealone.settings.signinmethods.data.isLow
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** How many recovery codes the server makes at once. */
private const val RECOVERY_CODE_COUNT = 10

/** When the cards' dates are read: now, in the phone's time zone. */
internal class MethodDates(
    val now: Instant,
    val timeZone: TimeZone,
)

/** "You sign in with your username and password.", "Change password" or "Set password", and the bin while another way stays. */
@Composable
internal fun PasswordCard(
    methods: SignInMethods,
    actions: SignInMethodsActions,
) {
    val colors = NhaTheme.colors
    MethodCard(icon = Res.drawable.ic_rectangle_ellipsis, title = stringResource(Res.string.accounts_sign_in_methods_password_title)) {
        CardBlock {
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                Text(
                    text =
                        stringResource(
                            if (methods.hasPassword) {
                                Res.string.accounts_sign_in_methods_password_body
                            } else {
                                Res.string.accounts_sign_in_methods_password_none
                            },
                        ),
                    style = NhaTheme.typography.body,
                    color = colors.foreground,
                )
                Text(
                    text =
                        stringResource(
                            if (methods.hasPassword) {
                                Res.string.accounts_sign_in_methods_password_body_hint
                            } else {
                                Res.string.accounts_sign_in_methods_password_none_hint
                            },
                        ),
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Button(
                    text =
                        stringResource(
                            if (methods.hasPassword) {
                                Res.string.accounts_sign_in_methods_password_change
                            } else {
                                Res.string.accounts_sign_in_methods_password_set
                            },
                        ),
                    onClick = actions.onChangePassword,
                    variant = ButtonVariant.Secondary,
                )
                Spacer(modifier = Modifier.weight(1f))
                if (methods.canRemovePassword()) {
                    IconButton(
                        icon = Res.drawable.ic_trash_2,
                        contentDescription = stringResource(Res.string.accounts_sign_in_methods_password_remove),
                        onClick = actions.onRemovePassword,
                    )
                }
            }
            // The design drops the bin rather than greying it out, and says why in its place.
            if (methods.hasPassword && !methods.canRemovePassword()) {
                Explanation(stringResource(Res.string.accounts_sign_in_methods_password_only_method))
            }
        }
    }
}

/**
 * The passkeys, each opening its sheet (13.11), and "Add passkey", which opens 13.14's sheet when [inApp], and
 * otherwise carries the arrow out and hands off to the web.
 */
@Composable
internal fun PasskeysCard(
    methods: SignInMethods,
    inApp: Boolean,
    actions: SignInMethodsActions,
    dates: MethodDates,
) {
    val passkeys = methods.passkeys
    val keptReason =
        when {
            methods.canRemovePasskey() -> null
            methods.signInMethodCount <= 1 -> stringResource(Res.string.accounts_sign_in_methods_passkeys_only_method)
            else -> stringResource(Res.string.accounts_sign_in_methods_last_for_admin)
        }
    val defaultName = stringResource(Res.string.accounts_sign_in_methods_passkeys_default_name)
    MethodCard(icon = Res.drawable.ic_fingerprint_pattern, title = stringResource(Res.string.accounts_sign_in_methods_passkeys_title)) {
        val addPasskey: @Composable () -> Unit = {
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_passkeys_add),
                onClick = { actions.onAddPasskey(defaultName) },
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_plus,
                trailingIcon = if (inApp) null else Res.drawable.ic_external_link,
            )
        }
        if (passkeys.isEmpty()) {
            CardBlock {
                CardDescription(stringResource(Res.string.accounts_sign_in_methods_passkeys_body))
                addPasskey()
            }
            return@MethodCard
        }
        CardBlock(bottom = NhaSpacing.space1) { CardDescription(stringResource(Res.string.accounts_sign_in_methods_passkeys_body)) }
        Rows(passkeys) { passkey ->
            PasskeyRow(passkey, dates, onOpen = { actions.onOpenPasskey(passkey) })
        }
        CardBlock(top = NhaSpacing.space1) {
            keptReason?.let { Explanation(it) }
            addPasskey()
        }
    }
}

@Composable
private fun PasskeyRow(
    passkey: PasskeyItem,
    dates: MethodDates,
    onOpen: () -> Unit,
) {
    ListRow(
        title = passkey.name,
        supportingText = addedAndUsed(passkey.createdAt, passkey.lastUsedAt, dates),
        trailing = {
            Icon(
                icon = Res.drawable.ic_pencil,
                contentDescription = null,
                size = NhaSpacing.space5,
                tint = NhaTheme.colors.subtleForeground,
            )
        },
        onClick = onOpen,
    )
}

/**
 * The linked sign-ins with "Unlink", then "Link {{provider}}" for each provider not linked yet, which
 * hands off to the web. With no provider at all, where providers come from instead (13.4, empty).
 */
@Composable
internal fun LinkedSignInsCard(
    methods: SignInMethods,
    providersToLink: List<SsoProvider>,
    noProvider: Boolean,
    isAdmin: Boolean,
    actions: SignInMethodsActions,
    dates: MethodDates,
) {
    val links = methods.linkedSignIns
    MethodCard(icon = Res.drawable.ic_link, title = stringResource(Res.string.accounts_sign_in_methods_linked_title)) {
        if (links.isEmpty()) {
            CardBlock {
                CardDescription(stringResource(Res.string.accounts_sign_in_methods_linked_description))
                if (noProvider) {
                    NoProvider(isAdmin = isAdmin, onSetUpProvider = actions.onSetUpProvider)
                } else {
                    Text(
                        text = stringResource(Res.string.accounts_sign_in_methods_linked_none),
                        style = NhaTheme.typography.body,
                        color = NhaTheme.colors.mutedForeground,
                    )
                }
                LinkButtons(providersToLink, actions)
            }
            return@MethodCard
        }
        CardBlock(bottom = NhaSpacing.space1) { CardDescription(stringResource(Res.string.accounts_sign_in_methods_linked_description)) }
        Rows(links) { link ->
            LinkRow(link, canUnlink = methods.canUnlink(), dates = dates, onUnlink = { actions.onUnlink(link) })
        }
        val onlyMethod = !methods.canUnlink()
        if (onlyMethod || providersToLink.isNotEmpty()) {
            CardBlock(top = NhaSpacing.space1) {
                if (onlyMethod) Explanation(stringResource(Res.string.accounts_sign_in_methods_linked_only_method))
                LinkButtons(providersToLink, actions)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LinkButtons(
    providers: List<SsoProvider>,
    actions: SignInMethodsActions,
) {
    if (providers.isEmpty()) return
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        providers.forEach { provider ->
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_linked_link, provider.name),
                onClick = { actions.onLinkProvider(provider) },
                variant = ButtonVariant.Secondary,
                trailingIcon = Res.drawable.ic_external_link,
            )
        }
    }
}

/** A provider's sign-in: its initial, the email it gave, when it was linked and last used, and "Unlink". */
@Composable
private fun LinkRow(
    link: SsoLinkItem,
    canUnlink: Boolean,
    dates: MethodDates,
    onUnlink: () -> Unit,
) {
    val colors = NhaTheme.colors
    val linkedAt = stringResource(Res.string.accounts_sign_in_methods_linked_linked_at, dayOf(link.createdAt, dates))
    ListRow(
        title = link.providerName,
        leading = { ProviderTile(link.providerName) },
        supporting = {
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                link.email?.let { email ->
                    // One line, as the design's: an address broken mid-word reads as two.
                    Text(
                        text = email,
                        style = NhaTheme.typography.bodySm,
                        color = colors.mutedForeground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    text = "$linkedAt · ${lastUsed(link.lastUsedAt, dates)}",
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                )
                if (!link.providerEnabled) {
                    Badge(text = stringResource(Res.string.accounts_sign_in_methods_linked_provider_disabled), tone = BadgeTone.Warning)
                }
            }
        },
        trailing = {
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_linked_unlink),
                onClick = onUnlink,
                variant = ButtonVariant.Ghost,
                enabled = canUnlink,
                // Its text lines up with the card's padding, as the design's.
                modifier = Modifier.offset(x = NhaSpacing.space3Point5),
            )
        },
    )
}

/** The design's `.sec-prov`: the provider's initial on a bordered tile. */
@Composable
private fun ProviderTile(name: String) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space10)
                .background(colors.card, shape)
                .border(NhaBorderWidth.borderWidth, colors.borderStrong, shape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = name.take(1).uppercase(),
            style = NhaTheme.typography.body,
            fontWeight = NhaFontWeight.weightSemibold,
            color = colors.foreground,
        )
    }
}

/** The web's empty state: an admin sets a provider up on the web, anyone else asks an admin. */
@Composable
private fun NoProvider(
    isAdmin: Boolean,
    onSetUpProvider: () -> Unit,
) {
    val colors = NhaTheme.colors
    val dashed = colors.borderStrong
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .drawBehind {
                    val dash = 4.dp.toPx()
                    drawRoundRect(
                        color = dashed,
                        style =
                            Stroke(
                                width = NhaBorderWidth.borderWidth.toPx(),
                                pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash)),
                            ),
                        cornerRadius = CornerRadius(NhaRadius.md.toPx()),
                    )
                }.padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier.size(NhaSpacing.space10).background(colors.muted, RoundedCornerShape(NhaRadius.md)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon = Res.drawable.ic_globe, contentDescription = null, size = NhaSpacing.space5, tint = colors.mutedForeground)
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                Text(
                    text = stringResource(Res.string.accounts_sign_in_methods_linked_no_provider_title),
                    style = NhaTheme.typography.body,
                    fontWeight = NhaFontWeight.weightMedium,
                    color = colors.foreground,
                )
                Text(
                    text =
                        stringResource(
                            if (isAdmin) {
                                Res.string.accounts_sign_in_methods_linked_no_provider_admin
                            } else {
                                Res.string.accounts_sign_in_methods_linked_no_provider_member
                            },
                        ),
                    style = NhaTheme.typography.bodySm,
                    color = colors.mutedForeground,
                )
            }
        }
        if (isAdmin) {
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_linked_no_provider_admin_action),
                onClick = onSetUpProvider,
                variant = ButtonVariant.Secondary,
                trailingIcon = Res.drawable.ic_external_link,
            )
        }
    }
}

/** The authenticator apps with their bins, and "Add app", which opens 13.2 once the server gives a setup key. */
@Composable
internal fun AuthenticatorAppsCard(
    methods: SignInMethods,
    starting: Boolean,
    actions: SignInMethodsActions,
    dates: MethodDates,
) {
    val apps = methods.authenticatorApps
    val canRemove = methods.canRemoveSecondFactor()
    val defaultName = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_default_name)
    MethodCard(icon = Res.drawable.ic_smartphone, title = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_title)) {
        val addApp: @Composable () -> Unit = {
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_add),
                onClick = { actions.onAddAuthenticatorApp(defaultName) },
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_plus,
                loading = starting,
            )
        }
        if (apps.isEmpty()) {
            CardBlock {
                CardDescription(stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_body))
                addApp()
            }
            return@MethodCard
        }
        CardBlock(
            bottom = NhaSpacing.space1,
        ) { CardDescription(stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_body)) }
        Rows(apps) { app ->
            AppRow(app, canRemove = canRemove, dates = dates, onRemove = { actions.onRemoveAuthenticatorApp(app) })
        }
        CardBlock(top = NhaSpacing.space1) {
            if (!canRemove) Explanation(stringResource(Res.string.accounts_sign_in_methods_last_for_admin))
            addApp()
        }
    }
}

@Composable
private fun AppRow(
    app: TotpItem,
    canRemove: Boolean,
    dates: MethodDates,
    onRemove: () -> Unit,
) {
    ListRow(
        title = app.name,
        supportingText = addedAndUsed(app.createdAt, app.lastUsedAt, dates),
        trailing = {
            IconButton(
                icon = Res.drawable.ic_trash_2,
                contentDescription = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_remove_named, app.name),
                onClick = onRemove,
                enabled = canRemove,
                // The bin lines up with the card's padding, as the design's.
                modifier = Modifier.offset(x = NhaSpacing.space1),
            )
        },
    )
}

/** How many codes are left, a warning when few are (13.10), and "Make new codes"; or why there are none. */
@Composable
internal fun RecoveryCodesCard(
    codes: RecoveryCodesState,
    actions: SignInMethodsActions,
) {
    val colors = NhaTheme.colors
    MethodCard(icon = Res.drawable.ic_life_buoy, title = stringResource(Res.string.accounts_recovery_codes_title)) {
        CardBlock {
            CardDescription(stringResource(Res.string.accounts_sign_in_methods_recovery_codes_description))
            when (codes) {
                is RecoveryCodesState.Available -> {
                    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                        Text(
                            text =
                                pluralStringResource(
                                    Res.plurals.accounts_sign_in_methods_recovery_codes_left,
                                    codes.left,
                                    codes.left,
                                    RECOVERY_CODE_COUNT.toString(),
                                ),
                            style = NhaTheme.typography.body,
                            fontWeight = NhaFontWeight.weightMedium,
                            color = colors.foreground,
                        )
                        Text(
                            text = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_left_hint),
                            style = NhaTheme.typography.bodySm,
                            color = colors.mutedForeground,
                        )
                    }
                    if (codes.isLow()) {
                        Alert(
                            text = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_running_out),
                            variant = AlertVariant.Warning,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Button(
                        text = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_regenerate),
                        onClick = actions.onMakeNewRecoveryCodes,
                        variant = ButtonVariant.Secondary,
                    )
                }

                RecoveryCodesState.NotNeeded -> {
                    Text(
                        text = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_none),
                        style = NhaTheme.typography.body,
                        color = colors.mutedForeground,
                    )
                    Explanation(stringResource(Res.string.accounts_sign_in_methods_recovery_codes_when))
                }
            }
        }
    }
}

// Parts

/** The design's card: its icon and title, then what [content] puts under them. */
@Composable
private fun MethodCard(
    icon: DrawableResource,
    title: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier =
                Modifier.fillMaxWidth().padding(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = NhaSpacing.space3Point5,
                    bottom = NhaSpacing.space1Point5,
                ),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.mutedForeground)
            Text(
                text = title,
                style = NhaTheme.typography.cardTitle,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
        }
        content()
    }
}

/** The design's `.sec-card-b`: padded text and buttons, 12 dp apart. */
@Composable
private fun CardBlock(
    top: Dp = NhaSpacing.space0,
    bottom: Dp = NhaSpacing.space3Point5,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = top, bottom = bottom),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        content = content,
    )
}

/** The card's rows, edge to edge, a hairline between each two. */
@Composable
private fun <T> Rows(
    items: List<T>,
    row: @Composable (T) -> Unit,
) {
    items.forEachIndexed { index, item ->
        if (index > 0) {
            Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.borderSubtle))
        }
        row(item)
    }
}

@Composable
private fun CardDescription(text: String) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
}

/** Why something can't be removed, under what it's about, as the web's subtle line. */
@Composable
private fun Explanation(text: String) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.subtleForeground)
}

/** "Added 12 December · last used today", as the web's line under a passkey or an app. */
@Composable
private fun addedAndUsed(
    createdAt: Instant,
    lastUsedAt: Instant?,
    dates: MethodDates,
): String {
    val added = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_added_at, dayOf(createdAt, dates))
    return "$added · ${lastUsed(lastUsedAt, dates)}"
}

@Composable
private fun lastUsed(
    lastUsedAt: Instant?,
    dates: MethodDates,
): String =
    if (lastUsedAt == null) {
        stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_never_used)
    } else {
        stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_last_used_at, dayOf(lastUsedAt, dates))
    }

/** A day as "12 December", with the year when it isn't this one, or "today". */
@Composable
private fun dayOf(
    instant: Instant,
    dates: MethodDates,
): String {
    val day = instant.toLocalDateTime(dates.timeZone).date
    // Mid-sentence, after "last used": lower case, as the design's "last used today".
    if (day == dates.now.toLocalDateTime(dates.timeZone).date) return stringResource(Res.string.common_moments_today).lowercase()
    return sessionDate(instant, dates.now, dates.timeZone)
}
